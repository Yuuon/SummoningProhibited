import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent and report from the fixed 349f641 consumer.
export const expected={
  'fall.r04':{
    readerVersion:'unified-35',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-scene go-2-0 do-safe do-voice go-0-2 do-judge agree send',
    primaryHash:'7c77ccc4e1cb198ce4cb84fe230113d6db82c9d27a08931844ede198483ce3be',
    alternateHash:'532b35635aa44aca4ca8ce5e6c0f3eb4168d92a6fc5b9fa093d5249a24168c2f',
    results:{primary:[11,100],alternate:[13,96]},
  },
  'trend.r08':{
    readerVersion:'unified-29',
    alternate:'go-0-1 do-private do-id-b do-id-a identify open go-1-0 do-copy go-0-1 do-check do-destroy agree send',
    primaryHash:'f7a1116b4d879bc50070cddcf26e7b5b836fb5895f6dea8487ab54a85af8158a',
    alternateHash:'7e643c3d5f0e4e4a33cd90b12e821c9a630a82e56d00829eb16c528885c03a45',
    results:{primary:[10,102],alternate:[12,98]},
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  if(w.privateReview) assert.equal(f.privateReviewReceipt,null);
  else assert.deepEqual([f.witnessProtection,f.independentReviewReceipt],[{protection:null,account:null},null]);
}

function checkStep({world:w,settlement},{packSha256,bundleSha256},result,f,{id,args,event},before) {
  const {privateReview:p,witnessProtection:q,negotiation:{materialChecks:[check],offers:[offer]}}=w;
  const {target:subject,at,resultFact}=check;
  const {revision}=f,[verb]=id.split(':'),{targetId:target}=args;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const has=fact=>before.evidence.includes(fact);
  const identityRevision=prior('verify:'+subject),openedRevision=prior('negotiate:'+subject);
  const comparisonRevision=prior(['compare',subject,resultFact].join(':'));
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===target).at,before.position);

  let {witnessProtection,independentReviewReceipt,privateReviewReceipt}=before;
  const protectionRevision=q&&prior(q.protection.actionId);
  if(verb==='protectWitness') {
    const {sourceAction,at,fact,actionId}=q.protection;
    assert(!protectionRevision&&!has(q.refusal)&&!has(q.independentAccount.fact));
    assert.deepEqual([id,args,before.position],[actionId,{targetId:q.protection.target},at]);
    const protection={sourceAction,target,at,resultFact:fact,protectionRevision:revision,packSha256,bundleSha256};
    assert.deepEqual(event,{type:'witness-protected',target,at,protection,facts:[fact]});
    witnessProtection={protection,account:null};
  }
  if(verb==='read') {
    const t=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(has)&&!t.hideWith?.some(has));
    const reading={type:'researched',target,variant:t.id,facts:t.records};
    if(p||!w.identityProof.includes(t.id)) reading.at=t.at;
    if(id===q?.independentAccount.actionId) {
      assert(protectionRevision&&protectionRevision<revision&&!witnessProtection.account);
      assert.deepEqual(before.history[protectionRevision-1].event.protection,witnessProtection.protection);
      const {sourceAction,at,fact}=q.independentAccount;
      reading.account={sourceAction,target,at,resultFact:fact,protectionRevision,accountRevision:revision};
      witnessProtection={...witnessProtection,account:reading.account};
    }
    assert.deepEqual([args,event],[{targetId:t.target},reading]);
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
  function reading({actionId,source,target=source,at,fact}) {
    const revision=prior(actionId);
    assert(revision&&has(fact));
    const {args,event}=before.history[revision-1];
    assert.deepEqual([args.targetId,event.target,event.type,event.at,event.facts],[target,target,'researched',at,[fact]]);
    return revision;
  }
  if(verb==='compare') {
    assert(identityRevision&&identityRevision<openedRevision&&!comparisonRevision);
    assert(check.materials.every(has)&&check.requires.every(has)&&!check.excludes.some(has));
    assert.deepEqual([before.position,args],[at,{targetId:subject,materialIds:check.materials}]);
    const compared={type:'compared',target:subject,variant:resultFact,at,facts:[resultFact]};
    if(p) {
      const condition={...p.condition,revision:reading(p.condition)};
      const inputs=p.inputs.map(row=>({...row,revision:reading(row)}));
      assert(inputs.slice(0,2).every(r=>condition.revision<r.revision&&r.revision<identityRevision));
      compared.privateReview={subject,at,resultFact,revision,identityRevision,openedRevision,inputs,condition,sourceAction:p.sourceAction};
    } else {
      const inspectionRevision=reading(q.inspection),accountRevision=reading(q.independentAccount);
      assert(protectionRevision&&protectionRevision<accountRevision);
      assert.deepEqual(before.history[accountRevision-1].event.account,witnessProtection.account);
      independentReviewReceipt={type:'independent-review-completed',subject,at,resultFact,sourceAction:q.review.sourceAction,
        packSha256,bundleSha256,protectionRevision,accountRevision,inspectionRevision,identityRevision,openedRevision,reviewRevision:revision};
      compared.independentReview=independentReviewReceipt;
    }
    assert.deepEqual(event,compared);
  }
  if(verb==='destroyReviewRecord') {
    assert(comparisonRevision&&has(resultFact)&&!privateReviewReceipt);
    assert.deepEqual(args,{targetId:subject,comparisonRevision});
    const {sourceAction,resultFact:destroyed}=p.disposal;
    privateReviewReceipt={subject,at,sourceAction,record:'review-slip',comparison:resultFact,comparisonRevision,
      packSha256,bundleSha256,revision,resultFact:destroyed,publicRegistration:false};
    assert.deepEqual(event,{type:'review-record-destroyed',target:subject,at,variant:destroyed,
      disposal:privateReviewReceipt,facts:[destroyed]});
  }
  assert.deepEqual([f.witnessProtection,f.independentReviewReceipt,f.privateReviewReceipt],
    [witnessProtection,independentReviewReceipt,privateReviewReceipt]);
  if(verb==='offer') {
    assert(comparisonRevision&&offer.requires.every(has)&&!before.consentReceipt);
    assert.deepEqual(args,{targetId:subject,offerId:offer.id});
    const basis=p?{comparisonRevision,disposalRevision:privateReviewReceipt.revision}:{reviewRevision:comparisonRevision};
    if(p) assert(comparisonRevision===privateReviewReceipt.comparisonRevision&&comparisonRevision<basis.disposalRevision);
    else assert.equal(independentReviewReceipt.reviewRevision,comparisonRevision);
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
  process.env.TMPDIR=mkdtempSync(resolve(source,'../material-review-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
