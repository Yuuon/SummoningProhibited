import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {mkdtemp,readdir,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import design from '../docs/story-migration/bulk-preflight-design.json' with {type:'json'};
import {denominators,loadInputs,preflight} from '../tools/bulk-preflight/preflight.mjs';
import {commandFor,rejectionCommand} from '../tools/legacy-batch/observations.mjs';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const sourcePath = process.env.LEGACY_BATCH_STORY_DRAFTS;
const ledgerPath = join(root,'docs/story-migration/ledger.json');
const outlinePath = join(root,'docs/节点大纲.md');
const cli = join(root,'tools/bulk-preflight/cli.mjs');
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const run = promisify(execFile);
const get = (report,id) => report.rows.find(row => row.rowId === id);

test('real B1 sources produce the pinned P1 design split and enforce its review boundaries',
  {skip:!sourcePath && 'Set LEGACY_BATCH_STORY_DRAFTS to the external, read-only story-drafts directory'},async t => {
    const tmp = await mkdtemp(join(tmpdir(),'bulk-preflight-test-'));
    t.after(() => rm(tmp,{recursive:true,force:true}));
    const candidateRoot = join(tmp,'story-drafts');
    await symlink(resolve(sourcePath),candidateRoot,'dir');
    const [ledger,outlineBytes] = await Promise.all([readJson(ledgerPath),readFile(outlinePath)]);
    const batch = await loadInputs({ledger,outlineBytes,candidateRoot});
    const input = {batch,ledger,design,candidateRoot};
    const once = join(tmp,'once'), twice = join(tmp,'twice');
    const command = directory => run(process.execPath,[cli,ledgerPath,outlinePath,candidateRoot,directory]);
    const [first,second] = await Promise.all([command(once),command(twice)]);
    assert.equal(first.stdout,second.stdout);
    assert.deepEqual(await readdir(once),['preflight.json','review.md']);
    for (const name of ['preflight.json','review.md']) {
      assert.deepEqual(await readFile(join(once,name)),await readFile(join(twice,name)));
    }
    const report = await readJson(join(once,'preflight.json'));
    assert.equal(report.status,'reviewable');
    assert.deepEqual(report.diagnostics,[]);
    assert.equal(report.summary.verifiedLegacyCandidates,106);
    assert.equal(report.summary.reviewedRows,81);
    assert.deepEqual(report.summary.denominators,denominators);
    assert.deepEqual(report.summary.designLevels,{natural:5,prepareForReview:52,deferred:24});
    assert.deepEqual(report.summary.designSplit,{
      natural:5,'rights-handoff':20,'presence-evacuation':15,'accountability-execution':17,deferred:24,
    });
    assert.deepEqual(report.summary.machineShape,{'explicit-consent-exclusion':80,'no-explicit-consent-exclusion':1,
      'refusals:1':76,'refusals:2':5,twoActionsWithoutBeat:81,twoIndependentIdentitySources:81});
    assert.deepEqual([
      report.outsideP1.otherCandidates.length,report.outsideP1.existingReferences.length,
      report.outsideP1.forcedPending.length,report.outsideP1.groupDeferred.length,
    ],[25,7,17,2]);
    assert.equal(report.outsideP1.chaos.callablePacksAtBaseline,0);
    assert.deepEqual([report.summary.worldPacksProduced,report.summary.worldIsolatedPass,report.summary.officialEntriesAdded],[0,0,0]);
    assert(report.rows.every(row => row.consumer.authority === 'consumer-event-only' &&
      row.consumer.worldExecution === 'not-run' && row.existingB1Evidence.history.length));

    await t.test('two real cases share one 18-row shape while the reviewed consequences differ',() => {
      const outsider = get(report,'outsider.r09');
      const uprising = get(report,'uprising.r06');
      const coarse = ({shape}) => [
        shape.peerActions,shape.refusalOptions,Boolean(shape.actionsWithVisibleIf),shape.peerActionsRequireOpening,
        shape.peerActionsCategoryTalk,shape.offSubjectGrantsRequiringFacts,
      ];
      assert.deepEqual(coarse(outsider),coarse(uprising));
      assert.equal(report.rows.filter(row => JSON.stringify(coarse(row)) === JSON.stringify(coarse(outsider))).length,18);
      assert.equal(outsider.consumer.group,'natural');
      assert.equal(uprising.consumer.group,'rights-handoff');
      const [check] = outsider.consumer.proposedChecks;
      assert.deepEqual([check.materials,check.at,check.target,check.resultFact,check.event],
        [['receipt','order'],'site2','subject','chain','compared']);
      assert.deepEqual(uprising.consumer.proposedChecks,[]);
      assert.equal(uprising.review.compileGate,'blocked-human-review');
      assert(uprising.review.missing.includes('signOff'));
      assert.equal(uprising.sourceClaim.checkpoints[0].grant.id,'handover');
      assert(uprising.sourceClaim.prerequisiteFacts.some(fact => fact.id === 'witness' && fact.acquisition));

      const pursuit = get(report,'pursuit.r09').consumer.proposedChecks;
      assert.deepEqual(pursuit.map(check => [check.materials,check.requires]),[[['id-a'],['tags']],[['id-b'],['past']]]);
      const trend = get(report,'trend.r09');
      assert.equal(trend.nodes.actions.find(action => action.id === 'identify').conditions.visibleIf[0].id,'first');
      assert.deepEqual(trend.consumer.proposedChecks.map(check => check.event),['compared','followup']);
      assert(trend.review.missing.includes('followupEffectEvent'));
    });

    await t.test('the sole declared recovery path rejects first and later reaches real consent after cold load',async () => {
      const cases = report.rows.filter(row => row.protocol.refusalRule === 'recovery-possible-in-b1');
      assert.deepEqual(cases.map(row => row.rowId),['royal-mandate.r11']);
      const row = batch.rows.find(row => row.rowId === cases[0].rowId);
      const newConsumer = () => createFixedCaseConsumer({manifest:batch.manifest,readPack:batch.readPack});
      let session = await newConsumer().createRun(row.binding,7);
      function action(id) {
        const view = session.view();
        const shown = view.actions.find(action => action.id === id && action.enabled);
        assert(shown,id);
        const result = session.submit(commandFor(view,shown));
        assert(result.ok,id);
        session = result.session;
      }
      function at(id) {
        const rule = row.byId.get(id), position = session.view().position;
        if (position !== rule.at) action(row.pack.edges.find(edge => edge.from === position && edge.to === rule.at).id);
        action(id);
      }
      function deny(id,reason) {
        const raw = session.raw;
        const result = session.submit(rejectionCommand(session.view(),row.byId.get(id)));
        assert.equal(result.ok,false);
        assert.equal(result.reason.code,reason);
        assert.equal(session.raw,raw);
      }
      for (const id of ['do-id-a','do-id-b','identify','open','do-refusal0']) at(id);
      const refused = session.raw;
      session = await newConsumer().loadSave(refused);
      assert.equal(session.raw,refused);
      deny('agree','evidenceRequired');
      deny('send','unavailable');
      for (const id of ['do-servant','do-home','do-reason','do-release','agree']) at(id);
      const consent = session.view();
      assert.equal(consent.confrontation.exchange.recipientId,'subject');
      assert.equal(consent.report,null);
      session = await newConsumer().loadSave(session.raw);
      const elapsed = session.view().elapsed;
      at('send');
      const finished = session.view();
      assert.equal(finished.phase,'complete');
      assert.equal(finished.elapsed,elapsed);
      assert.deepEqual([elapsed,finished.report.breakdown.total],[13,96]);
      assert(finished.evidence.some(clue => clue.id === 'refusal0'));
    });

    await t.test('dropping a condition or effect binding blocks compile preparation by source pointer',async () => {
      const changed = structuredClone(design);
      const [step] = changed.naturalChecks['pursuit.r09'].steps;
      delete step.requires;
      delete step.excludes;
      delete step.requiresOpened;
      changed.naturalChecks['trend.r09'].steps.pop();
      const blocked = await preflight({...input,design:changed});
      assert.equal(blocked.status,'blocked');
      const pursuit = get(blocked,'pursuit.r09');
      assert.equal(pursuit.review.compileGate,'blocked-input-diagnostics');
      assert.deepEqual(pursuit.diagnostics.map(item => [item.code,item.sourceAt]),[
        ['material-prerequisites-changed','/actions/7/requires'],
        ['exclusions-changed','/actions/7/visibleWhen/excludes'],
        ['opening-condition-changed','/actions/7/visibleWhen/completedAction'],
      ]);
      const trend = get(blocked,'trend.r09');
      assert.equal(trend.review.compileGate,'blocked-input-diagnostics');
      assert(trend.diagnostics.some(item => item.code === 'unbound-substantive-effect' && item.id === 'do-warn'));
      assert.equal(blocked.summary.worldPacksProduced,0);
    });

    await t.test('story fields and actions cannot authorize a comparison result',async () => {
      const changed = structuredClone(design);
      const [step] = changed.naturalChecks['outsider.r09'].steps;
      step.authority = 'story';
      step.story = {grant:'chain'};
      const original = batch.rows.find(row => row.rowId === 'outsider.r09');
      const pack = structuredClone(original.pack);
      pack.actions.find(action => action.id === 'do-chain').story = {grant:'chain'};
      const rows = batch.rows.map(row => row === original ? {...original,pack} : row);
      const blocked = await preflight({...input,batch:{...batch,rows},design:changed});
      const outsider = get(blocked,'outsider.r09');
      assert.equal(outsider.review.compileGate,'blocked-input-diagnostics');
      assert(outsider.diagnostics.some(item => item.code === 'unknown-field' && item.pointer === '/actions/6/story'));
      assert(outsider.diagnostics.some(item => item.code === 'invalid-effect-authority' &&
        item.pointer === '/naturalChecks/outsider.r09/steps/0/authority'));
      assert.equal(blocked.summary.worldIsolatedPass,0);
    });

    await t.test('a binding mismatch stops output and a source conflict stops preparation',async () => {
      const alteredLedger = structuredClone(ledger);
      alteredLedger.rows['outsider.r09'].candidate.sha256 = '0'.repeat(64);
      const badLedger = join(tmp,'bad-ledger.json'), badOut = join(tmp,'bad-out');
      await writeFile(badLedger,JSON.stringify(alteredLedger));
      await assert.rejects(run(process.execPath,[cli,badLedger,outlinePath,candidateRoot,badOut]),error =>
        /candidate-digest-mismatch.*\/rows\/outsider\.r09/.test(error.stderr));
      assert(!(await readdir(tmp)).includes('bad-out'));

      const changed = structuredClone(design);
      changed.groups.deferred[0] = 'outsider.r09';
      const blocked = await preflight({...input,design:changed});
      assert(blocked.diagnostics.some(item => item.code === 'conflicting-row-classification' && item.rowId === 'outsider.r09'));
      assert(blocked.rows.every(row => row.review.compileGate === 'blocked-input-diagnostics'));
      await assert.rejects(preflight({...input,archiveBytes:Buffer.from('{}\n')}),/witness archive digest mismatch/);
    });
  });
