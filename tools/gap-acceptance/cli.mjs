import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {buildLegacyManifest} from '../legacy-batch/sources.mjs';
import {json,sha256} from '../story-migration/producer.mjs';
import {ledgerSha256,outlineSha256} from './baseline.mjs';
import {verifyPending,verifyRoomRejections} from './pending.mjs';
import {oldCommit,pinnedTree,pinModules,readerCommit,roomCommit,worldCommit} from './pinned-tree.mjs';
import {verifyLegacy,verifyWorld} from './runtime.mjs';

async function main([candidateRoot,worldRoot,roomRoot,...extra]) {
  if (!roomRoot || extra.length) throw new Error('Usage: cli.mjs STORY_DRAFTS WORLD_WORKTREE FIXED_ROOM_WORKTREE');
  const root = fileURLToPath(new URL('../../',import.meta.url));
  const old = pinnedTree(root,oldCommit);
  const world = pinnedTree(worldRoot,worldCommit);
  const room = pinnedTree(roomRoot,roomCommit);
  const consumer = 'tools/fixed-case/consumer.mjs';
  const bridge = old.url(consumer);
  bridge.searchParams.set('reader','world-comparison');
  assert.deepEqual(old.read(consumer),pinnedTree(root,readerCommit).read(consumer),'B1 fixed consumer bytes');

  const ledgerBytes = old.read('docs/story-migration/ledger.json');
  const outline = old.read('docs/节点大纲.md');
  assert.equal(sha256(ledgerBytes),ledgerSha256);
  assert.equal(sha256(outline),outlineSha256);
  const ledger = JSON.parse(ledgerBytes);
  const {sourceIndex} = await buildLegacyManifest(ledger,outline,candidateRoot);
  const pending = await verifyPending({ledger,outline,sourceIndex,candidateRoot});
  const technicalRejections = await verifyRoomRejections(room,pending);

  const hooks = pinModules([old,world],{bridge,world});
  try {
    const legacy = await verifyLegacy(old,ledger);
    const reproduced = await verifyWorld({world,ledger,bridge,legacy});
    const comparisons = new Map(reproduced.map(row => [row.rowId,row]));
    const references = legacy.map(row => ({
      ...row,world:comparisons.get(row.rowId) ?? null,worldStatus:comparisons.has(row.rowId) ? 'fixed-comparison' : 'pending-conversion',
    }));
    assert.deepEqual([references.length,reproduced.length,pending.length,technicalRejections.length],[7,3,17,2]);
    process.stdout.write(json({
      schema:1,scope:'gap-acceptance',
      inputs:{oldCommit,worldCommit,roomCommit,readerCommit,ledgerSha256,outlineSha256,
        legacyManifestSha256:sourceIndex.manifestSha256,records:sourceIndex.recordSha256,
        entryModuleSha256:sha256(old.read('dist/runtime-entries.mjs'))},
      counts:{
        legacySourcesVerified:sourceIndex.rows.length,legacyBatchRoutesReplayed:0,runningReferences:references.length,
        fixedWorldComparisons:reproduced.length,unconvertedReferences:references.length-reproduced.length,
        pendingSources:pending.length,pendingExecutablePacks:pending.filter(row => row.packBinding).length,
        technicalRejectionSources:technicalRejections.length,
        technicalRejectionScenarios:new Set(technicalRejections.map(row => row.scenario.sha256)).size,
        technicalReturnRejections:technicalRejections.reduce((count,row) => count+row.checkpoints.length,0),
        realForcedEndings:pending.filter(row => row.realForcedEnding).length,browserRuns:0,officialEntriesAdded:0,
      },
      references,pending,technicalRejections,
    }));
  } finally {
    hooks.deregister();
  }
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(error.stack+'\n');
  process.exitCode = 1;
});
