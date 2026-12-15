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
    assert(r?.scope==='full'&&r.ledgerStatus==='isolated-candidate','暂停或非完整候选案');
    const {category,direct:d}=r;
    assert(r.sourceVerified===true&&r.candidateVerified===true&&r.categoryVerified===true&&r.conversion==='unchanged'&&
      d?.passed===true&&d.settled===true&&d.completion&&!d.failure&&!r.failure,'未通过原包直连');
    assert.deepEqual(d.strict,{build:true,registerForAdmission:true});
    const {binding,producer,sourceMap,sourceMapSha256,source:origin,cells}=catalog.find(c=>c.rowId===scriptId);
    assert.deepEqual(r.production,{binding,producer,sourceMap,sourceMapSha256,bundle:'pack-and-map',verified:true});
    assert.deepEqual(r.source,{kind:r.ledgerStatus,...origin});
    for(const k of ['id','file','version','sha256']) assert.equal(r.candidate[k],origin[k],k);
    assert.deepEqual([r.cells,d.first,d.caseId],[cells,binding.caseId,binding.caseId]);
    const bytes=pinned(binding.path,binding.packSha256),pack=JSON.parse(bytes);
    const map=JSON.parse(pinned(sourceMap,sourceMapSha256));
    assert.deepEqual([map.row,map.source,map.target.caseId,bind(pack,map)],[scriptId,origin,pack.id,binding]);
    assert.equal(binding.readerVersion,'unified-1');
    const protocols=['localPassage','undertaking','localHandoff','obligations','transfer','relief'].filter(k=>pack.world[k]);
    if(pack.world.fieldwork?.relocations?.length) protocols.push('relocate');
    assert.equal(protocols.length,1,'缺少唯一现场协议');
    kinds.add(protocols[0]);
    assert.equal(digest(d.actions),r.routeSha256,'主路线不符');
    assert.equal(d.actions.length,r.routeSteps);
    assert.deepEqual(d.actions.slice(-2),['offer:'+d.completion.subject+':'+d.completion.endingId,d.completion.returnAction]);
    assert(d.actions.every(id=>Object.hasOwn(map.actions,id)||Object.hasOwn(map.edges,id)));
    routes.set(pack.id,d);
    rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,
      round:{scriptId,category,weight:1,inventoryMode:'shared-field'}});
    data.set('/'+binding.path,bytes);
  }
  stage='两关严格准入';
  assert(kinds.has('localPassage')&&kinds.has('undertaking')||kinds.has('localHandoff')&&kinds.has('obligations')||
    kinds.size===2&&[...kinds].every(k=>['relocate','transfer','relief'].includes(k)),
    '需要通行和承诺各一案，交接和解约各一案，或移动、交割、接岗中不同的两组');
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

// Check actual acquisitions before clicking, then match their revisions to the receipt.
export function prerequisites(w,f,a,view) {
  const {localPassage:p,undertaking:u,negotiation:n,localHandoff:h,obligations:[o]=[]}=w,rule=p??u??h??o;
  const subject=w.entities.find(e=>e.summoned).id;
  const verb=a.id.split(':')[0];
  const {transfer:t,relief:r,fieldwork:work}=w;
  const here=id=>(f.actorPositions?.[id]??w.entities.find(e=>e.id===id)?.at)===f.position;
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
  const {id,event}=f.history.at(-1);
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
    const boundary=/^(compare|divertPassage|clearPassage|sign|readyCollaborator|completeHandoff|releaseObligation|relocate|transfer|dispatch|takeover|offer):/.test(id);
    if(boundary&&coldRevision!==s.revision) assert.deepEqual(await read(true),s);
    const basis=prerequisites(world,f,a,view);
    assert.equal(!!a.fieldReturn,send);
    const bytes=send?await raw():null;
    await select(view,id);
    assert.equal((await debug()).dialogKind==='confirm',send);
    if(send) {
      assert.equal((await debug()).confirmMode,'field-return');
      assert.equal(await raw(),bytes);
      await click('confirm-cancel');
      assert.equal(await raw(),bytes,'取消送还写档');
      const option=(await debug()).hits.find(h=>h.actionId===id);
      assert(option&&!option.disabled);
      await click(option.id);
      assert.equal((await debug()).confirmMode,'field-return');
      assert.equal(await raw(),bytes);
      await click('confirm-ok');
    }
    const next=await committed(s,buildV03Command(view,a),boundary||send);
    const after=next.field,last=after.history.at(-1);
    assert.deepEqual([after.caseId,after.revision,after.elapsed,after.phase],
      [f.caseId,f.revision+1,f.elapsed+a.cost,send?'complete':'explore']);
    assert.deepEqual(after.history.slice(0,-1),f.history,'案内行动史改变');
    assert.deepEqual([last.id,last.args],[id,a.args]);
    assert.deepEqual(after.evidence,[...f.evidence,...(last.event.facts??[])]);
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
