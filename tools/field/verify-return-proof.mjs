import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-return-proof.mjs';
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
const fromSource=file=>import(pathToFileURL(join(args[1],file)));
const {createV03Engine}=await fromSource('dist/v03-engine.mjs');
const {compileCandidateComparison}=await fromSource('tools/story-migration/candidate-world-comparison.mjs');
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const {adaptRuntimeView:adaptSource}=await fromSource('dist/v04-route.mjs');
const {fieldOptions:sourceOptions}=await fromSource('dist/field-actions.mjs');
const lines={
  'despair.r05':['AI5:AO5',101,'fd4b669a3277942e69347f863d036cc1cf679e4534e57236526a012c08b081e8','allocation'],
  'lost.r05':['BG5:BM5',152,'02301938f2c1d42d3351198ba453757ad3a8cbd57587b31182907ca9ee4479b6','pledged'],
  'desire.r10':['BO10:BU10',174,'04e12bb3e3329d9363a3f414e50745947fcad25d2dd6b71e83eb0727b99f4cc1','site'],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,lookup,producer,routes:source} of cases) {
  const [cells,line,hash,kind]=lines[rowId],paths=routes.get(pack.id);
  const production=kind+'-return';
  const mappings=(await fromSource('tools/story-migration/'+production+'-comparison.mjs'))[kind+'ReturnMappings'];
  const {world:w}=pack,{identityProof,carriedReturn:p,fieldTrial:t,allocation:d,undertaking,negotiation:n}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned);
  const open='negotiate:'+subject,send='return:'+subject;
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion,source.alternate.join(' ')],
    [cells,hash,production,paths.readerVersion,expected[rowId].alternate]);
  const original=readFileSync(join(args[0],map.source.file));
  const compiled=compileCandidateComparison(original,rowId,ledger.rows[rowId],mappings[rowId]);
  assert.deepEqual([compiled.pack,compiled.sourceMap],[pack,map]);
  assert.deepEqual(bind(compiled.pack,compiled.sourceMap),binding);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes,pack.start,pack.settlement,pack.timeLimit],
    [candidate.title,candidate.intro,candidate.nodes,candidate.start,candidate.settlement,candidate.timeLimit]);
  assert.deepEqual(pointer(map.identity),{suspectId:subject,proof:identityProof,
    sources:identityProof.map(id=>w.facts.find(f=>f.id===id).source)});
  assert.deepEqual(w.facts.map(({identifies,...f})=>f),candidate.evidence);
  const {base,pointsPerUnit}=candidate.scoringPolicy;
  const best=n.offers.find(o=>negotiation.agreements[o.id].tier==='optimal');
  assert.deepEqual(pack.evaluation,{ordinary:base.other,optimal:base.optimal,parTime:candidate.parTime,timeWeight:pointsPerUnit,
    best:{basis:'voluntary',offer:best.id,timeWeight:pointsPerUnit}});
  assert.deepEqual([originals.get('verify:'+subject).identify,opening.id,opening.negotiation,opening.afterIdentity,
    originals.get(send).negotiation,originals.get(send).afterIdentity],[true,negotiation.opening.id,'open',true,'return',true]);
  assert.deepEqual(negotiation.returnRule,{targetId:subject,position:at,actionId:originals.get(send).id});
  assert.deepEqual(n.identity,{at,visibleWith:[]});
  assert.deepEqual(pack.story.endings,n.offers.map(offer=>{
    const agree=originals.get(['offer',subject,offer.id].join(':')),agreement=negotiation.agreements[offer.id];
    assert.deepEqual([agreement,pack.story.receipts[offer.id],offer.id,offer.requires,offer.excludes,offer.visibleWith],
      [pointer(map.agreements[offer.id]),agreement.receipt,agree.id,agree.requires,agree.visibleWhen.excludes,agree.visibleWhen.requires??[]]);
    assert.deepEqual([agree.afterIdentity,agree.negotiation,agree.target,agree.at],[true,'agree',subject,at]);
    return {...agreement.outcome,label:agree.label,handoverSteps:[...agreement.receipt.steps,negotiation.copy.returnedStep],
      when:{basis:'voluntary',event:'returned',target:subject,offer:offer.id}};
  }));
  const stages=p?[p.origin,undertaking.promise,undertaking,p.redemption,p.restoration]:
    t?[t.release,t.rangeCheck,t.siteCheck,t.action]:[d.dispatch,d.inspect,d.preserve,d.approve,d.divert];
  for(const step of stages) {
    const id=lookup(step.sourceAction),a=originals.get(id),ref=map.actions[id];
    assert.deepEqual([a.id,a.at,a.target,a.cost,a.grant],[step.sourceAction,step.at,step.target??step.actionTarget,
      step.cost??1,step.fact??step.receiptFact??step.resultFact]);
    if(ref.worldRule) assert.deepEqual(pointer(ref.worldRule,pack),step);
    if(step.requires) assert.deepEqual([a.requires??[],a.visibleWhen.excludes],[step.requires,step.excludes]);
    if(d) assert.deepEqual([pointer(ref.speaker),pointer(ref.anchor),pointer(ref.source)],[step.speaker,step.target,step.source]);
  }
  if(p) {
    const sign=map.actions[lookup(undertaking.sourceAction)];
    assert.deepEqual([pointer(sign.signer),pointer(sign.speaker),pointer(sign.actionTarget)],
      [undertaking.signer,undertaking.signer,undertaking.actionTarget]);
    assert.deepEqual([p.relation,undertaking.id,p.completion,undertaking.signer],
      [negotiation.dispute.id,negotiation.dispute.id,{offer:n.offers[0].id,departure:originals.get(send).id},undertaking.promise.target]);
    assert.deepEqual([originals.get(lookup(p.redemption.sourceAction)).requires,originals.get(lookup(p.restoration.sourceAction)).requires],
      [[p.origin.fact],[p.redemption.fact]]);
  }
  if(t) {
    assert.deepEqual([t.settlement,t.inputs.map(r=>r.fact),t.previewSite],
      [{agreement:n.offers[0].id,departure:originals.get(send).id},identityProof,{at,recipientId:subject,policy:'voluntary'}]);
  }
  if(d) {
    assert.deepEqual([d.id,d.delivery.returnRule],[negotiation.dispute.id,{...negotiation.returnRule,cost:originals.get(send).cost}]);
    for(const plan of [d.delivery.preserve,d.delivery.divert]) {
      const r=map.actions[lookup(plan.offer)];
      assert.deepEqual([pointer(r.worldRule,pack),pointer(r.assets),pointer(r.handler),pointer(r.witness),pointer(r.recipient)],
        [plan,plan.description,d.delivery.handler,d.delivery.speaker,subject]);
    }
  }
  for(const r of w.refusals) {
    const id=['raise',r.target,r.id].join(':'),a=originals.get(id);
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes??[],!!a.afterIdentity,a.visibleWhen?.completedAction],
      [r.at,r.target,r.claim,r.requires,r.excludes,r.afterIdentity,r.requiresOpened?opening.id:undefined]);
    assert.deepEqual(pointer(map.actions[id].story,pack).when,{event:'refused',target:r.target,acquired:r.claim});
  }
  for(const [id,a] of originals) {
    const mapped=map.actions[id],point=pointer(mapped?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(mapped?.beats) assert.deepEqual(pointer(mapped.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(mapped.beats));
    if(!mapped) {
      const link=w.links.find(l=>l.id===a.id);
      assert.deepEqual([link.from,link.to,link.cost,link.hotspot?.id??link.id,link.u,link.v],
        [a.from,a.to,a.cost,point.id,point.u,point.v]);
      continue;
    }
    // The signer is a person in S, with the original ledger appearance.
    const entity=w.entities.find(e=>e.id===a.target);
    assert.deepEqual([entity.at,entity.id,entity.label,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.label,point.u,point.v,point.dialogue||point.id===undertaking?.signer?'person':'object',point.kind]);
    if(mapped.source) assert.deepEqual([pointer(mapped.source),pointer(mapped.result),pointer(mapped.target),pointer(mapped.at),pointer(mapped.cost)],
      [candidate.evidence.find(f=>f.id===a.grant).source,a.grant,a.target,a.at,a.cost]);
    if(mapped.evidenceRequired) assert.equal(pack.story.choices[id].evidenceRequired,pointer(mapped.evidenceRequired).text);
    if(mapped.hotspot) assert.deepEqual(pointer(mapped.hotspot),point);
  }
  for(const topic of w.fieldwork.topics) {
    const a=originals.get([topic.kind,topic.target,topic.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[topic.at,topic.target,topic.records[0],topic.requires,topic.hideWith,
      topic.cost??1,topic.requiresIdentity,
      topic.requiresOpened?opening.id:undefined]);
  }
  for(const name of ['primary','alternate']) {
    const route=source[name],last=originals.get(paths[name].at(-2));
    assert.deepEqual(paths[name].map(id=>originals.get(id).id),route);
    assert.deepEqual([last.negotiation,route.at(-1)],['agree',originals.get(send).id]);
    if(d) assert.equal(last.id,d.delivery[name==='primary'?'preserve':'divert'].offer);
  }
}

// The two verb tables use different numeric offsets. Compare the full list
// and the resulting hotspot menus, including already recorded choices.
function menus(v,reviews,adapt=adaptRuntimeView,options=fieldOptions) {
  if(v.phase!=='explore') return [];
  const {actions,authoredHotspots}=adapt(v);
  const local=reviews.records.filter(r=>r.position===v.position);
  // Room revisions include launch and earlier stages. Compare the distance
  // to the original action so that each review still points to the same step.
  return authoredHotspots.map(h=>({
    id:h.id,label:h.label,mode:h.mode,
    choices:options(h,actions.filter(a=>h.actions.includes(a.id)),local)
      .map(o=>[o.id,o.fieldChoice.category,o.status,o.label,o.cost,o.disabledReason,o.record&&v.revision-o.record.revision]),
  }));
}
function presentation(v,reviews) {
  const strip=({fieldChoice:{order,...fieldChoice},...action})=>({...action,fieldChoice});
  const records=reviews.records.map(r=>({...r,action:strip(r.action)}));
  return [{...v,actions:v.actions.map(strip)},{...reviews,records}];
}
const enabled=(actions,lookup)=>actions.filter(a=>a.enabled)
  .map(a=>[lookup(a.id),a.entry,a.cost,a.id.startsWith('sign:')?'inspect':a.fieldChoice.category]).sort();

async function walk(c,{round,checks},name,path,roomStep) {
  const {pack,binding,originals,candidate,seed,rowId}=c;
  const subject=candidate.identityRule.suspectId,send='return:'+subject;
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
    const reviews=engine.reviewField(s),historical=ref.view(),records=ref.reviewField();
    assert.deepEqual(presentation(v,reviews),presentation(historical,records));
    const choices=menus(v,reviews);
    assert.deepEqual(choices,menus(historical,records,adaptSource,sourceOptions));
    assert.deepEqual([s.phase,s.revision,s.position,s.elapsed,s.evidence,s.verified===subject,
      s.history.some(h=>h.id==='negotiate:'+subject)],
      [original.phase,original.revision,original.position,original.elapsed,original.evidence,original.confirmed,
        original.confrontation.opened]);
    assert.deepEqual(v.evidence,old.evidence.map(({derivedFrom,...e})=>e));
    // The historical world also exposes generic inquiry on visible people.
    // Only mapped actions belong to the original candidate's action table.
    const mapped=v.actions.filter(a=>originals.has(a.id));
    for(const a of v.actions) if(!originals.has(a.id)) {
      const {targetId}=a.args;
      assert(pack.world.entities.some(e=>e.id===targetId&&e.kind==='person'&&e.at===s.position));
      assert(!s.verified&&(a.id==='focus:'+targetId||a.id==='verify:'+targetId&&targetId!==subject));
    }
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
    for(const a of mapped) {
      const hint=originals.get(a.id).publicHints?.evidenceRequired;
      if(a.disabledReason?.code!=='worldConditionRequired') continue;
      // The fixed pledge reader uses its own missing-record messages.
      const verb=a.id.split(':')[0];
      const text={redeemPledge:'尚缺抵押依据。',sign:'尚缺签署依据。',restoreProperty:'尚缺原物赎回记录。',
        verify:'尚缺独立的本人核对材料。'}[verb]??hint?.text;
      assert.equal(a.disabledReason.text,text);
    }
    const options=choices.flatMap(h=>h.choices);
    for(const [id,category,status,label,cost] of options) {
      if(status!=='execute'||!originals.has(id)) continue;
      const a=originals.get(id);
      // S uses the generic identity action on visible people.
      assert.deepEqual([label,cost,category],[a.identify?'核对身份':a.label,a.cost,
        id.startsWith('sign:')?'talk':a.category??(a.identify?'identify':a.from?'navigate':'action')]);
    }
    for(const r of pack.world.refusals) {
      const raise=['raise',r.target,r.id].join(':'),a=originals.get(raise),has=f=>s.evidence.includes(f);
      const visible=s.phase==='explore'&&s.position===r.at&&!s.consentReceipt&&
        (!r.afterIdentity||original.confirmed)&&(!r.requiresOpened||original.confrontation.opened)&&!r.excludes.some(has);
      const ready=visible&&r.requires.every(has)&&!has(r.claim);
      const current=mapped.find(o=>o.id===raise),prior=old.actions.find(o=>o.id===a.id);
      assert.deepEqual([!!current,!!prior,!!current?.enabled,!!prior?.enabled],[visible,visible,ready,ready]);
      const status=options.filter(([id])=>id===raise).map(([,category,status,label])=>[category,status,label]);
      if(ready) assert.deepEqual(status,[['talk','execute',a.label]]);
      else assert.deepEqual(status,[]);
    }
    for(const offer of pack.world.negotiation.offers) {
      const id=['offer',subject,offer.id].join(':'),action=mapped.find(a=>a.id===id);
      const visible=s.phase==='explore'&&!s.consentReceipt&&s.position===candidate.fieldNegotiation.returnRule.position&&
        original.confrontation.opened&&offer.visibleWith.every(f=>s.evidence.includes(f))&&!offer.excludes.some(f=>s.evidence.includes(f));
      assert.equal(!!action,visible);
      if(visible) assert.deepEqual([!!action.fieldConfirmation,!!action.requiresConfirmation],
        [!!pack.world.allocation,!!pack.world.allocation]);
      assert.equal(options.some(([key,,status])=>key===id&&status==='execute'),visible&&offer.requires.every(f=>s.evidence.includes(f)));
    }
    const receipt=s.consentReceipt;
    assert.deepEqual(original.confrontation.receipt,receipt&&{...pack.story.receipts[receipt.offerId],recipientId:subject,
      consent:true,offerId:receipt.offerId,revision:receipt.revision,elapsed:receipt.elapsed});
    if(!receipt) assert(!v.actions.some(a=>a.id===send));
    else if(s.phase==='explore') {
      assert.deepEqual(v.actions.map(a=>a.id),[send]);
      assert(v.actions[0].fieldReturn&&v.actions[0].requiresConfirmation);
    }
    return choices;
  }
  let choices=compare();
  for(const id of path) {
    const v=engine.v03View(s),origin=originals.get(id),a=v.actions.find(a=>a.id===id);
    const cmd=command(v,id,buildV03Command);
    assert.deepEqual(cmd,command(ref.view(),id,c.buildV03Command));
    assert.deepEqual([s.position,a.cost,a.entry],[origin.at??origin.from,origin.cost,origin.entry]);
    // S exposes the signature at the object as talk. The original candidate used inspect.
    if(id.startsWith('sign:')) assert.deepEqual([origin.category,a.fieldChoice.category],['inspect','talk']);
    else if(origin.category) assert.equal(a.fieldChoice.category,origin.category);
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
    await roomStep(id,next,choices);
    s=next;
    choices=compare();
    totals.steps++;
    totals.cold++;
  }
  const {breakdown,endingId,endingLabel,outcome,handoverSteps}=source.v03View(original).report;
  const agreement=candidate.fieldNegotiation.agreements[endingId];
  assert.deepEqual([s.phase,endingId,breakdown.baseTier,outcome],['complete',s.consentReceipt.offerId,agreement.tier,agreement.outcome]);
  assert.deepEqual(s.report,{score:breakdown.total,endingId,endingLabel,outcome,handoverSteps,
    returnAuthorization:{target:subject,kind:'voluntary',consent:true}});
  assert.equal(proof(JSON.parse(ref.raw).state),expected[rowId][name+'Hash']);
  console.log(rowId,name,s.revision,s.elapsed,s.report.score);
}

// Obtain the draw through normal room actions. Its seed is independent of
// the reference seed. Compare every other field after each cold registration.
const completed=[];
for(const sample of await rounds({rows,data,routes})) {
  const {round,checks}=sample;
  let engine=round.engine,state=engine.createV03Run();
  async function submit(cmd) {
    const out=engine.v03Dispatch(state,cmd);
    assert(out.ok,cmd.actionId);
    engine=(await registerForAdmission(round.rows,round.data)).engine;
    state=engine.loadV03Save(JSON.stringify(out.state));
    assert.deepEqual(state,out.state);
    assert.deepEqual([state.bag,state.points,state.flags,state.progressFlags],[[],0,[],[]]);
    totals.roomCold++;
  }
  const run=actionId=>submit({type:'run',actionId,revision:state.revision,args:{}});
  await run('launch');
  assert.deepEqual(state.plan.stages.map(t=>t.caseRef).sort(),round.rows.map(r=>r.id).sort());
  for(let i=0;i<round.rows.length;i++) {
    if(i) await run('advance');
    const f=state.field,c=cases.find(c=>c.pack.id===f.caseId),{name}=round.routes.get(f.caseId);
    checks.initial(f);
    await walk(c,sample,name,routes.get(f.caseId)[name],async(id,next,choices)=>{
      const v=engine.v03View(state);
      assert.deepEqual(menus(v,engine.reviewField(state)),choices);
      assert(choices.some(h=>h.choices.some(([action,,status])=>action===id&&status==='execute')),id);
      await submit(command(v,id,buildV03Command));
      assert.deepEqual(state.field,{...next,seed:f.seed});
    });
    assert.equal(proof(state.field),expected[c.rowId][name+'Hash']);
    completed.push([c.rowId,name]);
    assert.equal(state.phase,i?'settlement':'between');
    const {elapsed,report:{score,endingLabel,outcome,handoverSteps}}=state.field;
    assert.deepEqual(state.reports[i],{breakdown:{total:score,solution:endingLabel,elapsed},outcome,handoverSteps});
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/round.config.scorePerCurrency),0));
}
assert.deepEqual(completed.sort(),cases.flatMap(c=>Object.keys(c.routes).map(name=>[c.rowId,name])).sort());
console.log(totals);
