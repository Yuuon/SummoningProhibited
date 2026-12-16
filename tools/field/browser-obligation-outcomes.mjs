import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent and report from the fixed 349f641 consumer.
export const expected={
  'trend.r05':{
    readerVersion:'unified-8',
    primary:'do-id-b do-books go-0-1 do-id-a go-1-2 identify open do-money do-paid agree send',
    alternate:'do-id-b do-books do-empty go-0-1 do-id-a go-1-2 identify open do-exit accept send',
    primaryHash:'60f34a327eb75080d4301c5fa6fef830478c04ae83215aa2e12a6ea3f340b080',
    alternateHash:'aa9f76eac0dfa0508b57da3a1e65ba35c35b35f5c6e1d94a0ff5889c518bc903',
    results:{primary:[10,102],alternate:[10,102]},
  },
  'pursuit.r12':{
    readerVersion:'unified-12',
    primary:'do-id-a do-clean go-0-1 do-id-b do-neutral identify open do-check agree send',
    alternate:'do-clean do-id-a go-0-1 do-id-b identify open do-neutral do-check agree send',
    primaryHash:'6c9edfc67919d976810cd298762a081b88b4aa7a6fa8813ffae166195698afdf',
    alternateHash:'872b3fcc9ed92001f6acccd670679aa47aba4f967ecdf35557e40fbb9dd8c661',
    results:{primary:[9,104],alternate:[9,104]},
  },
};

function initial({world:w,start},f) {
  const [rule]=w.obligations;
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.obligations,{[rule.relationId]:'active'});
  assert.deepEqual(f.contractReceipts,rule.contractSettlement?{}:undefined);
}

function checkStep({world:w,settlement},result,f,{id,args,event},before) {
  const [{relationId,scope,at,target,contractSettlement:contract,resultFact,verifiedBy}]=w.obligations;
  const subject=w.entities.find(e=>e.summoned).id;
  const {revision}=f,[verb]=id.split(':');
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const has=fact=>before.evidence.includes(fact);
  const identity=prior('verify:'+subject),opened=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===args.targetId).at,before.position);

  if(verb==='read') {
    const t=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(has)&&!t.hideWith?.some(has));
    const reading={type:'researched',target:t.target,variant:t.id,facts:t.records};
    if(!w.identityProof.includes(t.records[0])) reading.at=t.at;
    assert.deepEqual([args,event],[{targetId:t.target},reading]);
  }
  if(verb==='verify') {
    assert(w.identityProof.every(has)&&!identity);
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  }
  if(verb==='negotiate') {
    assert(identity&&!opened&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  }
  function reading({actionId,target,at,fact}) {
    const revision=prior(actionId);
    assert(revision&&has(fact));
    const {args,event}=before.history[revision-1];
    assert.deepEqual([args.targetId,event.target,event.type,event.at,event.facts],[target,target,'researched',at,[fact]]);
    return revision;
  }
  let {obligations,contractReceipts}=before;
  if(verb==='releaseObligation'||verb==='settleObligation') {
    const received=verb==='settleObligation',mode=received?'settled':'released';
    assert.deepEqual([before.position,args,obligations[relationId],before.consentReceipt],
      [at,{targetId:target,relationId},'active',null]);
    const change={type:received?'obligation-settled':'obligation-released',target,relationId,scope,at,materials:[],revision,
      facts:[received?contract.resultFact:resultFact]};
    if(contract) {
      const input=received?contract.benefit:contract.shortfall;
      const contractRevision=reading(contract.contract),verificationRevision=reading(input);
      assert(identity&&identity<opened&&contractRevision<verificationRevision&&!has((received?contract.shortfall:contract.benefit).fact));
      change.materials=[input.fact];
      change.contractReceipt={relationId,target,at,mode,received,revision,
        sourceAction:received?contract.sourceAction:contract.releaseAction,resultFact:change.facts[0],contractRevision,verificationRevision};
      contractReceipts={[relationId]:change.contractReceipt};
    } else assert(!identity&&!opened&&!received);
    obligations={[relationId]:mode};
    assert.deepEqual(event,change);
  }
  assert.deepEqual([f.obligations,f.contractReceipts],[obligations,contractReceipts]);

  function association() {
    const [check]=w.negotiation.materialChecks,[release,fact]=check.materials;
    const obligationRevision=prior(['releaseObligation',target,relationId].join(':'));
    const t=w.fieldwork.topics.find(t=>t.records.includes(fact));
    const materialRevision=reading({...t,fact,actionId:[t.kind,t.target,t.id].join(':')});
    assert(obligationRevision&&has(release)&&t.target!==target&&obligations[relationId]==='released');
    assert.equal(before.history[obligationRevision-1].event.revision,obligationRevision);
    return {obligationRelationId:relationId,obligationRevision,materialRevision};
  }
  if(verb==='compare') {
    const [check]=w.negotiation.materialChecks;
    assert(identity&&identity<opened&&check.materials.every(has)&&!check.excludes.some(has));
    assert.deepEqual(args,{targetId:subject,materialIds:check.materials});
    assert.deepEqual(event,{type:'compared',target:subject,variant:verifiedBy,at:check.at,...association(),facts:[verifiedBy]});
  }
  if(verb==='offer') {
    const offer=w.negotiation.offers.find(o=>o.id===args.offerId),obligationOutcome=obligations[relationId];
    assert(opened&&offer.requires.every(has)&&!before.consentReceipt&&!offer.excludes.some(has));
    assert.deepEqual([offer.obligation,offer.obligationOutcome,args],[relationId,obligationOutcome,{targetId:subject,offerId:offer.id}]);
    let basis;
    if(contract) {
      const receipt=contractReceipts[relationId];
      assert.deepEqual(before.history[receipt.revision-1].event.contractReceipt,receipt);
      assert.deepEqual(offer.requires,[receipt.resultFact]);
      basis={obligationRelationId:relationId,obligationOutcome,obligationAt:at,obligationRevision:receipt.revision};
    } else {
      const comparisonRevision=prior(['compare',subject,verifiedBy].join(':'));
      basis={...association(),obligationOutcome,comparisonRevision};
      assert(Math.max(basis.obligationRevision,basis.materialRevision,opened)<comparisonRevision);
    }
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    const receipt=before.consentReceipt;
    assert.deepEqual([receipt.revision,receipt.consent,receipt.recipientId,args],[revision-1,true,subject,{targetId:subject}]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:receipt.offerId});
    assert.equal(f.report.endingId,receipt.offerId);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    assert.deepEqual([f.elapsed,f.report.score],result);
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  return ['primary','alternate'].map(name=>({round,name,checks:{
    initial:f=>initial(round.packs.get(f.caseId),f),
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),routes.get(f.caseId).results[name],f,last,before),
  }}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../obligation-outcomes-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
