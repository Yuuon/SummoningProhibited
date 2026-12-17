import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {validateCatalogPack} from '../../dist/v04-shared-runtime-sessions.mjs';
import {digest} from './producer.mjs';
import {bind,build} from './build.mjs';
import {compileSource} from './compile-source.mjs';
import draft from './cold-store.source.json' with {type:'json'};

// Only the two-stage harness knows about the fixed companion.
export async function sourceRoom(source=draft) {
  const {row,bytes}=compileSource(source);
  const read=name=>readFile(new URL('fixtures/'+name,import.meta.url));
  const original=await read('r10.json');
  const map=JSON.parse(await read('r10.map.json'));
  const binding=bind(JSON.parse(original),map);
  const partner={id:binding.caseId,localPreview:true,roundOnly:true,binding,
    round:{scriptId:map.row,category:'standard',weight:1}};
  const data=new Map([['/'+row.binding.path,bytes],['/'+binding.path,original]]);
  const room=await build({rows:[row,partner],data});
  for(const pack of room.packs.values()) validateCatalogPack(pack);
  return room;
}

const send='return:carver',offer='offer:carver:handover';
async function launch(t,source=draft) {
  const {engine}=await sourceRoom(source),cold=(await sourceRoom(source)).engine;
  function step(s,id,blocked) {
    const view=engine.v03View(s);
    const a=['launch','advance'].includes(id)?{type:'run',id,enabled:true}:view.actions.find(a=>a.id===id);
    assert.equal(a?.enabled,!blocked,id);
    const before=JSON.stringify(s);
    const r=engine.v03Dispatch(s,buildV03Command(view,a));
    if(blocked) {
      assert(!r.ok && r.reason.code===blocked,id);
      assert.equal(JSON.stringify(r.state),before);
      return s;
    }
    assert(r.ok,id);
    const saved=cold.loadV03Save(JSON.stringify(r.state));
    assert.deepEqual(saved,r.state,id);
    if(r.scene) assert.deepEqual(cold.review(saved,saved.revision),r.scene);
    return saved;
  }
  // Fix only the first room draw. Use the actual stage seed and dice.
  t.mock.method(crypto,'getRandomValues',a=>a.fill(7),{times:1});
  const start=step(engine.createV03Run(),'launch');
  assert.equal(start.field.caseId,source.编号);
  function finish(s,kind) {
    assert(s.phase==='field' && !s.reports.length && !s.field.report);
    const end=step(s,send);
    assert.equal(end.phase,'between');
    assert.deepEqual(end.reports[0].returnAuthorization,
      {target:'carver',kind,consent:kind==='voluntary',basisRevision:s.field.revision});
    assert.notEqual(step(end,'advance').field.caseId,source.编号);
    return end;
  }
  return {step,start,finish,cold};
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  test('独立原稿、规范 JSON 与绑定',async()=>{
    const {row,bytes,pack,sourceMap}=compileSource(draft);
    assert.deepEqual(JSON.parse(bytes),pack);
    assert.equal(sourceMap.source.sha256,digest(draft));
    assert.equal(row.binding.packVersion,draft.稿版);
    assert.deepEqual(bind(JSON.parse(bytes),sourceMap),row.binding);
    assert.deepEqual((await sourceRoom()).packs.get(row.id),pack);
    const note=compileSource({...draft,缘由:draft.缘由+'（核对稿）'});
    assert.deepEqual(note.bytes,bytes);
    assert.notEqual(note.row.binding.bundleSha256,row.binding.bundleSha256);
    assert.throws(()=>compileSource({...draft,world:{}}),TypeError);
    assert.throws(()=>compileSource({...draft,被召唤者:'missing'}),TypeError);
    assert.throws(()=>compileSource({...draft,送还:{...draft.送还,同意所需:'missing'}}),TypeError);
  });

  test('直达、零线索交手、胜利后单独送还',async t=>{
    const {step,start,finish}=await launch(t);
    let s=step(start,'move:yard_to_vault');
    step(s,send,'returnBlocked');
    s=step(s,'engage:carver');
    while(s.field.control.active) s=step(s,'roll:carver');
    assert.equal(s.field.history.at(-1).event.outcome,'victory');
    assert.deepEqual(s.field.evidence,[]);
    assert(!s.field.verified && !s.field.consentReceipt && !s.field.flags);
    finish(s,'controlled');
  });

  test('只换同意旗标，原行动不足，补问后同意并手动送还',async t=>{
    const changed=structuredClone(draft);
    changed.送还.同意所需='watch-ready';
    const condition=source=>compileSource(source).pack.world.negotiation.publicOffers[0].condition;
    assert.deepEqual(condition(draft),{flags:['ice-flowing']});
    assert.deepEqual(condition(changed),{flags:['watch-ready']});
    let original;
    for(const source of [draft,changed]) {
      const {step,start,finish,cold}=await launch(t,source);
      const direct=step(start,'move:yard_to_vault');
      step(step(step(direct,'focus:carver'),'negotiate:carver'),offer,'publicOfferBlocked');
      let s=step(step(start,'move:yard_to_cellar'),'survey:chute:unclog');
      assert.equal(cold.review(s,s.revision).beats[0].text,draft.调查[0].反馈);
      for(const id of ['move:cellar_to_vault','focus:carver','negotiate:carver']) s=step(s,id);
      assert.deepEqual(s.field.flags,['ice-flowing']);
      step(s,send,'returnBlocked');
      if(source===changed) {
        assert.notEqual(s.version,original.version);
        assert.equal(cold.loadV03Save(JSON.stringify(original)),null);
        step(s,offer,'publicOfferBlocked');
        for(const id of ['move:vault_to_cellar','inquire:keeper:relief','move:cellar_to_vault']) s=step(s,id);
        assert.deepEqual(s.field.flags,['ice-flowing','watch-ready']);
      }
      s=step(s,offer);
      assert.equal(cold.review(s,s.revision).beats[0].text,source.送还.答复);
      assert(s.field.consentReceipt?.consent && !s.field.control.receipts.length);
      const end=finish(s,'voluntary');
      assert.equal(end.reports[0].breakdown.solution,source.送还.结果);
      if(source===draft) original=end;
    }
  });
}
