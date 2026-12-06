import {collectFieldRecord,createFieldHistory} from './field-actions.mjs';
import {collectEvidenceDialogue,forgetRemovedEvidenceDialogue} from './v04-investigation.mjs';
export function validateExchangeItems(items, exchangePoints) {
  for (const item of items) {
    if (item.origin === 'bureau') continue;
    const points = exchangePoints[item.itemId];
    if (item.origin !== 'world' || !Number.isSafeInteger(points) || points < 0)
      throw new TypeError('Invalid exchange value: '+item.itemId);
  }
}

export function inventoryManifest(items, mode, exchangePoints) {
  const keep=[], refills=[], exchange=[];
  for (const item of items) {
    const {instanceId,itemId,label,x,y,rotation,usesLeft,maxUses}=item;
    if (mode === 'direct' || item.origin === 'bureau') {
      keep.push({instanceId,itemId,label,x,y,rotation,usesLeft,maxUses});
      if (mode !== 'direct' && maxUses !== null) refills.push({instanceId,label,from:usesLeft,to:maxUses});
    } else {
      exchange.push({instanceId,itemId,label,points:exchangePoints[itemId]});
    }
  }
  return {keep,refills,exchange,supplyPoints:exchange.reduce((sum,row)=>sum+row.points,0)};
}

export function transferInventory(items, manifest) {
  const kept=new Set(manifest.keep.map(row=>row.instanceId));
  const refills=new Map(manifest.refills.map(row=>[row.instanceId,row.to]));
  return items.filter(item=>kept.has(item.instanceId)).map(item=>({
    ...item,usesLeft:refills.get(item.instanceId)??item.usesLeft
  }));
}

// Each case owns its local rules. Only confirmed transitions move the inventory and ledger.
export function campaignEngine(packs, engines, config, sameJSON) {
  if (!packs.length || new Set(packs.map(p=>p.configId)).size !== packs.length || !config.id)
    throw new TypeError('Invalid campaign configuration');
  for (const pack of packs) validateExchangeItems(pack.inventory.items,config.exchangePoints);

  function adopt(local) {
    return {...local,campaign:{id:config.id,caseIndex:0,firstCase:null,reports:[],
      lastTransition:null,supplyPoints:0,finished:false}};
  }

  function choices(s) {
    if (!s.report || s.phase !== 'complete' || s.campaign.finished) return [];
    return s.campaign.caseIndex+1 < packs.length ? ['direct','resupply'] : ['finalReturn'];
  }

  function preview(s,mode) {
    return {mode,actionId:'transition-'+mode,label:config.modes[mode],
      targetLabel:mode==='finalReturn'?config.home:packs[s.campaign.caseIndex+1].title,
      ...inventoryManifest(s.items,mode,config.exchangePoints)};
  }

  function filed(s,view) {
    return {...view.report,caseIndex:s.campaign.caseIndex,evidence:view.evidence};
  }

  function v03View(s) {
    const c=s.campaign;
    const view=engines[c.caseIndex].v03View(s);
    const options=choices(s).map(mode=>preview(s,mode));
    const reports=structuredClone(c.reports);
    if (s.report && !c.finished) reports.push(filed(s,view));
    return {...view,caseIndex:c.caseIndex,totalCaseCount:packs.length,supplyPoints:c.supplyPoints,
      campaignStatus:c.finished?'finished':s.phase==='failed'?'failed':s.report?'awaitingTransition':'active',
      hotspots:options.length?[...view.hotspots,{...config.settlementHotspot,actions:options.map(p=>p.actionId)}]:view.hotspots,
      reports,publicReportTitles:reports.map(r=>packs[r.caseIndex].publicTitle),lastTransition:structuredClone(c.lastTransition),transitionPreview:s.report?options:null,
      actions:[...view.actions,...options.map(p=>({id:p.actionId,type:'transition',target:p.mode,label:p.label,
        targetLabel:p.targetLabel,cost:0,enabled:true,disabledReason:null,args:{mode:p.mode}}))]};
  }

  function transition(s,mode) {
    const c=s.campaign;
    const manifest=preview(s,mode);
    const items=transferInventory(s.items,manifest);
    const finished=mode==='finalReturn';
    const caseIndex=c.caseIndex+(finished?0:1);
    const {campaign,...local}=s;
    const next=finished?{...local}:engines[caseIndex].createV03Run(s.seed);
    const camera=packs[caseIndex].camera;
    // No starter kit on entry. Synchronize the photo action's legacy charge mirror.
    delete next.cameraUsesLeft;
    const heldCamera=items.find(i=>i.instanceId===camera?.instanceId);
    if (heldCamera) next.cameraUsesLeft=heldCamera.usesLeft;
    const claimed=new Set([...s.taken,...s.items.map(i=>i.instanceId)]);
    const taken=finished?s.taken:[...claimed];
    const report=filed(s,engines[c.caseIndex].v03View(s));
    const state={...next,items,taken,revision:s.revision+1,history:[...s.history,{mode}],
      campaign:{...c,caseIndex,finished,firstCase:c.firstCase??local,
        supplyPoints:c.supplyPoints+manifest.supplyPoints,lastTransition:manifest,reports:[...c.reports,report]}};
    const original=packs[caseIndex].original;
    if (finished && original && !items.some(i=>i.instanceId===original.item.instanceId))
      state.evidence=state.evidence.filter(id=>id!==original.heldEvidence);
    return structuredClone(state);
  }

  function v03Dispatch(s,command,{recordField=false}={}) {
    const reject=(code,text)=>({ok:false,state:s,view:v03View(s),reason:{code,text}});
    if (command?.revision !== s.revision) return reject('staleRevision','请刷新当前操作。');
    let state, scene, fieldRecord;
    if (command.type==='transition') {
      const mode=command.args?.mode;
      if (!choices(s).includes(mode) || command.actionId!=='transition-'+mode)
        return reject('unavailable','当前流程没有这项转场。');
      if (Object.keys(command.args).length!==1) return reject('invalidArgs','转场仅接受所选方式。');
      state=transition(s,mode);
    } else {
      const result=engines[s.campaign.caseIndex].v03Dispatch(s,command,{recordField});
      if (!result.ok) return {...result,view:v03View(s)};
      ({state,scene,fieldRecord}=result);
    }
    return {ok:true,state,view:v03View(state),reason:null,...(scene ? {scene} : {}),...(fieldRecord ? {fieldRecord} : {})};
  }

  // Positive local action costs, bounded zero-cost discards, and one transition per case.
  const eventLimit=packs.reduce((n,p)=>n+p.timeLimit+p.inventory.discardable.length+1,0);
  function replay(raw,reviewRevision) {
    try {
      const candidate=typeof raw==='string'?JSON.parse(raw):raw;
      const {campaign:c,...local}=candidate;
      if (c.id!==config.id || !Array.isArray(local.history) || local.history.length!==local.revision ||
          local.revision>eventLimit) return null;
      // Only the original case snapshot passes through the historical single-case loader.
      // All later events replay in the outer revision domain, including both returns.
      const first=engines[0].loadV03Save(c.firstCase??local);
      if (!first || (c.firstCase && (!first.report || first.revision>=local.revision))) return null;
      let s=adopt(first), scene=null;
      const fieldHistory=reviewRevision === 'field' ?
        (c.caseIndex === 0 ? engines[0].reviewField(first) : createFieldHistory()) : null;
      if (Number.isInteger(reviewRevision) && reviewRevision<=first.revision) scene=engines[0].review(first,reviewRevision);
      for (const entry of local.history.slice(first.revision)) {
        const view=v03View(s);
        const id=entry?.mode?'transition-'+entry.mode:entry?.id??entry;
        const a=view.actions.find(action=>action.id===id && action.enabled);
        if (!a) {
          const next=engines[s.campaign.caseIndex].replayRetiredEnding(s,entry);
          if (!next) return null;
          s=next;
          continue;
        }
        const result=v03Dispatch(s,{revision:s.revision,type:a.type,actionId:id,args:entry?.args??a.args},{recordField:!!fieldHistory});
        if (!result.ok) return null;
        const before=s;
        s=result.state;
        if (s.revision===reviewRevision) scene=result.scene??null;
        if (fieldHistory && s.campaign.caseIndex===c.caseIndex) {
          forgetRemovedEvidenceDialogue(fieldHistory.evidence,before.evidence,s.evidence);
          collectEvidenceDialogue(fieldHistory.evidence,result.scene);
          collectFieldRecord(fieldHistory,result.fieldRecord);
        }
      }
      return sameJSON(s,candidate)?{state:s,scene,fieldHistory}:null;
    } catch { return null; }
  }
  return {adopt,createV03Run:(seed=0)=>adopt(engines[0].createV03Run(seed)),v03View,v03Dispatch,
    loadV03Save:raw=>replay(raw)?.state??null,
    review:(state,revision)=>replay(state,revision)?.scene??null,
    reviewField:state=>replay(state,'field')?.fieldHistory??createFieldHistory()};
}
