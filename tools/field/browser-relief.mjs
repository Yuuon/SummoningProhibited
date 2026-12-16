import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent receipt and report from the fixed consumer at 349f641.
export const expected={
  'outsider.r06':{
    readerVersion:'unified-25',
    alternate:'act_inspect_dispatch_slip e-poststation-ceremony act_inspect_ceremony_register act_inspect_initial_oath e-ceremony-outpost act_inspect_capital_preorder act_identify_hero act_talk_hero act_accuse_duke_motive_hero e-outpost-witness act_verify_oath_order_mismatch act_inspect_witness_statement act_arrange_witness_attendance e-witness-outpost act_present_order_without_witness_hero act_present_written_witness_only_hero act_complete_onsite_witness act_witness_resolve_oath_hero act_repatriate_hero',
    primaryHash:'87cfe12396cbac291b7911ab8fd86f5446778901ace3ea3d56e782a1767b33f3',
    alternateHash:'cf6f2d08c2c82c85b02af0df73f250bacd3b85b448f49e2e281bf5189f94e9ca',
  },
  'reform.r06':{
    readerVersion:'unified-25',
    alternate:'act_inspect_return_slip e-gatestall-pumphouse act_inspect_calibration_ledger act_inspect_original_params e-pumphouse-demofield act_test_original_params act_identify_eve act_talk_eve act_present_data_only_eve e-demofield-dutyroom act_inspect_shift_roster act_summon_duty_technician e-dutyroom-demofield act_present_unverified_arrival_eve act_tech_review_reproducible_data act_complete_demo_handover_eve act_repatriate_eve',
    primaryHash:'ad11d07910f5725ca04208025f09e90989c86fb6a88b78b82d3a05e358a2f603',
    alternateHash:'64bec6fa26921eaa9ae7f1150bd4258c831ad04b83d1f9e07fa75c494412c68a',
  },
};

function initial({world:w,start},f) {
  const {unit,dispatcher,postTarget,dispatchAt}=w.relief;
  const people=w.entities.filter(e=>e.kind==='person'&&![dispatcher,postTarget].includes(e.id));
  assert.deepEqual(f.actorPositions,{...Object.fromEntries(people.map(e=>[e.id,e.at])),[unit]:dispatchAt});
  assert.deepEqual(f.reliefRecords,{dispatch:null,takeover:null,checks:{},performance:null});
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
}

function checkStep({world:w,settlement},binding,f,{id,args,event},before) {
  const {relief:r,negotiation:{offers:[offer]}}=w;
  const {unit,dispatchAt,postAt,verification:{inputs,checks,dispatch,onsite,performance}}=r;
  const {subject,operation}=performance,appointment=operation==='appoint-successor';
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
  const instance=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,unit]);
  const {revision}=f,[verb]=id.split(':'),{targetId:target}=args;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const has=fact=>before.evidence.includes(fact);
  const verified=prior('verify:'+subject),opened=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.inventory,{});
  const positions={...before.actorPositions},records=structuredClone(before.reliefRecords);
  if(edge) {
    assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  } else assert.equal(w.entities.find(e=>e.id===target).at,before.position);
  if(verb==='read'||verb==='ask') {
    const topic=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(topic.at===before.position&&topic.requires.every(has));
    assert.deepEqual(event,{type:'researched',target,variant:topic.id,facts:topic.records,
      ...(inputs.some(i=>i.actionId===id)?{at:topic.at}:{})});
  }
  function reading(input) {
    const revision=prior(input.actionId);
    assert(revision&&has(input.fact));
    assert.deepEqual(before.history[revision-1].event,{type:'researched',target:input.target,
      variant:input.fact,facts:[input.fact],at:input.at});
    return {...input,revision};
  }
  if(verb==='testScenario'||verb==='reviewRecords') {
    const check=checks.find(c=>c.actionId===id);
    assert.deepEqual(args,{targetId:check.target,...(appointment?{scenario:check.operation}:{})});
    const readings=check.requires.map(fact=>reading(inputs.find(i=>i.fact===fact)));
    const verification={...check,instance,revision,readings,...(appointment?{
      result:check===checks[0]?'reproducible':'failed',station:[instance,check.at,check.target]}:{})};
    assert.deepEqual(event,{type:appointment?'scenario-tested':'records-compared',target,at:before.position,
      variant:check.fact,facts:[check.fact],verification});
    records.checks[check.fact]=verification;
  }
  if(verb==='dispatch'||verb==='takeover') {
    const sending=verb==='dispatch',step=sending?dispatch:onsite;
    assert.equal(id,step.actionId);
    assert.deepEqual(args,{targetId:step.target,unit});
    assert((sending?r.dispatchRequires:r.takeoverRequires).every(has));
    const arrived=appointment?postAt:null;
    assert.equal(positions[unit],sending?dispatchAt:arrived);
    const basis=sending&&appointment?reading(inputs[2]):records.checks[checks[0].fact];
    assert(basis.revision<revision);
    const support={instance,sourceAction:step.sourceAction,speaker:step.speaker,recordRevision:basis.revision,
      ...(appointment?{stage:sending?'arrived':'handover-signed'}:{}),
      ...(sending?{}:{dispatchRevision:records.dispatch.revision})};
    assert.deepEqual(event,{type:sending?'relief-dispatched':'relief-on-post',unit,target,at:step.at,facts:[step.fact],...support});
    records[verb]={unit,at:step.at,targetId:target,source:step.source,revision,...support};
    positions[unit]=sending?arrived:postAt;
  }
  if(verb==='verify') {
    assert(w.identityProof.every(has)&&!verified);
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  }
  if(verb==='negotiate') {
    assert(verified&&!opened&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  }
  if(verb==='raise') {
    const refusal=w.refusals.find(r=>r.id===args.topicId);
    assert(verified&&refusal.requires.every(has)&&!refusal.excludes.some(has));
    assert.deepEqual(event,{type:'refused',target:subject,facts:[refusal.claim]});
    assert(!f.consentReceipt&&!records.performance);
  }
  if(verb==='offer') {
    assert(verified&&opened>verified&&offer.requires.every(has)&&!before.consentReceipt);
    assert.equal(positions[unit],postAt);
    const record=records.checks[checks[0].fact];
    assert(record.revision<records.takeover.revision&&records.dispatch.revision<records.takeover.revision);
    records.performance={...performance,instance,unit,performer:appointment?subject:unit,object:appointment?unit:subject,
      recordRevision:record.revision,dispatchRevision:records.dispatch.revision,verificationRevision:records.takeover.revision,
      revision,consentRevision:revision};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,performance:records.performance,performanceRevision:revision});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,
      performanceRevision:revision});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  assert.deepEqual(f.actorPositions,positions);
  assert.deepEqual(f.reliefRecords,records);
  if(verb==='return') {
    assert.deepEqual([before.consentReceipt.performanceRevision,records.performance.revision],[revision-1,revision-1]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const bindings=new Map(rows.map(r=>[r.id,r.binding]));
  const checks={
    initial:f=>initial(round.packs.get(f.caseId),f),
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),bindings.get(f.caseId),f,last,before),
  };
  return ['primary','alternate'].map(name=>({round,name,checks}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../relief-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
