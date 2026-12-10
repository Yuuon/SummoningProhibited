import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash} from 'node:crypto';
import {copyFile,mkdtemp,readFile,rename,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const consumerURL = new URL('../tools/fixed-case/consumer.mjs',import.meta.url).href;
const runNode = promisify(execFile);
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const jsonValue = value => JSON.parse(JSON.stringify(value));

const cases = [
  {id:'royal-mandate-r05-exploration',request:'royal-r05-reference',reviewRevision:4,
    recalled:/封口折中函/,ending:/跨界资产死结/,score:90,
    actions:['observe:hs_exchange_shop','observe:hs_supply_desk','move:e-lower-court','talk:hs_treasury_office',
      'observe:hs_protocol_window','move:e-court-lower','move:e-lower-lodge','focus:hs_lodge_resident',
      'verify:hs_lodge_resident','persuade:hs_lodge_resident','observe:hs_return_opening','return:hs_lodge_resident']},
  {id:'timed-evacuation-exploration',request:'ferry-reference',reviewRevision:2,
    recalled:/亲见一人带着蓝布包/,ending:/侧闸步道开放/,score:66,
    actions:['observe:sluice','talk:sluice-keeper','observe:arrival-ring','focus:lin-lan','verify:lin-lan',
      'persuade:lin-lan','operate:sluice','wait:sluice','wait:sluice','operate:sluice','return:lin-lan']},
  {id:'timed-evacuation',reviewRevision:6,recalled:/等闸工挂起安全灯/,ending:/侧闸步道开放/,score:64,
    actions:['read-arrival-stub','landing-to-office','read-watch-log','office-to-landing','identify-traveller',
      'hear-evacuation-terms','agree-to-evacuate','light-safe-passage','wait-one-hour','wait-one-hour',
      'light-safe-passage','return-lin-lan']},
];

async function manifestEntry(directory,{id,request}) {
  const source = `dist/cases/${id}.json`;
  if (!request) {
    const path = `${id}.json`;
    await copyFile(join(root,source),join(directory,path));
    const bytes = await readFile(join(directory,path));
    const pack = JSON.parse(bytes);
    return {path,contract:'legacy-v03',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      packSha256:sha256(bytes),readerVersion:'1',bundleSha256:null};
  }
  const output = join(directory,id);
  const {stdout} = await runNode(process.execPath,['tools/story-migration/cli.mjs','compile',source,
    `docs/story-migration/${request}.json`,'docs/story-migration/comparison-approvals.json',output],{cwd:root});
  const [summary,map] = await Promise.all(['manifest.json','source-map.json'].map(name => readJson(join(output,name))));
  assert.deepEqual(summary,JSON.parse(stdout));
  assert.equal(summary.status,'compiled');
  const packPath = `cases/${id}.json`;
  const path = join(id,packPath);
  const bytes = await readFile(join(directory,path));
  assert.equal(summary.files[packPath],sha256(bytes));
  assert.equal(map.caseId,id);
  return {path,contract:'system-exploration',caseId:map.caseId,configId:map.configId,packVersion:map.packVersion,
    packSha256:summary.files[packPath],readerVersion:'1',bundleSha256:summary.bundleSha256};
}

function commandFor(session,actionId) {
  const view = session.view();
  const action = view.actions.find(a => a.id === actionId);
  assert(action?.enabled,`${actionId}: ${JSON.stringify(action?.disabledReason)}`);
  return {actionId,revision:view.revision,type:action.type,args:action.args};
}

function advance(session,ids) {
  for (const id of ids) {
    const result = session.submit(commandFor(session,id));
    assert(result.ok,id);
    session = result.session;
  }
  return session;
}

// Each inspection runs with a new process, manifest and reader, using only disk bytes.
const coldProcess = `
  import {readFile} from 'node:fs/promises';
  import {dirname,join} from 'node:path';
  const [moduleURL,manifestPath,savePath,revision,command] = process.argv.slice(1);
  const {createFixedCaseConsumer} = await import(moduleURL);
  const manifest = JSON.parse(await readFile(manifestPath,'utf8'));
  const consumer = createFixedCaseConsumer({manifest,readPack:path => readFile(join(dirname(manifestPath),path))});
  const original = await readFile(savePath,'utf8');
  try {
    const session = await consumer.loadSave(original);
    const result = command && session.submit(JSON.parse(command));
    console.log(JSON.stringify({binding:session.binding,raw:session.raw,view:session.view(),
      scene:session.review(Number(revision)),field:session.reviewField(),
      next:result?.session?.raw,rejection:result?.reason}));
  } catch (error) {
    console.log(JSON.stringify({error:{code:error.code,message:error.message}}));
  }
`;

async function coldRead(manifestPath,savePath,revision=1,command) {
  const {stdout} = await runNode(process.execPath,['--input-type=module','-e',coldProcess,consumerURL,
    manifestPath,savePath,String(revision),...(command ? [JSON.stringify(command)] : [])]);
  return JSON.parse(stdout);
}

test('fixed case consumer uses the two compiled packs and the original Night Ferry',async t => {
  const directory = await mkdtemp(join(tmpdir(),'summoning-fixed-case-'));
  t.after(() => rm(directory,{recursive:true,force:true}));
  const entries = await Promise.all(cases.map(info => manifestEntry(directory,info)));
  const indexPath = join(directory,'cases.json');
  await writeFile(indexPath,JSON.stringify(entries));
  const readPack = path => readFile(join(directory,path));
  const consumer = createFixedCaseConsumer({manifest:await readJson(indexPath),readPack});
  const saves = new Map();

  for (const info of cases) await t.test(info.id,async () => {
    const entry = entries.find(row => row.caseId === info.id);
    const opening = await consumer.createRun(entry,7);
    const {binding} = opening;
    assert.deepEqual({...binding,path:entry.path},entry);
    assert.equal(opening.view().revision,0);
    const middle = advance(opening,info.actions.slice(0,-1));
    const returnCommand = commandFor(middle,info.actions.at(-1));
    assert.equal(middle.view().report,null);
    const stale = middle.submit({...returnCommand,revision:returnCommand.revision-1});
    assert.equal(stale.reason.code,'staleRevision');
    assert.equal(stale.session,undefined);

    const middlePath = join(directory,`${info.id}.middle.json`);
    const middleRaw = JSON.stringify(JSON.parse(middle.raw),null,2)+'\n';
    await writeFile(middlePath,middleRaw);
    const cold = await coldRead(indexPath,middlePath,info.reviewRevision,returnCommand);
    assert.deepEqual(cold.binding,binding);
    assert.equal(cold.raw,middleRaw);
    assert.deepEqual(cold.view,jsonValue(middle.view()));
    assert.deepEqual(cold.scene,jsonValue(middle.review(info.reviewRevision)));
    assert.match(cold.scene.beats.map(beat => beat.text).join('\n'),info.recalled);
    assert.deepEqual(cold.field,jsonValue(middle.reviewField()));
    assert(cold.field.records.some(record => record.revision === info.reviewRevision));
    assert.equal(await readFile(middlePath,'utf8'),middleRaw);

    const finished = advance(middle,info.actions.slice(-1));
    assert.equal(cold.next,finished.raw);
    const finishedPath = join(directory,`${info.id}.complete.json`);
    await writeFile(finishedPath,cold.next);
    const ending = await coldRead(indexPath,finishedPath,info.reviewRevision);
    assert.deepEqual(ending.binding,binding);
    assert.equal(ending.raw,finished.raw);
    assert.equal(ending.view.phase,'complete');
    assert.equal(ending.view.elapsed,cold.view.elapsed);
    assert.equal(ending.view.revision,cold.view.revision+1);
    assert.deepEqual(ending.view,jsonValue(finished.view()));
    assert.match(ending.view.report.outcome.result,info.ending);
    assert.equal(ending.view.report.score ?? ending.view.report.breakdown.total,info.score);
    assert.deepEqual(ending.scene,cold.scene);
    assert.deepEqual(ending.field,jsonValue(finished.reviewField()));
    assert.equal(await readFile(finishedPath,'utf8'),finished.raw);
    saves.set(info.id,{entry,middlePath,middleRaw,finishedPath,finishedRaw:finished.raw});
  });

  await t.test('byte changes, incorrect bindings and unavailable original packs leave saves intact',async () => {
    const {entry,middlePath,middleRaw,finishedPath,finishedRaw} = saves.get('timed-evacuation-exploration');
    const legacy = saves.get('timed-evacuation');
    const bytes = await readPack(entry.path);
    const replacementPath = 'ferry-replacement.json';
    const replacementFile = join(directory,replacementPath);
    const alternateIndex = join(directory,'alternate.json');

    async function rejected(rows,code,savePath=middlePath,original=middleRaw) {
      await writeFile(alternateIndex,JSON.stringify(rows));
      const result = await coldRead(alternateIndex,savePath);
      assert.equal(result.error?.code,code,JSON.stringify(result.error));
      assert.equal(await readFile(savePath,'utf8'),original);
    }

    const oneByte = Buffer.from(bytes);
    assert.equal(oneByte.at(-1),0x0a);
    oneByte[oneByte.length-1] = 0x20;
    await writeFile(replacementFile,oneByte);
    await rejected([{...entry,path:replacementPath}],'pack-digest-mismatch');

    const edited = JSON.parse(bytes);
    const changedEnding = edited.story.endings[0].result+'（测试改字）';
    edited.story.endings[0].result = changedEnding;
    const editedBytes = Buffer.from(JSON.stringify(edited));
    await writeFile(replacementFile,editedBytes);
    const editedEntry = {...entry,path:replacementPath,packSha256:sha256(editedBytes),bundleSha256:null};
    assert.equal(editedEntry.packVersion,entry.packVersion);
    await rejected([{...entry,path:replacementPath}],'pack-digest-mismatch');
    for (const [path,raw] of [[middlePath,middleRaw],[finishedPath,finishedRaw]]) {
      await rejected([editedEntry],'pack-not-registered',path,raw);
    }
    const editedConsumer = createFixedCaseConsumer({manifest:[editedEntry],readPack});
    const actions = cases.find(info => info.id === entry.caseId).actions;
    const editedMiddle = advance(await editedConsumer.createRun(editedEntry,7),actions.slice(0,-1));
    assert.deepEqual(JSON.parse(editedMiddle.raw).state,JSON.parse(middleRaw).state);
    const editedRun = advance(editedMiddle,actions.slice(-1));
    assert.equal(editedRun.view().report.outcome.result,changedEnding);

    edited.version += '-next';
    const newerBytes = Buffer.from(JSON.stringify(edited));
    await writeFile(replacementFile,newerBytes);
    const wrongVersion = {...editedEntry,packSha256:sha256(newerBytes)};
    const newer = {...wrongVersion,packVersion:edited.version};
    const wrongContract = {...entry,contract:'legacy-v03'};
    const wrongReader = {...entry,readerVersion:'2'};
    for (const [row,error] of [
      [wrongVersion,{code:'pack-identity-mismatch',message:/packVersion/}],
      [wrongContract,{code:'pack-contract-mismatch'}],
      [wrongReader,{code:'unsupported-reader'}],
      [{...entry,caseId:legacy.entry.caseId},{code:'pack-identity-mismatch',message:/caseId/}],
      [{...entry,configId:legacy.entry.configId},{code:'pack-identity-mismatch',message:/configId/}],
    ]) {
      const incorrect = createFixedCaseConsumer({manifest:[row],readPack});
      await assert.rejects(incorrect.createRun(row,7),error);
    }
    await rejected([wrongContract],'pack-not-registered');
    await rejected([wrongReader],'pack-not-registered');
    await rejected([{...entry,bundleSha256:null}],'pack-not-registered');
    await rejected([newer],'pack-not-registered');
    await writeFile(alternateIndex,JSON.stringify([newer,entry]));
    const exact = await coldRead(alternateIndex,finishedPath);
    assert.equal(exact.raw,finishedRaw);
    assert.equal(exact.binding.packSha256,entry.packSha256);

    await rename(join(directory,legacy.entry.path),join(directory,'unavailable-original.json'));
    await rejected(entries,'pack-not-found',legacy.middlePath,legacy.middleRaw);
    await rejected(entries.filter(row => row !== legacy.entry),'pack-not-registered',legacy.finishedPath,legacy.finishedRaw);
  });
});
