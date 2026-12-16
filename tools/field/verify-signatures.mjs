import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {references,cold,command} from './audit-readers.mjs';
import {expected,rounds} from './browser-signatures.mjs';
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
const {linkedSignatures}=await fromSource('tools/story-migration/linked-signatures-comparison.mjs');
const {relocatedOffers}=await fromSource('tools/story-migration/relocated-offer-comparison.mjs');
const ledger=JSON.parse(readFileSync(join(args[1],'docs/story-migration/ledger.json')));
const outline=readFileSync(join(args[1],ledger.outline.file),'utf8').split(/\r?\n/);
const {adaptRuntimeView:adaptSource}=await fromSource('dist/v04-route.mjs');
const {fieldOptions:sourceOptions}=await fromSource('dist/field-actions.mjs');
const lines={
  'triumph.r04':['AA4:AG4',83,'52dd1f11b603bc78424594efb3d4501a243bcb9a4e94566e7bb84859cef5c1f7','linked-signatures',linkedSignatures],
  'despair.r07':['AI7:AO7',103,'c6df9f2efc9011c91ad596c03804e162d854a1eccc021afbcd9f997f8a9d47bd','relocated-offer',relocatedOffers],
};
const rows=cases.map(({binding,rowId,category})=>({id:binding.caseId,binding,localPreview:true,roundOnly:true,
  round:{scriptId:rowId,category,weight:1,inventoryMode:'shared-field'}}));
const data=new Map(cases.map(c=>['/'+c.binding.path,c.bytes]));
const routes=new Map(cases.map(c=>[c.pack.id,{...expected[c.rowId],primary:c.routes.primary.map(c.lookup),
  alternate:c.routes.alternate.map(c.lookup)}]));
const totals={steps:0,cold:0,roomCold:0};

for(const {rowId,binding,pack,map,candidate,originals,producer,routes:source} of cases) {
  const [cells,line,hash,production,mappings]=lines[rowId],paths=routes.get(pack.id);
  const {world:w}=pack,{identityProof,undertaking:rule,fieldwork:{relocations:[move]},negotiation:n}=w;
  const {id:subject,at}=w.entities.find(e=>e.summoned),{offers:[offer]}=n;
  const open='negotiate:'+subject,send='return:'+subject,agreeId=['offer',subject,offer.id].join(':');
  assert.deepEqual([map.cells,sha256(outline[line-1]),producer,binding.readerVersion],
    [cells,hash,production,paths.readerVersion]);
  const original=readFileSync(join(args[0],map.source.file));
  const compiled=compileCandidateComparison(original,rowId,ledger.rows[rowId],mappings[rowId]);
  assert.deepEqual([compiled.pack,compiled.sourceMap],[pack,map]);
  assert.deepEqual(bind(compiled.pack,compiled.sourceMap),binding);
  const pointer=(path,o=candidate)=>path.slice(1).split('/').reduce((v,k)=>v[k],o);
  const opening=originals.get(open),{fieldNegotiation:negotiation}=candidate;
  const agree=originals.get(agreeId),agreement=negotiation.agreements[offer.id];
  assert.deepEqual([w.identitySources,w.inventory,w.returnSites],[2,[],[{at,policy:'voluntary'}]]);
  assert.deepEqual([pack.title,pack.story.intro,pack.nodes.filter(n=>n.id!==move?.to),pack.start,pack.settlement,pack.timeLimit],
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
  const first=rule.priorSignature,sign='sign:'+rule.signer;
  assert.deepEqual([agree.negotiation,agree.id,agree.target,agree.afterIdentity,agree.visibleWhen?.excludes??[],offer.undertaking],
    ['agree',offer.id,subject,true,offer.excludes,rule.id]);
  for(const step of first?[first,rule]:[rule]) {
    const id='sign:'+step.signer,a=originals.get(id),p=map.actions[id];
    assert.equal(pointer(p.worldRule,pack),step);
    assert.deepEqual([pointer(p.location),pointer(p.signer),pointer(p.materials),pointer(p.receipt),pointer(p.cost)],
      [step.at,step.signer,step.requires,step.receiptFact,step.cost]);
    assert.deepEqual([a.at,a.target,a.requires,a.grant,a.cost,a.visibleWhen?.excludes,a.afterIdentity,a.category],
      [step.at,step.signer,step.requires,step.receiptFact,step.cost,step.excludes,undefined,first?'talk':'inspect']);
    const signer=w.entities.find(e=>e.id===a.target);
    assert.deepEqual([signer.kind,signer.evidenceSource],['person',pointer(map.evidence[a.grant]).source]);
    if(first) {
      assert.deepEqual([step.sourceAction,step.evidenceSource,pointer(p.speaker).anchorId],
        [a.id,pointer(p.source),step.signer]);
      assert(pointer(p.beats).includes(pointer(p.performance)));
      assert.deepEqual(p.inputs.map(i=>[pointer(i.requires),pointer(i.action).grant,pointer(i.source)]),
        step.requires.map(fact=>[fact,fact,pointer(map.evidence[fact]).source]));
    }
  }
  if(first) {
    assert(first.signer!==rule.signer&&first.at!==rule.at);
    const [list,ledger]=rule.readings;
    for(const r of rule.readings) {
      const a=originals.get(r.actionId);
      assert.deepEqual([r.sourceAction,r.target,r.at,r.fact,r.source],[a.id,a.target,a.at,a.grant,pointer(map.evidence[a.grant]).source]);
    }
    assert.equal(new Set([list.source,ledger.source,first.evidenceSource,rule.evidenceSource]).size,4);
    assert.deepEqual([first.requires,rule.requires,offer.requires,agree.requires],
      [[ledger.fact],[list.fact,ledger.fact,first.receiptFact],[...rule.requires,rule.receiptFact],offer.requires]);
  } else {
    const m=map.departure,{actionId}=offer.basisAction,departure=originals.get(actionId),joint=originals.get(sign);
    assert.equal(pointer(map.actions[actionId].worldRule,pack),move);
    assert.deepEqual([pointer(m.action),pointer(m.followup),pointer(m.offer),pointer(m.support).grant],
      [departure,joint,agree,rule.subjectOfTransfer]);
    assert.deepEqual([move.target,move.at,move.to,move.cost,move.resultFact,move.requires,move.excludes,move.actors],
      [departure.target,departure.at,m.destination,departure.cost,departure.grant,departure.requires??[],
        departure.visibleWhen.excludes,Object.keys(m.participants)]);
    assert.deepEqual([pointer(m.participants[move.target]),pointer(m.handler)],
      [pointer(map.layouts[move.target]).label,pointer(map.layouts[rule.signer]).label]);
    assert(!w.links.some(l=>l.from===move.to||l.to===move.to));
    assert.deepEqual(offer.basisAction,{actionId:['relocate',move.target,move.id].join(':'),target:move.target,at:move.at,fact:move.resultFact});
    assert.deepEqual(map.actions[agreeId].departureBasis,{actionId,source:m.action,requires:m.followupRequires});
    assert.deepEqual([pointer(m.followupRequires),rule.requires,agree.requires,offer.requires],
      [move.resultFact,[move.resultFact,rule.subjectOfTransfer],[joint.grant],[joint.grant,move.resultFact]]);
  }
  for(const name of ['primary','alternate']) {
    const path=paths[name],index=id=>path.indexOf(id);
    assert.equal(source[name].join(' '),expected[rowId][name]);
    assert.deepEqual(path.map(id=>originals.get(id).id),source[name]);
    assert.deepEqual(path.slice(-2),[agreeId,send]);
    assert(index('verify:'+subject)<index(open)&&index(open)<index(agreeId)&&index(sign)<index(agreeId));
    if(first) {
      const [list,ledger]=rule.readings.map(r=>index(r.actionId)),prior=index('sign:'+first.signer);
      assert(ledger<prior&&Math.max(prior,list)<index(sign));
      assert(name==='primary'?list<ledger&&index(sign)<index('verify:'+subject):prior<list&&index(open)<index(sign));
    } else {
      const moved=index(offer.basisAction.actionId),support=source[name].indexOf(pointer(map.departure.support).id);
      assert(index(open)<moved&&Math.max(moved,support)<index(sign));
      assert(name==='primary'?support<index(open):moved<support);
    }
  }
  assert.deepEqual(pack.story.endings,[{...agreement.outcome,label:agree.label,
    handoverSteps:[...agreement.receipt.steps,negotiation.copy.returnedStep],
    when:{basis:'voluntary',event:'returned',target:subject,offer:offer.id}}]);
  if(move) assert.equal(pointer(map.actions[open].story,pack).lines[0].text,negotiation.opening.detail);
  for(const r of w.refusals) {
    const a=originals.get(['raise',subject,r.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes??[],a.afterIdentity,a.visibleWhen?.completedAction],
      [r.at,r.target,r.claim,r.requires,r.excludes,r.afterIdentity,r.requiresOpened?opening.id:undefined]);
  }
  for(const [id,a] of originals) {
    const p=map.actions[id],point=pointer(p?map.layouts[a.target]:map.edges[id].hotspot);
    assert(point.actions.includes(a.id)&&candidate.hotspots[a.at??a.from].includes(point));
    assert.equal(pack.story.choices[id].label,a.label);
    if(p?.beats) assert.deepEqual(pointer(p.story,pack).lines.map(l=>
      [l.speaker,l.text,...(l.mode?[l.mode]:[])]),pointer(p.beats));
    if(!p) {
      const link=w.links.find(l=>l.id===a.id);
      assert.deepEqual([link.from,link.to,link.cost,link.hotspot?.id??link.id,link.u,link.v],
        [a.from,a.to,a.cost,point.id,point.u,point.v]);
      continue;
    }
    const entity=w.entities.find(e=>e.id===a.target);
    assert.deepEqual([entity.at,entity.id,entity.label,entity.u,entity.v,entity.kind,entity.visualKind],
      [a.at,point.id,point.label,point.u,point.v,point.dialogue||a.target===move?.target||a.target===rule.signer?'person':'object',point.kind]);
    assert.equal(pack.story.choices[id].detail,a.detail);
    if(p.evidenceRequired) assert.equal(pack.story.choices[id].evidenceRequired,pointer(p.evidenceRequired).text);
    if(p.hotspot) assert.deepEqual(pointer(p.hotspot),point);
  }
  for(const t of w.fieldwork.topics) {
    const a=originals.get([t.kind,t.target,t.id].join(':'));
    assert.deepEqual([a.at,a.target,a.grant,a.requires??[],a.visibleWhen?.excludes,a.cost,a.afterIdentity,
      a.visibleWhen?.completedAction],[t.at,t.target,t.records[0],t.requires,t.hideWith,t.cost??1,t.requiresIdentity,
      t.requiresOpened?opening.id:undefined]);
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
  .map(a=>[lookup(a.id),a.entry,a.cost]).sort();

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
    const {undertaking:rule,refusals,negotiation:{offers:[offer]},fieldwork:{relocations:[move],actors}}=pack.world;
    for(const a of v.actions) if(!originals.has(a.id)) {
      assert(['focus','verify'].includes(a.id.split(':')[0]));
      assert(pack.world.entities.some(e=>e.id===a.target&&e.kind==='person'&&s.actorPositions[e.id]===s.position));
    }
    assert.deepEqual(enabled(mapped,id=>originals.get(id).id),enabled(old.actions,id=>id));
    const options=choices.flatMap(h=>h.choices);
    for(const a of mapped) {
      const origin=originals.get(a.id),hint=pack.story.choices[a.id].evidenceRequired;
      if(hint&&a.disabledReason?.code==='worldConditionRequired') assert.equal(a.disabledReason.text,hint);
      // S presents a signing person as a conversation, including the
      // candidate's inspection of the joint signature.
      const category=a.id.startsWith('sign:')?'talk':origin.category??(origin.identify?'identify':origin.from?'navigate':'action');
      assert.equal(a.fieldChoice.category,category);
      if(a.enabled) assert(options.some(([id,group,status,label,cost])=>id===a.id&&status==='execute'&&group===category&&
        label===(origin.identify?'核对身份':origin.label)&&cost===origin.cost),a.id);
    }
    const receipt=s.consentReceipt,active=s.phase==='explore'&&!receipt;
    const has=fact=>s.evidence.includes(fact);
    if(move) {
      assert.deepEqual(v.sceneActors,actors.filter(a=>s.actorPositions[a.id]===s.position).map(({id})=>({id,holds:[]})));
      assert(!v.region.nodes.some(n=>n.id===move.to));
      if(has(move.resultFact)) assert(!v.hotspots.some(h=>h.id===move.target));
    }
    for(const r of refusals) {
      const id=['raise',subject,r.id].join(':'),visible=active&&s.position===r.at&&original.confirmed&&
        (!r.requiresOpened||original.confrontation.opened)&&!r.excludes.some(has);
      const executable=visible&&r.requires.every(has);
      assert.deepEqual(mapped.filter(a=>a.id===id).map(a=>a.enabled),visible?[executable]:[]);
      assert.equal(options.some(([key,,status])=>key===id&&status==='execute'),executable);
      assert.deepEqual(old.actions.filter(a=>a.id===originals.get(id).id).map(a=>a.enabled),visible?[executable]:[]);
    }
    for(const step of [rule.priorSignature,rule].filter(Boolean)) {
      const id='sign:'+step.signer;
      const visible=active&&s.position===step.at&&!step.excludes?.some(has);
      assert.deepEqual(mapped.filter(a=>a.id===id).map(a=>a.enabled),visible?[!has(step.receiptFact)&&step.requires.every(has)]:[]);
    }
    assert.deepEqual(mapped.filter(a=>a.id.startsWith('offer:')).map(a=>a.enabled),
      active&&s.position===candidate.fieldNegotiation.returnRule.position&&original.confrontation.opened&&
        !offer.excludes.some(has)?[!!s.undertakingReceipt&&offer.requires.every(has)]:[]);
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
    await walk(c,sample,name,path,async(id,next,choices)=>{
      const before=state,v=engine.v03View(state);
      assert.deepEqual(menus(v,engine.reviewField(state)),choices);
      assert(choices.some(h=>h.choices.some(([action,,status])=>action===id&&status==='execute')),id);
      await submit(command(v,id,buildV03Command));
      assert.deepEqual(state.bag,before.bag);
      assert.deepEqual(state.field,{...next,seed:f.seed});
    });
    assert.equal(proof(state.field),expected[c.rowId][name+'Hash']);
    assert.equal(state.phase,i?'settlement':'between');
    const {elapsed,report:{score,endingLabel,outcome,handoverSteps}}=state.field;
    assert.deepEqual(state.reports[i],{breakdown:{total:score,solution:endingLabel,elapsed},outcome,handoverSteps});
  }
  const {reports}=state;
  await run('home');
  assert.deepEqual([state.phase,state.field,state.lastSettlement.finished,state.lastSettlement.reports],['room',null,true,reports]);
  assert.equal(state.wallet,reports.reduce((n,r)=>n+Math.floor(r.breakdown.total/round.config.scorePerCurrency),0));
}
console.log(totals);
