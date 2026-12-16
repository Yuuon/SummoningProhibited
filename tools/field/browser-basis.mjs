import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Each digest covers the history, consent receipt and report from 349f641.
export const expected={
  'desire.r07':{
    readerVersion:'unified-4',
    alternate:'do-id-a do-record go-0-1 do-id-b do-letter do-escort go-1-2 identify do-quiet open do-meet agree send',
    primaryHash:'4eef889067497a1c90ddfdec33e913c3032886b0bccb812f709a08aa218fe83f',
    alternateHash:'c1cf19064287c7a3944ea08ea88a382f70ff7b388e8da80d66b74c44584d0346',
  },
  'cult.r07':{
    readerVersion:'unified-4',
    alternate:'do-id-a go-0-1 do-message do-map go-1-2 do-id-b identify do-alone open do-trust agree send',
    primaryHash:'712e092ff6833dc661b64ed4858ab78c5a8f405bf50006027c77c91e04e16e78',
    alternateHash:'351a0312adf3fcf16899d062bf6ad8392e18a799250d87c136fb42a33853d383',
  },
  'fall.r07':{
    readerVersion:'unified-4',
    alternate:'do-id-a do-piece go-0-1 do-id-b do-notes go-1-2 identify do-clear open do-statement agree send',
    primaryHash:'ac4f3a4042a077cdd2a556292e9aa528f27a6f02efb78c5ada90cbb75a60a952',
    alternateHash:'f9440bb424c489d71ca9320f2daa29fc1ea6e979a84139f5fefdd228ac7bb43a',
  },
  'trend.r07':{
    readerVersion:'unified-4',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 do-schedule go-2-0 do-letter do-leave go-0-2 identify open do-show agree send',
    primaryHash:'4cab2e2166ac5385ffb52f34e55afed53bb04364b37f508082258719c0e3917f',
    alternateHash:'76b2448896fb908878b2459a0fadbba921c458e5408bc7f3cdea4bf964cb5420',
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {negotiation:{identity,offers:[offer],materialChecks:[check]=[]},refusals:[refusal],
    fieldwork:{topics,routes,relocations:[move]}}=w;
  const subject=w.entities.find(e=>e.summoned).id,{basisAction:b}=offer;
  const {revision}=f,[verb]=id.split(':'),{targetId:target}=args;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const verified=prior('verify:'+subject),opened=prior('negotiate:'+subject),basisRevision=prior(b.actionId);
  const has=fact=>before.evidence.includes(fact);
  const positions={...before.actorPositions},here=actor=>positions[actor]===before.position;
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.inventory,{});
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  if(edge) {
    const escort=routes.find(r=>r.id===edge.id)?.moves[0];
    const follows=escort&&here(escort.actor)&&escort.requires.every(has);
    if(follows) positions[escort.actor]=edge.to;
    assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id,...(follows?{outcome:'escorted'}:{})}]);
  } else {
    assert.equal(positions[target]??w.entities.find(e=>e.id===target).at,before.position);
    for(const fact of event.facts??[]) assert.equal(w.facts.find(e=>e.id===fact).source,target);
  }
  if(verb==='relocate') {
    assert.equal(id,b.actionId);
    assert(!basisRevision&&move.actors.every(here)&&move.requires.every(has)&&!move.excludes.some(has));
    assert.deepEqual([before.position,args,event],[b.at,{targetId:b.target,relocationId:move.id},
      {type:'relocated',target:b.target,variant:move.id,from:b.at,to:move.to,actors:move.actors,facts:[b.fact]}]);
    for(const actor of move.actors) positions[actor]=move.to;
  }
  assert.deepEqual(f.actorPositions,positions);
  if(verb==='verify') {
    assert(here(subject)&&identity.at===before.position&&identity.visibleWith.every(has)&&w.identityProof.every(has));
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  } else if(verb==='negotiate') {
    assert(verified&&!opened&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  } else if(target===subject) {
    assert(verified&&opened>verified&&before.verified===subject&&before.position===identity.at);
  }
  if(verb==='raise') {
    assert(refusal.requires.every(has)&&!refusal.excludes.some(has)&&!basisRevision);
    assert.deepEqual([target,before.position,!!verified,!!opened,event],[refusal.target,refusal.at,refusal.afterIdentity,
      !!refusal.requiresOpened,{type:'refused',target,facts:[refusal.claim]}]);
  }
  if(verb==='read'||verb==='ask') {
    const t=topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(t.at===before.position&&t.requires.every(has)&&!t.hideWith?.some(has));
    assert((t.present??[]).every(here));
    assert.deepEqual(event,{type:'researched',target:t.target,variant:t.id,facts:t.records});
  }
  if(['ask','compare','offer','return'].includes(verb)) {
    assert(basisRevision&&has(b.fact)&&!has(refusal.claim)&&move.actors.every(actor=>positions[actor]===move.to));
    assert.equal(before.history[basisRevision-1].event.type,'relocated');
  }
  if(verb==='compare') {
    assert(check.requires.every(has)&&check.materials.every(has)&&check.at===before.position);
    for(const fact of check.materials) {
      const t=topics.find(t=>t.records.includes(fact));
      const origin=before.history[prior([t.kind,t.target,t.id].join(':'))-1];
      assert.deepEqual([origin.event.type,origin.event.target,origin.event.facts],['researched',t.target,[fact]]);
    }
    assert.deepEqual(args,{targetId:subject,materialIds:check.materials});
    assert.deepEqual(event,{type:'compared',target:subject,at:check.at,variant:check.resultFact,facts:[check.resultFact]});
  }
  if(verb==='offer') {
    const answer=1+before.history.findIndex(h=>h.event.facts?.includes(offer.requires[0]));
    assert(answer>opened&&answer>basisRevision&&!before.consentReceipt&&offer.requires.every(has));
    assert((offer.present??[]).every(here));
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,basisRevision});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,basisRevision});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    assert.deepEqual([before.consentReceipt.revision,before.consentReceipt.basisRevision],[revision-1,basisRevision]);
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
