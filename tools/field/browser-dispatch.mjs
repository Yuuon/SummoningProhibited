import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// Pinned S histories (including arguments and events), consent receipts and reports.
// verify-dispatch plays each route through the historical consumer as well.
export const expected={
  'despair.r09':{
    readerVersion:'unified-9',
    alternate:'do-engineer do-id-a do-check go-0-1 do-id-b go-1-2 do-capacity identify open do-transfer agree send',
    revisit:'do-id-a go-0-1 do-id-b go-1-2 do-capacity identify open go-2-0 do-engineer do-check go-0-2 do-transfer go-2-1 go-1-2 agree send',
    primaryHash:'6401df504c2570b00dc615ed7256dcf6cc0d40794b822235a650fb789a7fc5a8',
    alternateHash:'24acda47260f93e3305f0f14004c788ffa08c664bf9450f37b66d611e94ab831',
    revisitHash:'9e756c45bbb59b45b1389eac5029a4ef42c11731d75180654f8362c9f8acb944',
  },
  'cult.r04':{
    readerVersion:'unified-32',
    alternate:'go-0-1 do-id-a do-id-b go-1-2 identify open do-meet go-2-1 do-rotation go-1-0 do-ration go-0-2 do-rescue agree send',
    revisit:'go-0-2 do-meet go-2-1 do-rotation go-1-0 do-ration go-0-2 do-rescue go-2-1 do-id-b do-id-a go-1-2 identify open agree send',
    primaryHash:'b70294a3b1f06dc1c08142429f0f920e5c89b1cab752f73f2affabd058223d0a',
    alternateHash:'00af0872ec3b678ed1452f820c241fb94af7bacdb72241b7ddbaa015ca86cfe7',
    revisitHash:'e710d651e6630c55754ea59ef91981b9e52d0551588fde2a52ab391fd93b90c3',
  },
};

export function checkStep({localHandoff:h,fieldwork},f,{id,args,event},before) {
  const {id:ruleId,at,dispatchAt,hotspot,subject,collaborator}=h;
  const {revision,localHandoffState:{ready,complete}}=f;
  const prior=action=>1+before.history.findIndex(e=>e.id===action);
  assert.equal(f.elapsed-before.elapsed,event.type==='returned'?0:1);
  if(event.type==='collaborator-ready') {
    assert(!before.localHandoffState.ready&&dispatchAt!==at);
    assert.deepEqual([before.position,args],[dispatchAt,{targetId:hotspot,handoffId:ruleId,collaboratorId:collaborator}]);
    assert.deepEqual(ready,{ruleId,collaboratorId:collaborator,at,dispatchAt,hotspotId:hotspot,sourceFact:h.ready.fact,revision});
    assert.deepEqual(event,{type:'collaborator-ready',target:hotspot,variant:ruleId,at:dispatchAt,readiness:ready,facts:[h.ready.fact]});
  } else assert.deepEqual(ready,before.localHandoffState.ready);
  if(event.type==='researched') {
    const located=h.receiverInput&&h.evidenceInputs.some(r=>r.actionId===id);
    assert.equal(Object.hasOwn(event,'at'),!!located);
    if(located) assert.equal(event.at,before.position);
  }
  if(event.type==='local-handoff-completed') {
    assert(!before.localHandoffState.complete&&before.position===at);
    const inputs=h.evidenceInputs.map(({actionId,fact})=>{
      const {at,target}=fieldwork.topics.find(t=>t.records.includes(fact));
      const revision=prior(actionId);
      assert(revision>0&&before.evidence.includes(fact));
      return {actionId,fact,at,target,revision};
    });
    const target=dispatchAt?subject:hotspot;
    assert.deepEqual(args,{targetId:target,handoffId:ruleId,...(dispatchAt?{collaboratorId:collaborator}:{})});
    if(dispatchAt) assert(ready&&before.verified===subject&&prior('negotiate:'+subject));
    else assert.equal(inputs[2].fact,h.receiverInput);
    assert.deepEqual(complete,{ruleId,at,revision,sourceFact:h.complete.fact,...(dispatchAt?{
      subjectId:subject,collaboratorId:collaborator,participants:['investigator',collaborator,subject],
      readyRevision:ready.revision,evidenceRevisions:Object.fromEntries(inputs.map(r=>[r.fact,r.revision])),
    }:{hotspotId:hotspot,inputs})});
    assert.deepEqual(event,{type:'local-handoff-completed',target,variant:ruleId,at,handoff:complete,facts:[h.complete.fact]});
  } else assert.deepEqual(complete,before.localHandoffState.complete);
  if(event.type==='agreed') {
    assert(!before.consentReceipt&&before.verified===subject&&before.position===at&&prior('negotiate:'+subject));
    assert.deepEqual(event,{type:'agreed',target:subject,offer:args.offerId,handoffRevision:complete.revision});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:event.offer,
      elapsed:f.elapsed,revision,handoffRevision:complete.revision});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(event.type==='returned') {
    assert.equal(before.consentReceipt.revision,revision-1);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:before.consentReceipt.offerId});
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const world=f=>round.packs.get(f.caseId).world;
  const checks={
    initial:f=>assert.deepEqual(f.localHandoffState,world(f).localHandoff.dispatchAt?{ready:null,complete:null}:{complete:null}),
    step:(f,last,before)=>checkStep(world(f),f,last,before),
  };
  return ['primary','alternate','revisit'].map(name=>({round,name,checks}));
}

export function sample(source,audit) {
  const inputs=readSample(source,audit,expected);
  const visits=Object.fromEntries(Object.entries(expected).map(([id,r])=>[id,{...r,alternate:r.revisit}]));
  for(const [id,path] of readSample(source,audit,visits).routes) inputs.routes.get(id).revisit=path.alternate;
  return rounds(inputs);
}

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  await playRounds(pw,chrome,await sample(source,audit));
}
