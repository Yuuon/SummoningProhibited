import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,readFile,realpath,rm,stat,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {compileSource} from './compile-source.mjs';
import draft from './market-deed.source.json' with {type:'json'};

const cli=fileURLToPath(new URL('build-room.mjs',import.meta.url));

test('现场及回放要明示类型，不从编号、对白、立绘或旧 sprite 推测',()=>{
  for(const playback of [false,true]) {
    const path=playback?'investigation.investigationBackdrops.ask-weigher.hotspots[1]':'scene.hotspots.broker[1]';
    for(const patch of [{},{dialogue:true},{portraitKind:'clerk'},{sprite:'clerk'},{dialogue:true,portraitKind:'clerk'},
      {kind:null},{kind:42},{kind:''},{kind:' clerk '},{kind:'clerkk'},{kind:'constructor'}]) {
      const sample=structuredClone(draft);
      const point=playback?sample.investigation.investigationBackdrops['ask-weigher'].hotspots[1]:
        sample.scene.hotspots.broker[1];
      delete point.kind;
      Object.assign(point,patch);
      assert.throws(()=>compileSource(sample),error=>{
        assert.equal(error.sourcePath,'kind' in patch?path+'.kind':path);
        assert.ok(error.message.includes(path+'.kind'));
        assert.ok(error.message.includes('热点「'+point.id+'」'));
        assert.ok(error.message.includes(playback?'场景「market」':'场景「broker」'));
        return error instanceof TypeError;
      });
    }
  }
});

test('新稿 CLI 先校验再落盘，错误定位到所在对象或字段，原目录仍能进入房间',async t=>{
  const dir=await mkdtemp(join(await realpath(tmpdir()),'sp-kind-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const input=join(dir,'核对稿.json'),root=join(dir,'room'),other=join(dir,'other');
  const source=structuredClone(draft);
  source.scene.hotspots.broker.find(p=>p.id==='register').kind='notice';
  const text=JSON.stringify(source,null,2).replaceAll('\n','\r\n');
  async function run(body,out) {
    await writeFile(input,body);
    return spawnSync(process.execPath,[cli,input,out],{encoding:'utf8'});
  }
  const good=await run(text,root);
  assert.equal(good.status,0,good.stderr);
  const file='cases/'+source.编号+'.json';
  const snapshot=()=>Promise.all([file,'room-manifest.json','run-config.json'].map(f=>readFile(join(root,f))));
  const before=await snapshot();
  assert.deepEqual(before[0],compileSource(source).bytes);

  // Use an earlier identical invalid value in free text. Only the field offset is correct.
  const bad=structuredClone(source);
  bad.scene.title='not-a-kind';
  bad.investigation.investigationBackdrops['ask-weigher'].hotspots[1].kind='not-a-kind';
  const broken=JSON.stringify(bad,null,2).replaceAll('\n','\r\n');
  const lines=broken.split('\r\n');
  const i=lines.findIndex(line=>line.includes('"kind": "not-a-kind"'));
  const invalid=await run(broken,other);
  assert.equal(invalid.status,1);
  assert.ok(invalid.stderr.startsWith(input+':'+(i+1)+':'+(lines[i].indexOf('"not-a-kind"')+1)+' · '),invalid.stderr);
  assert.match(invalid.stderr,/回放「ask-weigher」.*热点「weigher」.*\.kind.*无效类型/);
  await assert.rejects(stat(other),{code:'ENOENT'});

  delete source.scene.hotspots.broker[1].kind;
  const missing=JSON.stringify(source,null,2);
  const list=missing.split('\n');
  const j=list.findIndex(line=>line.includes('"id": "clerk"'));
  const rejected=await run(missing,root);
  assert.equal(rejected.status,1);
  assert.ok(rejected.stderr.startsWith(input+':'+j+':'+(list[j-1].indexOf('{')+1)+' · '),rejected.stderr);
  assert.match(rejected.stderr,/场景「broker」.*热点「clerk」.*scene\.hotspots\.broker\[1\]\.kind.*缺少/);
  assert.deepEqual(await snapshot(),before);

  // Only the file transport and draw seed are supplied by the test.
  const url=f=>pathToFileURL(join(root,f));
  t.mock.method(globalThis,'fetch',async path=>{
    assert.equal(path.href,url(file).href);
    return new Response(await readFile(path));
  });
  t.mock.method(crypto,'getRandomValues',a=>a.fill(12));
  const {loadRegisteredEntry,roomEntry}=await import(url('runtime-entries.mjs'));
  const {session:{engine}}=await loadRegisteredEntry(roomEntry);
  let s=engine.createV03Run();
  for(const id of ['launch','market-broker']) {
    const action=id==='launch'?{type:'run',args:{}}:engine.v03View(s).actions.find(a=>a.id===id);
    const result=engine.v03Dispatch(s,{revision:s.revision,type:action.type,actionId:id,args:action.args});
    assert.ok(result.ok);
    s=engine.loadV03Save(JSON.stringify(result.state));
  }
  const {adaptRuntimeView}=await import(url('v04-route.mjs'));
  const points=adaptRuntimeView(engine.v03View(s)).authoredHotspots;
  for(const [id,kind] of [['clerk','clerk'],['register','notice'],['ledger','ledger']]) {
    assert.equal(points.find(p=>p.id===id)?.kind,kind);
  }
});
