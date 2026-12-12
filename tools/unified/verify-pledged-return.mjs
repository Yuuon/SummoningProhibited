import assert from 'node:assert/strict';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {pledgedReturnMappings} from '../story-migration/pledged-return-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {alternateRoutes,pledgedReturnPaths,primaryRoutes} from './routes.mjs';
import {choose,pointers,sha,snapshot} from './verify.mjs';

// Run against the default catalog. Reuse A's exact legacy binding and its
// ordinary-read control, never a save upgraded from the technical prefix.
export async function verifyPledgedReturn({build,prior,legacy,cold,source,ledger,control,createSystemExploration}) {
  const {directory,read,buildV03Command}=build, id='lost.r05';
  const row=directory.rows.get(id), map=await directory.sourceMap(row);
  const {binding}=row, {packSha256,bundleSha256}=binding;
  const pack=JSON.parse(await read(binding.path)), mapping=pledgedReturnMappings[id];
  const {carriedReturn:rule}=pack.world, {offer,departure}=rule.completion;
  const {redemption,restoration}=rule, sign=pack.world.undertaking;
  const instanceId=[packSha256,source.fieldNegotiation.dispute.id,redemption.sourceAction].join(':');
  const runtime=createSystemExploration(pack,{fixedBinding:binding});
  const refs=pointers(map), point=path=>path.slice(1).split('/').reduce((o,key)=>o[key],source);
  assert.deepEqual([binding.readerVersion,row.cells,map.source.sha256,packSha256,bundleSha256],
    ['unified-37','BG5:BM5',mapping.sha256,digest(pack),digest({packSha256,sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[12,10,2]);
  for(const [i,node] of source.actions.entries())
    assert.equal(Object.values(map.actions).find(p=>p.id===node.id).path,'/actions/'+i);
  for(const [command,name,cost] of [['offer:subject:agree',offer,1],['return:subject',departure,0]]) {
    const p=refs.get(command);
    assert.deepEqual([p.id,point(p.at),point(p.target),point(p.identity),point(p.cost),point(p.restoration),point(p.signature)],
      [name,'site1','subject',true,cost,'restored','signed']);
  }
  assert.deepEqual(point(refs.get('offer:subject:agree').settlement),pack.story.receipts[offer].summary);
  const start=[await directory.consumer().createRun(binding,7),await legacy.make().createRun(legacy.binding,7)];
  const commands=new Map(), state=pair=>snapshot(pair[0]);
  const comparable=({revision,position,phase,elapsed,evidence,report})=>[revision,position,phase,elapsed,
    evidence.map(e=>[e.id,e.kind]),report?.endingId,report?.score??report?.breakdown?.total];
  async function walk(path,pair=start) {
    const stages=[pair];
    for(const name of path) {
      const requests=pair.map((session,i)=>{
        const v=session.view();
        return (i?legacy.adapter:buildV03Command)(v,choose(v,i?new Map():refs,name));
      });
      commands.set(name,requests);
      pair=await Promise.all(pair.map((session,i)=>{
        const result=session.submit(requests[i]);
        assert(result.ok,name+' '+JSON.stringify(result.reason));
        return cold(i?legacy.make:directory.consumer,result.session);
      }));
      assert.deepEqual(...pair.map(s=>comparable(s.view())),name);
      const s=state(pair);
      assert.deepEqual(s.inventory,{});
      if(!s.consentReceipt) assert(!s.carriedReturnState.settlement&&!s.carriedReturnState.departure);
      stages.push(pair);
    }
    return stages;
  }
  function deny(pair,name) {
    for(const [i,session] of pair.entries()) {
      const raw=session.raw;
      const result=session.submit({...commands.get(name)[i],revision:session.view().revision});
      assert(!result.ok&&!result.session,name);
      assert.equal(session.raw,raw);
    }
  }
  const {revisit,early,delayed,branches,deadlines,success}=pledgedReturnPaths();
  const routes=[primaryRoutes[id],alternateRoutes[id],revisit,early,delayed,success];
  const tracks=[];
  for(const [i,path] of routes.entries()) {
    const steps=await walk(path), prepared=steps.at(-3), accepted=steps.at(-2), end=steps.at(-1);
    tracks.push(steps);
    const rev=name=>path.indexOf(name)+1, consent=rev(offer), elapsed=consent;
    const s=state(accepted), t=state(end), agreed=s.history.at(-1).event, returned=t.history.at(-1).event;
    const revisions={redemptionRevision:rev(redemption.sourceAction),settlementRevision:consent,undertakingRevision:rev(sign.sourceAction),
      restorationRevision:rev(restoration.sourceAction)};
    const settlement={relation:rule.relation,sourceAction:offer,subject:'subject',at:'site1',instanceId,packSha256,bundleSha256,
      signerId:'point-site1-2',promiseRevision:rev('do-promise'),undertakingRevision:rev('do-signed'),
      redemptionRevision:rev('do-redeem'),restorationRevision:rev('do-restored'),revision:consent};
    assert.equal(s.history[rev('do-signed')-1].event.receipt.target,'point-site1-3');
    assert.equal(s.carriedReturnState.restoration.instanceId,instanceId);
    assert.deepEqual(s.objectHolders,{[instanceId]:'subject'});
    assert.deepEqual(agreed,{type:'agreed',target:'subject',at:'site1',offer,settlement,...revisions});
    assert.deepEqual(s.carriedReturnState.settlement,settlement);
    assert.deepEqual(s.consentReceipt,{recipientId:'subject',consent:true,offerId:offer,elapsed,revision:consent,...revisions});
    assert(!s.report&&!s.carriedReturnState.departure);
    deny(prepared,departure);
    const exit={sourceAction:departure,recipientId:'subject',at:'site1',revision:consent+1,
      consentRevision:consent,settlementRevision:consent,carried:[{instanceId,holderId:'subject',restorationRevision:rev('do-restored')}]};
    assert.deepEqual(returned,{type:'returned',target:'subject',basis:'voluntary',offer,departure:exit});
    assert.deepEqual(t.carriedReturnState.departure,exit);
    assert.deepEqual(end[0].view().carriedDeparture,exit);
    assert.deepEqual([t.carriedReturnState.phase,t.revision,t.elapsed,t.report.score,t.report.endingId],
      ['departed',path.length,elapsed,[100,100,96,96,96,60][i],offer]);
    assert.deepEqual(t.report.outcome,source.fieldNegotiation.agreements[offer].outcome);
  }
  const [main,second]=tracks;
  deny(main[8],offer);
  deny(second[9],offer);
  deny(main[11],offer);
  for(const [i,branch] of branches.entries()) {
    const pair=(await walk(branch)).at(-1);
    assert.deepEqual([state(pair).elapsed,state(pair).carriedReturnState.phase],[i?9:7,i?'redeemed':'pledged']);
    const [,away,back]=await walk(['go-1-0','go-0-1'],pair);
    deny(away,'do-redeem');
    for(const step of ['do-restored','do-signed',offer,departure]) deny(back,step);
  }
  deny(main[8],'do-refusal0');
  deny(second[9],'do-refusal0');
  for(const path of deadlines) {
    const steps=await walk(path), before=state(steps[31]), failed=state(steps[32]);
    assert.deepEqual([failed.phase,failed.elapsed,failed.history.at(-1).event.type],['failed',32,'exhausted']);
    for(const key of ['carriedReturnState','objectHolders','undertakingReceipt','consentReceipt','evidence'])
      assert.deepEqual(failed[key],before[key]);
  }
  console.log('Pledged return: five orders, two refusals, seven cutoffs and 30→31 manual return match legacy',sha(main[12][0].raw));

  // The ordinary-reading control reaches 100 too. Transplant its actual history
  // entries at the two authorization boundaries, before and after cold reload.
  let weak=control.session;
  for(const name of [offer,departure]) {
    const view=weak.view();
    weak=await cold(control.make,weak.submit(buildV03Command(view,choose(view,control.refs,name))).session);
  }
  const ordinary=snapshot(weak);
  assert.equal(ordinary.report.score,100);
  assert(!ordinary.carriedReturnState&&!ordinary.undertakingReceipt);
  await assert.rejects(directory.consumer().loadSave(weak.raw),{code:'pack-not-registered'});
  await assert.rejects(prior.directory.consumer().loadSave(main[11][0].raw),{code:'unsupported-reader'});
  async function forged(index,edit) {
    const envelope=JSON.parse(main[index][0].raw);
    edit(envelope.state);
    await assert.rejects(directory.consumer().loadSave(JSON.stringify(envelope)),{code:'invalid-save-state'});
  }
  function blocked(index,edit,args={}) {
    const s=state(main[index]), command=commands.get(index===10?offer:departure)[0];
    edit(s);
    const result=runtime.v03Dispatch(s,{...command,revision:s.revision,args:{...command.args,...args}});
    assert(!result.ok&&result.state===s);
  }
  for(const index of [10,11]) {
    blocked(index,()=>{},{targetId:sign.signer});
    for(const edit of [
      ...[2,7,9].map(j=>s=>{s.history[j]=ordinary.history[j];}),
      s=>{s.undertakingReceipt.signerId=s.history[9].event.receipt.signerId=sign.actionTarget;},
      s=>{s.undertakingReceipt.promiseRevision=s.history[9].event.receipt.promiseRevision=5;},
      s=>{s.carriedReturnState.restoration.redemptionRevision=s.history[7].event.receipt.redemptionRevision=1;},
      s=>{s.carriedReturnState.instanceId='another';},s=>{s.objectHolders.copy='subject';},
      s=>{s.objectHolders[instanceId]=sign.signer;},s=>{delete s.objectHolders[instanceId];},
      s=>{s.undertakingReceipt=state(second[10]).undertakingReceipt;},
      s=>{s.carriedReturnState.restoration=state(second[10]).carriedReturnState.restoration;},
      s=>{s.evidence.push('refusal0');},
    ]) {
      blocked(index,edit);
      await forged(index,edit);
    }
  }
  for(const edit of [
    s=>{delete s.carriedReturnState.settlement;},s=>{s.history[10]=ordinary.history[10];},
    s=>{s.history[10].event.settlement.instanceId='another';},
    s=>{s.history[10].args.offerId='other';},
    s=>{s.consentReceipt.redemptionRevision=s.history[10].event.redemptionRevision=2;},
    s=>{s.consentReceipt.settlementRevision=s.history[10].event.settlementRevision=10;},
    s=>{s.consentReceipt=state(second[11]).consentReceipt;},
    s=>{s.carriedReturnState.settlement=s.history[10].event.settlement=state(second[11]).carriedReturnState.settlement;},
  ]) {
    blocked(11,edit);
    await forged(11,edit);
  }
  await forged(12,s=>s.carriedReturnState.departure.carried.push(s.carriedReturnState.departure.carried[0]));
  await forged(12,s=>{s.history[11].event.departure.carried[0].holderId=sign.signer;});
  for(const mutate of [
    s=>{s.actions[10].requires.reverse();},s=>{s.actions[10].visibleWhen.excludes=[];},
    s=>{s.actions[10].afterIdentity=false;},s=>{s.actions[10].target=sign.signer;},
    s=>{s.investigation.investigationBeats[offer][0][0]=sign.signer;},
    s=>{s.actions[11].cost=1;},s=>{s.actions[11].at='site0';},
  ]) {
    const changed=structuredClone(source);
    mutate(changed);
    const bytes=Buffer.from(json(changed)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/lost\.r05\//);
  }
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:{...binding,readerVersion:'unified-36'}}),TypeError);
  console.log('Wrong sources, mixed revisions, weak readings and forged departure blocked');
}
