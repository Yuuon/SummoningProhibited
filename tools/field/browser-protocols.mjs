import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind,build} from './build.mjs';
import {digest,sha256} from './producer.mjs';
import {open} from './local-room.mjs';
import {buildV03Command} from '../../dist/v03-adapter.mjs';

const [source,audit,pw,chrome,...scripts]=process.argv.slice(2);
let stage='输入';
function entityKind(w) {
  if(w.fieldwork||w.transfer||w.relief||w.undertaking||w.handoff||!w.negotiation||
     !w.entities.some(e=>e.testimony||e.records)) return;
  if(w.identityProof) return 'entityProof';
  if(w.entities.some(e=>e.summoned&&e.comparisons)&&w.entities.some(e=>e.records&&e.checks)) return 'entityComparison';
}
export async function sample() {
  assert(source&&audit&&pw&&chrome&&scripts.length===2&&new Set(scripts).size===2,
    'Usage: node tools/field/browser-protocols.mjs SOURCE_BUILD AUDIT.jsonl PLAYWRIGHT_MODULE CHROME ROW ROW');
  function pinned(file,hash) {
    const bytes=readFileSync(join(source,'unified',file));
    assert.equal(sha256(bytes),hash,file);
    return bytes;
  }
  const {rows:catalog}=JSON.parse(pinned('catalog.json','c91bb2053b0f79a5ce95c673c2ecdc51e711d6057c39b9fb41257537a28569fb'));
  const table=readFileSync(audit,'utf8').trim().split(/\r?\n/).map(JSON.parse);
  // Fixed ledger and primary-route index at 349f641, independent of admission results.
  assert.equal(digest(table.map(r=>[r.rowId,r.scope,r.category,r.cells,r.routeSha256])),
    '40b2cd08f3b5b915075188955eef6565ed36eef55509b6e01792ab1c708f6e3d','审计原类别或主路线索引不符');
  const rows=[],data=new Map(),routes=new Map(),kinds=new Set();
  for(const scriptId of scripts) {
    stage=scriptId+' 原包及审计';
    const r=table.find(row=>row.rowId===scriptId);
    assert(r?.scope==='full'&&['isolated-candidate','running-reference'].includes(r.ledgerStatus),'暂停或非完整来源');
    const {category,direct:d}=r;
    assert(r.sourceVerified===true&&r.categoryVerified===true&&r.conversion==='unchanged'&&
      d?.passed===true&&d.settled===true&&d.completion&&!d.failure&&!r.failure,'未通过原包直连');
    assert.deepEqual(d.strict,{build:true,registerForAdmission:true});
    const {binding,producer,sourceMap,sourceMapSha256,source:origin,cells}=catalog.find(c=>c.rowId===scriptId);
    const bytes=pinned(binding.path,binding.packSha256),pack=JSON.parse(bytes);
    const map=JSON.parse(pinned(sourceMap,sourceMapSha256));
    assert.deepEqual(r.production,{binding,producer,sourceMap,sourceMapSha256,
      bundle:map.original?'file-manifest':'pack-and-map',verified:true});
    assert.deepEqual([r.cells,d.first,d.caseId],[cells,binding.caseId,binding.caseId]);
    assert.deepEqual([map.row??map.rowId??map.original?.row,map.cells??map.original?.cells,map.source],[scriptId,cells,origin]);
    const entities=entityKind(pack.world);
    if(r.ledgerStatus==='running-reference') {
      const {revision,profile,selector='campaign='+profile,files=map.references}=origin;
      assert(revision&&files[origin.path??origin.file]===origin.sha256&&!r.candidate&&
        (pack.world.handoff||pack.world.procedures||entities==='entityComparison'&&map.original));
      assert.deepEqual(r.source,{kind:r.ledgerStatus,revision,selector,files});
      if(map.original) {
        assert.equal(map.target.selector,'case='+pack.id);
        const entry={id:pack.id,label:pack.title,localPreview:true};
        assert.equal(binding.bundleSha256,digest({[binding.path]:binding.packSha256,'source-map.json':sourceMapSha256,
          'comparison-entry.json':digest(entry)}));
      } else assert.deepEqual(bind(pack,map),binding);
    } else {
      if(entities) assert.equal(entities,'entityProof');
      assert.equal(r.candidateVerified,true);
      assert.deepEqual(r.source,{kind:r.ledgerStatus,...origin});
      for(const k of ['id','file','version','sha256']) assert.equal(r.candidate[k],origin[k],k);
      assert.deepEqual([map.row,map.source,map.target.caseId,bind(pack,map)],[scriptId,origin,pack.id,binding]);
    }
    assert.equal(binding.readerVersion,'unified-1');
    const protocols=['localPassage','undertaking','localHandoff','obligations','transfer','relief',
      'handoff','procedures','carriedReturn','localPublication'].filter(k=>pack.world[k]);
    if(pack.world.fieldwork?.relocations?.length) protocols.push('relocate');
    if(entities) protocols.push(entities);
    assert.equal(protocols.length,1,'缺少唯一现场协议');
    kinds.add(protocols[0]);
    assert.equal(digest(d.actions),r.routeSha256,'主路线不符');
    assert.equal(d.actions.length,r.routeSteps);
    const {subject,endingId,returnAction}=d.completion;
    assert.equal(returnAction,'return:'+subject);
    if(pack.world.handoff) {
      assert.equal(pack.world.handoff.recipient,subject);
      assert.equal(endingId,undefined);
      assert.deepEqual(d.actions.slice(-2),['acknowledge:'+subject,returnAction]);
    } else assert.deepEqual(d.actions.slice(-2),['offer:'+subject+':'+endingId,returnAction]);
    const ids=[map.actions,map.edges].flatMap(list=>Array.isArray(list)?list.map(p=>p.worldId):Object.keys(list));
    assert(new Set(ids).size===ids.length&&d.actions.every(id=>ids.includes(id)));
    routes.set(pack.id,d);
    rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,
      round:{scriptId,category,weight:1,inventoryMode:'shared-field'}});
    data.set('/'+binding.path,bytes);
  }
  stage='两关严格准入';
  assert(kinds.has('localPassage')&&kinds.has('undertaking')||kinds.has('localHandoff')&&kinds.has('obligations')||
    kinds.has('entityProof')&&kinds.has('entityComparison')||
    kinds.has('handoff')&&kinds.has('procedures')||kinds.has('carriedReturn')&&kinds.has('localPublication')||
    kinds.size===2&&[...kinds].every(k=>['relocate','transfer','relief'].includes(k)),
    '现场协议配对不符');
  const round=await build({rows,data});
  assert.equal(round.packs.size,2);
  assert.deepEqual(round.rows,rows);
  return {...round,routes};
}

const action=(view,id)=>view.actions.find(a=>a.id===id);
const receipt=f=>f.localPassageState?.clearance??f.undertakingReceipt??f.localHandoffState?.complete??
  f.transaction??f.reliefRecords?.takeover??f.history.find(h=>h.event.type==='obligation-released')?.event??
  (f.history.find(h=>h.event.type==='relocated')?.event);
function acquired(f,fact,id) {
  const revision=1+f.history.findIndex(h=>h.event.facts?.includes(fact));
  assert(revision&&f.evidence.includes(fact),'缺少实际取得记录 '+fact);
  if(id) assert.equal(f.history[revision-1].id,id);
  return revision;
}

const resolution=w=>w.handoff||w.procedures||w.carriedReturn||w.localPublication;
function entityEvent(w,f,a,view,verb,subject) {
  const {target,args}=a,entity=w.entities.find(e=>e.id===target);
  if(verb==='move') {
    const link=w.links.find(l=>l.id===target);
    assert.deepEqual([link.from,a.cost,args],[f.position,link.cost,{edgeId:target}]);
    const points=view.hotspots.filter(p=>p.id===link.hotspot.id);
    assert.equal(points.length,1);
    const roads=w.links.filter(l=>l.from===f.position&&l.hotspot.id===points[0].id&&action(view,'move:'+l.id));
    assert.deepEqual(points[0].actions,roads.map(l=>'move:'+l.id));
    return {type:'moved',target};
  }
  assert.deepEqual([entity.at,args.targetId],[f.position,target]);
  if(verb==='talk'||verb==='observe') return verb==='talk'?{type:'talked',target,facts:entity.testimony}:
    {type:'observed',target,facts:entity.records};
  if(verb==='compare') {
    const personal=target===subject;
    const pair=(personal?entity.comparisons:entity.checks).find(c=>c.material===args.materialId);
    const source=personal?w.entities.find(e=>e.testimony?.includes(pair.material)):entity;
    acquired(f,pair.material,(personal?'talk:':'observe:')+source.id);
    assert.deepEqual(args,{targetId:target,materialId:pair.material});
    return {type:'compared',target,facts:[pair.result]};
  }
  assert.equal(target,subject);
  if(verb==='verify') {
    const proof=w.identityProof??entity.comparisons.map(p=>p.result);
    assert.deepEqual(args.evidenceIds,proof);
    for(const id of proof) {
      const pair=entity.comparisons?.find(p=>p.result===id);
      acquired(f,id,pair?'compare:'+target+':'+pair.material:'observe:'+w.entities.find(e=>e.records?.includes(id)).id);
    }
    assert.equal(new Set(proof.map(id=>w.facts.find(x=>x.id===id).source)).size,w.identitySources);
    assert.deepEqual([a.label,a.detail,view.identity.suspectId],['核对身份',undefined,null]);
    return {type:'identified',target,outcome:'confirmed'};
  }
  assert.equal(f.verified,subject);
  const {opening,offers}=w.negotiation;
  if(verb==='negotiate') return {type:'opened',target,...(opening?{facts:[opening]}:{})};
  assert(f.history.some(h=>h.event.type==='opened'&&h.event.target===subject));
  if(verb==='offer') {
    const o=offers.find(x=>x.id===args.offerId);
    for(const fact of o.requires) acquired(f,fact);
    return {type:'agreed',target,offer:o.id,...(o.consent?{facts:[o.consent]}:{})};
  }
  assert.equal(verb,'return');
  assert.equal(f.history.at(-1).event.type,'agreed');
  return {type:'returned',target,basis:'voluntary',offer:f.consentReceipt.offerId};
}

function resolutionPrerequisites(w,f,a,verb,subject,here) {
  const {handoff:h,procedures:[p]=[],carriedReturn:c,localPublication:l,negotiation:n}=w;
  const {targetId,materialId,materialIds,optionId,offerId}=a.args;
  if(targetId) assert(here(targetId));
  const check=(target,cost,args={})=>{
    assert.deepEqual([a.args,a.cost],[{targetId:target,...args},cost]);
    assert(!f.consentReceipt&&f.verified===subject);
  };
  if(verb==='compare') {
    if(materialId) {
      acquired(f,materialId);
      assert.deepEqual([a.args,a.cost],[{targetId:subject,materialId},1]);
      return w.entities.find(e=>e.summoned).comparisons.find(r=>r.material===materialId).result;
    }
    const [rule]=n.materialChecks;
    check(subject,rule.cost,{materialIds:rule.materials});
    assert(f.history.some(h=>h.event.type==='opened'&&h.event.target===subject));
    for(const id of materialIds) acquired(f,id);
    return rule.resultFact;
  }
  if(h&&['request','reserve','receive','acknowledge'].includes(verb)) {
    const [target,required,fact,type]={
      request:[subject,null,h.request,'requested'],reserve:[h.attendant,h.request,h.reservation,'reserved'],
      receive:[h.attendant,h.reservation,h.placement,'received'],acknowledge:[subject,h.placement,h.consent,'acknowledged'],
    }[verb];
    check(target,verb==='receive'?h.cost:1);
    if(required) acquired(f,required);
    if(verb==='receive') assert(here(h.beneficiary));
    return {target,type,facts:[fact]};
  }
  if(optionId) {
    const o=p.options.find(o=>o.id===optionId),prepared=verb==='prepareProcedure';
    check(o.handler,prepared?o.prepareCost:o.completeCost,{procedureId:p.id,optionId});
    assert.equal(f.position,o.at);
    acquired(f,n.opening,'negotiate:'+subject);
    for(const id of o.prepareRequires) acquired(f,id);
    if(!prepared) {
      assert(!f.procedureRecords[p.id].effective);
      return acquired(f,o.preparedFact,['prepareProcedure',o.handler,p.id,o.id].join(':'));
    }
  }
  if(verb==='authorizeCarry') {
    check(subject,c.cost,{permitId:c.id});
    assert(f.objectHolders[c.instanceId]===subject&&!Object.hasOwn(f.inventory,c.instanceId));
    return acquired(f,c.compared,'compare:'+subject+':'+c.compared);
  }
  if(verb==='haltPublication'||verb==='resolvePublicationConflict') {
    const stop=verb==='haltPublication';
    check(stop?l.target:subject,stop?l.cost:l.conflict.cost,{publicationId:l.id});
    assert.deepEqual(Object.values(f.localPublicationState.path.outputs),Array(2).fill(stop?'open':'stopped'));
    return stop?acquired(f,l.compared,'compare:'+subject+':'+l.compared):
      acquired(f,l.resultFact,'haltPublication:'+l.target+':'+l.id);
  }
  if(verb==='offer') {
    check(subject,1,{offerId});
    assert(f.history.some(h=>h.event.type==='opened'&&h.event.target===subject));
    const offer=n.offers.find(o=>o.id===offerId);
    for(const id of offer.requires) acquired(f,id);
    const proof=p?f.procedureRecords[p.id].effective:c?f.carriedReturnState.permission:f.localPublicationState.resolution;
    if(p) assert.equal(proof.optionId,offer.procedure.optionId);
    return proof.revision;
  }
  if(verb==='return') {
    assert(f.consentReceipt?.consent&&f.consentReceipt.recipientId===subject&&f.verified===subject);
    assert.deepEqual(a.args,{targetId:subject});
  }
}

function resolutionResult(w,before,f,next,basis) {
  const {id,event:e,args}=f.history.at(-1),{revision}=f;
  const {handoff:h,procedures:[p]=[],carriedReturn:c,localPublication:l}=w;
  const subject=w.entities.find(x=>x.summoned).id;
  assert.deepEqual(f.inventory,before.inventory);
  if(p) assert.equal(f.firstEntrance,before.firstEntrance??w.fieldwork.routes.find(r=>r.id===args.edgeId)?.entrance??null);
  if(e.type==='compared') assert.deepEqual(e.facts,[basis]);
  if(h&&basis&&e.type!=='compared') assert.deepEqual(e,basis);
  if(args.optionId) {
    const option=p.options.find(o=>o.id===args.optionId);
    const record={procedureId:p.id,optionId:option.id,at:option.at,handler:option.handler,revision};
    if(basis) Object.assign(record,{preparedRevision:basis,beneficiaries:p.beneficiaries,
      basis:{evidenceId:option.resultFact,source:w.facts.find(x=>x.id===option.resultFact).source}});
    assert.deepEqual(e,{type:basis?'procedure-effective':'procedure-prepared',at:option.at,target:option.handler,
      procedure:record,facts:basis?[p.effectiveFact,option.resultFact]:[option.preparedFact]});
    const state=f.procedureRecords[p.id];
    assert.deepEqual(basis?state.effective:state.prepared[option.id],record);
  }
  if(c) {
    assert.equal(f.objectHolders[c.instanceId],subject);
    if(args.permitId) {
      const permission={permitId:c.id,instanceId:c.instanceId,holderId:subject,at:c.at,revision,comparedRevision:basis};
      assert.deepEqual(e,{type:'carry-authorized',target:subject,variant:c.id,at:c.at,permission,facts:[c.resultFact]});
      assert.deepEqual(f.carriedReturnState.permission,permission);
    }
    if(e.type==='returned') {
      const departure={recipientId:subject,at:c.at,revision,
        carried:[{instanceId:c.instanceId,holderId:subject,permissionRevision:f.consentReceipt.fieldEffectRevision}]};
      assert.deepEqual(e.departure,departure);
      assert.deepEqual(f.carriedReturnState.departure,departure);
    } else assert.equal(f.carriedReturnState.departure,null);
  }
  if(l) {
    const {pathId,materialId,at,target,conflict}=l,state=f.localPublicationState;
    if(args.edgeId===l.arrival.edgeId) assert.deepEqual(e.publicationOutputs,['print','dispatch'].map(kind=>
      ({pathId,materialId,at,target,kind,delivered:!before.localPublicationState.stop})));
    if(id.startsWith('haltPublication:')) {
      const outputs={print:'stopped',dispatch:'stopped'};
      assert.deepEqual(state.path.outputs,outputs);
      assert.deepEqual(e.stop,{pathId,materialId,at,target,outputs,publicationId:l.id,revision,comparedRevision:basis});
      assert.deepEqual([e.type,e.target,e.facts,state.stop],['publication-stopped',target,[l.resultFact],e.stop]);
    }
    if(id.startsWith('resolvePublicationConflict:')) {
      assert.equal(state.conflict.status,'resolved');
      assert.deepEqual(e.resolution,{conflictId:conflict.id,actor:subject,counterpart:conflict.counterpart,
        materialId,at:conflict.at,revision,stopRevision:basis});
      assert.deepEqual([e.type,e.target,e.facts,state.resolution],
        ['publication-conflict-resolved',subject,[conflict.resultFact],e.resolution]);
    }
  }
  const send='return:'+subject;
  if(e.type==='agreed'||e.type==='acknowledged') {
    const receipt=f.consentReceipt;
    assert.deepEqual([e.target,receipt.recipientId,receipt.consent,receipt.offerId,receipt.revision,receipt.elapsed],
      [subject,subject,true,h?id:e.offer,revision,f.elapsed]);
    if(h) assert.equal(receipt.evidenceId,h.placement);
    else {
      const key=p?'procedureRevision':'fieldEffectRevision';
      assert(basis&&basis<revision);
      assert.deepEqual([receipt[key],e[key]],[basis,basis]);
    }
    assert.deepEqual(next.actions.map(a=>a.id),[send]);
  } else if(id!==send) assert.equal(f.consentReceipt,null);
  if(f.phase==='explore') {
    const available=id=>!!action(next,id)?.enabled;
    assert.equal(available(send),!!f.consentReceipt);
    const local=w.entities.find(x=>x.id===subject).at===f.position&&!f.consentReceipt;
    if(h) assert.equal(available('acknowledge:'+subject),local&&f.evidence.includes(h.placement));
    else for(const offer of w.negotiation.offers) {
      const proof=p?f.procedureRecords[p.id].effective:c?f.carriedReturnState.permission:f.localPublicationState.resolution;
      const ready=!!proof&&(!p||proof.optionId===offer.procedure.optionId);
      assert.equal(available('offer:'+subject+':'+offer.id),local&&ready);
    }
  }
}

// Check actual acquisitions before clicking, then match their revisions to the receipt.
export function prerequisites(w,f,a,view) {
  const {localPassage:p,undertaking:u,negotiation:n,localHandoff:h,obligations:[o]=[]}=w,rule=p??u??h??o;
  const subject=w.entities.find(e=>e.summoned).id;
  const verb=a.id.split(':')[0];
  const {transfer:t,relief:r,fieldwork:work}=w;
  const here=id=>(f.actorPositions?.[id]??w.entities.find(e=>e.id===id)?.at)===f.position;
  if(entityKind(w)) return entityEvent(w,f,a,view,verb,subject);
  if(resolution(w)) return resolutionPrerequisites(w,f,a,verb,subject,here);
  if(verb==='compare'&&t) {
    const point=w.entities.find(e=>e.id===a.args.targetId);
    const check=point.checks.find(c=>c.material===a.args.materialId);
    assert(here(point.id));
    acquired(f,check.material);
    return check.result;
  }
  if(['relocate','transfer','dispatch','takeover'].includes(verb)) {
    const m=work?.relocations[0], dispatch=verb==='dispatch';
    const step=t??m??(dispatch?{at:r.dispatchAt,target:r.dispatcher,requires:r.dispatchRequires,cost:r.dispatchCost}:
      {at:r.postAt,target:r.postTarget,requires:r.takeoverRequires,cost:r.takeoverCost});
    assert.deepEqual([f.position,a.cost,a.args.targetId],[step.at,step.cost,step.target]);
    assert(!receipt(f)&&!f.consentReceipt&&!a.requiresConfirmation);
    for(const fact of step.requires) acquired(f,fact);
    if(t) {
      acquired(f,t.allocation.warrant);
      assert(t.present.every(here)&&t.handler===step.target&&t.recipient===subject);
      assert.deepEqual(a.args,{targetId:t.target,transferId:t.id,recipientId:subject});
    } else if(m) assert(m.actors.every(here)&&a.args.relocationId===m.id);
    else assert(a.args.unit===r.unit&&!!f.reliefRecords.dispatch===!dispatch);
    return;
  }
  if(verb==='compare') {
    const check=n.materialChecks.find(c=>a.id==='compare:'+c.target+':'+c.resultFact);
    assert.equal(f.position,check.at);
    assert.deepEqual(a.args.materialIds,check.materials);
    for(const fact of [...check.materials,...check.requires]) acquired(f,fact);
    assert(!view.actions.some(b=>b.enabled&&/^(divertPassage|clearPassage|sign|releaseObligation):/.test(b.id)));
  }
  if(verb==='offer') {
    assert(receipt(f)&&!f.consentReceipt&&f.verified===subject&&here(subject));
    assert(f.history.some(h=>h.event.type==='opened'&&h.event.target===subject));
    assert((n.offers[0].present??[]).every(here));
    for(const fact of n.offers[0].requires) acquired(f,fact);
  }
  if(verb==='return') assert(f.consentReceipt?.consent&&f.consentReceipt.recipientId===f.verified);
  if(!['divertPassage','clearPassage','sign','readyCollaborator','completeHandoff','releaseObligation'].includes(verb)) return;
  assert.equal(f.position,rule.at);
  assert(!receipt(f)&&!f.consentReceipt);
  if(h||o) {
    const ready=verb==='readyCollaborator',step=o??(ready?h.ready:h.complete);
    const targetId=o?.target??(ready?h.hotspot:subject);
    assert.deepEqual(a.args,o?{targetId,relationId:o.relationId}:{targetId,handoffId:h.id,collaboratorId:h.collaborator});
    assert.equal(a.cost,step.cost);
    assert(!step.excludes.some(fact=>f.evidence.includes(fact)));
    if(!ready) {
      assert.equal(f.verified,subject);
      assert(here(subject));
      assert(f.history.some(x=>x.event.type==='opened'&&x.event.target===subject));
    }
    if(o) assert.equal(f.obligations[o.relationId],'active');
    if(ready) assert.equal(f.localHandoffState.ready,null);
    return step.requires.map(fact=>{
      const topic=w.fieldwork.topics.find(t=>t.records.includes(fact));
      const source=topic?[topic.kind,topic.target,topic.id]:fact===h?.ready.fact?
        ['readyCollaborator',h.hotspot,h.id]:['compare',subject,fact];
      return {fact,revision:acquired(f,fact,source.join(':'))};
    });
  }
  if(verb==='clearPassage'&&p.cooperation) {
    const revision=acquired(f,p.cooperation.resultFact,'divertPassage:'+p.cooperation.target+':'+p.id);
    assert.equal(f.localPassageState.cooperation.record.revision,revision);
  }
  const sources=p?.fieldChecks??u?.sources??(p?[{fact:p.compared,actionId:'compare:'+subject+':'+p.compared}]:
    u.requires.map(fact=>({fact})));
  return sources.map(({fact,actionId})=>({fact,actionId,revision:acquired(f,fact,actionId)}));
}

export function protocol(w,before,f,next,basis) {
  if(resolution(w)) return resolutionResult(w,before,f,next,basis);
  const {id,event}=f.history.at(-1);
  if(entityKind(w)) {
    assert.deepEqual(event,basis);
    assert.deepEqual(f.inventory,before.inventory);
    if(event.type==='moved') assert.equal(f.position,w.links.find(l=>l.id===event.target).to);
    if(event.type==='agreed') {
      const {offer,target,facts}=event;
      assert.equal(before.consentReceipt,null);
      assert.deepEqual(f.consentReceipt,{recipientId:target,consent:true,offerId:offer,revision:f.revision,elapsed:f.elapsed,
        ...(facts?{evidenceId:facts[0]}:{})});
      assert.deepEqual(next.actions.map(a=>a.id),['return:'+target]);
      console.log('独立同意',target,f.revision,offer);
    } else if(event.type==='returned') assert.deepEqual(f.consentReceipt,before.consentReceipt);
    else {
      assert(!f.consentReceipt&&!next.actions.some(a=>a.fieldReturn));
      if(!f.verified) assert(!next.actions.some(a=>/^(offer|negotiate):/.test(a.id)));
    }
    return;
  }
  const {localPassage:p,undertaking:u,negotiation:n,localHandoff:h,obligations:[o]=[]}=w;
  const {id:subject,at:start}=w.entities.find(e=>e.summoned),at=n.identity?.at??start;
  const {transfer:t,relief:r}=w,m=w.fieldwork?.relocations?.[0];
  const offer='offer:'+subject+':'+n.offers[0].id,send='return:'+subject;
  const finish=p?'clearPassage:'+subject+':'+p.id:u?'sign:'+u.signer:
    h?'completeHandoff:'+subject+':'+h.id:o?'releaseObligation:'+o.target+':'+o.relationId:null;
  const ready=h&&'readyCollaborator:'+h.hotspot+':'+h.id;
  const divert=p?.cooperation&&'divertPassage:'+p.cooperation.target+':'+p.id;
  const enabled=id=>!!action(next,id)?.enabled;
  if(m||t||r) {
    const revision=f.revision;
    assert.deepEqual(f.inventory,before.inventory);
    if(event.type==='relocated') {
      assert.deepEqual(event,{type:'relocated',target:m.target,variant:m.id,from:m.at,to:m.to,actors:m.actors,facts:[m.resultFact]});
      assert.deepEqual(f.actorPositions,{...before.actorPositions,...Object.fromEntries(m.actors.map(k=>[k,m.to]))});
      assert(!next.hotspots.some(h=>m.actors.includes(h.id)||w.fieldwork.anchors.some(g=>g.id===h.id)));
    } else if(event.type==='transferred') {
      assert.deepEqual(event,{type:'transferred',target:t.target,at,offer:t.id,trade:t.id,facts:[t.receipt]});
      assert.deepEqual(f.transaction,{id:t.id,at,source:t.source,handler:t.handler,recipient:subject,
        offer:t.id,revision,payment:{kind:'allocation',...t.allocation}});
    } else if(event.type==='compared') assert.deepEqual(event.facts,[basis]);
    else if(event.type.startsWith('relief-')) {
      const post=event.type==='relief-on-post',fact=post?r.onPostFact:r.dispatchFact;
      const source=w.entities.find(e=>e.id===event.target).evidenceSource;
      assert.deepEqual(event.facts,[fact]);
      assert.equal(source,w.facts.find(x=>x.id===fact).source);
      assert.deepEqual(f.reliefRecords[post?'takeover':'dispatch'],{unit:r.unit,at:f.position,targetId:event.target,
        source,revision,...(post?{dispatchRevision:acquired(before,r.dispatchFact)}:{})});
    }
    if(/^(relocate|transfer|dispatch|takeover):/.test(id)) assert(!enabled(id)&&f.position===before.position);
  } else if(id.startsWith('compare:')) {
    assert.equal(event.type,'compared');
    assert.deepEqual(event.facts,[event.variant]);
    assert.equal(id,'compare:'+subject+':'+event.variant);
    assert(enabled(divert??finish));
    if(divert) assert(!enabled(finish));
  }
  if(id===finish||id===divert||id===ready) {
    const revisions=basis.map(b=>b.revision);
    const fact=id===divert?p.cooperation.resultFact:id===ready?h.ready.fact:
      p?.resultFact??u?.receiptFact??h?.complete.fact??o.resultFact;
    assert.deepEqual(event.facts,[fact]);
    assert.equal(acquired(f,fact,id),f.revision);
    if(h) {
      const base={ruleId:h.id,collaboratorId:h.collaborator,at,revision:f.revision,sourceFact:fact};
      const common={variant:h.id,at,facts:[fact]};
      if(id===ready) {
        const readiness={...base,hotspotId:h.hotspot};
        assert.deepEqual(event,{...common,type:'collaborator-ready',target:h.hotspot,readiness});
        assert.deepEqual(f.localHandoffState,{ready:readiness,complete:null});
      } else {
        const readyRevision=acquired(before,h.ready.fact,ready);
        assert.equal(before.localHandoffState.ready.revision,readyRevision);
        const handoff={...base,subjectId:subject,participants:['investigator',h.collaborator,subject],readyRevision};
        assert.deepEqual(event,{...common,type:'local-handoff-completed',target:subject,handoff});
        assert.deepEqual(f.localHandoffState,{ready:before.localHandoffState.ready,complete:handoff});
      }
    } else if(o) {
      assert.deepEqual(event,{type:'obligation-released',relationId:o.relationId,scope:o.scope,target:o.target,
        at,materials:o.requires,revision:f.revision,facts:[fact]});
      assert.deepEqual(f.obligations,{[o.relationId]:'released'});
    } else if(p) {
      const record={passageId:p.id,at:p.at,revision:f.revision,party:p.party,
        ...(p.fieldChecks?{fieldCheckRevisions:revisions}:{comparedRevision:revisions[0]})};
      if(id===divert) {
        assert.equal(event.type,'passage-cooperated');
        const {actor,target,participant}=p.cooperation;
        assert.deepEqual(event.cooperation,{...record,actor,target,participant});
        assert.deepEqual(f.localPassageState.cooperation,{interference:'diverted',record:event.cooperation});
        assert(!receipt(f)&&enabled(finish));
      } else {
        if(divert) record.cooperationRevision=acquired(before,p.cooperation.resultFact,divert);
        assert.equal(event.type,'passage-cleared');
        assert.deepEqual(event.clearance,{...record,blockers:p.blockers});
        assert.deepEqual(receipt(f),event.clearance);
        assert.equal(next.localPassage.status,'clear');
      }
    } else {
      assert.equal(event.type,'signed');
      assert.equal(event.undertaking,u.id);
      assert.deepEqual(receipt(f),{undertakingId:u.id,at:u.at,signerId:u.signer,revision:f.revision,
        ...(u.sources?{kind:u.kind,prerequisites:basis}:{})});
    }
    assert(!enabled(id)&&!f.consentReceipt);
    console.log(id,'依据',revisions,'→',fact,f.revision);
  }
  if(f.phase==='explore') {
    if(!receipt(f)) assert(!enabled(offer));
    else if(!f.consentReceipt&&f.history.some(h=>h.event.type==='opened')&&f.position===at)
      assert.equal(enabled(offer),n.offers[0].requires.every(k=>f.evidence.includes(k)),offer);
    assert.equal(enabled(send),!!f.consentReceipt);
  }
  if(id===offer) {
    const c=f.consentReceipt,proof=receipt(before);
    const revision=m?acquired(before,m.resultFact,['relocate',m.target,m.id].join(':')):proof?.revision;
    assert(proof&&revision<f.revision&&!before.consentReceipt);
    assert.deepEqual(receipt(f),proof);
    assert.deepEqual([event.type,event.offer,event.target,c.consent,c.revision,c.recipientId,c.offerId],
      ['agreed',n.offers[0].id,subject,true,f.revision,subject,event.offer]);
    if(o) {
      assert.equal(proof.relationId,n.offers[0].obligation);
      assert.deepEqual(c,{recipientId:subject,consent:true,offerId:event.offer,revision:f.revision,elapsed:f.elapsed});
    } else if(t||m||r) {
      assert.deepEqual(c,{recipientId:subject,consent:true,offerId:event.offer,revision:f.revision,elapsed:f.elapsed,
        ...(t?{transferRevision:proof.revision}:{})});
    } else if(!u?.subjectOfTransfer) {
      const key=p?'passageRevision':h?'handoffRevision':'undertakingRevision';
      assert.deepEqual([event[key],c[key]],[proof.revision,proof.revision]);
    }
    assert.deepEqual(next.actions.map(a=>a.id),[send]);
    console.log('独立同意',subject,c.revision,'→',send);
  } else if(id!==send) assert.equal(f.consentReceipt,null);
}

const counts=bag=>Object.fromEntries(bag.map(i=>[i.instanceId,i.usesLeft]));
async function play(context,{config,data,engine,rows,packs,routes}) {
  const {root,page,enter,click,debug,idle,select,dismiss,seen,close}=await open(context,data);
  const raw=()=>page.evaluate(()=>localStorage.getItem('summoning-prohibited:single-run:1'));
  const owner='summoning-prototype-runtime:room';
  const hit=async id=>(await debug()).hits.find(h=>h.id===id);
  let reloads=0,coldRevision;
  async function read(cold) {
    const bytes=await raw(),db=JSON.parse(bytes);
    if(cold) {
      await page.reload({waitUntil:'networkidle'});
      await idle();
      if(db.active) await click('preview-continue');
      await dismiss();
      assert.equal(await raw(),bytes,'刷新改变存档');
      reloads++;
    }
    const s=JSON.parse((db.active??db.records[owner]).rawSave);
    if(s.phase==='room') assert.equal(db.active,null);
    else assert.equal(db.active.key,owner);
    assert.equal(db.revision,s.revision,'写档次数不符');
    if(cold) coldRevision=s.revision;
    assert.deepEqual(engine.loadV03Save(s),s,'整轮冷读不符');
    const ui=await debug();
    assert.equal(ui.dialogError,null);
    assert.equal(ui.settings.lowDifficultyHints,false);
    if(s.field) assert.deepEqual(counts(s.bag),s.field.inventory);
    if(s.phase==='field') {
      assert.deepEqual([ui.caseId,ui.position,ui.elapsed,ui.revision],[s.field.caseId,s.field.position,s.field.elapsed,s.revision]);
      assert.deepEqual(counts(ui.boxSlots),s.field.inventory);
    } else assert(await hit({between:'run-advance',settlement:'run-home',room:'run-launch'}[s.phase]),s.phase);
    return s;
  }
  async function committed(s,command,cold) {
    await dismiss();
    const next=await read(cold);
    assert.equal(next.revision,s.revision+1);
    const {draw,...actual}=next.history.at(-1);
    assert.deepEqual(actual,command);
    assert.deepEqual(next.history.slice(0,-1),s.history,'整轮行动史改变');
    if(['launch','home'].includes(command.actionId)) assert(Number.isInteger(draw));
    else {
      assert.equal(draw,undefined);
      for(const key of ['plan','wallet','points']) assert.deepEqual(next[key],s[key],key);
    }
    return next;
  }
  async function run(s,actionId) {
    stage='房间 '+actionId;
    const button='run-'+actionId,bytes=await raw();
    await click(button);
    if(actionId!=='launch') {
      assert.equal(await raw(),bytes);
      await click(button+'-cancel');
      assert.equal(await raw(),bytes);
      await click(button);
      assert.equal(await raw(),bytes);
      await click(button+'-ok');
    }
    return committed(s,{type:'run',actionId,revision:s.revision,args:{}},true);
  }
  async function step(s,id,world) {
    const f=s.field,view=engine.v03View(s),a=action(view,id);
    stage=[config.cases[f.caseId].scriptId,f.revision+1,f.position,id].join(' ');
    assert(a?.enabled,a?.disabledReason?.text??'未公开行动');
    const send=id.startsWith('return:');
    const boundary=/^(compare|divertPassage|clearPassage|sign|readyCollaborator|completeHandoff|releaseObligation|relocate|transfer|dispatch|takeover|offer|request|reserve|receive|acknowledge|prepareProcedure|completeProcedure|authorizeCarry|haltPublication|resolvePublicationConflict):/.test(id);
    const entities=!!entityKind(world);
    if((boundary||entities)&&coldRevision!==s.revision) assert.deepEqual(await read(true),s);
    const basis=prerequisites(world,f,a,view);
    assert.equal(!!a.fieldReturn,send);
    const confirm=/^(receive|completeProcedure|authorizeCarry|haltPublication):/.test(id);
    assert.deepEqual([!!a.fieldConfirmation,!!a.requiresConfirmation],[confirm,confirm||send]);
    const mode=send?'field-return':'field-action',bytes=send||confirm?await raw():null;
    const point=entities&&a.type==='travel'&&view.hotspots.find(p=>p.actions.includes(id));
    if(point&&point.actions.length>1) {
      const scene='scene:'+point.id;
      assert.equal((await debug()).hits.filter(h=>h.id===scene).length,1);
      await click(scene);
      assert.equal((await debug()).radialTarget,point.id);
      await click('radial:navigate');
      const options=(await debug()).hits.filter(h=>h.kind==='field-purpose');
      assert.deepEqual(options.map(h=>h.actionId),point.actions);
      for(const h of options) assert(!h.disabled&&h.label.startsWith(action(view,h.actionId).label));
      await click(options.find(h=>h.actionId===id).id);
      console.log('共享出口',f.position,point.id,point.actions,id);
    } else await select(view,id);
    assert.equal((await debug()).dialogKind==='confirm',send||confirm);
    if(send||confirm) {
      assert.equal((await debug()).confirmMode,mode);
      assert.equal(await raw(),bytes);
      await click('confirm-cancel');
      assert.equal(await raw(),bytes,'取消操作写档');
      const option=(await debug()).hits.find(h=>h.actionId===id);
      assert(option&&!option.disabled);
      await click(option.id);
      assert.equal((await debug()).confirmMode,mode);
      assert.equal(await raw(),bytes);
      await click('confirm-ok');
    }
    const next=await committed(s,buildV03Command(view,a),entities||boundary||send);
    const after=next.field,last=after.history.at(-1);
    assert.deepEqual([after.caseId,after.revision,after.elapsed,after.phase],
      [f.caseId,f.revision+1,f.elapsed+a.cost,send?'complete':'explore']);
    assert.deepEqual(after.history.slice(0,-1),f.history,'案内行动史改变');
    assert.deepEqual([last.id,last.args],[id,a.args]);
    assert.deepEqual(after.evidence,[...f.evidence,...(last.event.facts??[])]);
    if(entities&&last.event.type==='agreed') {
      const receipt=packs.get(f.caseId).story.receipts[last.event.offer];
      assert.deepEqual(engine.v03View(next).consentReceipt,{...receipt,...after.consentReceipt});
    }
    assert.deepEqual(next.bag,s.bag.map(i=>a.type==='use'&&a.args.instanceId===i.instanceId&&i.usesLeft!==null?
      {...i,usesLeft:i.usesLeft-1}:i));
    protocol(world,f,after,engine.v03View(next),basis);
    return next;
  }
  async function finish(s,index) {
    const {field:f,reports}=s,pack=packs.get(f.caseId),{actions,completion:c}=routes.get(f.caseId);
    stage='入场 '+pack.id;
    assert.deepEqual([s.phase,s.index,s.plan.stages[index].caseRef,reports.length],['field',index,pack.id,index]);
    assert.deepEqual([f.revision,f.elapsed,f.position,f.visited,f.history,f.evidence,f.people,f.passages,s.flags],
      [0,0,pack.start,[pack.start],[],[],{},{},[]]);
    assert(!f.verified&&!f.selected&&!f.undertakingReceipt&&!f.localPassageState?.clearance&&
      !f.localPassageState?.cooperation?.record&&!f.consentReceipt&&!f.report);
    assert.equal(f.transaction,pack.world.transfer?null:undefined);
    assert.deepEqual(f.reliefRecords,pack.world.relief?{dispatch:null,takeover:null}:undefined);
    assert.deepEqual(f.actorPositions,pack.world.fieldwork?Object.fromEntries(pack.world.entities.filter(e=>e.kind==='person')
      .map(e=>[e.id,e.at])):undefined);
    assert.deepEqual(f.localHandoffState,pack.world.localHandoff?{ready:null,complete:null}:undefined);
    assert.deepEqual(f.obligations,pack.world.obligations&&{[pack.world.obligations[0].relationId]:'active'});
    if(resolution(pack.world)) {
      const {carriedReturn,procedures,localPublication}=pack.world;
      assert.deepEqual(f.objectHolders,carriedReturn&&{[carriedReturn.instanceId]:carriedReturn.holder});
      assert.deepEqual(f.carriedReturnState,carriedReturn&&{permission:null,seizure:null,departure:null});
      assert.deepEqual(f.procedureRecords,procedures&&{[procedures[0].id]:{prepared:{},effective:null}});
      assert.deepEqual(f.localPublicationState?.received,localPublication&&[]);
      assert.equal(f.firstEntrance,pack.world.fieldwork?null:undefined);
    }
    assert.deepEqual(engine.reviewField(s).records,[]);
    for(const id of actions) s=await step(s,id,pack.world);
    const {verified,consentReceipt,report,history}=s.field,last=history.at(-1);
    assert.deepEqual(history.map(h=>h.id),actions);
    assert.deepEqual([verified,consentReceipt.revision,last.id,last.event.type,last.event.basis,last.event.target],
      [c.subject,c.consentRevision,c.returnAction,'returned','voluntary',c.subject]);
    assert.deepEqual([report.returnAuthorization,report.endingId,report.score,report.outcome],
      [c.authorization,c.endingId,c.score,c.outcome]);
    assert.equal(s.phase,index?'settlement':'between');
    assert.deepEqual(s.reports.slice(0,-1),reports);
    assert.deepEqual(s.reports.at(-1).outcome,c.outcome);
    assert.equal(s.reports.at(-1).breakdown.total,c.score);
    console.log('取消未写，确认送还',pack.id,history.length,'步',c.score,'分',s.phase);
    return s;
  }
  try {
    await context.route('**/*',route=>route.request().url().startsWith(root)?route.continue():route.abort());
    await context.routeWebSocket?.('**/*',socket=>socket.close());
    await enter();
    assert.equal(await raw(),null);
    assert.equal((await debug()).settings.lowDifficultyHints,false);
    for(const row of rows) assert(seen.includes('/'+row.binding.path),row.id);
    const start=await run(engine.createV03Run(),'launch');
    const order=start.plan.stages.map(t=>t.caseRef);
    assert.deepEqual(order.toSorted(),rows.map(r=>r.id).sort());
    console.log('新档自然抽选，低难度提示关闭',order);
    const between=await finish(start,0),second=await run(between,'advance');
    assert.deepEqual(second.reports,between.reports);
    for(const item of between.bag) assert.deepEqual(second.bag.find(i=>i.instanceId===item.instanceId),item);
    const end=await finish(second,1);
    stage='结算';
    const labels=end.reports.map(({breakdown:b},i)=>'第 '+(i+1)+' 关 · '+b.solution+' · '+b.total+' 分');
    const bytes=await raw();
    for(const [i,report] of end.reports.entries()) {
      const button=await hit('run-report-'+i);
      assert.equal(button.label,labels[i]);
      await click(button.id);
      assert((await debug()).dialogText.includes(report.outcome.result));
      await click('recent-clue:done');
    }
    assert.equal(await raw(),bytes);
    const preview=engine.v03View(end).run.returnPreview;
    const room=await run(end,'home'),last=room.lastSettlement;
    const earned=end.reports.reduce((n,r)=>n+Math.floor(Math.max(0,r.breakdown.total)/config.scorePerCurrency),0);
    assert.deepEqual([room.phase,room.field,room.reports,last.finished,last.reports],['room',null,[],true,end.reports]);
    assert.deepEqual(last.returnReceipt,preview);
    assert.deepEqual([last.earned,room.wallet,room.points],[earned,end.wallet+earned,end.points+preview.supplyPoints]);
    assert.deepEqual(room.bag,end.bag.filter(i=>i.origin==='bureau').map(i=>({...i,usesLeft:i.maxUses})));
    const saved=await raw();
    await click('run-last-report');
    assert.equal((await debug()).dialogText,labels.join('\n'));
    await click('recent-clue:done');
    assert.equal(await raw(),saved);
    console.log('两关归局',labels,'入账',earned,'刷新',reloads,'revision',room.revision);
  } finally {await close()}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href) try {
  const round=await sample();
  stage='临时 Chrome 启动与 entry-room';
  const {chromium}=await import(pathToFileURL(resolve(pw)));
  const browser=await chromium.launch({executablePath:chrome,headless:true,timeout:0,
    args:['--enable-unsafe-swiftshader','--disable-background-networking','--disable-quic','--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
  try {
    const context=await browser.newContext({viewport:{width:1440,height:810},serviceWorkers:'block'});
    try {
      context.setDefaultTimeout(0);
      await play(context,round);
    } finally {await context.close()}
  } finally {await browser.close()}
} catch(error) {
  console.error('卡点',stage,error.stack.slice(0,1500));
  process.exitCode=1;
}
