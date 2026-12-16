import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent receipt and report from the fixed consumer at 349f641.
export const expected={
  'triumph.r12':{
    readerVersion:'unified-33',
    alternate:'do-id-a go-0-1 do-id-b go-1-2 do-clerk do-permit identify open do-refuse do-archive agree send',
    primaryHash:'ee3b5d2b6b8ea4430f85d7e882389af49c7d42bc6da60c5a39056ca2b6827bfb',
    alternateHash:'f19ff4046088749374234eee2d139c2943e188dace39c68322b59e21761a0096',
  },
  'uprising.r12':{
    readerVersion:'unified-15',
    alternate:'go-0-2 do-wire do-connect go-2-0 do-id-b go-0-1 do-id-a go-1-2 identify open go-2-1 do-promise go-1-2 do-public agree send',
    primaryHash:'b9d61336c9a5ef2e1e6ac75f768cd3041bbe28a7d0225e3e4fdaa3671606370b',
    alternateHash:'3bf6af04ab5b10fe12df9a5f65d34701a0082c7f7a19e012f08bef5cdd658f73',
  },
};

function initial({world:w,start},f) {
  const {recordId,method}=w.publicDisclosure;
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  assert.deepEqual(f.publicDisclosureState,{[recordId]:method==='witnessed-statement'?
    {permit:null,contract:null,publish:null,followup:null}:{prepare:null,publish:null}});
}

function checkStep({world:w,settlement},binding,f,{id,args,event},before) {
  const {publicDisclosure:rule,negotiation:{offers:[offer]}}=w;
  const {recordId,method}=rule,witnessed=method==='witnessed-statement';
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
  const prev=before.publicDisclosureState[recordId];
  const operation={
    preparePublicDisclosure:['prepare','public-disclosure-prepared'],
    issueDisclosurePermit:['permit','disclosure-permitted'],
    signWitnessContract:['contract','witness-contract-signed'],
    publishDisclosure:['publish',witnessed?'statement-published':'material-disclosed'],
    followPublicDisclosure:['followup','statement-archived'],
  }[verb];
  if(operation) {
    const [stage,type]=operation,step=rule[stage];
    const {sourceAction,at,resultFact,resultSource}=step;
    assert.deepEqual([prev[stage],before.position,target,args],[null,at,step.target,{targetId:step.target,recordId}]);
    assert(!step.excludes.some(has));
    const inputs=step.inputs.map(input=>{
      const revision=prior(input.actionId);
      assert(revision&&has(input.fact));
      const {event}=before.history[revision-1];
      assert.deepEqual([event.target,event.facts],[input.source,[input.fact]]);
      assert.equal(w.facts.find(r=>r.id===input.fact).source,input.source);
      return {...input,revision};
    });
    const receipt={recordId,method,stage,sourceAction,at,target,resultFact,resultSource,revision,inputs};
    if(witnessed) {
      const {packSha256,bundleSha256,readerVersion}=binding;
      Object.assign(receipt,{packSha256,bundleSha256,readerVersion});
    }
    if(stage==='publish') {
      assert(target===subject&&before.verified===subject&&verified&&opened>verified);
      receipt.openedRevision=opened;
      if(witnessed) Object.assign(receipt,{identityRevision:verified,
        permitRevision:prev.permit.revision,contractRevision:prev.contract.revision});
      else assert(inputs.some(i=>i.revision===prev.prepare.revision));
    }
    if(stage==='followup') {
      assert.equal(target,prev.contract.target);
      Object.assign(receipt,{publicationRevision:prev.publish.revision,contractRevision:prev.contract.revision});
    }
    assert.deepEqual(f.publicDisclosureState,{[recordId]:{...prev,[stage]:receipt}});
    assert.deepEqual(event,{type,target,at,variant:recordId,disclosure:receipt,facts:[resultFact]});
  } else assert.deepEqual(f.publicDisclosureState,before.publicDisclosureState);
  if(verb==='offer') {
    assert(verified&&opened>verified&&offer.requires.every(has)&&!before.consentReceipt);
    assert.deepEqual(args,{targetId:subject,offerId:offer.id});
    const basis={disclosureRevision:prev.publish.revision,disclosureBasisRevision:(witnessed?prev.followup:prev.publish).revision,
      ...(witnessed?{permitRevision:prev.permit.revision,contractRevision:prev.contract.revision}:{})};
    assert.deepEqual(event,{type:'agreed',target:subject,offer:offer.id,...basis});
    assert.deepEqual(f.consentReceipt,{recipientId:subject,consent:true,offerId:offer.id,elapsed:f.elapsed,revision,...basis});
  } else assert.deepEqual(f.consentReceipt,before.consentReceipt);
  if(verb==='return') {
    assert.deepEqual([before.position,before.consentReceipt.revision],[site,revision-1]);
    assert.deepEqual(event,{type:'returned',target:subject,basis:'voluntary',offer:offer.id});
    assert.equal(f.report.endingId,offer.id);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
  } else assert.equal(f.report,null);
}

export async function rounds({rows,data,routes}) {
  const round={...await build({rows,data}),routes};
  const bindings=new Map(rows.map(r=>[r.id,r.binding]));
  const checks={
    initial:f=>initial(round.packs.get(f.caseId),f),
    step:(f,last,before)=>checkStep(round.packs.get(f.caseId),bindings.get(f.caseId),f,last,before),
  };
  return ['primary','alternate'].map(name=>({round,name,checks}));
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../statement-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
