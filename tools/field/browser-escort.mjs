import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// S at 349f641. The hashes cover the full history, consent receipt and report.
export const expected={
  'despair.r08':{
    readerVersion:'unified-27',
    alternate:'do-official do-id-a go-0-1 do-mark go-1-0 do-guide go-0-2 do-id-b identify open do-verify do-evacuate agree send',
    primaryHash:'86d00d92b7b357a0522f8e53e5586d20caca6902d2004787364c377efab0137c',
    alternateHash:'1f50682e90382a29cfea4984f326e96e241d1461dcc57a1437c517e3b12f98af',
  },
  'pursuit.r04':{
    readerVersion:'unified-14',
    alternate:'do-id-a go-0-2 do-id-b identify open do-rescue go-2-1 do-local go-1-0 do-clear go-0-2 do-safe agree send',
    primaryHash:'3d37786dedae72ac1b053c08e02009ce52d23ee23c960c943d2981918830a320',
    alternateHash:'9e232cd90b7e63ac848710fea918cecc0487a7767a2ac765c33e0b2026c28fdd',
  },
};

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {localHandoff:h,obligations:[release]=[],links}=w;
  const {subject,at,hotspot,reviewBasis:b}=h,{revision,localHandoffState:{review,complete}}=f;
  const prior=action=>1+before.history.findIndex(e=>e.id===action);
  const edge=links.find(l=>l.id===args.edgeId);
  assert.equal(f.elapsed-before.elapsed,event.type==='returned'?0:1);
  assert.equal(f.position,edge?.to??(event.type==='returned'?settlement:before.position));
  if(event.at) assert.equal(event.at,before.position);
  if(edge) assert.equal(edge.from,before.position);
  if(b) {
    const {actor,invite}=b.escort,inviteRevision=prior(invite);
    const follows=edge&&inviteRevision&&!before.localHandoffState.review;
    assert.deepEqual(f.actorPositions,{[subject]:at,[actor]:follows?edge.to:before.actorPositions[actor]});
    if(edge) assert.deepEqual(event,{type:'moved',target:edge.id,
      ...(follows?{outcome:'escorted',escort:{actor,inviteRevision}}:{})});
    if(id===b.conclusion.actionId) {
      assert.equal(before.actorPositions[actor],at);
      const moveRevisions=before.history.flatMap((e,i)=>i>=inviteRevision&&e.event.type==='moved'?[i+1]:[]);
      assert(inviteRevision&&moveRevisions.length);
      assert.deepEqual(review,{ruleId:h.id,...b.conclusion,revision,escort:{actor,inviteRevision,moveRevisions,at},
        inputs:b.inputs.map(r=>({...r,revision:prior(r.actionId)}))});
      assert.deepEqual(event.review,review);
    } else assert.deepEqual(review,before.localHandoffState.review);
  } else if(event.type==='obligation-released') {
    const {target,at,scope,relationId,requires:materials,resultFact}=release;
    assert.equal(before.obligations[relationId],'active');
    assert(materials.every(fact=>before.history.some(e=>e.event.type==='researched'&&e.event.facts.includes(fact))));
    assert.deepEqual(args,{targetId:target,relationId});
    assert.deepEqual(event,{type:'obligation-released',target,at,scope,relationId,materials,revision,facts:[resultFact]});
    assert.deepEqual(f.obligations,{[relationId]:'released'});
  } else assert.deepEqual(f.obligations,before.obligations);
  if(event.type==='local-handoff-completed') {
    assert(!before.localHandoffState.complete&&before.position===at);
    const base={ruleId:h.id,hotspotId:hotspot,at,revision,sourceFact:h.complete.fact};
    assert.deepEqual(args,{targetId:hotspot,handoffId:h.id,...(b?{materialIds:[b.conclusion.fact]}:{})});
    if(b) {
      const identityRevision=prior('verify:'+subject),openedRevision=prior('negotiate:'+subject);
      assert(before.verified===subject&&identityRevision&&identityRevision<openedRevision&&review.revision<revision);
      assert.deepEqual(complete,{...base,kind:h.kind,sourceAction:b.completion.sourceAction,
        reviewRevision:review.revision,identityRevision,openedRevision});
    } else {
      assert.equal(before.obligations[release.relationId],'released');
      const inputs=h.evidenceInputs.map(({actionId,fact})=>{
        const revision=prior(actionId),{at,target,facts}=before.history[revision-1].event;
        assert.deepEqual(facts,[fact]);
        return {actionId,fact,at,target,revision};
      });
      assert.deepEqual(complete,{...base,inputs});
    }
    assert.deepEqual(event,{type:'local-handoff-completed',target:hotspot,variant:h.id,at,handoff:complete,facts:[base.sourceFact]});
  } else assert.deepEqual(complete,before.localHandoffState.complete);
  if(event.type==='agreed') {
    assert(!before.consentReceipt&&before.verified===subject&&before.position===at&&prior('negotiate:'+subject));
    const revisions={handoffRevision:complete.revision,...(b?{reviewRevision:review.revision}:{})};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:args.offerId,...revisions});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:args.offerId,elapsed:f.elapsed,revision,...revisions});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    assert.deepEqual([before.position,before.consentReceipt.revision],[at,revision-1]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:before.consentReceipt.offerId});
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const checks={
    initial(f) {
      const {world:w}=round.packs.get(f.caseId),release=w.obligations?.[0];
      assert.deepEqual(f.obligations,release?{[release.relationId]:'active'}:undefined);
      assert.deepEqual(f.localHandoffState,release?{complete:null}:{review:null,complete:null});
      assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
    },
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),f,last,before),
  };
  return ['primary','alternate'].map(name=>({round,name,checks}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
