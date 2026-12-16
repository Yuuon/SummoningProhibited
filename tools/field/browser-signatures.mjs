import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Both action orders and the resulting history, consent and report from 349f641.
export const expected={
  'triumph.r04':{
    readerVersion:'unified-28',
    primary:'act_inspect_army_seal act_inspect_shortage_list e-clinic-archive act_inspect_modest_merit act_inspect_allotment_ledger e-archive-commissariat act_complete_kin_signoff e-commissariat-clinic act_execute_clinic_handover act_identify_hero act_talk_hero act_confirm_handover_hero act_repatriate_hero',
    alternate:'act_inspect_army_seal e-clinic-archive act_inspect_modest_merit act_inspect_allotment_ledger e-archive-commissariat act_complete_kin_signoff e-commissariat-clinic act_inspect_shortage_list act_identify_hero act_talk_hero act_execute_clinic_handover act_confirm_handover_hero act_repatriate_hero',
    primaryHash:'0670fd0d8d83380a54f0c2f8bd272962b1fa51f7cc065c5953cdd1a2cca3b9b5',
    alternateHash:'993f6a51b95635f8cbc1a5e3afbb422f9b7ae995bc334d4b680634d67fb0a301',
    results:{primary:[12,92],alternate:[12,92]},
  },
  'despair.r07':{
    readerVersion:'unified-24',
    primary:'do-id-a go-0-1 do-seal go-1-2 do-id-b identify open do-quiet do-joint agree send',
    alternate:'do-id-a go-0-2 do-id-b identify open do-quiet go-2-1 do-seal go-1-2 do-joint agree send',
    primaryHash:'a8f7f8ee8c07178b300e5ec362b6507595c2764cb537b210af66fac012408dc3',
    alternateHash:'14e9cc0cba9a5f76604ae7161fd1193633e4123fb86a28f0686824f9dbfff8d3',
    results:{primary:[10,102],alternate:[11,100]},
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.equal(f.undertakingReceipt,null);
  assert.equal(f.priorSignatureReceipt,w.undertaking.priorSignature?null:undefined);
}

function checkStep({world:w,settlement},binding,result,f,{id,args,event},before) {
  const {undertaking:rule,fieldwork:{topics,relocations:[move]},negotiation:{offers:[offer]}}=w;
  const {priorSignature:first}=rule,subject=w.entities.find(e=>e.summoned).id;
  const verb=id.split(':')[0],revision=f.revision,has=fact=>before.evidence.includes(fact);
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const identity=prior('verify:'+subject),opened=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.inventory,{});
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(before.actorPositions[args.targetId]??w.entities.find(e=>e.id===args.targetId).at,before.position);

  if(verb==='read') {
    const t=topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(has)&&!t.hideWith?.some(has));
    const e={type:'researched',target:t.target,variant:t.id,facts:t.records};
    if(rule.readings?.some(r=>r.actionId===id)) e.at=t.at;
    assert.deepEqual([args,event],[{targetId:t.target},e]);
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
  const moved=move&&{type:'relocated',variant:move.id,target:move.target,actors:move.actors,
    from:move.at,to:move.to,facts:[move.resultFact]};
  if(verb==='relocate') {
    assert(move.requires.every(has)&&!move.excludes.some(has)&&move.actors.every(a=>before.actorPositions[a]===move.at));
    assert.deepEqual([id,args,event],[offer.basisAction.actionId,{targetId:move.target,relocationId:move.id},moved]);
    assert.deepEqual(f.actorPositions,{...before.actorPositions,...Object.fromEntries(move.actors.map(a=>[a,move.to]))});
  } else assert.deepEqual(f.actorPositions,before.actorPositions);

  function departure() {
    const n=prior(offer.basisAction.actionId);
    assert(n&&has(move.resultFact)&&move.actors.every(a=>before.actorPositions[a]===move.to));
    assert.deepEqual(before.history[n-1].event,moved);
    return n;
  }
  function reading(r) {
    const n=prior(r.actionId);
    assert(n&&has(r.fact));
    assert.deepEqual(before.history[n-1].event,{type:'researched',target:r.target,at:r.at,
      variant:topics.find(t=>t.records.includes(r.fact)).id,facts:[r.fact]});
    return {...r,revision:n};
  }
  let {priorSignatureReceipt,undertakingReceipt}=before;
  if(verb==='sign') {
    const step=first?.signer===args.targetId?first:rule;
    assert(step.requires.every(has)&&!step.excludes?.some(has)&&!before.consentReceipt&&!undertakingReceipt);
    assert.deepEqual([args,before.position],[{targetId:step.signer,undertakingId:rule.id},step.at]);
    const signed={type:'signed',target:step.signer,undertaking:rule.id,facts:[step.receiptFact]};
    const receipt={undertakingId:rule.id,signerId:step.signer,at:step.at,revision};
    if(first) {
      const [list,ledger]=rule.readings;
      const allocation=reading(ledger);
      Object.assign(receipt,{packSha256:binding.packSha256,bundleSha256:binding.bundleSha256,
        sourceAction:step.sourceAction,source:step.evidenceSource,receiptFact:step.receiptFact,prerequisites:[allocation]});
      if(step===first) assert(!priorSignatureReceipt);
      else {
        assert.deepEqual(priorSignatureReceipt.prerequisites,[allocation]);
        assert.equal(priorSignatureReceipt.revision,prior('sign:'+first.signer));
        Object.assign(receipt,{priorSignatureRevision:priorSignatureReceipt.revision,prerequisites:[reading(list),allocation],
          acceptance:{subjectOfTransfer:rule.subjectOfTransfer,received:true,allocationLocked:true,sealed:true}});
      }
      Object.assign(signed,{at:step.at,signature:receipt});
    } else {
      assert(departure()<revision);
      const t=topics.find(t=>t.records.includes(rule.subjectOfTransfer));
      assert(prior([t.kind,t.target,t.id].join(':')));
    }
    if(step===first) priorSignatureReceipt=receipt;
    else undertakingReceipt=receipt;
    assert.deepEqual(event,signed);
  }
  assert.deepEqual([f.priorSignatureReceipt,f.undertakingReceipt],[priorSignatureReceipt,undertakingReceipt]);
  if(verb==='offer') {
    assert(identity&&identity<opened&&opened<revision&&!before.consentReceipt&&offer.requires.every(has)&&!offer.excludes.some(has));
    assert.equal(undertakingReceipt.revision,prior('sign:'+rule.signer));
    const links=first?{priorSignatureRevision:priorSignatureReceipt.revision,undertakingRevision:undertakingReceipt.revision}:
      {basisRevision:departure()};
    assert.deepEqual(args,{targetId:subject,offerId:offer.id});
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...links});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...links});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    const receipt=before.consentReceipt;
    assert.deepEqual([receipt.revision,receipt.consent,receipt.recipientId,args],[revision-1,true,subject,{targetId:subject}]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.equal(f.report.endingId,receipt.offerId);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    assert.deepEqual([f.elapsed,f.report.score],result);
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const bindings=new Map(rows.map(r=>[r.id,r.binding]));
  return ['primary','alternate'].map(name=>({round,name,checks:{
    initial:f=>initial(round.packs.get(f.caseId),f),
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),bindings.get(f.caseId),routes.get(f.caseId).results[name],f,last,before),
  }}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../signatures-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
