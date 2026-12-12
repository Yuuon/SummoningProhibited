import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {primaryRoutes} from './routes.mjs';
import {choose,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [buildRoot,source,output] = process.argv.slice(2);
assert(buildRoot && source && output,'Usage: node tools/unified/verify-history.mjs BUILD_ROOT CANDIDATE_DATA REPORT.json');
const repo = fileURLToPath(new URL('../../',import.meta.url));
const scratch = await mkdtemp(join(tmpdir(),'unified-historical-'));
const refs = {
  browserB1:'856df90058feb33eceac18013d6f4c0d341e4d79',
  oldCore:'e6e1a54b9553ea341e80f2969c397cb11b488cdc',
  fourProducer:'71cd95211f10e05d7725660d3e37dc71246f0e75',
  fourReader:'760060930346bb62c7b172e67435ce65fb14bad8',
  expiry:'806d98a89126269aeab302882012d522792316fb',
};
const built = await loadBuild(resolve(buildRoot));
const readJSON = async path => JSON.parse(await readFile(path));
const consumerFile = 'tools/fixed-case/consumer.mjs';
const module = path => import(pathToFileURL(path));
const checkout = async (ref,...paths) => {
  const dir = join(scratch,ref);
  await mkdir(dir);
  const archive = execFileSync('/usr/bin/git',['-C',repo,'archive',ref,...paths],{maxBuffer:96*1024*1024,stdio:['ignore','pipe','pipe']});
  execFileSync('/usr/bin/tar',['-xf','-','-C',dir],{input:archive});
  return dir;
};
async function historicalCore(dir,bytes) {
  const path = join(dir,consumerFile);
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,bytes,{flag:'wx'});
  return (await module(path)).createFixedCaseConsumer;
}
function replay(session,builder,ids,sourceMap=new Map()) {
  for(const id of ids) {
    const view = session.view(), action = choose(view,sourceMap,id);
    const result = session.submit(builder(view,action));
    assert(result.ok,id+' '+JSON.stringify(result.reason));
    session = result.session;
  }
  return session;
}
async function oldArchive(fresh,session) {
  const version = await fresh().loadSave(session.raw);
  assert.equal(version.raw,session.raw);
  assert.deepEqual(version.view(),session.view());
  assert.deepEqual(version.reviewField(),session.reviewField());
  await assert.rejects(built.directory.consumer().loadSave(session.raw),{code:'unsupported-reader'});
  return {revision:version.view().revision,elapsed:version.view().elapsed,phase:version.view().phase,
    score:version.view().report?.score??version.view().report?.breakdown?.total??null,sha256:sha(version.raw)};
}
function diffPaths(a,b,path='') {
  if(Object.is(a,b)) return [];
  const objects = a!==null && b!==null && typeof a==='object' && typeof b==='object' &&
    Array.isArray(a)===Array.isArray(b);
  if(!objects) return [path];
  return [...new Set([...Object.keys(a),...Object.keys(b)])].sort()
    .flatMap(key=>diffPaths(a[key],b[key],path+'/'+key.replaceAll('~','~0').replaceAll('/','~1')));
}

try {
  const [b1Tree,coreTree,fourProducer,fourReader,expiry] = await Promise.all([
    checkout(refs.browserB1,'dist','tools','docs'),checkout(refs.oldCore,'dist','tools/fixed-case'),
    checkout(refs.fourProducer,'dist','tools/story-migration','docs'),
    checkout(refs.fourReader,'dist'),checkout(refs.expiry,'dist','tools/story-migration','docs'),
  ]);
  const [four,priorExpiry,b1] = ['four','prior-expiry','b1-browser'].map(name=>join(scratch,name));
  execFileSync(process.execPath,[join(fourProducer,'tools/story-migration/four-regular-comparison.mjs'),resolve(source),four]);
  execFileSync(process.execPath,[join(expiry,'tools/story-migration/instance-and-recovery-comparison.mjs'),resolve(source),priorExpiry]);
  execFileSync(process.execPath,[join(b1Tree,'tools/isolated-legacy/build.mjs'),join(b1Tree,'docs/story-migration/ledger.json'),
    join(b1Tree,'docs/节点大纲.md'),dirname(resolve(source)),b1]);
  const core = await readFile(join(coreTree,consumerFile));
  const report = {refs,readerFiles:{consumer:sha(core)},b1:[],historicalWorld:[],olderExpiry:[],compilerDiff:[]};
  const b1PackDirectory=join(b1,'legacy');
  const b1Manifest = await readJSON(join(b1PackDirectory,'manifest.json'));
  assert.equal(b1Manifest.length,106);
  const oldBind = b1Manifest.find(e=>e.caseId==='outsider-r10');
  const b1Options = {manifest:b1Manifest,readPack:path=>readFile(join(b1PackDirectory,path)),sha256:sha};
  const b1Browser = (await module(join(b1,'tools/fixed-case/consumer-core.mjs'))).createFixedCaseConsumer;
  const b1Node = (await module(join(coreTree,consumerFile))).createFixedCaseConsumer;
  const {buildV03Command:legacyCommand} = await module(join(coreTree,'dist/v03-adapter.mjs'));
  for(const [name,reader,base,fixedCore] of [['b1-browser-core',b1Browser,b1,'tools/fixed-case/consumer-core.mjs'],
    ['b1-node-core',b1Node,coreTree,consumerFile]]) {
    const create = () => reader(b1Options);
    const old = replay(await create().createRun(oldBind,7),legacyCommand,primaryRoutes['outsider.r10']);
    const archived = await oldArchive(create,old);
    assert.deepEqual([archived.phase,archived.elapsed,archived.score],['complete',13,96]);
    report.b1.push({name,binding:oldBind,...archived,
      coreSha256:sha(await readFile(join(base,fixedCore))),engineSha256:sha(await readFile(join(base,'dist/v03-engine.mjs')))});
  }
  const legacyWar = b1Manifest.find(e=>e.caseId==='war-r10');
  const oldWar = () => b1Node(b1Options);
  const warm = replay(await oldWar().createRun(legacyWar,7),legacyCommand,primaryRoutes['war.r10'].slice(0,6));
  const pair = ['go-2-1','go-1-2'], triple = ['go-2-1','go-1-0','go-0-2'];
  const end = [];
  let historicCommand;
  for(const elapsed of [30,31]) {
    const difference = elapsed-warm.view().elapsed;
    const moves = [...(difference%2?triple:[]),...Array.from({length:Math.floor(difference/2)-(difference%2)},()=>pair).flat()];
    const preparation = replay(warm,legacyCommand,moves);
    const ready = await oldWar().loadSave(preparation.raw);
    assert.equal(ready.raw,preparation.raw);
    assert.equal(ready.view().elapsed,elapsed);
    const action = ready.view().actions.find(action=>action.id==='do-cloak');
    if(elapsed===30) {
      historicCommand = legacyCommand(ready.view(),action);
      const result = ready.submit(historicCommand);
      assert(result.ok);
      assert.deepEqual([result.view.phase,result.view.elapsed],['explore',31]);
      end.push({at:30,...await oldArchive(oldWar,result.session)});
    } else {
      assert(!action?.enabled);
      const result = ready.submit({...historicCommand,revision:ready.view().revision});
      assert.equal(result.reason.code,'insufficientTime');
      assert.equal(result.session,undefined);
      assert.equal(ready.raw,preparation.raw);
      end.push({at:31,reason:result.reason.code,unchangedSha256:sha(ready.raw)});
    }
  }
  report.b1LegacyTime = {binding:legacyWar,checks:end};
  for(const [kind,readerTree,out] of [['historicalWorld',fourReader,four],['olderExpiry',expiry,priorExpiry]]) {
    const getConsumer = await historicalCore(readerTree,core);
    const {buildV03Command} = await module(join(readerTree,'dist/v03-adapter.mjs'));
    report.readerFiles[kind] = sha(await readFile(join(readerTree,'dist/system-exploration.mjs')));
    const manifest = await readJSON(join(out,'manifest.json'));
    const byPath = path=>readFile(join(out,path));
    const create = () => getConsumer({manifest,readPack:byPath});
    for(const binding of manifest.filter(e=>kind==='historicalWorld'||!e.caseId.includes('r11'))) {
      const row = [...built.directory.rows.values()].find(row=>row.binding.caseId===binding.caseId);
      assert(row);
      const filename = binding.caseId+'.json';
      const oldMap = await readFile(join(out,'source-maps',filename));
      let vector = primaryRoutes[row.rowId];
      let ready = await create().createRun(binding,7);
      const source = pointers(JSON.parse(oldMap));
      if(kind==='olderExpiry') {
        const check = vector.find(id=>['do-origin','do-cloak'].includes(id));
        ready = replay(ready,buildV03Command,vector.slice(0,vector.indexOf(check)),source);
        const difference=31-ready.view().elapsed;
        const pair=['go-2-1','go-1-2'], triple=['go-2-1','go-1-0','go-0-2'];
        vector = [...(difference%2?triple:[]),...Array.from({length:Math.floor(difference/2)-(difference%2)},()=>pair).flat(),check];
      }
      const played = replay(ready,buildV03Command,vector,source);
      const archived = await oldArchive(create,played);
      if(kind==='historicalWorld') {
        assert.equal(archived.phase,'complete');
        const oldPack = await byPath(binding.path), newPack = await built.read(row.binding.path);
        const newMap = await built.read(row.sourceMap);
        const fileDiff = (from,to) => ({oldSha256:sha(from),newSha256:sha(to),paths:diffPaths(JSON.parse(from),JSON.parse(to))});
        report.compilerDiff.push({row:row.rowId,pack:fileDiff(oldPack,newPack),sourceMap:fileDiff(oldMap,newMap),
          bundle:{oldSha256:binding.bundleSha256,newSha256:row.binding.bundleSha256}});
      } else {
        assert.deepEqual([archived.phase,archived.elapsed],['failed',32]);
        assert.equal(snapshot(played).history.at(-1).event.type,'exhausted');
        assert(!snapshot(played).evidence.includes(row.rowId==='war.r10'?'cloak':'origin'));
        // The established reader still supports the historical replay. The new
        // isolated binding cannot opt into it by copying the old state.
        const candidateDist = join(resolve(buildRoot),'dist');
        const candidateReader = await module(join(candidateDist,'system-exploration.mjs'));
        const pack = JSON.parse(await byPath(binding.path));
        assert.deepEqual(candidateReader.createSystemExploration(pack).loadV03Save(snapshot(played)),snapshot(played));
        const relabeled = JSON.parse(played.raw);
        relabeled.binding = row.binding;
        await assert.rejects(built.directory.consumer().loadSave(JSON.stringify(relabeled)),{code:'invalid-save-state'});
        archived.relabeledCandidateReject='invalid-save-state';
      }
      report[kind].push({row:row.rowId,binding,...archived,candidateBindingReject:'unsupported-reader'});
    }
  }
  await writeFile(output,JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({b1:report.b1.length,historicalWorld:report.historicalWorld.length,olderExpiry:report.olderExpiry.length}));
} finally {
  await rm(scratch,{recursive:true,force:true});
}
