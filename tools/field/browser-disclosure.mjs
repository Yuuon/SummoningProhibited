import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// S at 349f641. Each proof includes all events, the consent receipt and the report.
export const expected={
  'outsider.r12':{
    readerVersion:'unified-5',
    alternate:'do-first do-second go-0-2 do-public go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open do-choice agree send',
    primaryHash:'aaafe6a43b79bb8cb01d7e4ccd123d485bbfb2c3e235707b2970f095f623e5b0',
    alternateHash:'a04acfceac2b84a9f06f6176b45d790112b3999896c53364959158fdf542070a',
  },
  'triumph.r11':{
    readerVersion:'unified-5',
    alternate:'do-witness go-0-2 do-order do-match do-hearing go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open agree send',
    primaryHash:'a41959534d97d0fb8696af1035fef8dae1859efc15d33c72a5df29e13f08bd2b',
    alternateHash:'15e71035733d9d7f233b50157a17e06fa126e76138c698118c8cc889c8bb3bd8',
  },
  'cult.r12':{
    readerVersion:'unified-5',
    alternate:'go-0-1 do-proof do-channel do-speak go-1-2 do-exit go-2-0 do-id-a do-id-b go-0-2 identify open agree send',
    primaryHash:'ddf18359758fd3910077e1b087591507c60e48c7f60637c18751d92645e0ec4e',
    alternateHash:'32ec8be8524a4bde58403a456b33786d94a3391af378e907069f8bc666c724a7',
  },
  'fall.r12':{
    readerVersion:'unified-7',
    alternate:'do-draft go-0-1 do-id-a go-1-2 do-id-b identify open do-statement do-proof do-file do-hearing accept send',
    primaryHash:'67781b59ed99aef4204f22415f15b769108525cf4a0404455eae8a0ffb4bde78',
    alternateHash:'cfc1b31a8dd5f33e14fd31cfffc655b1264ac85f8cdbb22f965d8e288e6cb790',
  },
};

function initial({world:w,start},f) {
  const {recordId,method}=w.publicDisclosure;
  assert.deepEqual([f.position,f.elapsed,f.verified,f.consentReceipt,f.history,f.evidence],[start,0,null,null,[],[]]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.publicDisclosureState,{[recordId]:method==='filed'?{file:null,public:null,hearing:null}:
    method==='hearing'?{prepare:null,publish:null}:{publish:null,followup:null}});
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {publicDisclosure:rule,negotiation:{offers}}=w,{recordId,method,resolutions}=rule;
  const {id:subject,at:site}=w.entities.find(e=>e.summoned);
  const {revision}=f,prev=before.publicDisclosureState[recordId];
  const prior=action=>1+before.history.findIndex(e=>e.id===action);
  const verify=prior('verify:'+subject),open=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.equal(f.elapsed-before.elapsed,event.type==='returned'?0:1);
  assert.equal(f.position,edge?.to??(event.type==='returned'?settlement:before.position));
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===args.targetId).at,before.position);
  const [verb]=id.split(':');
  const operation={
    preparePublicDisclosure:['prepare','public-disclosure-prepared'],
    publishDisclosure:['publish',method==='hearing'?'hearing-dossier-submitted':'material-disclosed'],
    followPublicDisclosure:['followup','public-disclosure-followed-up'],
    fileDisclosureDossier:['file','dossier-filed'],
    publishDossier:['public','dossier-published'],
    verifyDossierHearing:['hearing','dossier-hearing-verified'],
  }[verb];
  if(operation) {
    const [stage,type]=operation,resolution=resolutions?.[stage],step=resolution??rule[stage];
    const {at,target,resultFact,resultSource,sourceAction}=step;
    assert.equal(at,before.position);
    assert.equal(prev[stage],null);
    assert(!step.excludes.some(r=>before.evidence.includes(r)));
    if(step.requiresOpened) assert(before.verified===subject&&verify&&open>verify);
    if(resolution) assert(prev.file&&!prev.public&&!prev.hearing);
    const inputs=step.inputs.map(input=>{
      const revision=prior(input.actionId);
      assert(revision&&before.evidence.includes(input.fact));
      const {event}=before.history[revision-1];
      assert.deepEqual([event.target,event.facts],[input.source,[input.fact]]);
      assert.equal(w.facts.find(r=>r.id===input.fact).source,input.source);
      if(stage==='file') {
        assert.equal(event.at,at);
        if(input.source===subject) {
          assert(verify&&open>verify&&open<revision);
          return {...input,revision,openedRevision:open};
        }
      }
      return {...input,revision};
    });
    const receipt={recordId,method:resolution?stage:method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs,
      ...(resolution?{fileRevision:prev.file.revision}:{})};
    assert.deepEqual(args,{targetId:target,recordId});
    assert.deepEqual(f.publicDisclosureState,{[recordId]:{...prev,[stage]:receipt}});
    assert.deepEqual(event,{type,target,at,variant:recordId,disclosure:receipt,facts:[resultFact]});
  } else assert.deepEqual(f.publicDisclosureState,before.publicDisclosureState);
  if(event.type==='agreed') {
    assert(!before.consentReceipt&&before.verified===subject&&before.position===site&&verify&&open>verify);
    const offer=offers.find(o=>o.id===args.offerId),choice=offer.disclosureResolution;
    assert(offer.requires.every(r=>before.evidence.includes(r)));
    if(resolutions) assert.deepEqual(Object.keys(resolutions).filter(key=>prev[key]),[choice]);
    const basis=choice?{disclosureRecordId:recordId,disclosureMethod:choice,fileRevision:prev.file.revision,
      disclosureRevision:prev[choice].revision,disclosureBasisRevision:prev[choice].revision}:
      {disclosureRevision:prev.publish.revision,disclosureBasisRevision:(rule.followup?prev.followup:prev.publish).revision};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    const {offerId}=before.consentReceipt;
    assert.deepEqual([before.position,before.consentReceipt.revision],[site,revision-1]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offerId});
    assert.equal(f.report.endingId,offerId);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const samples=[];
  assert.equal(rows.length,4);
  for(let i=0;i<rows.length;i+=2) {
    const pair=rows.slice(i,i+2);
    const bytes=new Map(pair.map(({binding:{path}})=>['/'+path,data.get('/'+path)]));
    const round={...await build({rows:pair,data:bytes}),routes};
    const checks={
      initial:f=>initial(round.packs.get(f.caseId),f),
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
