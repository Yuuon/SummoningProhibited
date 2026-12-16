import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent receipt and report from the fixed consumer at 349f641.
export const expected={
  'lost.r12':{
    readerVersion:'unified-21',
    primary:'do-id-a do-stop go-0-1 do-id-b do-waiver identify open do-choice agree send',
    alternate:'do-id-a go-0-1 do-id-b identify open do-waiver go-1-0 do-stop go-0-1 do-choice agree send',
    results:[[9,104],[11,100]],
    primaryHash:'94348bc74fbc7e05a10c11919c20853145889f902b8e82a56f7c4730e20c524d',
    alternateHash:'dde35d6dd8e50dd3d56b66e531f8f5594919208f11afece29ca68966846f1bc2',
  },
  'trend.r12':{
    readerVersion:'unified-21',
    primary:'go-0-1 do-id-b go-1-2 do-id-a do-cancel do-pass identify open do-leave agree send',
    alternate:'go-0-1 do-id-b go-1-2 do-id-a identify open do-cancel do-pass do-leave agree send',
    results:[[10,102],[10,102]],
    primaryHash:'96f260c0ec6baa8a467bb89804d19acbcd405969930f22f8f29e560f98b6452c',
    alternateHash:'574361f50a62b6b99f91839817a2c6b9cc4fc1ab347bff212ffadd8b78b3d672',
  },
  'desire.r11':{
    readerVersion:'unified-26',
    primary:'do-id-a do-chain go-0-1 do-id-b do-original identify open do-compare do-cancel do-audit agree send',
    alternate:'do-id-a go-0-1 do-id-b identify open do-original go-1-0 do-chain go-0-1 do-compare do-cancel do-audit agree send',
    results:[[11,100],[13,96]],
    primaryHash:'f0c324ea0f733b1d0e073563ee9609229eb62bda8141ce3ba24c32b51c6c7d7b',
    alternateHash:'d909981e99218c499b0c3dbd301a1898fc25b82643c23e5e5822e106a828c23e',
  },
  'outsider.r11':{
    readerVersion:'unified-26',
    primary:'do-id-a go-0-1 do-id-b do-fake go-1-2 do-audit do-strip identify open do-receipt agree send',
    alternate:'go-0-2 do-audit go-2-0 do-id-a go-0-1 do-id-b do-fake go-1-2 identify open do-strip do-receipt agree send',
    results:[[11,100],[13,96]],
    primaryHash:'7a1a4636d100216595879ec1148ca5c9ffac8252727bdfec53366a40fab6f5d7',
    alternateHash:'8253701f8e6c8c37cb2fa500ab7d21b32402f7e98b8e22ff0733653782b7ae4c',
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  const [rule]=w.obligations??[],d=w.publicDisclosure;
  assert.deepEqual(f.obligations,rule&&{[rule.relationId]:'active'});
  assert.deepEqual(f.arrangementState,rule?.arrangement&&{release:null,credential:null,confirmation:null});
  assert.deepEqual(f.publicDisclosureState,d&&{[d.recordId]:{publish:null,followup:null}});
  assert.equal(f.accountability,w.accountability?null:undefined);
}

export function checkStep({world:w,settlement},binding,f,{id,args,event},before) {
  const {accountability:a,publicDisclosure:d,refusals,negotiation:{offers:[offer],materialChecks}}=w;
  const [rule]=w.obligations??[],arr=rule?.arrangement,readings=a?.inputs??[arr.evidence];
  const {target:subject,at}=refusals[0],{revision}=f,[verb]=id.split(':');
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const edge=w.links.find(l=>l.id===args.edgeId);
  const releaseId=rule&&['releaseObligation',rule.target,rule.relationId].join(':');
  let {obligations,arrangementState,accountability,publicDisclosureState}=before;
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
    assert(!offer.excludes.some(r=>before.evidence.includes(r)));
  }
  if(verb==='raise') {
    const refusal=refusals.find(r=>id===['raise',subject,r.id].join(':'));
    assert(!refusal.excludes.some(r=>before.evidence.includes(r)));
    assert.deepEqual(event,{type:'refused',target:subject,facts:[refusal.claim]});
  }
  if(verb==='read') {
    const t=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(r=>before.evidence.includes(r)));
    const origin=readings.find(r=>r.actionId===id);
    assert.deepEqual(event,{type:'researched',target:t.target,variant:t.id,facts:t.records,...(origin?{at:t.at}:{})});
  }
  function reading(input) {
    const {actionId,at,target,fact}=input,n=prior(actionId);
    assert(n&&before.evidence.includes(fact));
    assert.deepEqual(before.history[n-1].event,{type:'researched',at,target,variant:fact,facts:[fact]});
    return {...input,revision:n};
  }
  if(verb==='releaseObligation') {
    const {relationId,scope,at,target,resultFact,requires}=rule;
    assert.equal(id,releaseId);
    assert.equal(obligations[relationId],'active');
    assert.deepEqual(args,{targetId:target,relationId});
    assert(requires.every(r=>before.evidence.includes(r)));
    if(a) assert(prior(a.comparison.actionId));
    obligations={[relationId]:'released'};
    const release=arr&&{relationId,target,at,resultFact,sourceAction:arr.sourceAction,revision,
      ...(arr.signedByHotspot?{method:'signed-waiver',signedByHotspot:arr.signedByHotspot}:{method:'cancellation'})};
    if(arr) arrangementState={...arrangementState,release};
    assert.deepEqual(event,{type:'obligation-released',target,relationId,scope,at,materials:requires,revision,
      ...(arr?{release}:{}),facts:[resultFact]});
  }
  if(verb==='issueCredential') {
    const {target,sourceAction,at,fact}=arr.evidence,releaseRevision=prior(releaseId),{relationId}=rule;
    assert(releaseRevision&&releaseRevision===arrangementState.release.revision);
    assert.deepEqual(args,{targetId:target,relationId,releaseRevision});
    const credential={relationId,sourceAction,target,at,resultFact:fact,releaseRevision,revision};
    arrangementState={...arrangementState,credential};
    assert.deepEqual(event,{type:'credential-issued',target,credential,facts:[fact]});
  }
  if(verb==='compare') {
    const [{materials,resultFact}]=materialChecks;
    assert(materials.every(r=>before.evidence.includes(r)));
    assert.deepEqual(args,{targetId:subject,materialIds:materials});
    const compared={type:'compared',at,target:subject,variant:resultFact,facts:[resultFact]};
    if(arr) {
      const releaseRevision=prior(releaseId),evidenceRevision=prior(arr.evidence.actionId);
      assert(releaseRevision&&releaseRevision===arrangementState.release.revision&&evidenceRevision);
      if(arr.evidence.mode==='independent') reading(arr.evidence);
      else assert(evidenceRevision===arrangementState.credential.revision&&evidenceRevision>releaseRevision);
      compared.confirmation={...arr.confirmation,relationId:rule.relationId,releaseRevision,evidenceRevision,revision};
      arrangementState={...arrangementState,confirmation:compared.confirmation};
    } else a.inputs.forEach(reading);
    assert.deepEqual(event,compared);
  }
  if(id===a?.step.actionId) {
    const {contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256}=binding;
    const instance=JSON.stringify([contract,caseId,configId,packVersion,packSha256,readerVersion,bundleSha256,a.id]);
    const {mode,step,responsibleSource,comparison,release}=a,inputs=a.inputs.map(reading);
    accountability={instance,id:a.id,mode,...step,responsibleSource,inputs,revision};
    if(d) Object.assign(accountability,{disclosureRevision:revision,endorsementRevision:inputs[1].revision,
      commandAuthority:'revoked',summoningOrder:'invalidated'});
    else {
      const comparisonRevision=prior(comparison.actionId),releaseRevision=prior(release.actionId);
      assert(inputs.every(i=>i.revision<comparisonRevision)&&comparisonRevision<releaseRevision);
      Object.assign(accountability,{comparison,comparisonRevision,release,releaseRevision,accountableParty:'issuer',
        signatureRevision:inputs[0].revision,deliveryRevision:inputs[1].revision});
      assert.deepEqual(args,{targetId:step.target,relationId:a.id});
      assert.deepEqual(event,{type:'issuer-held-accountable',target:step.target,at:step.at,
        variant:a.id,accountability,facts:[step.fact]});
    }
  }
  if(verb==='publishDisclosure'||verb==='followPublicDisclosure') {
    const publishing=verb==='publishDisclosure',stage=publishing?'publish':'followup';
    const {recordId,method}=d,{target,at,sourceAction,resultFact,resultSource}=d[stage];
    const inputs=d[stage].inputs.map(i=>({...i,revision:prior(i.actionId)}));
    assert(inputs.every(i=>i.revision&&before.evidence.includes(i.fact)));
    if(!publishing) assert.equal(inputs[0].revision,accountability.revision);
    const disclosure={recordId,method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs,
      ...(publishing?{accountability}:{})};
    publicDisclosureState={[recordId]:{...publicDisclosureState[recordId],[stage]:disclosure}};
    assert.deepEqual(args,{targetId:target,recordId});
    assert.deepEqual(event,{type:publishing?'material-disclosed':'public-disclosure-followed-up',
      at,target,variant:recordId,disclosure,facts:[resultFact]});
  }
  assert.deepEqual([f.obligations,f.arrangementState,f.accountability,f.publicDisclosureState],
    [obligations,arrangementState,accountability,publicDisclosureState]);
  if(verb==='offer') {
    assert(!before.consentReceipt&&offer.requires.every(r=>before.evidence.includes(r)));
    const links=arr?{relationId:rule.relationId,releaseRevision:prior(releaseId),evidenceRevision:prior(arr.evidence.actionId),
      obligationOutcome:'released',comparisonRevision:arrangementState.confirmation.revision}:
      d?{disclosureRevision:prior(a.step.actionId),disclosureBasisRevision:publicDisclosureState[d.recordId].followup.revision,
        accountabilityRevision:accountability.revision}:
      {accountabilityRevision:accountability.revision,releaseRevision:prior(releaseId),comparisonRevision:prior(a.comparison.actionId)};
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
    for(const [index,name] of ['primary','alternate'].entries()) {
      const checks={
        initial:f=>initial(round.packs.get(f.caseId),f),
        step(f,last,before) {
          const {binding}=pair.find(r=>r.id===f.caseId);
          checkStep(round.packs.get(f.caseId),binding,f,last,before);
          if(f.report) assert.deepEqual([f.elapsed,f.report.score],routes.get(f.caseId).results[index]);
        },
      };
      samples.push({round,name,checks});
    }
  }
  return samples;
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
