import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {promisify} from 'node:util';
import {sha256} from '../story-migration/producer.mjs';
import {coverageSha256,pendingSources,references} from './baseline.mjs';
import {roomCommit} from './pinned-tree.mjs';

const run = promisify(execFile);

export function rowCells(ledger,rowId) {
  const [id,num] = rowId.split('.r');
  const template = ledger.templates.find(entry => entry.id === id);
  assert(template,rowId+': unknown template');
  return template.columns.split(':').map(column => column+Number(num)).join(':');
}

// This acceptance tool produces its three fixed comparisons through one gate.
export function comparisonFor(ledger,rowId) {
  if (ledger.rows[rowId]?.status === 'forced-pending') {
    throw Object.assign(new Error(rowId+': 缺可执行处置依据'),{code:'disposition-pending'});
  }
  const pinned = references[rowId]?.world;
  assert(ledger.rows[rowId]?.status === 'running-reference' && pinned,rowId+': no fixed comparison');
  return pinned;
}

export async function verifyPending({ledger,outline,sourceIndex,candidateRoot}) {
  const coverage = await readFile(join(candidateRoot,'COVERAGE.md'));
  assert.equal(sha256(coverage),coverageSha256,'pending candidate index SHA-256');
  const sourceLines = outline.toString('utf8').split(/\r?\n/);
  const indexLines = coverage.toString('utf8').split(/\r?\n/);
  const pendingIds = Object.keys(ledger.rows).filter(id => ledger.rows[id].status === 'forced-pending').sort();
  assert.deepEqual(pendingIds,pendingSources.map(([rowId]) => rowId).sort());
  const manifestRows = new Set(sourceIndex.rows.map(row => row.rowId));
  const drafts = new Map();
  const results = [];
  for (const [rowId,line,indexLine,rowSha256,draft,draftSha256] of pendingSources) {
    const source = sourceLines[line-1], indexed = indexLines[indexLine-1];
    const rowNumber = Number(rowId.split('.r')[1]);
    assert(source && indexed,rowId+': missing original or index line');
    const columns = source?.split('|').slice(1,-1).map(cell => cell.trim());
    assert.equal(sha256(source),rowSha256,rowId+': original row SHA-256');
    assert(columns.length === 9 && Number(columns[0]) === rowNumber && columns.every(Boolean),rowId+': original row columns');
    const match = /^\|\s*(\d+)\s*\|[^|]+\|\s*候选\s*\|\s*\[[^\]]+\]\(([a-z0-9-]+\.md)\)/.exec(indexed);
    assert(match && Number(match[1]) === rowNumber && match[2] === draft && indexed.includes('仅强制送还'),
      rowId+': draft binding in COVERAGE.md');
    if (!drafts.has(draft)) drafts.set(draft,sha256(await readFile(join(candidateRoot,draft))));
    assert.equal(drafts.get(draft),draftSha256,rowId+': bound draft SHA-256 '+draft);
    assert(!Object.hasOwn(ledger.rows[rowId],'candidate') && !manifestRows.has(rowId),rowId+': unexpected pack binding');
    assert.throws(() => comparisonFor(ledger,rowId),{code:'disposition-pending'});
    results.push({
      rowId,cells:rowCells(ledger,rowId),source:{line,sha256:rowSha256,narrativeFields:7},
      coverage:{line:indexLine,sha256:sha256(indexed)},draft:{path:draft,sha256:draftSha256},
      packBinding:null,production:'disposition-pending',evidenceLevel:'source-verified',realForcedEnding:null,
    });
  }
  return results;
}

export async function verifyRoomRejections(room,pending) {
  const testPath = 'test/fixed-room-consumer.test.mjs';
  const fixtures = 'test/fixtures/pending-disposition/';
  const names = ['royal-mandate-r06','despair-r13'];
  for (const path of ['docs/节点大纲.md','docs/story-migration/ledger.json',
    fixtures+'scene.json',...names.map(name => fixtures+name+'.json')]) room.checkDisk(path);

  const preloader = new URL('./pinned-tree.mjs',import.meta.url).href;
  const code = `import {pinModules,pinnedTree} from ${JSON.stringify(preloader)};\n`+
    `pinModules([pinnedTree(${JSON.stringify(room.root)},${JSON.stringify(roomCommit)})]);`;
  const env = {...process.env};
  for (const name of ['LOST_R04_OUTPUT','LOST_R04_TREE','NODE_TEST_CONTEXT']) delete env[name];
  const {stdout} = await run(process.execPath,[
    '--import','data:text/javascript;base64,'+Buffer.from(code).toString('base64'),
    '--test','--test-reporter=tap','--test-name-pattern=pending disposition diagnostics',testPath,
  ],{cwd:room.root,env});
  assert.match(stdout,/^ok \d+ - pending disposition diagnostics reject direct return commands\s*$/m);
  return names.map(name => {
    assert.match(stdout,new RegExp(`^ +ok \\d+ - ${name}\\s*$`,'m'));
    const path = fixtures+name+'.json';
    const source = JSON.parse(room.read(path));
    const row = pending.find(entry => entry.rowId === source.rowId);
    assert(row && row.cells === source.cells && row.source.sha256 === source.sourceSha256,name+': room source binding');
    assert.deepEqual([source.scope,source.disposition],['technical-only','pending']);
    return {
      rowId:row.rowId,cells:row.cells,commit:room.commit,test:testPath,fixture:path,fixtureSha256:sha256(room.read(path)),
      scenario:{path:fixtures+'scene.json',sha256:sha256(room.read(fixtures+'scene.json'))},
      evidenceLevel:'technical-rejection',reason:'worldConditionRequired',
      checkpoints:['before-control','before-control-cold','after-control','after-control-cold'],
    };
  });
}
