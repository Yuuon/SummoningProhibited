import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Pinned from 349f641. Each proof covers the history, agreement and report.
export const expected={
  'lost.r11':{
    readerVersion:'unified-16',
    alternate:'do-id-a go-0-2 do-id-b identify open go-2-1 do-entry go-1-0 do-time go-0-2 do-order do-repair agree send',
    primaryHash:'e0cb6dccfbe4c2cd1376ef0597a7b006497e69f5256fe754abf6744dc641af7d',
    alternateHash:'5f6fafc1435e4b49cf7fee95c6e760e7c65d84b7af77111a0061be444e28bd46',
  },
  'fall.r06':{
    readerVersion:'unified-16',
    alternate:'go-0-1 do-id-a go-1-2 do-id-b identify open go-2-0 do-clock do-civil go-0-1 do-order go-1-2 do-timeline do-witness agree send',
    primaryHash:'7ab3ebf28bc9de3910a8f0d095e606f7581e8f579bbb5a0fb0b2acfaa026df92',
    alternateHash:'c9d7c348ef7960d7bc4331494837afbe4d5348b74251122905fcd66ccd97e02b',
  },
  'fall.r11':{
    readerVersion:'unified-17',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-appeal go-2-0 do-ink do-origin go-0-2 do-check do-stop agree send',
    primaryHash:'23671a52eae4daf850ab5a3cba1463d660b5d49ea7e6db6458ea2db9c29a24aa',
    alternateHash:'394d594b4a507f52c1b1e7626bbeeec6501721d7feb5fa96d32a35094b50c8a6',
  },
  'pursuit.r11':{
    readerVersion:'unified-17',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-audit do-order go-1-0 do-stamp go-0-1 do-chain go-1-2 do-stop agree send',
    primaryHash:'78728ed39616a8d520dc295a3578eacfe40bf613c38a8edc7128bf4ae0d40d3f',
    alternateHash:'0c4aaaef68780d96161b5fba514a6186ccb37feab7e0c0ab2f5ec8635ec51f82',
  },
};

function initial({world:w,start},f) {
  const [{prevention}]=w.negotiation.materialChecks;
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.preventionState,prevention?{status:'pending',result:null,
    ...(prevention.preserveOriginal?{preservation:null}:{})}:undefined);
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {negotiation:{materialChecks:[check],offers:[offer]},refusals:[refusal]}=w;
  const {target:subject,at,resultFact,witness,prevention}=check;
  const {inputs,conclusion,independent,preserveOriginal,sourceAction}=witness??prevention;
  const {revision}=f,prev=before.preventionState;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const identityRevision=prior('verify:'+subject),openedRevision=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  const [verb]=id.split(':');
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===args.targetId).at,before.position);

  function reading(row) {
    const revision=prior(row.actionId);
    assert(revision&&before.evidence.includes(row.fact));
    const {args,event}=before.history[revision-1];
    assert.deepEqual([args.targetId,event.type,event.target,event.at,event.facts],
      [row.source,'researched',row.source,row.at,[row.fact]]);
    return {...row,revision};
  }
  if(verb==='verify') {
    assert(w.identityProof.every(id=>before.evidence.includes(id)));
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  } else if(verb==='negotiate') {
    assert(identityRevision&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  } else if(!edge&&args.targetId===subject) {
    assert(identityRevision&&openedRevision>identityRevision&&before.verified===subject&&before.position===at);
    assert(!before.evidence.includes(refusal.claim));
  }

  let state=prev;
  if(verb==='read') {
    const topic=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert.equal(topic.at,before.position);
    assert(topic.requires.every(r=>before.evidence.includes(r)));
    const origin=[...inputs,conclusion,independent].find(r=>r?.actionId===id);
    const expected={type:'researched',target:topic.target,variant:topic.id,facts:topic.records};
    if(origin) expected.at=origin.at;
    if(id===conclusion.actionId) {
      const records=inputs.map(reading);
      if(preserveOriginal) {
        assert.equal(prev.preservation,null);
        expected.preservation={original:records[0],actionId:id,at:topic.at,target:topic.target,revision};
        state={...prev,preservation:expected.preservation};
      }
    }
    assert.deepEqual(event,expected);
  }
  if(verb==='compare') {
    const basis={sourceAction,subject,at,resultFact,revision,identityRevision,openedRevision,
      conclusion:reading(conclusion),inputs:inputs.map(reading)};
    assert(basis.inputs.every(r=>r.revision<basis.conclusion.revision));
    if(witness) basis.role=witness.role;
    else {
      assert.deepEqual([prev.status,prev.result],['pending',null]);
      basis.independent=reading(independent);
      if(preserveOriginal) {
        assert.equal(prev.preservation.original.fact,preserveOriginal);
        assert.deepEqual(prev.preservation,before.history[basis.conclusion.revision-1].event.preservation);
        basis.preservationRevision=basis.conclusion.revision;
      }
      state={...prev,status:'prevented',result:basis};
    }
    assert.deepEqual(args,{targetId:subject,materialIds:check.materials});
    assert.deepEqual(event,{type:'compared',target:subject,at,variant:resultFact,facts:[resultFact],
      [witness?'witness':'prevention']:basis});
  }
  if(verb==='raise') {
    assert(refusal.requires.every(r=>before.evidence.includes(r)));
    assert(!refusal.excludes.some(r=>before.evidence.includes(r)));
    assert.deepEqual(event,{type:'refused',target:subject,facts:[refusal.claim]});
    if(prevention) state={...prev,status:'refused'};
  }
  assert.deepEqual(f.preventionState,state);
  if(verb==='offer') {
    const compared=prior('compare:'+subject+':'+resultFact);
    assert(compared>openedRevision&&!before.consentReceipt&&before.evidence.includes(resultFact));
    if(prevention) assert.equal(prev.result.revision,compared);
    const basis={[witness?'witnessRevision':'preventionRevision']:compared};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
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
