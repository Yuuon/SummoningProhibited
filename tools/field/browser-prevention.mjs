import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent receipt and report from the fixed consumer at 349f641.
export const expected={
  'uprising.r11':{
    readerVersion:'unified-18',
    alternate:'go-0-1 do-stop do-id-a go-1-0 do-id-b do-raw go-0-2 identify open do-protect do-reveal agree send',
    primaryHash:'a46da2ae6814191faa1b4a830a031bbd7e6a2154f9d3a24f94df73d473a3bffc',
    alternateHash:'2141383c32fd7a09d90fca2fa8fdf7a482c56158d7885df0b41f594a98e2b74f',
  },
  'trend.r04':{
    readerVersion:'unified-18',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 identify open do-receipt go-2-0 do-risk go-0-2 do-stop do-takeover agree send',
    primaryHash:'98bcd5157e7f8f45e811bcd4ab4ee8ce11089f49647b8e976f4b5b1ac8726ad0',
    alternateHash:'53e1f96c5070d2427220e3aef341f41d2004797ebdb855c72f3e5b7ce75707cf',
  },
};

function initial({world:w,start},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.preventionState,{status:'pending',result:null});
  if(w.publicDisclosure) assert.deepEqual(f.publicDisclosureState,{[w.publicDisclosure.recordId]:{publish:null}});
  else assert.deepEqual(f.localHandoffState,{complete:null});
}

function checkStep({world:w,settlement},f,{id,args,event},before) {
  const {publicDisclosure:d,localHandoff:h,negotiation:{materialChecks,offers:[offer]}}=w;
  const check=materialChecks?.[0],stop=d?.prevention??check;
  const prev=before.preventionState;
  const {id:subject,at:site}=w.entities.find(e=>e.summoned);
  const {revision}=f,[verb]=id.split(':'),{targetId:target}=args;
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const has=fact=>before.evidence.includes(fact);
  const verified=prior('verify:'+subject),opened=prior('negotiate:'+subject);
  const edge=w.links.find(l=>l.id===args.edgeId);
  assert.deepEqual([revision,f.elapsed,f.position],[before.revision+1,before.elapsed+(verb==='return'?0:1),
    edge?.to??(verb==='return'?settlement:before.position)]);
  assert.deepEqual(f.evidence,[...before.evidence,...(event.facts??[])]);
  assert.equal(f.verified,verb==='verify'?subject:before.verified);
  assert.deepEqual(f.actorPositions,before.actorPositions);
  assert.deepEqual(f.inventory,{});
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===target).at,before.position);
  if(verb==='read') {
    const topic=w.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===id);
    assert(topic.at===before.position&&topic.requires.every(has)&&!topic.hideWith?.some(has));
    assert.deepEqual(event,{type:'researched',target,variant:topic.id,facts:topic.records,
      ...(w.identityProof.includes(topic.id)?{}:{at:topic.at})});
  }
  if(verb==='verify') {
    assert(w.identityProof.every(has)&&!verified);
    assert.deepEqual(args,{targetId:subject,evidenceIds:w.identityProof});
    assert.deepEqual(event,{type:'identified',target:subject,outcome:'confirmed'});
  }
  if(verb==='negotiate') {
    assert(verified&&!opened&&before.verified===subject);
    assert.deepEqual(event,{type:'opened',target:subject});
  }

  function input(row) {
    const revision=prior(row.actionId);
    assert(revision&&has(row.fact));
    const {args,event}=before.history[revision-1];
    assert.deepEqual([args.targetId,event.target,event.at,event.facts,event.type],
      [row.source,row.source,row.at??w.entities.find(e=>e.id===row.source).at,[row.fact],
        row.fact===stop.resultFact?'site-prevented':'researched']);
    return {...row,revision};
  }
  if(verb==='preventAtSite'||verb==='compare') {
    const {at,resultFact}=stop;
    assert.deepEqual([prev,before.position,target],[{status:'pending',result:null},at,stop.target]);
    assert(!stop.excludes.some(has));
    const record=d?{sourceAction:stop.sourceAction,target,at,resultFact,revision}:
      {sourceAction:check.prevention.sourceAction,subject,at,resultFact,revision,
        identityRevision:verified,openedRevision:opened,inputs:check.prevention.inputs.map(input)};
    if(check) assert(verified&&opened>verified&&before.verified===subject);
    assert.deepEqual(args,d?{targetId:target}:{targetId:subject,materialIds:check.materials});
    assert.deepEqual(event,{type:d?'site-prevented':'compared',target,at,variant:resultFact,prevention:record,facts:[resultFact]});
    assert.deepEqual(f.preventionState,{status:'prevented',result:record});
  } else if(verb==='publishDisclosure'||verb==='completeHandoff') {
    assert.equal(prev.status,'prevented');
    const preventionRevision=prev.result.revision;
    assert.deepEqual(before.history[preventionRevision-1].event.prevention,prev.result);
    assert(has(stop.resultFact)&&!(d?.publish??h.complete).excludes.some(has));
    assert.deepEqual(f.preventionState,{...prev,status:'completed',completionRevision:revision});
    if(d) {
      const {recordId,method,publish}=d,{sourceAction,at,resultFact,resultSource}=publish;
      const inputs=publish.inputs.map(input);
      assert.deepEqual([before.position,target,args,inputs[2].revision],[at,publish.target,{targetId:target,recordId},preventionRevision]);
      const disclosure={recordId,method,stage:'publish',sourceAction,at,target,resultFact,resultSource,revision,
        inputs,credentialRevision:inputs[1].revision,preventionRevision};
      assert.deepEqual(f.publicDisclosureState,{[recordId]:{publish:disclosure}});
      assert.deepEqual(event,{type:'material-disclosed',at,target,variant:recordId,disclosure,facts:[resultFact]});
    } else {
      const {at,id:ruleId,hotspot:hotspotId,complete:{fact:sourceFact}}=h;
      assert.deepEqual([before.position,args,prev.result.resultFact],[at,{targetId:hotspotId,handoffId:ruleId},h.preventionInput]);
      const handoff={ruleId,at,hotspotId,revision,sourceFact,preventionRevision};
      assert.deepEqual(f.localHandoffState,{complete:handoff});
      assert.deepEqual(event,{type:'local-handoff-completed',at,target:hotspotId,variant:ruleId,handoff,facts:[sourceFact]});
    }
  } else assert.deepEqual(f.preventionState,prev);
  if(verb!=='publishDisclosure') assert.deepEqual(f.publicDisclosureState,before.publicDisclosureState);
  if(verb!=='completeHandoff') assert.deepEqual(f.localHandoffState,before.localHandoffState);
  if(verb==='offer') {
    assert(verified&&opened>verified&&offer.requires.every(has)&&!before.consentReceipt);
    assert.deepEqual(args,{targetId:subject,offerId:offer.id});
    const done=d?before.publicDisclosureState[d.recordId].publish:before.localHandoffState.complete;
    assert.deepEqual([prev.status,prev.completionRevision,prev.result.revision],['completed',done.revision,done.preventionRevision]);
    const basis={preventionRevision:prev.result.revision,...(d?
      {disclosureRevision:done.revision,disclosureBasisRevision:done.revision}:{handoffRevision:done.revision})};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    const receipt=before.consentReceipt;
    assert.deepEqual([before.position,receipt.revision,receipt.consent,receipt.recipientId,receipt.preventionRevision,
      receipt.disclosureRevision??receipt.handoffRevision,args],
      [site,revision-1,true,subject,prev.result.revision,prev.completionRevision,{targetId:subject}]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.equal(f.report.endingId,offer.id);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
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
  process.env.TMPDIR=mkdtempSync(resolve(source,'../prevention-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
