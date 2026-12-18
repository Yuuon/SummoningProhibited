import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,readFile,rm,stat,writeFile} from 'node:fs/promises';
import {compileSource} from './compile-source.mjs';
import {readManuscript} from './manuscript.mjs';
import example from './bell-drill.source.json' with {type:'json'};
import exchange from './market-deed.source.json' with {type:'json'};

const command=fileURLToPath(new URL('build-room.mjs',import.meta.url));
async function workspace(t) {
  const tmp=await mkdtemp(join(tmpdir(),'sp-author-'));
  t.after(()=>rm(tmp,{recursive:true,force:true}));
  return async (draft,name,ok=true)=>{
    const file=join(tmp,'draft.json'),root=join(tmp,name);
    await writeFile(file,JSON.stringify(draft,null,2));
    const {status,stderr}=spawnSync(process.execPath,[command,file,root],{encoding:'utf8'});
    assert.equal(status,ok?0:1,stderr);
    return {root,stderr};
  };
}

test('只改送还条件，原房间读入新摘要，同一路线须补做互动',async t=>{
  const build=await workspace(t);
  t.mock.method(globalThis,'fetch',async file=>new Response(await readFile(file)));
  for(const flag of ['tied','heard']) {
    const draft=structuredClone(example);
    draft.送还.同意所需=flag;
    const {root}=await build(draft,flag);
    const url=file=>pathToFileURL(join(root,file));
    const {roomEntry,loadRegisteredEntry}=await import(url('runtime-entries.mjs'));
    const {adaptRuntimeView}=await import(url('v04-route.mjs'));
    const {buildV03Command}=await import(url('v03-adapter.mjs'));
    const open=async()=>(await loadRegisteredEntry(roomEntry)).session.engine;
    const engine=await open(),cold=await open();
    const {row,bytes}=compileSource(draft);
    assert.deepEqual(await readFile(url(row.binding.path)),bytes);
    const manifest=JSON.parse(await readFile(url('room-manifest.json')));
    assert.deepEqual(manifest.cases.at(-1).binding,row.binding);
    t.mock.method(crypto,'getRandomValues',a=>a.fill(4),{times:1});
    let state=engine.createV03Run();
    function step(id,blocked=false) {
      const raw=engine.v03View(state);
      const action=adaptRuntimeView(raw).actions.find(a=>a.id===id);
      const cmd=id==='launch'?{type:'run',revision:raw.revision,actionId:id,args:{}}:buildV03Command(raw,action);
      const before=JSON.stringify(state);
      const r=engine.v03Dispatch(state,cmd);
      if(blocked) {
        assert(!r.ok && !action.enabled,id);
        assert.equal(JSON.stringify(r.state),before);
        return;
      }
      assert(r.ok,id);
      state=cold.loadV03Save(JSON.stringify(r.state));
      assert.deepEqual(state,r.state);
    }
    step('launch');
    assert.equal(state.field.caseId,draft.编号);
    step('inquire:guard:ring',true);
    step('survey:bell:tie');
    step('move:gate_to_tower');
    step('focus:watch');
    step('negotiate:watch');
    assert.deepEqual(state.field.flags,['tied']);
    if(flag==='heard') {
      step('offer:watch:handover',true);
      step('move:tower_to_gate');
      step('inquire:guard:ring');
      step('move:gate_to_tower');
      assert.deepEqual(state.field.flags,['tied','heard']);
    }
    step('offer:watch:handover');
    step('return:watch');
    assert.equal(state.reports[0].returnAuthorization.kind,'voluntary');
  }
});

test('错误前提定位到节点和行，失败不创建目录或污染旧包',async t=>{
  const build=await workspace(t);
  const {root}=await build(example,'good');
  const read=()=>Promise.all(['cases/bell-drill.json','room-manifest.json','run-config.json'].map(file=>readFile(join(root,file))));
  const before=await read();
  const bad=structuredClone(example);
  bad.调查[1].前提='unknown';
  const line=JSON.stringify(bad,null,2).split('\n').findIndex(s=>s.includes('"unknown"'))+1;
  const result=await build(bad,'new',false);
  assert(result.stderr.includes('draft.json:'+line+':'));
  assert.match(result.stderr,/节点「ring」.*调查\[1\]\.前提.*已声明/);
  await assert.rejects(stat(result.root),{code:'ENOENT'});
  await build(bad,'good',false);
  await build(example,'good',false);
  assert.deepEqual(await read(),before);
  bad.调查[1].前提='heard';
  assert.throws(()=>compileSource(bad),/循环依赖/);
  // A second independent writer makes this precondition attainable.
  bad.调查.push({...example.调查[0],编号:'other',写入:'heard'});
  assert.doesNotThrow(()=>compileSource(bad));
});

test('拒绝重复字段和语法错误；能定位的交易绑定给出双方位置，其余不猜行号',()=>{
  assert.throws(()=>readManuscript('稿','{"a":0,\n"a":1}'),/稿:2:1.*重复字段/);
  assert.throws(()=>readManuscript('稿','{'),/JSON 语法错误/);
  const bad=structuredClone(exchange);
  bad.actions.find(a=>a.id==='settle-one').amount++;
  const {draft,describe}=readManuscript('稿',JSON.stringify(bad,null,2));
  assert.throws(()=>compileSource(draft),error=>{
    assert.match(describe(error),/^稿:\d+:\d+.*settle-one.*actions\[\d+\].*fieldOffers.*稿:\d+:\d+/);
    return true;
  });
  const terms=structuredClone(exchange);
  terms.fieldOffers.witnessedExchange.witnessId='hero';
  const section=readManuscript('稿',JSON.stringify(terms,null,2));
  assert.throws(()=>compileSource(section.draft),error=>{
    assert.match(section.describe(error),/^稿:\d+:\d+ · fieldOffers · 段落校验失败/);
    return true;
  });
  assert.match(describe(new Error('未指明位置')),/^稿 · .*未定位/);
});
