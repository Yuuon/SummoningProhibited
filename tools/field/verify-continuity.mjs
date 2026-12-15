import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-continuity.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const args=process.argv.slice(2);
const cases=(await references(args)).filter(c=>['unified-22','unified-23'].includes(c.binding.readerVersion));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const {createV03Engine}=await import(pathToFileURL(join(args[1],'dist/v03-engine.mjs')));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'despair.r11':['AI11:AO11',107,'cd76e7d96789738cd4ab3436e64685355d4bda3f0acb7283a76908ce23045605','trial'],
  'reform.r10':['AQ10:AW10',123,'4da82e7650f432aba39b9812da01b4943911d65e5346ebd5d35a731a93372172','independentEvidence'],
  'reform.r12':['AQ12:AW12',125,'b14612efb20426308cf01ce8638a3746770c0995afa750cc9a6b207c8fdc48b8','shared-custody'],
  'fall.r05':['CM5:CS5',212,'2ed3f98e66bbac59a32a4da4c0d0280364e3e7f23694be21b470359f87a1a89c','subject-agreement'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,refusals:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,producer,routes:source} of cases) {
  const [cells,line,hash,mode]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{continuityCheck:c,witnessedCustody:k,undertaking,refusals:[refusal],identityProof}=w;
  const rule=c??k,key=c?'continuityCheck':'witnessedCustody',m=map[key];
  const final=c?.verification??k.completion,{resultFact}=final;
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,source.alternate.join(' '),
    c?(c.trial?'trial':'independentEvidence'):final.mode],
    [cells,hash,c?'continuity':'custody',paths.readerVersion,expected[rowId].alternate,mode]);
  assert.deepEqual(bind(pack,map),binding);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const {target:subject,at}=refusal,open='negotiate:'+subject,send='return:'+subject;
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  const [offer]=w.negotiation.offers,agree=originals.get(['offer',subject,offer.id].join(':'));
  const agreement=negotiation.agreements[offer.id],denied=originals.get(['raise',subject,refusal.id].join(':'));
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes,pack.start,pack.settlement,pack.timeLimit],
    [candidate.title,candidate.intro,candidate.nodes,candidate.start,candidate.settlement,candidate.timeLimit]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',offer:offer.id,timeWeight:pointsPerUnit}});
  assert.deepEqual([originals.get('verify:'+subject).identify,opening.id,opening.negotiation,opening.afterIdentity,
    originals.get(send).negotiation,originals.get(send).afterIdentity],[true,negotiation.opening.id,'open',true,'return',true]);
  assert.deepEqual(negotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.equal(pointer(m.agreement),agreement);
  assert.deepEqual([agreement,agreement.tier,pack.story.receipts[offer.id]],
    [pointer(map.agreements[offer.id]),'optimal',agreement.receipt]);
  assert.deepEqual([agree.negotiation,agree.afterIdentity,agree.id,agree.requires,agree.visibleWhen.excludes,offer[key]],
    ['agree',true,rule.offer,[resultFact],[refusal.claim],rule.id]);
  assert.deepEqual([offer.requires,offer.excludes],[agree.requires,agree.visibleWhen.excludes]);
  assert.equal(pointer(m.refusal),denied);
  assert.deepEqual([denied.at,denied.target,denied.grant,denied.requires??[],denied.visibleWhen.excludes,denied.afterIdentity,
    denied.visibleWhen.completedAction],[at,subject,refusal.claim,refusal.requires,refusal.excludes,true,opening.id]);
  assert.deepEqual([refusal.id,refusal.requiresOpened,refusal.afterIdentity,refusal.excludes],
    [rule.refusal,true,true,[resultFact,refusal.claim]]);
  const stages=c?[c.prerequisite,c.trial??c.independentEvidence,c.isolation,final]:[...k.readings,k.witness,k.seal,final];
  const pointers=c?[m.prerequisite,m[mode],m.isolation,m.verification]:[...m.readings,m.witness,m.seal,m.completion];
  for(const [i,step] of stages.entries()) {
    const {actionId,at,target,cost,resultFact,sourceAction,requires,excludes}=step;
    const a=originals.get(actionId),p=map.actions[actionId],sign=!!undertaking&&step===final;
    assert.equal(pointer(pointers[i]),a);
    assert.equal(pointer(c?p.worldRule:p.custodyRule,pack),step);
    assert.deepEqual([a.id,a.at,a.target,a.grant,a.cost,a.requires??[],a.visibleWhen.excludes,
      a.afterIdentity,a.visibleWhen.completedAction,a.category],
      [sourceAction,at,target,resultFact,cost,requires,excludes,sign?true:undefined,sign?opening.id:undefined,sign?'talk':'inspect']);
    assert.deepEqual([pointer(p.sourceAction),pointer(p.at),pointer(p.target),pointer(p.source),pointer(p.result),
      pointer(p.cost),pointer(p.hotspot).id,pointer(p.excludes)],[sourceAction,at,target,target,resultFact,cost,target,excludes]);
    assert.deepEqual(p.inputs.map(link=>pointer(link.requires)),requires);
    for(const input of p.inputs) {
      const origin=originals.get(input.actionId);
      assert.deepEqual([pointer(input.grant),pointer(input.requires),pointer(input.source)],[origin.grant,origin.grant,origin.target]);
    }
    if(k) assert.equal(pointer(p.resultBeat)[1],candidate.evidence.find(e=>e.id===resultFact).text);
  }
  if(k) {
    assert.equal(m.roleSource,map.actions[k.witness.actionId].resultBeat);
    assert.equal(m.objectSource,m.seal+'/label');
    if(undertaking) {
      const p=map.actions[final.actionId];
      assert.equal(pointer(p.worldRule,pack),undertaking);
      assert.deepEqual([m.signatureWitness,pointer(p.identity),pointer(p.opening),pointer(p.signer),pointer(p.receipt)],
        [m.completion+'/label',true,opening.id,subject,resultFact]);
      assert.deepEqual(undertaking.sources,p.sources.map(link=>({fact:pointer(link.source),actionId:link.actionId})));
    } else assert.deepEqual([m.groupSource,m.editionSource],k.readings.map(r=>map.actions[r.actionId].resultBeat));
  }
  for(const [id,a] of originals) {
    const entry=map.actions[id],point=pointer(entry?map.layouts[a.target]:map.edges[id].hotspot);
    assert(candidate.hotspots[a.at??a.from].includes(point)&&point.actions.includes(a.id));
    assert.equal(pack.story.choices[id].label,a.label);
    if(entry?.beats) assert.deepEqual(pointer(entry.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(entry.beats));
    if(entry) {
      const entity=w.entities.find(e=>e.id===a.target);
      assert.deepEqual([entity.at,entity.id,entity.u,entity.v,entity.kind,entity.visualKind],
        [a.at,point.id,point.u,point.v,point.dialogue?'person':'object',point.kind]);
    } else assert.deepEqual(w.links.find(l=>l.id===a.id),
      {id:point.id,from:a.from,to:a.to,cost:a.cost,u:point.u,v:point.v});
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1,undefined,undefined]);
  }
  for(const name of ['primary','alternate']) {
    const index=step=>paths[name].indexOf(step.actionId),first=name==='primary';
    assert(stages.every(step=>index(step)>=0));
    assert.equal(index(c?.isolation??k.seal)<paths[name].indexOf(open),first);
    if(c?.independentEvidence) assert.equal(index(c.isolation)<index(c.independentEvidence),first);
    if(k) assert.equal(index(k.readings[0])<index(undertaking?k.seal:k.readings[1]),first);
    assert.equal(paths[name].indexOf(open)<index(final),!!undertaking||!first);
  }
}

// The two verb tables use different numeric offsets. Compare the full list
// and the resulting hotspot menus, including already recorded choices.
function presentation(v,reviews) {
  const strip=({fieldChoice:{order,...fieldChoice},...action})=>({...action,fieldChoice});
  const records=reviews.records.map(r=>({...r,action:strip(r.action)}));
  const menus=[];
  if(v.phase==='explore') {
    const {actions,authoredHotspots}=adaptRuntimeView(v);
    for(const h of authoredHotspots) menus.push(fieldOptions(h,actions.filter(a=>h.actions.includes(a.id)),reviews.records)
      .map(o=>[o.id,o.status,o.label,o.record?.revision]));
  }
  return [{...v,actions:v.actions.map(strip)},{...reviews,records},menus];
}
const enabled=(v,lookup)=>v.actions.filter(a=>a.enabled&&!['focus','closeInquiry'].includes(a.id.split(':')[0]))
  .map(a=>[lookup(a.id),a.entry,a.cost,a.fieldChoice.category]).sort();

async function walk(c,{round,checks},name,path,roomStep) {
  const {pack,binding,originals,candidate,seed,rowId}=c;
  const {target:subject,claim}=pack.world.refusals[0],send='return:'+subject;
  const loaded=round.packs.get(pack.id);
  assert.deepEqual(loaded,pack);
  const create=()=>createSystemExploration(loaded,{fixedBinding:binding});
  let engine=create(),s=engine.createV03Run(seed);
  let source=createV03Engine(candidate),original=source.createV03Run(seed);
  let ref=await cold(c,await c.consumer().createRun(binding,seed));
  checks.initial(s);
  function compare() {
    const v=engine.v03View(s),old=source.v03View(original);
    assert.deepEqual(s,JSON.parse(ref.raw).state);
    assert.deepEqual(presentation(v,engine.reviewField(s)),presentation(ref.view(),ref.reviewField()));
    assert.deepEqual([s.phase,s.revision,s.position,s.elapsed,s.evidence,s.verified===subject,
      s.history.some(h=>h.id==='negotiate:'+subject)],
      [original.phase,original.revision,original.position,original.elapsed,original.evidence,original.confirmed,
        original.confrontation.opened]);
    assert.deepEqual(v.evidence.map(e=>[e.id,e.kind]),old.evidence.map(e=>[e.id,e.kind]));
    assert.deepEqual(enabled(v,id=>originals.get(id).id),enabled(old,id=>id));
    const receipt=s.consentReceipt;
    assert.deepEqual(original.confrontation.receipt,receipt&&{...pack.story.receipts[receipt.offerId],recipientId:subject,
      consent:true,offerId:receipt.offerId,revision:receipt.revision,elapsed:receipt.elapsed});
    if(!receipt) assert(!v.actions.some(a=>a.id===send));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[send]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
  }
  compare();
  for(const id of path) {
    const v=engine.v03View(s),origin=originals.get(id),a=v.actions.find(a=>a.id===id);
    const cmd=command(v,id,buildV03Command);
    assert.deepEqual(cmd,command(ref.view(),id,c.buildV03Command));
    assert.deepEqual([s.position,a.cost,a.entry],[origin.at??origin.from,origin.cost,origin.entry]);
    const result=source.v03Dispatch(original,command(source.v03View(original),origin.id,c.buildV03Command));
    const out=engine.v03Dispatch(s,cmd),old=ref.submit(cmd);
    assert(result.ok&&out.ok&&old.ok,id);
    assert.deepEqual(out.scene,old.scene);
    assert.deepEqual(out.scene?.beats,result.scene?.beats);
    source=createV03Engine(candidate);
    original=source.loadV03Save(JSON.stringify(result.state));
    assert.deepEqual(original,result.state);
    ref=await cold(c,old.session);
    engine=create();
    const next=engine.loadV03Save(JSON.stringify(out.state));
    assert.deepEqual(next,out.state);
    assert.deepEqual(engine.review(next,next.revision),ref.review(next.revision));
    const last=next.history.at(-1);
    assert.deepEqual([last.id,last.args,next.elapsed,next.revision],[id,cmd.args,s.elapsed+origin.cost,s.revision+1]);
    if(origin.grant) assert.deepEqual(last.event.facts,[origin.grant]);
    checks.step(next,last,s);
    if(roomStep) await roomStep(id,next);
    s=next;
    compare();
    totals.steps++;
    totals.cold++;
  }
  if(name==='refusal') {
    assert.equal(s.history.at(-1).event.type,'refused');
    assert(s.evidence.includes(claim)&&!s.consentReceipt&&!s.report&&engine.v03View(s).blockedResolution);
    assert(pack.world.negotiation.offers.every(o=>o.excludes.includes(claim)));
    totals.refusals++;
    return;
  }
  const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
  assert.deepEqual([s.phase,endingId,breakdown.baseTier],['complete',s.consentReceipt.offerId,'optimal']);
  assert.deepEqual(outcome,candidate.fieldNegotiation.agreements[endingId].outcome);
  assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
    returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
  assert.equal(proof(JSON.parse(ref.raw).state),expected[rowId][name+'Hash']);
  console.log(rowId,name,s.revision,s.elapsed,s.report.score);
}

// Obtain the draw through normal room actions. Its seed is independent of
// the reference seed. Compare every other field after each cold registration.
for(const sample of await rounds({rows,data,routes})) {
  const {round,name,checks}=sample;
  let engine=round.engine,state=engine.createV03Run();
  async function submit(cmd) {
    const out=engine.v03Dispatch(state,cmd);
    assert(out.ok,cmd.actionId);
    engine=(await registerForAdmission(round.rows,round.data)).engine;
    state=engine.loadV03Save(JSON.stringify(out.state));
    assert.deepEqual(state,out.state);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),round.rows.map(r=>r.id).sort());
  for(let i=0;i<round.rows.length;i++) {
    if(i) await run('advance');
    const f=state.field,c=cases.find(c=>c.pack.id===f.caseId),path=routes.get(f.caseId)[name];
    checks.initial(f);
    await walk(c,sample,name,path,async(id,next)=>{
      const before=state;
      await submit(command(engine.v03View(state),id,buildV03Command));
      assert.deepEqual(state.bag,before.bag);
      assert.deepEqual(state.field,{...next,seed:f.seed});
    });
    assert.equal(proof(state.field),expected[c.rowId][name+'Hash']);
    assert.equal(state.phase,i?'settlement':'between');
    const {elapsed,report:{score,endingLabel,outcome,handoverSteps}}=state.field;
    assert.deepEqual(state.reports[i],{breakdown:{total:score,solution:endingLabel,elapsed},outcome,handoverSteps});
    if(name==='alternate') {
      const {continuityCheck,witnessedCustody,refusals:[r]}=c.pack.world;
      const last=continuityCheck?.verification??witnessedCustody.completion;
      await walk(c,sample,'refusal',[...path.slice(0,path.indexOf(last.actionId)),['raise',r.target,r.id].join(':')]);
    }
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/round.config.scorePerCurrency),0));
}
console.log(totals);
