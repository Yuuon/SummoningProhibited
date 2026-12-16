import assert from 'node:assert/strict';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, signed receipt and report from the fixed consumer at 349f641.
export const expected={
  'lost.r06':{
    readerVersion:'unified-20',
    alternate:'do-id-b go-0-1 do-id-a identify open do-decay do-show do-demo agree send',
    primaryHash:'5967687dccfe15ba995f88f0e830ac328b7a3983f62b74e74187f9f67603e5e2',
    alternateHash:'fba2658643411a1534466d7c8773ed7f9ef259b70b7fdd21c2a961865adabf93',
  },
  'lost.r09':{
    readerVersion:'unified-20',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-cross go-2-0 do-piece go-0-2 do-trial do-recover agree send',
    primaryHash:'5865cb567c787894116014461b6f5f004f655e89c9242fcca19f341778719c05',
    alternateHash:'adcfa6ccdaad6be7b9c13ab32bd124ed65f1f85146345d186661230a8bd8b22c',
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.fieldTrialState,{status:'untried',trial:null,recovery:null});
}

export function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {fieldTrial:rule,negotiation:{materialChecks:[check],offers:[offer]}}=w;
  const {id:trialId,subject,at,comparison,operation,inputs,sample,action,recovery}=rule;
  const {revision}=f,prev=before.fieldTrialState;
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
    assert(!before.evidence.includes(rule.refusal));
  }
  if(verb==='compare') {
    assert.deepEqual(args,{targetId:subject,materialIds:inputs.map(input=>reading(input).fact)});
    assert.deepEqual(event,{type:'compared',target:subject,at,variant:comparison,facts:[comparison]});
  }
  if(verb==='runTrial') {
    const comparisonRevision=prior('compare:'+subject+':'+comparison);
    assert(comparisonRevision>openedRevision&&prev.status==='untried'&&action.requires.every(r=>before.evidence.includes(r)));
    const records=inputs.map(reading);
    assert(records.every(r=>r.revision<comparisonRevision));
    assert.deepEqual(before.history[comparisonRevision-1].args.materialIds,check.materials);
    const trial={trialId,operation,sourceAction:action.sourceAction,subject,at,comparisonRevision,comparison,
      inputs:records,identityRevision,openedRevision,resultFact:action.resultFact,revision};
    if(sample) trial.object={...reading(sample),trialRevision:revision};
    else trial.preview={recipientId:subject,at,policy:'voluntary'};
    assert.deepEqual(args,{targetId:subject,trialId});
    assert.deepEqual(event,{type:'field-trial',target:subject,at,variant:action.resultFact,facts:[action.resultFact],trial});
    assert.deepEqual(f.fieldTrialState,{status:sample?'pending-recovery':'completed',trial,recovery:null});
  } else if(verb==='recoverTrial') {
    const {trial}=prev,trialRevision=trial.revision;
    assert.equal(prev.status,'pending-recovery');
    assert.deepEqual(trial.object,{...reading(sample),trialRevision});
    assert.deepEqual(before.history[trialRevision-1].event.trial,trial);
    const restored={trialId,sourceAction:recovery.sourceAction,at,subject,trialRevision,object:trial.object,
      resultFact:recovery.resultFact,revision};
    assert.deepEqual(args,{targetId:subject,trialId,trialRevision});
    assert.deepEqual(event,{type:'trial-recovered',target:subject,at,variant:recovery.resultFact,
      facts:[recovery.resultFact],recovery:restored});
    assert.deepEqual(f.fieldTrialState,{status:'completed',trial,recovery:restored});
  } else assert.deepEqual(f.fieldTrialState,prev);
  if(verb==='offer') {
    assert(!before.consentReceipt&&prev.status==='completed'&&offer.requires.every(r=>before.evidence.includes(r)));
    const basis={trialRevision:prev.trial.revision,...(sample?{recoveryRevision:prev.recovery.revision}:{})};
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
  assert.equal(rows.length,2);
  const round={...await build({rows,data}),routes};
  const checks={
    initial:f=>initial(round.packs.get(f.caseId),f),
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
