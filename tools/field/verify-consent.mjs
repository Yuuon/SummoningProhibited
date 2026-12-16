import assert from 'node:assert/strict';
import {bind,registerForAdmission} from './build.mjs';
import {json} from './producer.mjs';
import {controlSample} from './control-sample.mjs';
import {consentSample,acceptPath,checkAcceptReceipt} from './consent-sample.mjs';
import {fieldConsentReaderVersion,fieldControlReaderVersion} from '../../dist/fixed-pack.mjs';
import {prepareFieldCase,fieldInventory,checkStoryCapacity} from '../../dist/run-field-case.mjs';
import {adaptV03View,buildV03Command} from '../../dist/v03-adapter.mjs';
import {validateCatalogPack} from '../../dist/v04-shared-runtime-sessions.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const [source]=process.argv.slice(2);
assert(source,'Usage: node tools/field/verify-consent.mjs CANDIDATE_DATA');
const old=await controlSample(source),room=await consentSample(source),mirror=await consentSample(source,{swap:true});
const automatic=await consentSample(source,{openingOnIdentity:true});
const cold=await registerForAdmission(room.rows,room.data);
assert.equal(cold.config.version,room.config.version);
assert.notEqual(old.config.version,room.config.version);
const field=(sample,id)=>prepareFieldCase(sample.packs.get(id),sample.rows.find(r=>r.id===id).binding);
const action=(e,s,id)=>e.v03View(s).actions.find(a=>a.id===id);
const cmd=(s,a)=>({revision:s.revision,type:a.type,args:a.args,actionId:a.id});
function step(e,reader,s,id) {
  const view=e.v03View(s),a=view.actions.find(a=>a.id===id);
  assert(a?.enabled,id);
  const c=buildV03Command(view,a),r=e.v03Dispatch(s,c);
  assert(r.ok,id);
  assert.equal(e.v03Dispatch(r.state,c).ok,false);
  const restored=reader.loadV03Save(JSON.stringify(r.state));
  assert.deepEqual(restored,r.state,id);
  assert.deepEqual(reader.v03View(restored),r.view,id);
  return restored;
}
function blocked(e,s,id) {
  const [,targetId,offerId]=id.split(':');
  const a=action(e,s,id);
  assert(!a?.enabled,id);
  const r=e.v03Dispatch(s,a?cmd(s,a):{actionId:id,type:'interact',revision:s.revision,
    args:{targetId,...(offerId?{offerId}:{})}});
  assert(!r.ok&&r.state===s,id);
}
function options(e,s,id) {
  const view=adaptV03View(e.v03View(s)),point=view.authoredHotspots.find(p=>p.id===id);
  return fieldOptions(point,view.actions.filter(a=>point.actions.includes(a.id)),e.reviewField(s).records,null);
}
const [first,second]=room.rows;
async function variant(change,shared=false) {
  const rows=structuredClone(room.rows),data=new Map(room.data),[row]=rows;
  if(shared) for(const r of rows) r.round.inventoryMode='shared-field';
  const p=structuredClone(room.packs.get(row.id));
  change(p,p.world.negotiation.publicOffers);
  row.binding=bind(p,{parent:row.binding.bundleSha256});
  data.set('/'+row.binding.path,Buffer.from(json(p)));
  return registerForAdmission(rows,data);
}
for(const edit of [
  (p,o)=>o.length=0,(p,o)=>o[0].id=p.world.negotiation.offers[0].id,
  (p,o)=>o[0].condition.flags=['unknown'],(p,o)=>o[0].condition.items=['unknown'],
  (p,o)=>o[0].consent='truth',(p,o)=>o[0].present=['unknown'],
  (p,o)=>o[1].requiredActions[0].at=p.start,p=>p.world.localHandoff={},
  p=>p.world.identitySources=0,p=>delete p.world.identityProof,p=>delete p.world.fieldControl,
]) await assert.rejects(variant(edit),TypeError);
const wrong=structuredClone(room.rows);
wrong[0].binding.readerVersion=fieldControlReaderVersion;
await assert.rejects(registerForAdmission(wrong,room.data),{code:'pack-reader-mismatch'});

for(const {id,binding} of room.rows) {
  const p=room.packs.get(id),base=old.packs.get(id);
  validateCatalogPack(p);
  const {real,other,move,back,voluntary,survey,evidence,verifyFirst}=room.routes.get(id);
  assert.equal(binding.readerVersion,fieldConsentReaderVersion);
  assert.throws(()=>prepareFieldCase(structuredClone(p),binding));
  assert.deepEqual(p.story,base.story);
  assert.deepEqual(p.evaluation,base.evaluation);
  const {publicOffers,...original}=p.world.negotiation;
  assert.deepEqual(original,base.world.negotiation);
  const e=field(room,id),reader=field(cold,id),flip=field(mirror,id),legacy=field(old,id);
  const take=(s,id)=>step(e,reader,s,id);
  const start=e.createV03Run(),send='return:'+real,offer='offer:'+real+':onsite',document='offer:'+real+':documented';
  const talk='negotiate:'+real,focus='focus:'+real;
  const prior=[move,focus].reduce((s,a)=>step(legacy,legacy,s,a),legacy.createV03Run());
  blocked(legacy,prior,talk);
  blocked(e,take(start,move),talk);
  const manual=verifyFirst.reduce(take,start);
  assert.equal(manual.verified,real);
  assert(action(e,manual,talk)?.enabled);
  blocked(e,manual,offer);
  assert(action(e,take(manual,talk),offer)?.enabled);
  const auto=field(automatic,id),advance=(s,id)=>step(auto,auto,s,id);
  const opened=verifyFirst.reduce(advance,auto.createV03Run());
  assert.equal(opened.verified,real);
  assert.equal(opened.history.at(-1).event.opened,true);
  assert(!opened.consentReceipt&&!opened.evidence.includes('truth'));
  blocked(auto,opened,talk);
  blocked(auto,opened,send);
  blocked(auto,opened,'offer:'+other+':onsite');
  const consent=advance(opened,offer);
  assert(consent.consentReceipt.consent&&!consent.report);
  assert.equal(advance(consent,send).report.endingId,'onsite');
  let s=start,t=flip.createV03Run();
  for(const id of [move,focus,'attempt:'+real+':pending-'+real,talk,survey]) {
    s=take(s,id);
    t=step(flip,flip,t,id);
    assert.deepEqual(e.v03View(s),flip.v03View(t));
    assert.deepEqual(options(e,s,real),options(flip,t,real));
    assert(!s.verified&&!s.evidence.length&&!s.consentReceipt);
    blocked(e,s,send);
    if(id!==survey) blocked(e,s,offer);
    if(id===talk) {
      assert(action(e,s,offer).disabledReason.code==='publicOfferBlocked');
      assert(options(e,s,real).some(o=>o.id===offer&&o.status==='locked'&&!o.redacted));
      assert(action(e,s,'closeInquiry:case').enabled);
      const closed=take(s,'closeInquiry:case');
      assert(closed.phase==='failed'&&!closed.report);
      blocked(e,closed,send);
    }
  }
  blocked(e,s,document);
  blocked(e,s,'offer:'+real+':agree');
  blocked(e,s,'ask:'+real+':fake');
  const declined=step(flip,flip,t,offer);
  assert.equal(declined.elapsed,s.elapsed+action(e,s,offer).cost);
  assert.equal(declined.history.at(-1).event.type,'refused');
  assert(!declined.consentReceipt&&!declined.evidence.length&&!declined.verified);
  blocked(flip,declined,send);
  blocked(flip,declined,'return:'+other);
  blocked(flip,declined,offer);
  const changed=take(s,'focus:'+other);
  blocked(e,changed,offer);
  blocked(e,changed,'offer:'+other+':onsite');
  const away=take(s,back);
  blocked(e,away,offer);
  const documented=evidence.reduce(take,s);
  blocked(e,documented,offer);
  assert(action(e,documented,document).enabled);
  const labels=[];
  for(const [before,id] of [[s,offer],[documented,document]]) {
    const agreed=take(before,id),receipt=agreed.consentReceipt;
    assert.equal(agreed.phase,'explore');
    assert(!agreed.verified&&!agreed.control.receipts.length&&!agreed.report);
    assert.deepEqual(agreed.evidence,before.evidence);
    assert(!agreed.evidence.some(f=>p.world.identityProof.includes(f)));
    assert(receipt.consent&&receipt.recipientId===real&&receipt.revision===agreed.revision);
    assert.equal(agreed.history.at(-1).event.type,'agreed');
    if(id===document) assert.equal(receipt.actionBasis[0].record,'truth');
    assert.deepEqual(e.v03View(agreed).actions.map(a=>a.id),[send]);
    blocked(e,agreed,'return:'+other);
    const end=take(agreed,send);
    assert.equal(end.phase,'complete');
    assert.deepEqual(end.report.returnAuthorization,{kind:'voluntary',consent:true,target:real,basisRevision:receipt.revision});
    assert(!end.report.handoverSteps);
    assert.equal(end.report.endingId,receipt.offerId);
    assert.equal(end.report.endingLabel,publicOffers.find(o=>o.id===receipt.offerId).resultLabel);
    labels.push(end.report.endingLabel);
    blocked(e,end,send);
  }
  assert.notEqual(labels[0],labels[1]);
  // The original opening, identity threshold, tool use and tasks remain
  // separate, even after a paid early contact and a pending check.
  const verified=voluntary.slice(0,voluntary.indexOf(talk)).reduce(take,away);
  assert.equal(verified.verified,real);
  assert.equal(verified.history.at(-1).event.outcome,'confirmed');
  assert(!verified.consentReceipt);
  blocked(e,verified,'ask:'+real+':fake');
  const authored=voluntary.slice(voluntary.indexOf(talk)).reduce(take,verified);
  assert.equal(authored.report.endingId,'agree');
  assert.deepEqual(authored.report.handoverSteps,p.story.endings.find(r=>r.when.offer==='agree').handoverSteps);
  const refusal=p.world.refusals[0];
  const prefix=voluntary.slice(0,voluntary.indexOf(talk)+1).filter(a=>!refusal.excludes.some(f=>a.endsWith(':'+f)));
  const denied=take(take(prefix.reduce(take,start),survey),'raise:'+real+':'+refusal.id);
  assert(!denied.consentReceipt);
  blocked(e,denied,offer);
  blocked(e,denied,send);

  let forced=take(s,'engage:'+real);
  while(forced.control.active) forced=take(forced,'roll:'+real);
  assert(!forced.consentReceipt&&!forced.evidence.length&&!forced.verified);
  blocked(e,forced,offer);
  const returned=take(forced,send);
  assert.equal(returned.report.returnAuthorization.kind,'controlled');
  assert(!returned.report.returnAuthorization.consent&&!returned.history.at(-1).event.offer);
  // Spend the real budget. The last paid approach must expire before
  // recording agreement, and an old command cannot be reused.
  let late=s;
  while(late.elapsed<p.timeLimit-1) late=take(take(late,back),move);
  assert.equal(late.elapsed,p.timeLimit-1);
  assert.equal(e.v03Dispatch(late,cmd(s,action(e,s,offer))).reason.code,'staleRevision');
  const expired=take(late,offer);
  assert(expired.phase==='failed'&&!expired.report&&!expired.consentReceipt&&!expired.evidence.length);
  blocked(e,expired,send);
  console.log(id,'public previews, refusal, two agreements, later verification, control and expiry OK');
}

for(const [sample,contact] of [[room,false],[automatic,false],[automatic,true]]) {
  const route=acceptPath(sample,contact),{caseRef,real,path,safe,offer,send}=route;
  const e=field(sample,caseRef),take=(s,id)=>step(e,e,s,id);
  const asked=path.slice(0,-3).reduce(take,e.createV03Run());
  assert(asked.evidence.includes('fake')&&!asked.evidence.includes('safe')&&!asked.consentReceipt);
  blocked(e,asked,offer);
  const ready=take(asked,safe);
  assert(options(e,ready,real).some(o=>o.id===offer&&o.status==='execute'));
  const agreed=take(ready,offer);
  checkAcceptReceipt(agreed,route);
  assert.deepEqual(e.v03View(agreed).actions.map(a=>a.id),[send]);
  const end=take(agreed,send);
  assert.equal(end.report.endingId,'accept');
  assert.deepEqual(end.report.returnAuthorization,{kind:'voluntary',consent:true,target:real,basisRevision:agreed.revision});
  console.log(caseRef,'accept',contact?'contact then automatic':route.automatic?'automatic':'manual','replay OK');
}

// A site requirement applies to both public proposals and control. The
// survey cannot substitute for the original reading at this location.
{
  const sample=await variant(p=>{p.world.returnSites[0].requires=['safe']});
  const e=field(sample,first.id),{move,real,survey}=room.routes.get(first.id);
  const take=(s,id)=>step(e,e,s,id);
  const ready=[move,'focus:'+real,'negotiate:'+real,survey].reduce(take,e.createV03Run());
  const offer='offer:'+real+':onsite',send='return:'+real;
  blocked(e,ready,offer);
  const controlled=['engage:'+real,'roll:'+real,'roll:'+real].reduce(take,ready);
  blocked(e,controlled,send);
  const read=action(e,ready,'read:point-site2-3:safe');
  assert.equal([read.id,offer,send].reduce(take,ready).phase,'complete');
}

// Separate capability probe. No identifying facts or threshold exist here.
// Removing one half of the declaration is rejected above.
{
  const sample=await variant(({world})=>{
    delete world.identityProof;
    delete world.identitySources;
    for(const f of world.facts) delete f.identifies;
  });
  const e=field(sample,first.id),{move,real,survey}=room.routes.get(first.id);
  const s=[move,'focus:'+real,'negotiate:'+real,survey].reduce((s,id)=>step(e,e,s,id),e.createV03Run());
  assert(!action(e,s,'verify:'+real));
  const end=['offer:'+real+':onsite','return:'+real].reduce((s,id)=>step(e,e,s,id),s);
  assert(!end.verified&&end.report.returnAuthorization.consent);
  assert(e.completionFlags([{flag:'optional',evidence:['truth']}],[]).some(o=>o.unknown.has('optional')));
}

// Only these admission probes use shared supplies. An item referenced solely
// by a public guard must still occupy space alongside the starter kit.
await assert.rejects(variant(p=>{
  p.world.returnSites[0].requires=['safe'];
  p.interactions.topics.push({id:'safe',requires:{items:['stone']}});
},true),/供给尚未证实|必要物品未配发/);
{
  const sample=await variant((p,offers)=>{
    offers[0].condition.items=['stone'];
    p.world.inventory.push({id:'full-kit',label:'装箱测试',origin:'bureau',visual:'full-kit',
      medium:'test',width:3,height:3,x:0,y:0,uses:null});
  },true);
  const items=fieldInventory(sample.packs,sample.config.exchangePoints);
  const engines=new Map(sample.rows.map(r=>[r.id,prepareFieldCase(sample.packs.get(r.id),r.binding,items)]));
  assert.deepEqual(engines.get(first.id).protectedCarry,['stone']);
  const policy={...sample.config.itinerary,regular:[{caseRef:second.id}],
    replacements:[{stage:2,flags:['possible'],pool:[{caseRef:first.id}]}]};
  const check=evidence=>checkStoryCapacity(policy,engines,new Map([[second.id,[{flag:'possible',evidence}]]]),
    {requireCapacityProof:true});
  assert.throws(()=>check(['refusal0','abandon']),/容量安全性尚未证实/);
  assert.throws(()=>check([]),/必要支给无法装入/);
}
console.log('Reader, no identity material, missing supply and capacity checks OK');

for(const route of ['onsite','documented','controlled']) {
  const {engine}=room;
  let s=engine.createV03Run();
  function run(actionId) {
    const result=engine.v03Dispatch(s,{actionId,type:'run',args:{},revision:s.revision});
    assert(result.ok,actionId);
    s=result.state;
    assert.deepEqual(cold.engine.loadV03Save(JSON.stringify(s)),s);
  }
  const act=id=>{s=step(engine,cold.engine,s,id)};
  try {
    crypto.getRandomValues=a=>a.fill(2);
    run('launch');
  } finally {delete crypto.getRandomValues}
  assert.equal(old.engine.loadV03Save(s),null);
  for(let i=0;i<room.rows.length;i++) {
    if(i) run('advance');
    const {move,real,survey,evidence}=room.routes.get(s.field.caseId);
    assert(!s.field.consentReceipt&&!s.field.history.length&&!s.field.flags&&!s.field.control.receipts.length);
    act(move);
    if(route==='controlled') {
      act('engage:'+real);
      while(s.field.control.active) act('roll:'+real);
    } else {
      act('focus:'+real);
      act('negotiate:'+real);
      for(const id of route==='onsite'?[survey]:evidence) act(id);
      act('offer:'+real+':'+route);
    }
    assert(!s.field.verified&&s.reports.length===i);
    act('return:'+real);
    assert.equal(s.reports[i].breakdown.solution,s.field.report.endingLabel);
    assert.equal(s.field.report.endingId,route);
    assert.deepEqual(s.reports[i].returnAuthorization,s.field.report.returnAuthorization);
    blocked(engine,s,'return:'+real);
  }
  const reports=s.reports;
  run('home');
  assert(s.lastSettlement.finished&&s.wallet===s.lastSettlement.earned);
  assert.deepEqual(s.lastSettlement.reports,reports);
  assert(!engine.v03Dispatch(s,{actionId:'home',type:'run',args:{},revision:s.revision}).ok);
  console.log('Room',route,'both fields, cold replay and single settlement OK');
}
