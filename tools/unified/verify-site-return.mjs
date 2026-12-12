import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {siteReturnMappings} from '../story-migration/site-return-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,primaryRoutes,siteReturnPaths} from './routes.mjs';
import {choose,execute,pointers,sha,snapshot} from './verify.mjs';

const id='desire.r10', mapping=siteReturnMappings[id];

// One intentionally weak control for both readers and Chrome. Keep it in
// memory and outside the fixed directory and all browser save slots.
export function ordinarySiteTrial(original,ledger) {
  const {pack,sourceMap}=compileCandidateComparison(original,id,ledger,{
    cells:mapping.cells,sha256:mapping.sha256,field:mapping.field,
    actions:mapping.actions.map(([verb,name])=>[
      ['do-track','do-limit','do-neutral'].includes(name)?'read':name==='do-trial'?'ask':verb,name]),
  });
  const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
  assert.equal(packSha256,'734655bfa9f9173b2a71534bb64716935bc8b325ebb2b016a2501dc577302590');
  const binding={contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    readerVersion:'unified-1',path:'cases/'+pack.id+'.json',packSha256,bundleSha256:digest({packSha256,sourceMap})};
  return {binding,bytes,sourceMap};
}

export async function checkBrowserTrial(page,archive,candidates) {
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const {binding,bytes,sourceMap}=ordinarySiteTrial(await readFile(join(candidates,ledger.candidate.file)),ledger);
  const refs=new Map([...pointers(sourceMap)].map(([key,{id}])=>[id,key]));
  const result=await page.evaluate(async ({binding,text,steps,archive,row})=>{
    const {readCatalog,sha256}=await import('/tools/unified/directory.mjs');
    const {slotKey}=await import('/tools/unified/slots.mjs');
    const {createFixedCaseConsumer}=await import('/tools/unified/consumer-core.mjs');
    const {buildV03Command}=await import('/dist/v03-adapter.mjs');
    const catalog=await readCatalog(), key=slotKey(catalog.rows.get(row));
    if(localStorage.getItem(key)!==archive) throw Error('Archive binding mismatch');
    const make=()=>createFixedCaseConsumer({manifest:[binding],sha256,readPack:()=>new TextEncoder().encode(text)});
    let session=await make().createRun(binding,7);
    for(const id of steps) {
      const view=session.view(), action=view.actions.find(a=>a.id===id&&a.enabled);
      if(!action) throw Error('Unavailable control '+id);
      const result=session.submit(buildV03Command(view,action));
      if(!result.ok) throw Error('Control submission rejected '+id);
      session=await make().loadSave(result.session.raw);
    }
    const weak=JSON.parse(session.raw).state, real=JSON.parse(archive).state;
    const rejected=[];
    for(const revision of [8,9,11,12]) {
      const copy=JSON.parse(archive), index=revision-1, reading=weak.history[index];
      if(reading.event.type!=='researched'||reading.event.facts[0]!==real.history[index].event.facts[0])
        throw Error('Expected ordinary reading at '+revision);
      copy.state.history[index]=reading;
      try { await catalog.consumer().loadSave(JSON.stringify(copy)); }
      catch(error) { if(error.code!=='invalid-save-state') throw error; rejected.push(revision); }
    }
    return {score:weak.report.score,trialRevision:weak.consentReceipt.trialRevision??null,
      rejected,unchanged:localStorage.getItem(key)===archive};
  },{binding,text:bytes.toString(),steps:primaryRoutes[id].map(name=>refs.get(name)),archive,row:id});
  assert.deepEqual(result,{score:96,trialRevision:null,rejected:[8,9,11,12],unchanged:true});
  return result;
}

// Replay the full package against the very same A and legacy sessions,
// including the refusal branches where the preview never becomes available.
export async function verifySiteReturn({build,prior,source,ledger,createSystemExploration,cold,
  legacy,preview,ordinary}) {
  const {directory,read,buildV03Command,slots}=build;
  const row=directory.rows.get(id), {binding}=row, {packSha256,bundleSha256}=binding;
  const pack=JSON.parse(await read(binding.path)), map=await directory.sourceMap(row), refs=pointers(map);
  const runtime=createSystemExploration(pack,{fixedBinding:binding});
  const {agreement,departure}=pack.world.fieldTrial.settlement;
  assert.deepEqual([row.cells,row.producer,row.runtimeSha256,binding.readerVersion,map.source.sha256,
    sha(await read(row.sourceMap)),digest(pack),digest({packSha256,sourceMap:map})],
  ['BO10:BU10','site-return',directory.catalog.runtimeSha256,'unified-39',mapping.sha256,
    row.sourceMapSha256,packSha256,bundleSha256]);
  assert.notEqual(slots.slotKey(row),slots.partialSlotKey(preview.row));
  assert.deepEqual([refs.size,pack.story.nodes.length,Object.keys(map.edges).length],[17,9,6]);
  assert.deepEqual(map.fieldTrial.settlement,{agreement:'/actions/9',departure:'/actions/10',
    trial:'/actions/9/requires/0',response:'/investigation/investigationBeats/agree/0',
    receipt:'/fieldNegotiation/agreements/agree/receipt'});
  for(const [index,action] of source.actions.entries()) {
    const pointer=Object.values(map.actions).find(p=>p.id===action.id);
    assert.equal(pointer.path,'/actions/'+index);
    if(index>=9) for(const key of ['cost','at','target']) assert.equal(pointer[key],pointer.path+'/'+key);
  }
  const {settlement,...prefix}=pack.world.fieldTrial;
  assert.deepEqual(prefix,preview.pack.world.fieldTrial);
  assert.deepEqual(settlement,{agreement:'agree',departure:'send'});
  assert.deepEqual(pack.world.returnSites,[{at:'site2',policy:'voluntary'}]);
  assert.deepEqual(pack.story.receipts.agree,source.fieldNegotiation.agreements.agree.receipt);
  const paths=siteReturnPaths(), main=primaryRoutes[id], first=alternateRoutes[id];
  const commands=new Map();
  const comparable=({revision,position,phase,elapsed,evidence,report})=>[revision,position,phase,elapsed,
    evidence.map(e=>[e.id,e.kind]),report?.endingId,report?.score??report?.breakdown?.total];
  async function run(path,reference) {
    const steps=[await directory.consumer().createRun(binding,7)];
    let old=reference[0][1];
    for(const [i,name] of path.entries()) {
      const session=steps.at(-1), view=session.view(), pick=choose(view,refs,name);
      assert.equal(pick.cost,name===departure?0:1);
      const command=buildV03Command(view,pick), result=session.submit(command);
      commands.set(name,command);
      assert(result.ok,name);
      const current=await cold(directory.consumer,result.session);
      if(reference[i+1]) {
        const [technical,original]=reference[i+1];
        old=original;
        const env=s=>JSON.parse(JSON.stringify(snapshot(s).fieldTrialState,
          (k,v)=>['packSha256','bundleSha256'].includes(k)?undefined:v));
        assert.deepEqual(env(current),env(technical),name);
      } else {
        assert([agreement,departure].includes(name));
        const v=old.view(), submitted=old.submit(legacy.adapter(v,choose(v,new Map(),name)));
        assert(submitted.ok,name);
        old=await cold(legacy.make,submitted.session);
      }
      assert.deepEqual(comparable(current.view()),comparable(old.view()),name);
      steps.push(current);
    }
    return steps;
  }
  const records=[];
  for(const [i,[route,time,score]] of [
    [main,13,96],[paths.early,11,100],[first,14,94],[paths.revisit,13,96],[paths.success,31,60],
  ].entries()) {
    const steps=await run(route,i===4?preview.near[0]:preview.tracks[i]);
    const revision=name=>route.indexOf(name)+1;
    const [ready,consented,end]=steps.slice(-3).map(snapshot);
    assert(!ready.consentReceipt&&!ready.report&&!consented.report);
    const trialRevision=revision('do-trial');
    const siteBasis={trialId:prefix.id,packSha256,bundleSha256,subject:'subject',at:'site2',sourceAction:'do-trial',
      releaseRevision:revision('do-track'),rangeRevision:revision('do-limit'),siteRevision:revision('do-neutral'),
      identityRevision:revision('identify'),openedRevision:revision('open')};
    assert.deepEqual(consented.history.at(-1).event,{type:'agreed',target:'subject',offer:agreement,trialRevision,siteBasis});
    assert.deepEqual(consented.consentReceipt,{recipientId:'subject',consent:true,offerId:agreement,
      elapsed:time,revision:time,trialRevision,siteBasis});
    assert.deepEqual(end.history.at(-1).event,{type:'returned',target:'subject',basis:'voluntary',offer:agreement});
    assert.deepEqual([end.elapsed,end.revision,end.report.score,end.report.outcome],
      [time,time+1,score,source.fieldNegotiation.agreements.agree.outcome]);
    assert.deepEqual(end.fieldTrialState,ready.fieldTrialState);
    assert.deepEqual(end.consentReceipt,consented.consentReceipt);
    records.push(steps);
  }
  const [normal]=records;
  const deny=(session,name,args={})=>{
    const raw=session.raw, choice=commands.get(name);
    const response=session.submit({...choice,revision:session.view().revision,args:{...choice.args,...args}});
    assert(!response.ok&&!response.session,name);
    assert.equal(session.raw,raw);
  };
  for(const [i,name] of [[7,'do-limit'],[6,'do-neutral'],[6,'do-trial'],[11,agreement],[12,departure],
    [12,'do-trial'],[13,agreement]]) deny(normal[i],name);
  deny(normal[12],agreement,{offerId:'other'});
  deny(normal[13],departure,{targetId:'point-site2-3'});
  deny(records[1][7],'do-trial');
  deny(records[1][8],'do-trial');
  for(const [i,branch] of paths.branches.entries()) {
    const steps=await run(branch,preview.tracks[4+i]);
    const s=snapshot(steps.at(-1));
    assert.deepEqual([s.elapsed,s.history.at(-1).event.type,s.consentReceipt],[i?10:7,'refused',null]);
    assert.deepEqual(s.fieldTrialState,snapshot(steps.at(-2)).fieldTrialState);
    let session=steps.at(-1);
    for(const edge of ['go-2-1','go-1-2']) {
      const v=session.view();
      session=await cold(directory.consumer,session.submit(buildV03Command(v,choose(v,refs,edge))).session);
      for(const name of ['do-track','do-limit','do-neutral','do-trial',agreement,departure]) deny(session,name);
      assert.deepEqual(snapshot(session).fieldTrialState,s.fieldTrialState);
    }
  }
  deny(normal[12],'do-refusal0');
  for(const [i,path] of paths.deadlines.entries()) {
    const steps=await run(path,i<5?preview.expired[i]:preview.near[1]);
    const [before,failed]=steps.slice(-2).map(snapshot);
    assert.deepEqual([before.elapsed,failed.phase,failed.elapsed,failed.history.at(-1).event.type],[31,'failed',32,'exhausted']);
    for(const key of ['evidence','fieldTrialState','consentReceipt']) assert.deepEqual(failed[key],before[key]);
    if(i===5) assert.equal(failed.fieldTrialState.trial.revision,31);
  }
  console.log('Full return: four orders, two refusals, six cutoffs and 60-point manual return match legacy',
    sha(normal[14].raw));

  // The consent gate and the return gate must both fail even when the
  // forged state and its event have been edited together at the same revision.
  async function reject(index,edit) {
    const original=normal[index], envelope=JSON.parse(original.raw), state=envelope.state;
    edit(state);
    const cmd=commands.get(index===12?agreement:departure);
    const result=runtime.v03Dispatch(state,{...cmd,revision:index});
    assert(!result.ok&&result.state===state,edit.toString());
    await assert.rejects(directory.consumer().loadSave(JSON.stringify(envelope)),{code:'invalid-save-state'});
  }
  const technical=snapshot(preview.tracks[0][12][0]);
  const other=structuredClone(technical.fieldTrialState);
  assert.equal(other.trial.revision,12);
  assert.notEqual(other.trial.packSha256,packSha256);
  const visits=['go-0-1','go-1-0','go-0-1','go-1-0'];
  const foreign=snapshot((await execute(build,directory.rows.get('lost.r06'),
    [...visits,...primaryRoutes['lost.r06']])).session);
  assert.equal(foreign.fieldTrialState.trial.revision,12);
  assert.equal(foreign.consentReceipt.trialRevision,12);
  for(const index of [12,13]) {
    for(const edit of [
      ...[7,8,10,11].map(i=>s=>{s.history[i]=ordinary.history[i];}),
      s=>{s.fieldTrialState=other;s.history.splice(0,12,...technical.history);},
      s=>{s.fieldTrialState.trial=foreign.fieldTrialState.trial;s.history[11]=foreign.history[11];},
      s=>{s.fieldTrialState.environment.release.sourceAction=s.history[7].event.receipt.sourceAction='do-limit';},
      s=>{s.fieldTrialState.environment.rangeCheck.releaseRevision=s.history[8].event.receipt.releaseRevision=9;},
      s=>{s.fieldTrialState.environment.siteCheck.rangeRevision=s.history[10].event.receipt.rangeRevision=8;},
      s=>{s.fieldTrialState.trial.sourceAction=s.history[11].event.trial.sourceAction='do-neutral';},
      s=>{s.fieldTrialState.trial.preview.stopped=s.history[11].event.trial.preview.stopped=false;},
      s=>{s.fieldTrialState.trial.packSha256=s.history[11].event.trial.packSha256=other.trial.packSha256;},
      s=>{s.fieldTrialState.trial.siteRevision=s.history[11].event.trial.siteRevision=10;},
      s=>{s.history[5].event.target='point-site2-3';},
      s=>{s.evidence.push('refusal0');},
    ]) await reject(index,edit);
  }
  for(const edit of [
    s=>{s.consentReceipt.trialRevision=s.history[12].event.trialRevision=11;},
    s=>{s.consentReceipt.siteBasis.siteRevision=s.history[12].event.siteBasis.siteRevision=9;},
    s=>{s.consentReceipt.siteBasis.packSha256=s.history[12].event.siteBasis.packSha256=other.trial.packSha256;},
    s=>{s.history[12].args.offerId='other';},
    s=>{s.history[12]=ordinary.history[12];},
    s=>{s.consentReceipt=ordinary.consentReceipt;},
    s=>{s.consentReceipt=foreign.consentReceipt;s.history[12]=foreign.history[12];},
  ]) await reject(13,edit);
  await assert.rejects(prior.directory.consumer().loadSave(normal[13].raw),{code:'unsupported-reader'});
  await assert.rejects(directory.consumer().loadSave(preview.tracks[0][12][0].raw),{code:'pack-not-registered'});
  for(const mutate of [
    s=>{s.actions[9].requires=['neutral'];},s=>{s.actions[9].visibleWhen.excludes=[];},
    s=>{s.actions[9].cost=0;},s=>{s.actions[9].afterIdentity=false;},
    s=>{s.investigation.investigationBeats[agreement][0][0]='me';},
    s=>{s.actions[10].at='site1';},s=>{s.actions[10].cost=1;},
  ]) {
    const changed=structuredClone(source);
    mutate(changed);
    const bytes=Buffer.from(json(changed)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/desire\.r10\//);
  }
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,readerVersion:'unified-38'}}),TypeError);
  for(const edit of [
    w=>{delete w.fieldTrial.settlement;},w=>{w.fieldTrial.settlement.agreement='other';},
    w=>{delete w.negotiation.offers[0].fieldTrial;},w=>{w.negotiation.offers[0].requires=['neutral'];},
    w=>{w.returnSites[0].at='site1';},
  ]) {
    const changed=structuredClone(pack);
    edit(changed.world);
    assert.throws(()=>createSystemExploration(changed,{fixedBinding:binding}),TypeError);
  }
  console.log('Full return rejected mismatched sources, same-revision transplants, weak readings and false consent');
}
