import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {createFixedCaseConsumer as nodeConsumer} from '../tools/fixed-case/consumer.mjs';
import {createFixedCaseConsumer as fixedConsumer} from '../tools/fixed-case/consumer-core.mjs';
import {buildIsolatedLegacy} from '../tools/isolated-legacy/build.mjs';
import {browserSha256} from '../tools/isolated-legacy/directory.mjs';
import {createSlot,slotKey} from '../tools/isolated-legacy/slots.mjs';
import {catalogSha256,manifestSha256,sourceIndexSha256} from '../tools/isolated-legacy/pins.mjs';
import {commandFor} from '../tools/legacy-batch/observations.mjs';
import {sha256} from '../tools/story-migration/producer.mjs';

const original = new URL('../dist/cases/timed-evacuation.json',import.meta.url);
const story = process.env.LEGACY_BATCH_STORY_DRAFTS;
const root = new URL('../',import.meta.url);

test('Node and Web Crypto readers use the same binding, acceptance and cold archive',async () => {
  const bytes = await readFile(original), pack = JSON.parse(bytes);
  const binding = {contract:'legacy-v03',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    packSha256:sha256(bytes),readerVersion:'1',bundleSha256:null};
  assert.equal(await browserSha256(bytes),binding.packSha256);
  const manifest = [{...binding,path:'ferry.json'}];
  let reads = 0;
  const readPack = () => { reads++; return bytes; };
  const a = nodeConsumer({manifest,readPack});
  const b = fixedConsumer({manifest,readPack,sha256:browserSha256});
  assert.equal(reads,0);
  const [node,web] = await Promise.all([a.createRun(binding,7),b.createRun(binding,7)]);
  assert.equal(node.raw,web.raw);
  const view = node.view();
  const action = view.actions.find(action => action.id === 'read-arrival-stub');
  const result = node.submit(commandFor(view,action));
  assert(result.ok);
  const cold = await b.loadSave(result.session.raw);
  assert.equal(cold.raw,result.session.raw);
  assert.deepEqual(cold.view(),result.view);
  const changed = Buffer.concat([bytes,Buffer.from(' ')]);
  const corrupt = fixedConsumer({manifest,readPack:() => changed,sha256:browserSha256});
  await assert.rejects(corrupt.loadSave(cold.raw),{code:'pack-digest-mismatch'});
  await assert.rejects(b.createRun({...binding,readerVersion:'9'},7),{code:'unsupported-reader'});
});

test('a locked slot rechecks bytes and keeps both the accepted save and the accepted view on write error',async () => {
  const bytes = await readFile(original), pack = JSON.parse(bytes);
  const binding = {contract:'legacy-v03',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    packSha256:sha256(bytes),readerVersion:'1',bundleSha256:null};
  const manifest = [{...binding,path:'ferry.json'}];
  const consumer = () => fixedConsumer({manifest,readPack:() => bytes,sha256:browserSha256});
  const row = {rowId:'ferry.r04',binding};
  const disk = new Map();
  let reads = 0, writes = 0, fail = false;
  const storage = {
    getItem(key) { reads++; return disk.get(key) ?? null; },
    setItem(key,value) {
      if (fail) throw new DOMException('failed write','QuotaExceededError');
      writes++; disk.set(key,value);
    },
  };
  const locks = {request:(_key,_options,run) => run()};
  const left = createSlot(row,{consumer,storage,locks});
  const right = createSlot(row,{consumer,storage,locks});
  assert.equal(reads,0);
  const opening = await left.start(null,7);
  const view = opening.view();
  const action = view.actions.find(action => action.id === 'read-arrival-stub');
  const command = commandFor(view,action);
  const [winner,stale] = await Promise.allSettled([left.submit(opening,command),right.submit(opening,command)]);
  assert.equal(winner.value.ok,true);
  assert.equal(stale.reason.code,'stale-save');
  const current = await right.resume();
  assert.equal(current.raw,winner.value.session.raw);
  assert.equal(writes,2);
  await assert.rejects(left.start(opening.raw,8),{code:'stale-save'});
  assert.equal(writes,2);

  fail = true;
  const next = current.view().actions.find(action => action.enabled);
  await assert.rejects(right.submit(current,commandFor(current.view(),next)),{name:'QuotaExceededError'});
  assert.equal(disk.get(slotKey(row)),current.raw);
  assert.equal(current.view().revision,1);
  assert.equal(writes,2);
});

test('the copy contains fixed indexes, exactly the bound candidate bytes, and no normal entry',
  {skip:!story && 'Set LEGACY_BATCH_STORY_DRAFTS to the external story-drafts directory'},async t => {
    const tmp = await mkdtemp(join(tmpdir(),'isolated-legacy-build-'));
    t.after(() => rm(tmp,{recursive:true,force:true}));
    const candidateRoot = join(tmp,'story-drafts');
    await symlink(resolve(story),candidateRoot,'dir');
    const out = join(tmp,'out');
    const [ledger,outlineBytes] = await Promise.all([
      readFile(new URL('docs/story-migration/ledger.json',root),'utf8').then(JSON.parse),
      readFile(new URL('docs/节点大纲.md',root)),
    ]);
    const result = await buildIsolatedLegacy({ledger,outlineBytes,candidateRoot,out});
    assert.equal(result.selectableRows,106);
    for (const [name,digest] of [
      ['manifest.json',manifestSha256],['source-index.json',sourceIndexSha256],['catalog.json',catalogSha256],
    ]) assert.equal(sha256(await readFile(join(out,'legacy',name))),digest);
    const manifest = JSON.parse(await readFile(join(out,'legacy','manifest.json')));
    assert.equal((await readdir(join(out,'legacy','candidate-data'))).length,manifest.length);
    for (const entry of manifest) {
      const bytes = await readFile(join(out,'legacy',entry.path));
      assert.equal(sha256(bytes),entry.packSha256,entry.caseId);
      assert.deepEqual(bytes,await readFile(join(candidateRoot,entry.path)));
    }
    const files = await readdir(join(out,'dist'));
    for (const name of ['index.html','app.mjs','runtime-slot-entry.mjs','runtime-entries.mjs','cases']) {
      assert(!files.includes(name),name+' unexpectedly exposed');
    }
  });
