import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Digests cover all commands and events, the consent receipt and the report.
// verify-review replays each route against the pinned S consumer.
export const expected={
  'despair.r10':{
    readerVersion:'unified-19',
    alternate:'do-id-a go-0-1 do-id-b identify open do-reserve go-1-0 do-main go-0-1 do-signal do-handoff agree send',
    primaryHash:'1a213403092767f2541c0f2404695b6e14eda64075ac97dd60a56c059049814c',
    alternateHash:'f7f459e6a711bfdf89bc7c3774d8daf18a99114bdac52752a73cc15399080a87',
    revisitHash:'7c9995bb5e0c1407816e5ce13eb5d4cb6cb89942e8de2531b8ee9c24bbf20a36',
  },
  'reform.r09':{
    readerVersion:'unified-19',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open go-2-1 do-fault go-1-0 do-curve go-0-2 do-retest do-rules agree send',
    primaryHash:'5d78958f6b6bc699a1595dd1c5bbd7892de3ff11b1699b8877afcd8bd010dcc1',
    alternateHash:'6da6d38ff59ceb3d37c3af2389806765f22503611da5b5e1b631354c1b13cb31',
    revisitHash:'ee31253f95a8b7a4122dd976dbce61db1dca6ca183e5ee429cfe51941b9430b2',
  },
};

export function revisit({localHandoff:{at,reviewBasis:b},links},primary) {
  const away=links.find(l=>l.from===at),back=links.find(l=>l.from===away.to&&l.to===at);
  return primary.flatMap(id=>[b.conclusion.actionId,b.completion.actionId].includes(id)?
    [id,'move:'+away.id,'move:'+back.id]:[id]);
}

export function checkStep(h,f,{id,args,event},before) {
  const {subject,hotspot,at,reviewBasis:{inputs,conclusion,completion}}=h;
  const {review,complete}=f.localHandoffState;
  const prior=action=>1+before.history.findIndex(e=>e.id===action);
  if(id===conclusion.actionId) {
    assert.deepEqual(before.localHandoffState,{review:null,complete:null});
    assert.deepEqual(review,{ruleId:h.id,...conclusion,revision:f.revision,
      inputs:inputs.map(row=>({...row,revision:prior(row.actionId)}))});
    assert.deepEqual(event.review,review);
    assert.equal(new Set(review.inputs.map(r=>r.source)).size,2);
    for(const r of [...review.inputs,review]) {
      const entry=f.history[r.revision-1];
      assert.deepEqual([entry.id,entry.args,entry.event.type,entry.event.target,entry.event.at,entry.event.facts],
        [r.actionId,{targetId:r.source},'researched',r.source,r.at,[r.fact]]);
    }
  } else assert.deepEqual(review,before.localHandoffState.review);
  if(id===completion.actionId) {
    assert(!before.localHandoffState.complete&&review.revision<f.revision);
    assert.deepEqual(args,{targetId:hotspot,handoffId:h.id,materialIds:[conclusion.fact]});
    assert.deepEqual(complete,{ruleId:h.id,kind:h.kind,hotspotId:hotspot,at,revision:f.revision,
      sourceAction:completion.sourceAction,sourceFact:completion.resultFact,reviewRevision:review.revision,
      ...(h.kind==='subject'?{identityRevision:prior('verify:'+subject),openedRevision:prior('negotiate:'+subject)}:{})});
    if(h.kind==='subject') assert(complete.identityRevision>0&&complete.identityRevision<complete.openedRevision);
    assert.deepEqual(event,{type:'local-handoff-completed',target:hotspot,variant:h.id,at,handoff:complete,facts:[complete.sourceFact]});
  } else assert.deepEqual(complete,before.localHandoffState.complete);
  if(event.type==='agreed') {
    assert(!before.consentReceipt&&before.verified===subject&&before.position===at);
    const revisions={reviewRevision:review.revision,handoffRevision:complete.revision};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:event.offer,...revisions});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:event.offer,elapsed:f.elapsed,revision:f.revision,...revisions});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    assert.equal(before.consentReceipt.revision,f.revision-1);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  for(const [id,path] of routes) path.revisit=revisit(round.packs.get(id).world,path.primary);
  const checks={
    initial:f=>assert.deepEqual(f.localHandoffState,{review:null,complete:null}),
    step(f,last,before) {
      assert.equal(f.elapsed-before.elapsed,last.event.type==='returned'?0:1);
      checkStep(round.packs.get(f.caseId).world.localHandoff,f,last,before);
    },
  };
  return ['primary','alternate','revisit'].map(name=>({round,name,checks}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
