import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {references,pendingSources} from '../tools/gap-acceptance/baseline.mjs';
import {comparisonFor,verifyPending} from '../tools/gap-acceptance/pending.mjs';
import {buildLegacyManifest} from '../tools/legacy-batch/sources.mjs';

const {GAP_STORY_DRAFTS:story,GAP_WORLD_TREE:world,GAP_ROOM_TREE:room} = process.env;
const root = new URL('../',import.meta.url);
const load = path => readFile(new URL(path,root));
const getLedger = async () => JSON.parse(await load('docs/story-migration/ledger.json'));
const run = promisify(execFile);
const resultFor = (report,id) => report.references.find(row => row.rowId === id);

test('the comparison gate cannot promote pending rows using progress or a pack claim',async () => {
  const ledger = await getLedger();
  for (const [rowId] of pendingSources) {
    assert.throws(() => comparisonFor(ledger,rowId),{code:'disposition-pending',message:new RegExp(rowId)});
  }
  const row = ledger.rows['royal-mandate.r06'];
  Object.assign(row,{confirmed:true,controlled:true,storyFlag:true,thirdPartyAssent:true,
    candidate:ledger.rows['royal-mandate.r04'].candidate});
  assert.throws(() => comparisonFor(ledger,'royal-mandate.r06'),{code:'disposition-pending'});
  assert.throws(() => comparisonFor(ledger,'reform.r04'),/no fixed comparison/);
  assert.equal(comparisonFor(ledger,'war.r05').id,'expedition-r05-comparison');
});

test('the gap report reproduces actual entries and fixed comparison levels',
  {skip:!(story && world && room) && 'Set GAP_STORY_DRAFTS, GAP_WORLD_TREE and GAP_ROOM_TREE'},async () => {
    const cli = fileURLToPath(new URL('tools/gap-acceptance/cli.mjs',root));
    const {stdout} = await run(process.execPath,[cli,story,world,room],{maxBuffer:2*1024*1024});
    const report = JSON.parse(stdout);
    assert.deepEqual(report.counts,{
      browserRuns:0,fixedWorldComparisons:3,legacyBatchRoutesReplayed:0,legacySourcesVerified:106,officialEntriesAdded:0,
      pendingExecutablePacks:0,pendingSources:17,realForcedEndings:0,runningReferences:7,technicalRejectionScenarios:1,
      technicalRejectionSources:2,technicalReturnRejections:8,unconvertedReferences:4,
    });
    assert.equal(new Set(report.references.map(row => row.rowId)).size,7);
    for (const row of report.references) {
      assert.equal(row.entry,references[row.rowId].entry);
      assert.equal(row.evidenceLevel,'legacy-entry-cold-read');
      assert.equal(row.reader.commit,report.inputs.oldCommit);
      assert(row.commands.length && row.checkpoint.length);
    }

    const wary = resultFor(report,'war.r08');
    assert.deepEqual(wary.observedResult.continuation,{caseId:'pump-handoff',configId:'g01-handoff-trial-1',position:'G01'});
    assert.deepEqual([wary.observedResult.accepted,wary.observedResult.rejected],[18,5]);
    assert.equal(wary.world,null);
    assert.equal(wary.checkpoint[0].report.endingId,'wary-private');

    const justice = resultFor(report,'reform.r04'), privacy = resultFor(report,'reform.r08');
    assert.match(justice.checkpoint[0].report.summary,/停机复核权/);
    assert.match(privacy.checkpoint[0].report.summary,/未留下去向/);
    assert.deepEqual([justice,privacy].map(row => row.checkpoint[0].crossProfileRejected),[true,true]);
    assert.deepEqual([justice.world,privacy.world],[null,null]);
    assert(justice.observedResult.unverified.includes('enforceable-worker-stop-right'));
    assert(privacy.observedResult.unverified.includes('enforced-route-record-suppression'));

    const desire = resultFor(report,'desire.r04');
    assert.equal(desire.observedResult.serializationRejection.reason,'invalid-pack');
    assert(desire.observedResult.serializationRejection.callbacks.includes('/investigation/investigationSpeakerLabel'));
    assert.deepEqual(desire.checkpoint.map(({checkpoints}) => checkpoints.at(-1).elapsed),[19,20]);
    assert.deepEqual(desire.checkpoint.map(({checkpoints}) => checkpoints[0].receipt.recipientId),['petition-writer','petition-writer']);

    const lost = resultFor(report,'lost.r04');
    assert.deepEqual(lost.checkpoint[0].facts,['route-notice']);
    assert(lost.observedResult.campaignReferences.every(row => row.stage === 4 && row.tokenActions.length &&
      row.evidenceLevel === 'fixed-stage-registration'));
    for (const row of report.references.filter(row => row.world)) {
      assert.equal(row.world.packSha256,references[row.rowId].world.sha256);
      assert.equal(row.world.reader.consumerCommit,report.inputs.readerCommit);
      assert.deepEqual(row.world.checkpoint.map(witness => witness.checkpoints.slice(-2).map(stage => stage.label)),
        [['consent','settlement'],['consent','settlement']]);
    }

    assert(report.pending.every(row => row.source.narrativeFields === 7 && row.packBinding === null &&
      row.production === 'disposition-pending' && row.realForcedEnding === null));
    assert.deepEqual(report.technicalRejections.map(row => [row.rowId,row.reason]),
      [['royal-mandate.r06','worldConditionRequired'],['despair.r13','worldConditionRequired']]);
    assert.equal(new Set(report.technicalRejections.map(row => row.scenario.sha256)).size,1);
  });

test('a changed original row or an accidental pending binding fails closed',
  {skip:!story && 'Set GAP_STORY_DRAFTS'},async () => {
    const [ledger,outline] = await Promise.all([getLedger(),load('docs/节点大纲.md')]);
    const {sourceIndex} = await buildLegacyManifest(ledger,outline,story);
    const params = {ledger,outline,sourceIndex,candidateRoot:story};
    const lines = outline.toString('utf8').split('\n');
    const [rowId,line] = pendingSources[0];
    lines[line-1] += ' ';
    await assert.rejects(verifyPending({...params,outline:Buffer.from(lines.join('\n'))}),
      /royal-mandate\.r06: original row SHA-256/);
    const rows = [...sourceIndex.rows,{rowId}];
    await assert.rejects(verifyPending({...params,sourceIndex:{...sourceIndex,rows}}),
      /royal-mandate\.r06: unexpected pack binding/);
  });
