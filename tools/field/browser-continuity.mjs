import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent receipt and report from the fixed consumer at 349f641.
export const expected={
  'despair.r11':{
    readerVersion:'unified-22',
    alternate:'do-id-a go-0-1 do-id-b identify open go-1-0 do-plan go-0-1 do-trial do-core do-beacon agree send',
    primaryHash:'8c9fedb7fcb2a627c2358104f442d238456f6c26c60170f9d99d0f6ce448248d',
    alternateHash:'249bb2bed1db6a2c1bdb1693dc04336db2d5e1d9a13f1abbb8866f9305450285',
  },
  'reform.r10':{
    readerVersion:'unified-22',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-backup go-2-1 do-stop do-separate go-1-2 do-drill agree send',
    primaryHash:'3fdac072e7e4d190a684dc2e2b46d6d7d53420ba2b23d682df997e926292a2c8',
    alternateHash:'63d294c8cd0d4366342169251a971d02b54c0ccce9d68ec14651954030f4aae7',
  },
  'reform.r12':{
    readerVersion:'unified-23',
    alternate:'do-id-a do-sketch go-0-1 do-id-b go-1-2 identify open go-2-1 do-manual do-joint go-1-2 do-witness do-seal do-shared agree send',
    primaryHash:'3e4a7f9fdf7b86de56de777773a429bad8812e04a7ebd74c2a8115b2aad57574',
    alternateHash:'16269c699bb060ee114c26de6e442655fac801e0f570239cd699d534e40f730f',
  },
  'fall.r05':{
    readerVersion:'unified-23',
    alternate:'do-id-a go-0-1 do-id-b identify open go-1-0 do-witness do-seal do-letter go-0-1 do-sign agree send',
    primaryHash:'4fdd44f3234ac823a8729efa32d4d4df8b641997ac3b80ba37dd543d88fd3424',
    alternateHash:'41aded6af76b300efdc11999689cf9b38a2c478b0297e078969e5523f3fce717',
  }
};

function initial({world:w,start},binding,f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
  const {continuityCheck:c,witnessedCustody:k}=w;
  const sites=c?[c.isolation,c.verification]:[k.seal];
  const instanceKey=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,
    (c??k).id,...sites.flatMap(step=>[step.at,step.target])]);
  assert.deepEqual(f.continuityState,c&&{instanceKey,status:'initial',isolatedTarget:c.isolation.target,
    retainedTarget:c.verification.target,retained:'unchecked',trial:null,isolation:null,verification:null});
  assert.deepEqual(f.custodyState,k&&{instanceKey,witness:null,seal:null,completion:null});
  assert.equal(f.undertakingReceipt,w.undertaking?null:undefined);
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {continuityCheck:c,witnessedCustody:k,undertaking,refusals:[refusal],negotiation:{offers:[offer]}}=w;
  const {target:subject,at}=refusal,{revision}=f,[verb]=id.split(':');
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const edge=w.links.find(l=>l.id===args.edgeId);
  const readings=k?k.readings:[c.prerequisite,c.independentEvidence].filter(Boolean);
  const state=before.continuityState??before.custodyState,{instanceKey}=state;
  const change={};
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===args.targetId).at,before.position);
  if(verb==='verify') {
    assert(w.identityProof.every(fact=>before.evidence.includes(fact)));
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  } else if(verb==='negotiate') {
    assert(prior('verify:'+subject)&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  } else if(args.targetId===subject) {
    assert(prior('negotiate:'+subject)>prior('verify:'+subject)&&before.verified===subject&&before.position===at);
    assert(!before.evidence.includes(refusal.claim));
  }
  if(verb==='raise') {
    assert(!refusal.excludes.some(r=>before.evidence.includes(r)));
    assert.deepEqual(event,{type:'refused',target:subject,facts:[refusal.claim]});
  }
  if(verb==='read') {
    const t=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(r=>before.evidence.includes(r)));
    const origin=readings.find(r=>r.actionId===id);
    assert.deepEqual(event,{type:'researched',target:t.target,variant:t.id,facts:t.records,...(origin?{at:t.at}:{})});
  }
  function reading({actionId,at,target:source,resultFact:fact}) {
    const revision=prior(actionId);
    assert(revision&&before.evidence.includes(fact));
    assert.deepEqual(before.history[revision-1].event,{type:'researched',at,target:source,variant:fact,facts:[fact]});
    return {actionId,at,source,fact,revision};
  }
  function recorded(slot) {
    const n=prior((c??k)[slot].actionId);
    assert(n&&n===state[slot].revision);
    assert.deepEqual(before.history[n-1].event[c?'continuity':'custody'],state[slot]);
    return n;
  }
  const stage=(c?['trial','isolation','verification']:['witness','seal','completion'])
    .find(slot=>(c??k)[slot]?.actionId===id);
  if(stage) {
    const step=(c??k)[stage],{at,target,sourceAction,resultFact}=step;
    assert.equal(state[stage],null);
    assert(step.requires.every(r=>before.evidence.includes(r))&&!step.excludes.some(r=>before.evidence.includes(r)));
    const record=change[stage]={instanceKey,at,target,sourceAction,resultFact,revision};
    const outcome={target,at,facts:[resultFact]};
    if(c) {
      if(stage==='trial') {
        record.prerequisite=reading(c.prerequisite);
        change.retained='tested';
      } else if(stage==='isolation') {
        if(c.trial) record.trialRevision=recorded('trial');
        else record.prerequisite=reading(c.prerequisite);
        Object.assign(change,{status:'isolated',retained:'pending'});
      } else {
        record.isolationRevision=recorded('isolation');
        if(c.independentEvidence) record.independentEvidence=reading(c.independentEvidence);
        Object.assign(change,{status:'verified',retained:'verified'});
      }
      const type={trial:'continuity-tested',isolation:'function-isolated',verification:'continuity-verified'}[stage];
      assert.deepEqual(args,{targetId:target,continuityInstanceKey:instanceKey,
        ...(stage==='verification'?{isolationRevision:record.isolationRevision}:{})});
      assert.deepEqual(event,{...outcome,type,variant:resultFact,continuity:record});
    } else {
      const participant={role:k.witness.role,sourceAction,at,target};
      if(stage==='witness') Object.assign(record,{participant,inputs:undertaking?[]:readings.map(reading)});
      else {
        record.witnessRevision=recorded('witness');
        if(stage==='seal') Object.assign(record,{object:k.seal.object,...(undertaking?{custodySlipStamped:true}:{})});
        else {
          record.sealRevision=recorded('seal');
          record.mode=k.completion.mode;
          if(undertaking) Object.assign(record,{participant,letter:reading(readings[0])});
          else [record.teams,record.edition]=readings.map(reading);
        }
      }
      if(verb==='sign') {
        const prerequisites=undertaking.sources.map(src=>({...src,revision:prior(src.actionId)}));
        assert.deepEqual(args,{targetId:subject,undertakingId:undertaking.id});
        assert.deepEqual(event,{...outcome,type:'signed',undertaking:undertaking.id,custody:record,
          prerequisiteRevisions:[record.sealRevision,record.letter.revision]});
        assert.deepEqual(f.undertakingReceipt,{kind:undertaking.kind,undertakingId:undertaking.id,signerId:subject,
          at,revision,prerequisites});
      } else {
        const type={witness:'custody-witnessed',seal:'custody-sealed',completion:'custody-shared'}[stage];
        assert.deepEqual(args,{targetId:target,custodyInstanceKey:instanceKey});
        assert.deepEqual(event,{...outcome,type,variant:resultFact,custody:record});
      }
    }
  }
  assert.deepEqual(f.continuityState??f.custodyState,{...state,...change});
  if(verb!=='sign') assert.deepEqual(f.undertakingReceipt,before.undertakingReceipt);
  if(verb==='offer') {
    assert(!before.consentReceipt&&offer.requires.every(r=>before.evidence.includes(r)));
    const links=c?{continuityInstanceKey:instanceKey,prerequisiteRevision:reading(c.prerequisite).revision,
      ...(c.trial?{trialRevision:recorded('trial')}:{independentRevision:reading(c.independentEvidence).revision}),
      isolationRevision:recorded('isolation'),verificationRevision:recorded('verification')}:
      {custodyInstanceKey:instanceKey,witnessRevision:recorded('witness'),sealRevision:recorded('seal'),
        completionRevision:recorded('completion'),...(undertaking?{undertakingRevision:f.undertakingReceipt.revision}:{})};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...links});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...links});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    assert.equal(before.consentReceipt.revision,revision-1);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.equal(f.report.endingId,offer.id);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const samples=[];
  assert.equal(rows.length,4);
  for(let i=0;i<rows.length;i+=2) {
    const pair=rows.slice(i,i+2);
    assert.equal(pair[0].binding.readerVersion,pair[1].binding.readerVersion);
    const bytes=new Map(pair.map(({binding:{path}})=>['/'+path,data.get('/'+path)]));
    const round={...await build({rows:pair,data:bytes}),routes};
    const checks={
      initial:f=>initial(round.packs.get(f.caseId),pair.find(r=>r.id===f.caseId).binding,f),
      step:(f,last,before)=>checkStep(round.packs.get(f.caseId),f,last,before),
    };
    for(const name of ['primary','alternate']) samples.push({round,name,checks});
  }
  return samples;
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
