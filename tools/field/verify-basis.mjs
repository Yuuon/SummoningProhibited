import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-basis.mjs';
import {proof} from './browser-departure.mjs';
import {bind,registerForAdmission} from './build.mjs';
import {sha256} from './producer.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {adaptRuntimeView} from '../../dist/v04-route.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const args=process.argv.slice(2);
const cases=(await references(args)).filter(c=>Object.hasOwn(expected,c.rowId));
assert.deepEqual(cases.map(c=>c.rowId),Object.keys(expected));
const {createV03Engine}=await import(pathToFileURL(join(args[1],'dist/v03-engine.mjs')));
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const lines={
  'desire.r07':['BO7:BU7',171,'6a2e7933d9e2f36780badfebf29beb68646b380a9d9b2eb31dd55be13594aeb4','escort'],
  'cult.r07':['BW7:CC7',188,'4410197043d6561b825d5a917cf9728df6fffd70967cd35de21328b4604509c0','individual'],
  'fall.r07':['CM7:CS7',214,'026abc6171906bfd69e7ba3158136b66de2e212ad4325d49e794fe345bf7c9bb','group'],
  'trend.r07':['CU7:DA7',231,'1b6577a96cd6d0eea3f9123c935e2f997dd2a9ba3f99cdc5e9173c8fc9e2a709','transfer'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,refusals:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,producer,routes:source} of cases) {
  const [cells,line,hash,mode]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{refusals:[refusal],identityProof,fieldwork,negotiation:n}=w;
  const {relocations:[move],topics}=fieldwork,{identity:{at},offers:[offer],materialChecks:[check]=[]}=n;
  const {id:subject}=w.entities.find(e=>e.summoned),transfer=move.actors.includes(subject);
  const {departure:m}=map,open='negotiate:'+subject,send='return:'+subject;
  const {actionId}=offer.basisAction,agreeId=['offer',subject,offer.id].join(':');
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,source.alternate.join(' '),
    transfer?'transfer':m.escort?'escort':move.actors.length===1?'individual':'group'],
    [cells,hash,transfer?'relocated-offer':'field-departure',paths.readerVersion,expected[rowId].alternate,mode]);
  assert.deepEqual(bind(pack,map),binding);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  const agree=originals.get(agreeId),agreement=negotiation.agreements[offer.id];
  const denied=originals.get(['raise',refusal.target,refusal.id].join(':'));
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes.filter(p=>transfer||p.id!==move.to),pack.start,pack.settlement,pack.timeLimit],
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
  assert.deepEqual([agreement,agreement.tier,pack.story.receipts[offer.id]],
    [pointer(map.agreements[offer.id]),'optimal',agreement.receipt]);
  const departure=originals.get(actionId),follow=pointer(m.followup);
  assert.equal(pointer(m.action),departure);
  assert.equal(pointer(m.offer),agree);
  assert.equal(pointer(map.actions[actionId].worldRule,pack),move);
  assert.deepEqual([move.target,move.at,move.to,move.cost,move.resultFact,move.requires,move.excludes],
    [pointer(m.target),pointer(m.at),m.destination,pointer(m.cost),pointer(m.grant),m.requires?pointer(m.requires):[],pointer(m.excludes)]);
  assert.deepEqual([departure.target,departure.at,departure.cost,departure.grant,departure.requires??[],departure.visibleWhen.excludes,
    departure.afterIdentity,departure.visibleWhen.completedAction],
    [move.target,move.at,move.cost,move.resultFact,move.requires,move.excludes,undefined,undefined]);
  assert.deepEqual([pointer(m.hotspot).id,pointer(m.evidence).source,pointer(m.followupRequires)],
    [move.target,move.target,move.resultFact]);
  assert.deepEqual(Object.keys(m.participants).sort(),[...move.actors].sort());
  for(const actor of move.actors) {
    const person=w.entities.find(e=>e.id===actor);
    assert.deepEqual([person.kind,person.at],['person',move.at]);
    assert(pointer(m.participants[actor]).includes(person.label));
  }
  assert.deepEqual(offer.basisAction,{actionId:['relocate',move.target,move.id].join(':'),at:move.at,target:move.target,fact:move.resultFact});
  assert.deepEqual(map.actions[agreeId].departureBasis,{actionId,source:m.action,requires:m.followupRequires});
  assert.deepEqual([agree.negotiation,agree.id,agree.afterIdentity,agree.requires,agree.visibleWhen.excludes,offer.requires,offer.excludes],
    ['agree',offer.id,true,[follow.grant],[refusal.claim],[follow.grant,move.resultFact],[refusal.claim]]);
  assert.deepEqual([follow.at,follow.target,follow.visibleWhen.completedAction,follow.afterIdentity,follow.visibleWhen.excludes],
    [at,subject,opening.id,true,offer.excludes]);
  assert.deepEqual([denied.target,denied.at,denied.grant,denied.requires??[],denied.afterIdentity,denied.visibleWhen.completedAction,
    denied.visibleWhen.excludes],[refusal.target,refusal.at,refusal.claim,refusal.requires,refusal.afterIdentity,
      refusal.requiresOpened?opening.id:undefined,refusal.excludes]);
  assert.deepEqual(n.identity.visibleWith,originals.get('verify:'+subject).visibleIf??[]);
  if(transfer) {
    assert.deepEqual([pointer(m.destinationSource),pointer(m.identityCondition),pointer(m.refusal),pointer(m.handler)],
      [at,move.resultFact,denied,w.entities.find(e=>e.id===move.target).label]);
    assert.deepEqual([move.to,refusal.target,refusal.excludes],[at,move.target,[move.resultFact]]);
  } else {
    assert(!w.links.some(l=>l.from===move.to||l.to===move.to));
    assert.deepEqual(fieldwork.anchors,move.actors.length===1?[]:[{id:move.target,actors:move.actors}]);
    assert.deepEqual([move.at,refusal.target,refusal.excludes],[at,subject,[follow.grant,refusal.claim,move.resultFact]]);
  }
  if(check) {
    const compare=['compare',subject,check.resultFact].join(':'),entry=map.actions[compare];
    assert.equal(originals.get(compare),follow);
    assert.deepEqual([check.at,check.target,check.cost,check.resultFact,check.requiresOpened,check.materials,check.requires,check.excludes],
      [follow.at,follow.target,follow.cost,pointer(entry.result),pointer(entry.opening)===opening.id,
        entry.materials.map(p=>pointer(p)),entry.dependencies.map(p=>pointer(p)),follow.visibleWhen.excludes]);
    assert.deepEqual([...new Set([...check.materials,...check.requires])].sort(),
      [...follow.requires,...(transfer?identityProof:[])].sort());
    assert.equal(new Set(check.materials.map(id=>pointer(map.evidence[id]).source)).size,check.materials.length);
  } else {
    const e=m.escort,actor=pointer(e.actor).id;
    assert.deepEqual([pointer(e.meeting),pointer(e.offer),pointer(e.requires),pointer(e.result),offer.present],
      [follow,agree,pointer(e.guarantee).grant,pointer(e.invite).grant,[actor]]);
    assert.deepEqual(topics.find(t=>t.records.includes(follow.grant)).present,offer.present);
  }
  for(const [id,a] of originals) {
    const entry=map.actions[id],point=pointer(entry?map.layouts[a.target]:map.edges[id].hotspot);
    assert(candidate.hotspots[a.at??a.from].includes(point)&&point.actions.includes(a.id));
    assert.equal(pack.story.choices[id].label,a.label);
    if(entry?.beats) assert.deepEqual(pointer(entry.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(entry.beats));
    if(entry) {
      const entity=w.entities.find(e=>e.id===a.target);
      assert.deepEqual([entity.at,entity.id,entity.label,entity.u,entity.v,entity.visualKind],
        [transfer&&a.target===subject?move.at:a.at,point.id,point.label,point.u,point.v,point.kind]);
    } else {
      assert.deepEqual(w.links.find(l=>l.id===a.id),{id:point.id,from:a.from,to:a.to,cost:a.cost,u:point.u,v:point.v});
      if(m.escort) {
        const e=map.edges[id].escort;
        assert.deepEqual(pointer(e.worldRule,pack),{id:a.id,moves:[{actor:pointer(e.actor).id,escort:true,
          from:pointer(e.from),to:pointer(e.to),requires:[pointer(e.invite).grant]}]});
      }
    }
  }
  for(const t of topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1,t.requiresIdentity,
        t.requiresOpened?opening.id:undefined]);
  }
  for(const name of ['primary','alternate']) {
    const route=source[name],moved=route.indexOf(departure.id),opened=route.indexOf(opening.id);
    assert(moved>=0&&opened>=0&&route.indexOf(follow.id)>Math.max(moved,opened));
    if(transfer) assert.equal(moved<route.indexOf(pointer(m.support).id),name==='primary');
    else assert.equal(opened<moved,name==='primary');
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
const enabled=(actions,lookup)=>actions.filter(a=>a.enabled)
  .map(a=>[lookup(a.id),a.entry,a.cost,a.fieldChoice.category]).sort();

async function walk(c,{round,checks},name,path,roomStep) {
  const {pack,binding,originals,candidate,seed,rowId}=c;
  const {claim}=pack.world.refusals[0],subject=candidate.identityRule.suspectId,send='return:'+subject;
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
    const {actors,relocations:[move]}=pack.world.fieldwork;
    assert.deepEqual(v.sceneActors,actors.filter(a=>s.actorPositions[a.id]===s.position).map(({id})=>({id,holds:[]})));
    if(!move.actors.includes(subject)) {
      assert(!v.region.nodes.some(n=>n.id===move.to));
      if(s.evidence.includes(move.resultFact)) assert(!v.hotspots.some(h=>h.id===move.target));
    }
    assert.deepEqual([s.phase,s.revision,s.position,s.elapsed,s.evidence,s.verified===subject,
      s.history.some(h=>h.id==='negotiate:'+subject)],
      [original.phase,original.revision,original.position,original.elapsed,original.evidence,original.confirmed,
        original.confrontation.opened]);
    assert.deepEqual(v.evidence.map(e=>[e.id,e.kind]),old.evidence.map(e=>[e.id,e.kind]));
    // The historical world also exposes generic inquiry on visible people.
    // Only mapped actions belong to the original candidate's action table.
    const mapped=v.actions.filter(a=>originals.has(a.id));
    for(const a of v.actions) if(!originals.has(a.id))
      assert(['focus','closeInquiry'].includes(a.id.split(':')[0])||
        a.id==='verify:'+move.target&&move.actors.includes(move.target)&&a.target!==subject);
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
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
      const {refusals:[r],negotiation:{offers:[offer]}}=c.pack.world;
      const primary=routes.get(f.caseId).primary;
      await walk(c,sample,'refusal',[...primary.slice(0,primary.indexOf(offer.basisAction.actionId)),['raise',r.target,r.id].join(':')]);
    }
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/round.config.scorePerCurrency),0));
}
console.log(totals);
