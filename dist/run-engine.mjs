import {collectFieldRecord,createFieldHistory} from './field-actions.mjs';
import { collectEvidenceDialogue, forgetRemovedEvidenceDialogue, withSceneContext } from './v04-investigation.mjs';
import {createV03Engine,sameJSON} from './v03-engine.mjs';
import {packings,validPlacements} from './v03-packing.mjs';
import {inventoryManifest,transferInventory,validateExchangeItems} from './v03-campaign.mjs';
import {compileItinerary} from './run-itinerary.mjs';

const emptyBox = {items:[],tools:[],targets:[],endpoints:[],initial:[],discardable:[]};
const levelOf = (s,id) => Object.hasOwn(s.levels,id) ? s.levels[id] : 0;
const positive = n => Number.isSafeInteger(n) && n > 0;
const natural = n => Number.isSafeInteger(n) && n >= 0;
function packBox(items,fixed) {
  if (validPlacements(items,items)) return items;
  const places = packings(items,fixed).next().value;
  if (!places) return null;
  return items.map(i => ({...i,...places.find(p=>p.instanceId===i.instanceId)}));
}

// Let the carried placement and remaining uses differ from a fresh issue.
const itemDefinition = ({x,y,rotation,usesLeft,...definition}) => definition;

function conflictsWithOwnedItem(item,owned) {
  return owned.some(other=>other.instanceId===item.instanceId && !sameJSON(itemDefinition(item),itemDefinition(other)));
}

// Only this adapter knows the child engine's state shape. Current actions are
// still decided by createV03Engine using the selected case's rules.
export function prepareLegacyRoomCase(pack,config,{preservePlacement=false}={}) {
  const data = pack.inventory ?? emptyBox;
  validateExchangeItems(data.items,config.exchangePoints);
  const engine = createV03Engine({...pack,inventory:data});
  const pickupIds = pack.actions.filter(action=>action.type==='pickup').map(action=>action.instanceId);
  const pickupDefinitions = preservePlacement ? pickupIds.map(id=>data.items.find(item=>item.instanceId===id)) : [];

  function arrivalInventory(state,carry,stored) {
    const owned = [...carry,...stored];
    // Initial issues overlap the carried bag. Pickup claims also include stored items.
    const conflict = preservePlacement && (state.items.find(item=>conflictsWithOwnedItem(item,carry)) ??
      pickupDefinitions.find(item=>conflictsWithOwnedItem(item,owned)));
    if (conflict) {
      return {reason:{code:'arrivalInstanceConflict',text:`已有物品与本关物品共用实例编号「${conflict.instanceId}」，但物品定义不同，无法入场。`}};
    }
    const local = state.items.filter(item=>item.origin!=='bureau' && !carry.some(other=>other.instanceId===item.instanceId));
    const items = packBox([...carry,...local],preservePlacement?carry:undefined);
    if (!items) return {items};
    const ownedIds = new Set(owned.map(item=>item.instanceId));
    return {items,taken:pickupIds.filter(id=>ownedIds.has(id))};
  }
  return {
    ...engine,
    supportsEvent:({action,evidence})=>(!action || pack.actions.some(a=>a.id===action)) &&
      (evidence??[]).every(id=>pack.evidence.some(row=>row.id===id)),
    inspect(state) {
      const action=state.history.at(-1);
      return {phase:state.phase,revision:state.revision,bag:state.items,health:state.encounter?.health,
        actionId:typeof action==='string'?action:action?.id,evidence:state.evidence,report:state.report};
    },
    fits:(seed,carry,stored=[])=>!!arrivalInventory(engine.createV03Run(seed),carry,stored).items,
    enter(seed,carry,health,stored=[]) {
      const state = engine.createV03Run(seed);
      const {items,reason,taken} = arrivalInventory(state,carry,stored);
      if (!items) return {reason};
      const arrived=engine.enterWithItems(state,items,taken);
      if (arrived.encounter && health!==null)
        arrived.encounter={...arrived.encounter,health:Math.min(health,arrived.encounter.health)};
      return {field:arrived,...(preservePlacement ? {bag:items} : {})};
    },
  };
}

/**
 * Child adapters check admission, execute case commands and project their
 * resulting inventory, action and report for the room. A fixed adapter also
 * supplies the binding that must match before replay of any room commands.
 */
export function createRoomEngine(config,packs,{prepareChild=prepareLegacyRoomCase,
  drawSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0],allowShortItinerary=false}={}) {
  const planner = compileItinerary(config.itinerary,new Set(packs.keys()),config.cases,
    {roomVersion:config.version,allowShort:allowShortItinerary});
  const engines = new Map([...packs].map(([ref,pack])=>[ref,prepareChild(pack,config)]));
  const fixed = [...engines].filter(([,child])=>child.binding);
  if (fixed.length && fixed.length!==engines.size) throw new TypeError('固定房间须为所有子案绑定案包。');
  const caseBindings = fixed.length ? Object.freeze(Object.fromEntries(fixed.map(([ref,child])=>[ref,child.binding]))) : null;
  const progressEvents = new Map();
  for (const [ref,child] of engines) {
    const events=config.cases[ref].events??[];
    if (!Array.isArray(events) || events.some(e=>!e || typeof e.flag!=='string' || !e.flag ||
        !['complete','action'].includes(e.on??'complete') || !['run','persistent'].includes(e.scope??'run') ||
        (e.on==='action' && !e.action) || !child.supportsEvent(e)))
      throw new TypeError('无效的关卡事件声明：'+ref);
    progressEvents.set(ref,events);
  }
  const gear = new Map(config.equipment.map(row=>[row.item.instanceId,row]));
  if (!config.version || gear.size!==config.equipment.length || !natural(config.costLimit) ||
      !positive(config.scorePerCurrency) || !positive(config.scorePerSupplyPoint) ||
      [...gear.values()].some(g=>!positive(g.cost)||!positive(g.points)||g.item.origin!=='bureau'||
        !packBox([g.item])||g.upgrades.some(u=>!positive(u.price)||!positive(u.maxUses))))
    throw new TypeError('房间整备配置无效。');
  const fee = (reports, divisor) => reports.reduce((sum,r)=>sum+Math.floor(Math.max(0,r.breakdown?.total??0)/divisor),0);
  const caseRef = s => s.plan.stages[s.index].caseRef;
  const localEngine = s => engines.get(caseRef(s));
  const inspect = s => s.field ? localEngine(s).inspect(s.field) : null;
  function createV03Run() {
    return {version:config.version,revision:0,phase:'room',wallet:0,levels:{},selected:[],round:0,
      plan:null,index:0,field:null,flags:[],reports:[],bag:[],points:0,lastSettlement:null,health:null,progressFlags:[],departureFlags:[],history:[],
      ...(caseBindings ? {caseBindings} : {})};
  }
  function issued(s,id) {
    const g = gear.get(id),level=levelOf(s,id);
    const maxUses = level ? g.upgrades[level-1].maxUses : g.item.maxUses;
    return {...g.item,maxUses,usesLeft:maxUses};
  }
  function exchangedHere(s,id) {
    for (let i=s.history.length-1;i>=0;i--) {
      const c=s.history[i];
      if (c.type!=='run') continue;
      if (c.actionId==='resupply') break;
      if (c.args?.id===id && ['refund','exchange'].includes(c.actionId)) return c.actionId==='exchange';
    }
    return false;
  }
  function upcoming(s) {
    const index=s.index+1,plan=planner.enterNext(s.plan,index,[...s.progressFlags,...s.flags],s.departureFlags);
    return {...s,index,plan};
  }
  function fitsDeparture(s,bag) {
    const next=upcoming(s);
    return localEngine(next).fits(next.plan.stages[next.index].seed,bag,s.bureauHold??[]);
  }
  function equipment(s) {
    const rows=[...gear].map(([id,g])=>({id,label:g.item.label,cost:g.cost,points:g.points,selected:s.selected.includes(id),
      remaining:issued(s,id).maxUses,unit:g.item.useUnit,level:levelOf(s,id),nextPrice:g.upgrades[levelOf(s,id)]?.price??null}));
    if (s.phase!=='supply') return rows;
    const stored=s.bureauHold??[];
    const fits=fitsDeparture(s,s.bag);
    for (const item of [...s.bag,...stored]) {
      if (!gear.has(item.instanceId)) rows.push({id:item.instanceId,label:item.label});
    }
    return rows.map(row=>({...row,stored:stored.some(i=>i.instanceId===row.id),
      refundable:exchangedHere(s,row.id),canStore:!fits && s.bag.some(i=>i.instanceId===row.id && i.origin==='bureau')}));
  }
  function v03View(s) {
    const child = s.field ? localEngine(s).v03View(s.field) : {};
    const controls = {phase:s.phase,stage:s.index+1,count:config.itinerary.chaosChances.length,
      wallet:s.wallet,points:s.points,round:s.round,loadoutCost:s.selected.reduce((v,id)=>v+gear.get(id).cost,0),
      limit:config.costLimit,equipment:equipment(s),reports:s.reports,lastSettlement:s.lastSettlement,
      earned:fee(s.reports,config.scorePerCurrency),failed:inspect(s)?.phase==='failed',bag:s.bag};
    return {...child,revision:s.revision,run:controls};
  }
  function nextField(s) {
    const {field,bag=s.bag,reason}=localEngine(s).enter(s.plan.stages[s.index].seed,s.bag,s.health,s.bureauHold??[]);
    if (field) return {state:{...s,phase:'field',field,bag}};
    if (reason) return {reason};
    const hint={room:'请调整携带的支给。',between:'可以回管理局整理。',supply:'请撤回兑换或暂存随行支给。'};
    return packingRefusal(hint[s.phase]);
  }
  function packingRefusal(hint) {
    return {reason:{code:'arrivalBoxFull',text:'手提箱装不下这组物品。'+hint}};
  }
  // The first explicit room operation and a confirmed return open a new draw.
  // Its entropy belongs to the persisted command, never to replay or the view.
  function needsDraw(s,c) {
    return c?.type==='run' && c.revision===s.revision &&
      ((s.phase==='room' && s.pendingSeed===undefined && ['select','upgrade','launch'].includes(c.actionId)) ||
       (s.phase==='settlement' && c.actionId==='home'));
  }
  function reduce(s,c,replaying,recordField) {
    if (c?.revision!==s.revision) return null;
    if (c.type!=='run') {
      if (s.phase!=='field') return null;
      const child = localEngine(s);
      const result = child.v03Dispatch(s.field,{...c,revision:child.inspect(s.field).revision},{recordField});
      if (!result.ok) return {reason:result.reason};
      const field = result.state;
      const {bag,health,phase,actionId,evidence,report} = child.inspect(field);
      let next = {...s,field,bag,health:health??s.health};
      if (phase!=='failed') {
        for (const event of progressEvents.get(caseRef(s))) {
          if ((event.on!=='action' && phase!=='complete') || (event.action && event.action!==actionId) ||
              !(event.evidence??[]).every(id=>evidence.includes(id))) continue;
          const key=event.scope==='persistent'?'progressFlags':'flags';
          if (!next[key].includes(event.flag)) next[key]=[...next[key],event.flag];
        }
      }
      if (phase==='complete') {
        next = {...next,reports:[...s.reports,report],
          phase:s.index+1===s.plan.stages.length?'settlement':'between'};
      } else if (phase==='failed') next.phase='settlement';
      return {state:next,scene:result.scene,fieldRecord:result.fieldRecord,message:result.message};
    }
    const params=c.args??{};
    const oldLaunch=replaying && c.actionId==='launch' && s.pendingSeed===undefined && c.draw===undefined;
    if (!params || typeof params!=='object' || Array.isArray(params) ||
        !sameJSON(Object.keys(params).sort(), ['select','upgrade','exchange','refund','store','retrieve'].includes(c.actionId)?['id']:
          oldLaunch?['seed']:[])) return null;
    const id = params.id;
    const g = gear.get(id);
    const level=levelOf(s,id);
    const ok = state => ({state});
    if (c.actionId==='withdraw') {
      const {pendingSeed,bureauHold,...roomState}=s;
      return ok({...roomState,phase:'room',plan:null,field:null,index:0,bag:[],points:0,flags:[],
        departureFlags:[],reports:[],health:null});
    }
    if (s.phase==='room') {
      if (c.actionId==='select' && g) {
        const selected = s.selected.includes(id) ? s.selected.filter(i=>i!==id) : [...s.selected,id];
        if (selected.reduce((v,key)=>v+gear.get(key).cost,0)>config.costLimit || !packBox(selected.map(key=>issued(s,key)))) return null;
        return ok({...s,selected});
      }
      if (c.actionId==='upgrade' && g?.upgrades[level] && s.wallet>=g.upgrades[level].price)
        return ok({...s,wallet:s.wallet-g.upgrades[level].price,levels:{...s.levels,[id]:level+1}});
      if (c.actionId==='launch') {
        const seed=s.pendingSeed??c.draw??(oldLaunch?params.seed:undefined);
        if (!natural(seed) || seed>0xffffffff) return null;
        const bag = packBox(s.selected.map(key=>issued(s,key)));
        const {pendingSeed,...departing}=s;
        const entry=nextField({...departing,round:s.round+1,plan:planner.generate(seed),index:0,bag,health:null,departureFlags:[...s.progressFlags],flags:[],reports:[],points:0});
        // A previously saved room may have a loadout but no draw yet. Pin that
        // first rejected draw once without starting the round or spending anything.
        if (!caseBindings && c.draw!==undefined && entry.reason?.code==='arrivalBoxFull')
          return {state:s,message:entry.reason.text};
        return entry;
      }
    }
    if (s.phase==='between' && c.actionId==='resupply') {
      const manifest = inventoryManifest(s.bag,'resupply',config.exchangePoints);
      return ok({...s,phase:'supply',health:null,bag:transferInventory(s.bag,manifest),
        points:s.points+manifest.supplyPoints+fee(s.reports.slice(-1),config.scorePerSupplyPoint)});
    }
    if (s.phase==='supply') {
      const owned=s.bag.find(i=>i.instanceId===id);
      const stored=s.bureauHold??[];
      const reserved=stored.find(i=>i.instanceId===id);
      if (c.actionId==='exchange' && g && s.points>=g.points && !owned && !reserved) {
        const bag=packBox([...s.bag,issued(s,id)]);
        // Published histories may contain an exchange accepted before arrival checks.
        // The reader still verifies the whole snapshot; live commands always preflight.
        if (!bag) return packingRefusal('请换一件支给。');
        if (!fitsDeparture(s,bag)) {
          const publishedPrefix=!caseBindings && replaying && !s.history.some(cmd=>cmd.type==='run' &&
            ['refund','store','retrieve'].includes(cmd.actionId));
          if (!publishedPrefix) return packingRefusal('请换一件支给。');
        }
        return ok({...s,bag,points:s.points-g.points});
      }
      if (c.actionId==='refund' && g && owned && exchangedHere(s,id))
        return ok({...s,bag:s.bag.filter(i=>i!==owned),points:s.points+g.points});
      if (c.actionId==='store' && owned?.origin==='bureau' && !reserved && !exchangedHere(s,id) && !fitsDeparture(s,s.bag))
        return ok({...s,bag:s.bag.filter(i=>i!==owned),bureauHold:[...stored,owned]});
      if (c.actionId==='retrieve' && reserved && !owned) {
        const bag=packBox([...s.bag,reserved]);
        if (!bag || !fitsDeparture(s,bag)) return packingRefusal('可以在后续补给时取回。');
        return ok({...s,bag,bureauHold:stored.filter(i=>i!==reserved)});
      }
    }
    if (['between','supply'].includes(s.phase) && c.actionId==='advance') {
      return nextField(upcoming(s));
    }
    if (s.phase==='settlement' && c.actionId==='home') {
      const earned=fee(s.reports,config.scorePerCurrency);
      const {bureauHold,...roomState}=s;
      return ok({...roomState,phase:'room',wallet:s.wallet+earned,plan:null,field:null,index:0,bag:[],points:0,flags:[],departureFlags:[],reports:[],
        lastSettlement:{round:s.round,finished:inspect(s).phase==='complete',reports:s.reports,earned}});
    }
    return null;
  }
  function apply(s,c,ledger=null,recordField=false) {
    const validDraw=c?.draw===undefined || (needsDraw(s,c) && natural(c.draw) && c.draw<=0xffffffff);
    const result=validDraw ? reduce(s,c,ledger!==null,recordField) : null;
    if (!result?.state) return {ok:false,state:s,reason:result?.reason??{code:'unavailable',text:'当前不能执行这项操作。'}};
    const revision=s.revision+1;
    const history=ledger??s.history.slice();
    history.push(ledger?c:structuredClone(c));
    const state={...result.state,revision,history};
    if (state.phase==='room' && c.draw!==undefined) state.pendingSeed=c.draw;
    return {ok:true,state,message:result.message,scene:withSceneContext(result.scene,{revision}),
      ...(result.fieldRecord ? {fieldRecord:{...result.fieldRecord,revision,
        scene:withSceneContext(result.fieldRecord.scene,{revision})}} : {})};
  }
  function replay(raw, until) {
    const saved=typeof raw==='string'?JSON.parse(raw):raw;
    if (saved?.version!==config.version || !Array.isArray(saved.history) || saved.revision!==saved.history.length) return null;
    if (caseBindings && !sameJSON(saved.caseBindings,caseBindings)) return null;
    let state=createV03Run(),scene=null;
    const ledger=[];
    const fieldHistory=until==='field'?createFieldHistory():null;
    for (const command of saved.history) {
      const before=state;
      const result=apply(state,command,ledger,!!fieldHistory);
      if (!result.ok) return null;
      state=result.state;
      if (until===state.revision) scene=result.scene??null;
      if (fieldHistory && state.round===saved.round && state.index===saved.index) {
        forgetRemovedEvidenceDialogue(fieldHistory.evidence,inspect(before)?.evidence,inspect(state)?.evidence);
        collectEvidenceDialogue(fieldHistory.evidence,result.scene);
        collectFieldRecord(fieldHistory,result.fieldRecord);
      }
    }
    return sameJSON(saved,state)?{state,scene,fieldHistory}:null;
  }
  return {createV03Run,v03View,v03Dispatch(s,c) {
    const command=needsDraw(s,c) ? {...c,draw:drawSeed()} : c;
    const result=apply(s,command);
    return {...result,view:v03View(result.state)};
  },loadV03Save(raw) {try{return replay(raw)?.state??null;}catch{return null;}},
    review(s,revision){return replay(s,revision)?.scene??null;},
    reviewField(s){return (s?.field && replay(s,'field')?.fieldHistory) || createFieldHistory();}};
}
