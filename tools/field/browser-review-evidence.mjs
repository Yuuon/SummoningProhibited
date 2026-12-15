import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent and report from the fixed 349f641 consumer.
export const expected={
  'outsider.r04':{
    readerVersion:'unified-30',
    alternate:['act_inspect_tailor_order e-tailor-gatewatch act_inspect_gate_register e-gatewatch-verification',
      'act_inspect_detention_roster e-verification-muster act_lift_family_detention act_confirm_families_evacuated',
      'act_identify_hero act_talk_hero act_urge_hero_only_roster e-muster-gatewatch act_inspect_gate_dispatch',
      'e-gatewatch-muster act_expose_fake_dispatch act_agree_hero act_repatriate_hero'].join(' '),
    primaryHash:'9108e495c456897f56bc7d8a9f8ea34411416c5d8eed48d22c666bdef581c94b',
    alternateHash:'4718e2374bfe18d4f05385fd7959e8fab52f1c4795be2d80ae74ed0086aaf8fe',
    results:{primary:[13,96],alternate:[16,90]},
  },
  'fall.r08':{
    readerVersion:'unified-31',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-chain do-power go-2-1 do-secret go-1-2 do-private do-court agree send',
    primaryHash:'755df2a1b7b7f6d65813bb592f9c777a8364dd35fdb2e02e974c4ea49493d25f',
    alternateHash:'ed0a9935a881c33c172cdd6ab953f85d006dcb91cc5a2602ac7176943c5b7027',
    results:{primary:[12,98],alternate:[14,94]},
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  if(w.protectedReview) assert.deepEqual(f.protectedReview,{release:null,confirmation:null,confrontation:null});
  else assert.equal(f.testimonyReceipt,null);
}

const stages=[
  ['liftDetention','release','detention-lifted'],
  ['confirmEvacuation','confirmation','evacuation-confirmed'],
  ['confrontOrder','confrontation','order-confronted'],
];
function checkStep({world:w,settlement},{packSha256,bundleSha256},result,f,{id,args,event},before) {
  const {protectedReview:p,subjectTestimony:t,negotiation:{identity:{at},offers:[offer]}}=w;
  const subject=w.entities.find(e=>e.summoned).id;
  const {revision}=f,[verb]=id.split(':'),{targetId:target}=args;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const has=fact=>before.evidence.includes(fact);
  const identityRevision=prior('verify:'+subject),openedRevision=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===target).at,before.position);

  const materials=p?.materials??t.inputs;
  function reading(row) {
    const revision=prior(row.actionId),target=row.target??row.source;
    assert(revision&&has(row.fact));
    const {args,event}=before.history[revision-1];
    assert.deepEqual([args,event],[{targetId:target},{type:'researched',target,at:row.at,variant:row.fact,facts:[row.fact]}]);
    return {...row,revision};
  }
  if(verb==='read') {
    const topic=w.fieldwork.topics.find(o=>[o.kind,o.target,o.id].join(':')===id);
    assert(topic.at===before.position&&topic.requires.every(has)&&!topic.hideWith?.some(has));
    const read={type:'researched',target,variant:topic.id,facts:topic.records};
    if(materials.some(r=>r.actionId===id)) read.at=topic.at;
    assert.deepEqual([args,event],[{targetId:topic.target},read]);
  }
  if(verb==='verify') {
    assert(w.identityProof.every(has)&&!identityRevision);
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  }
  if(verb==='negotiate') {
    assert(identityRevision&&!openedRevision&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  }
  if(verb==='raise') {
    const r=w.refusals.find(r=>r.id===args.topicId);
    assert(openedRevision&&p&&r.target===subject&&r.requires.every(has)&&!r.excludes.some(has));
    assert(before.protectedReview.confirmation&&!has(materials[1].fact));
    assert.deepEqual(event,{type:'refused',target:subject,facts:[r.claim]});
  }
  let {protectedReview,testimonyReceipt}=before;
  const stage=stages.find(([v])=>v===verb);
  if(stage) {
    const [,name,type]=stage,{sourceAction,source,speaker,beat,fact,requires}=p[name];
    assert(requires.every(has)&&!protectedReview[name]);
    const inputs=(name==='confrontation'?materials:materials.slice(0,1)).map(reading);
    assert.deepEqual([target,args,before.position],[p[name].target,{targetId:target,materialIds:inputs.map(r=>r.fact)},at]);
    const receipt={packSha256,bundleSha256,sourceAction,at,target,source,speaker,beat,resultFact:fact,revision,materials:inputs};
    if(name==='confirmation') {
      receipt.releaseRevision=protectedReview.release.revision;
      receipt.groupEvacuated=true;
    }
    if(name==='confrontation') receipt.confirmationRevision=protectedReview.confirmation.revision;
    assert.deepEqual(event,{type,target,at,receipt,facts:[fact]});
    protectedReview={...protectedReview,[name]:receipt};
  }
  if(verb==='compare'||verb==='giveTestimony') {
    const {sourceAction,comparison,comparisonAction,resultFact}=t,inputs=materials.map(reading);
    const comparisonRevision=verb==='compare'?revision:prior(['compare',subject,comparison].join(':'));
    assert(identityRevision&&identityRevision<openedRevision&&openedRevision<comparisonRevision&&
      inputs.every(r=>r.revision<comparisonRevision)&&!t.excludes.some(has));
    const proof={subject,at,resultFact:comparison,revision:comparisonRevision,identityRevision,openedRevision,inputs,
      sourceAction:comparisonAction};
    if(verb==='compare') {
      assert.deepEqual(args,{targetId:subject,materialIds:inputs.map(r=>r.fact)});
      assert.deepEqual(event,{type:'compared',target:subject,variant:comparison,at,testimonyBasis:proof,facts:[comparison]});
    } else {
      assert(has(comparison)&&!testimonyReceipt&&comparisonRevision<revision);
      assert.deepEqual(before.history[comparisonRevision-1].event.testimonyBasis,proof);
      assert.deepEqual(args,{targetId:subject,comparisonRevision});
      testimonyReceipt={subject,at,sourceAction,comparisonAction,comparison,comparisonRevision,identityRevision,
        openedRevision,inputs,testimonyRevision:revision,resultFact,packSha256,bundleSha256};
      assert.deepEqual(event,{type:'subject-testified',target:subject,at,variant:resultFact,receipt:testimonyReceipt,facts:[resultFact]});
    }
  }
  assert.deepEqual([f.protectedReview,f.testimonyReceipt],[protectedReview,testimonyReceipt]);
  if(verb==='offer') {
    assert(openedRevision&&offer.requires.every(has)&&!before.consentReceipt);
    assert.deepEqual(args,{targetId:subject,offerId:offer.id});
    const basis=p?{releaseRevision:protectedReview.release.revision,confirmationRevision:protectedReview.confirmation.revision,
      confrontationRevision:protectedReview.confrontation.revision}:
      {comparisonRevision:testimonyReceipt.comparisonRevision,testimonyRevision:testimonyReceipt.testimonyRevision};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    const receipt=before.consentReceipt;
    assert.deepEqual([before.position,receipt.revision,receipt.consent,receipt.recipientId,args],
      [at,revision-1,true,subject,{targetId:subject}]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.equal(f.report.endingId,offer.id);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    assert.deepEqual([f.elapsed,f.report.score],result);
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const bindings=new Map(rows.map(r=>[r.id,r.binding]));
  return ['primary','alternate'].map(name=>({round,name,checks:{
    initial:f=>initial(round.packs.get(f.caseId),f),
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),bindings.get(f.caseId),
      routes.get(f.caseId).results[name],f,last,before),
  }}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../review-evidence-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
