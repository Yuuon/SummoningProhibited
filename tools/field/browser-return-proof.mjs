import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {resolve} from 'node:path';
import {readSample,playRounds} from './browser-departure.mjs';
import {build} from './build.mjs';

// History, consent and report from the fixed 349f641 consumer.
export const expected={
  'despair.r05':{
    readerVersion:'unified-42',
    alternate:['act_inspect_empty_voucher_stub e-ration-logistics act_inspect_bounty_transcript e-logistics-depot',
      'e-depot-berth act_divert_refugee_seat e-berth-walkway act_identify_hero act_talk_hero',
      'act_execute_seat_diversion_walkway act_deal_diverted_seat_hero act_repatriate_hero'].join(' '),
    primaryHash:'90e519d10242db02757ecb7023e8e65e82a199021442854707fa0fdfb3bfd119',
    alternateHash:'8df9845c90ec2ca53f9fe041c74c22e3cfa2b9173024c0dedf2b4a3dd903c724',
    results:{primary:[12,92],alternate:[11,74]},
  },
  'lost.r05':{
    readerVersion:'unified-37',
    alternate:'do-id-a do-stall do-redeem go-0-1 do-id-b identify open do-promise do-signed do-restored agree send',
    primaryHash:'62a73f043366903a88c4b7b92f468c22596fe89df0fa2d0867e8af1641b9a7bb',
    alternateHash:'d3feff3cb61257531bcc957f1f498e24393412626b6709c1e61bc4d6c57c7898',
    results:{primary:[11,100],alternate:[11,100]},
  },
  'desire.r10':{
    readerVersion:'unified-39',
    alternate:'go-0-1 do-track do-limit go-1-2 do-neutral go-2-1 do-id-b go-1-0 do-id-a go-0-2 identify open do-trial agree send',
    primaryHash:'8688a15ac912ff915b59d010652a88973d2e009d7b88b9046b596ffaeba07ac3',
    alternateHash:'bb079d0f35647716c9479cb4066bc918abf37f14dcec0ee1c07f41cb13cca218',
    results:{primary:[13,96],alternate:[14,94]},
  },
};

function initial({start,world:w},f) {
  assert.deepEqual([f.position,f.elapsed,f.revision,f.verified,f.consentReceipt,f.history,f.evidence,f.inventory],
    [start,0,0,null,null,[],[],{}]);
  assert.deepEqual(f.actorPositions,Object.fromEntries(w.entities.filter(e=>e.kind==='person').map(e=>[e.id,e.at])));
  if(w.carriedReturn) assert.deepEqual([f.carriedReturnState.phase,f.objectHolders,f.undertakingReceipt],['pledged',{},null]);
  if(w.fieldTrial) assert.deepEqual(f.fieldTrialState,{status:'untried',trial:null,recovery:null,
    environment:{release:null,rangeCheck:null,siteCheck:null}});
  if(w.allocation) assert.deepEqual([f.allocationState,f.transaction],
    [{stock:'undispatched',seats:'unsealed',stranded:null,records:{}},null]);
}

// Check receipts against the actions actually taken, using field-local revisions.
function step({world:w,settlement},binding,route,f,{id,args,event},before) {
  const {carriedReturn:p,fieldTrial:t,allocation:d,undertaking}=w;
  const subject=w.entities.find(e=>e.summoned).id,{revision,consentReceipt:receipt}=f;
  const {targetId:target}=args,verb=id.split(':')[0],edge=w.links.find(l=>l.id===args.edgeId);
  const prior=action=>1+before.history.findIndex(h=>h.id===action);
  const issued=fact=>1+before.history.findIndex(h=>h.event.facts?.includes(fact));
  const identity=prior('verify:'+subject),opened=prior('negotiate:'+subject);
  assert.deepEqual([revision,f.elapsed,f.position,f.inventory,f.actorPositions,f.evidence],
    [before.revision+1,before.elapsed+(edge?.cost??(verb==='return'?0:1)),edge?.to??(verb==='return'?settlement:before.position),
      {},before.actorPositions,[...before.evidence,...(event.facts??[])]]);
  if(edge) assert.deepEqual([edge.from,event],[before.position,{type:'moved',target:edge.id}]);
  else assert.equal(w.entities.find(e=>e.id===target).at,before.position);
  if(verb==='verify') {
    assert(w.identityProof.every(issued)&&!identity);
    assert.deepEqual([args,event],[{targetId:subject,evidenceIds:w.identityProof},{type:'identified',target:subject,outcome:'confirmed'}]);
  }
  if(verb==='negotiate') assert(identity&&!opened&&before.verified===subject&&event.type==='opened');
  const record=event.receipt??event.trial;
  if(record) {
    assert.deepEqual([record.revision,record.at,record.target??record.subject,record.packSha256,record.bundleSha256],
      [revision,before.position,target,binding.packSha256,binding.bundleSha256]);
    const stage=d?.[args.stage]??(t&&[t.release,t.rangeCheck,t.siteCheck,t.action].find(r=>r.resultFact===event.variant))??
      (verb==='sign'?undertaking:verb==='redeemPledge'?p.redemption:p.restoration);
    assert.deepEqual([record.sourceAction,event.facts],[stage.sourceAction,[stage.resultFact??stage.receiptFact??stage.fact]]);
    assert((stage.requires??[]).every(issued)&&!stage.excludes?.some(issued));
  }
  if(p) {
    const {instanceId,phase,restoration,redemption,settlement:deal,departure}=f.carriedReturnState;
    assert.equal(instanceId,[binding.packSha256,p.relation,p.redemption.sourceAction].join(':'));
    assert.equal(phase,departure?'departed':restoration?'restored':redemption?'redeemed':'pledged');
    assert.deepEqual(f.objectHolders,restoration?{[instanceId]:subject}:{});
    if(verb==='redeemPledge') assert.deepEqual([redemption,record.originRevision],[record,issued(p.origin.fact)]);
    if(verb==='restoreProperty') assert.deepEqual([restoration,record.redemptionRevision,record.identityRevision,record.openedRevision],
      [record,redemption.revision,identity,opened]);
    if(verb==='sign') assert.deepEqual([f.undertakingReceipt,record.signerId,record.promiseRevision],
      [record,undertaking.signer,issued(undertaking.promise.fact)]);
    if(verb==='offer') {
      const signed=before.undertakingReceipt.revision;
      assert.equal(restoration.revision<signed,route.name==='primary');
      assert.deepEqual(deal,event.settlement);
      assert.deepEqual([deal.revision,receipt.settlementRevision,receipt.redemptionRevision,receipt.restorationRevision,receipt.undertakingRevision],
        [revision,revision,redemption.revision,restoration.revision,signed]);
    }
    if(verb==='return') assert.deepEqual(departure.carried,[{instanceId,holderId:subject,restorationRevision:restoration.revision}]);
  }
  if(t) {
    const {trial,environment:{release,rangeCheck,siteCheck}}=f.fieldTrialState;
    if(verb==='runTrial') {
      assert.deepEqual(trial.preview,{...t.previewSite,stopped:true,returned:false});
      assert(release.revision<rangeCheck.revision&&rangeCheck.revision<siteCheck.revision&&siteCheck.revision<revision);
      assert(route.name==='primary'?opened<release.revision:siteCheck.revision<identity);
      assert.deepEqual([trial.releaseRevision,trial.rangeRevision,trial.siteRevision,trial.identityRevision,trial.openedRevision],
        [release.revision,rangeCheck.revision,siteCheck.revision,identity,opened]);
    }
    if(verb==='offer') assert.deepEqual([receipt.trialRevision,receipt.siteBasis.siteRevision],[trial.revision,siteCheck.revision]);
  }
  if(d) {
    const {stock,seats,stranded,records}=f.allocationState;
    assert.deepEqual([stock,seats],[records.inspect?(receipt?'received':'ready'):records.dispatch?'dispatched':'undispatched',
      records.preserve?'preserved':records.divert?'reassigned':records.approve?'approved':'unsealed']);
    if(verb==='allocate') assert.deepEqual(records[args.stage],record);
    if(records.divert) assert.deepEqual(stranded,{at:d.divert.at,source:d.divert.source,
      approvalRevision:records.approve.revision,reassignmentRevision:records.divert.revision});
    else assert.equal(stranded,null);
    if(!receipt) assert.equal(f.transaction,null);
    else {
      const preserve=route.name==='primary',plan=preserve?d.delivery.preserve:d.delivery.divert;
      const basis=Object.fromEntries((preserve?['dispatch','inspect','preserve']:['approve','divert']).map(k=>[k,records[k].revision]));
      assert.deepEqual([receipt.offerId,receipt.transferRevision,receipt.allocationBasis,f.transaction.basis,
        f.transaction.payment.assets,f.transaction.seatReleased,f.transaction.stranded],
        [plan.offer,receipt.revision,basis,basis,plan.assets,preserve?true:undefined,preserve?undefined:stranded]);
    }
  }
  if(verb==='offer') {
    assert(identity&&identity<opened&&opened<revision&&!before.consentReceipt);
    assert.deepEqual([target,event.type,event.offer,receipt.recipientId,receipt.consent,receipt.offerId,receipt.revision,receipt.elapsed],
      [subject,'agreed',args.offerId,subject,true,args.offerId,revision,f.elapsed]);
  } else assert.deepEqual(receipt,before.consentReceipt);
  if(verb==='return') {
    assert.deepEqual([target,receipt.revision,event.type,event.offer,f.report.endingId],[subject,revision-1,'returned',receipt.offerId,receipt.offerId]);
    assert.deepEqual(f.report.returnAuthorization,{target:subject,kind:'voluntary',consent:true});
    assert.deepEqual([f.elapsed,f.report.score],route.results[route.name]);
  } else assert.deepEqual([f.phase,f.report],['explore',null]);
}

// AB, BC, CA. The draw determines order, while each case keeps its own path.
export async function rounds({rows,data,routes}) {
  assert.equal(new Set(rows.map(r=>r.id)).size,3);
  const samples=[];
  for(const [i,first] of rows.entries()) {
    const pair=[first,rows[(i+1)%rows.length]];
    const files=pair.map(r=>'/'+r.binding.path);
    const round=await build({rows:pair,data:new Map(files.map(path=>[path,data.get(path)]))});
    round.routes=new Map(pair.map(({id},j)=>[id,{...routes.get(id),name:j?'alternate':'primary'}]));
    const bindings=new Map(pair.map(r=>[r.id,r.binding]));
    samples.push({round,name:pair.map(r=>r.round.scriptId).join('+'),checks:{
      initial:f=>initial(round.packs.get(f.caseId),f),
      step:(f,last,before)=>step(round.packs.get(f.caseId),bindings.get(f.caseId),round.routes.get(f.caseId),f,last,before),
    }});
  }
  return samples;
}

export const sample=(source,audit)=>rounds(readSample(source,audit,expected));

if(import.meta.main) {
  const [source,audit,pw,chrome]=process.argv.slice(2);
  assert(source&&audit&&pw&&chrome,'Expected SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME');
  process.env.TMPDIR=mkdtempSync(resolve(source,'../return-proof-browser-'));
  await playRounds(pw,chrome,await sample(source,audit));
}
