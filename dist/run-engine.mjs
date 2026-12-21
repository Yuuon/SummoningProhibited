import {collectFieldRecord,createFieldHistory} from './field-actions.mjs';
import { collectEvidenceDialogue, forgetRemovedEvidenceDialogue, withSceneContext } from './v04-investigation.mjs';
import {createV03Engine,sameJSON} from './v03-engine.mjs';
import {packings,validPlacements} from './v03-packing.mjs';
import {inventoryManifest,transferInventory,validateExchangeItems} from './v03-campaign.mjs';
import {compileItinerary,ordinaryCategories} from './run-itinerary.mjs';
import {compileRoomScoring,validateRoomActions,withRoomControl} from './run-field-control.mjs';
import {roomActionBinding,verifiedFixedPack} from './fixed-pack.mjs';
import {checkStoryCapacity,fieldEvents,fieldInventory,isFieldRoundVersion,prepareFieldCase} from './run-field-case.mjs';

const emptyBox = {items:[],tools:[],targets:[],endpoints:[],initial:[],discardable:[]};
const levelOf = (s,id) => Object.hasOwn(s.levels,id) ? s.levels[id] : 0;
const positive = n => Number.isSafeInteger(n) && n > 0;
const natural = n => Number.isSafeInteger(n) && n >= 0;
function packBox(items) {
  if (validPlacements(items,items)) return items;
  const places = packings(items).next().value;
  if (!places) return null;
  return items.map(i => ({...i,...places.find(p=>p.instanceId===i.instanceId)}));
}

// Published cases use the room's transferable inventory.
function prepareCase(pack,config) {
  if (pack.world) throw new TypeError('现场案包需要固定绑定。');
  const data = pack.inventory ?? emptyBox;
  validateExchangeItems(data.items,config.exchangePoints);
  const engine = createV03Engine({...pack,inventory:data});
  function arrivalBox(state,carry) {
    const local=state.items.filter(i=>i.origin!=='bureau' && !carry.some(c=>c.instanceId===i.instanceId));
    return packBox([...carry,...local]);
  }
  return {
    ...engine,
    carry:(field,previous)=>({bag:field.items,health:field.control?.encounter.health??field.encounter?.health??previous.health}),
    report:field=>field.report,
    fits:(seed,carry)=>!!arrivalBox(engine.createV03Run(seed),carry),
    enter(seed,carry,health,stored) {
      const state = engine.createV03Run(seed);
      const items = arrivalBox(state,carry);
      if (!items) return null;
      const held = new Set([...carry,...stored].map(i=>i.instanceId));
      const taken = pack.actions.filter(a=>a.type==='pickup' && held.has(a.instanceId)).map(a=>a.instanceId);
      const arrived=engine.enterWithItems(state,items,taken);
      if (arrived.encounter && health!==null)
        arrived.encounter={...arrived.encounter,health:Math.min(health,arrived.encounter.health)};
      return arrived;
    },
  };
}
export function createRoomEngine(config,packs,bindings=null,options) {
  const fieldRound=bindings!==null;
  const mixed=options?.publishedBindings;
  const shared=fieldRound && config.inventoryMode==='shared-field';
  // A room that carries items between cases settles them on a successful return,
  // independently of how it equips the next departure.
  const carriesInventory=!fieldRound || shared;
  const tool=config.swapTool;
  if ((mixed && (fieldRound||config.version!=='room-script-pool-1'||options.previousRoom||!options.manifestHash)) ||
      (Object.hasOwn(config,'inventoryMode') && !shared) || (Object.hasOwn(config,'swapTool')&&(!shared||!tool)) ||
      fieldRound!==isFieldRoundVersion(config.version))
    throw new TypeError('不支持的房间配置。');
  if (fieldRound && (bindings.size!==packs.size || Object.keys(config.cases).length!==packs.size ||
      config.equipment.length || (!shared && !sameJSON(config.exchangePoints,{})) || config.itinerary.mode!=='script-pool' ||
      (!tool&&(!sameJSON(config.itinerary.chaosChances,[0,0])||config.itinerary.chaos.length||config.itinerary.replacements.length))))
    throw new TypeError('现场房间配置与登记不符。');
  const inventory=shared?fieldInventory(packs,config.exchangePoints,tool,bindings):null;
  const planner = compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
  const previous=!fieldRound && options?.previousRoom;
  const previousPlanner=previous && compileItinerary(previous.itinerary,new Set(packs.keys()));
  const plannerFor=s=>previous && s.version===previous.version ? previousPlanner : planner;
  const engines = new Map();
  const controlled = new Map();
  const progressEvents = new Map();
  for (const [ref,pack] of packs) {
    const scoring=compileRoomScoring(config,ref,pack);
    if(mixed?.has(ref)||config.cases[ref]?.binding) {
      const binding=mixed?.get(ref);
      if(!binding||ref!==pack.id||!sameJSON(config.cases[ref].binding,binding))
        throw new TypeError('房间现场案包与登记不符。');
      if(!roomActionBinding(binding)) {
        engines.set(ref,prepareFieldCase(pack,binding,null,true));
        progressEvents.set(ref,[]);
        continue;
      }
      if(!verifiedFixedPack(pack,binding)||pack.sourceMap.row!==config.cases[ref].scriptId)
        throw new TypeError('房间案包与剧本登记不符。');
      validateRoomActions(pack);
    }
    if (fieldRound) {
      const row=config.cases[ref];
      if (row.catalog!==ref || pack.id!==ref || (!tool&&Object.hasOwn(row,'events')))
        throw new TypeError('现场关卡与登记不符。');
      engines.set(ref,prepareFieldCase(pack,bindings.get(ref),inventory));
      progressEvents.set(ref,tool?fieldEvents(row,pack.world,config.itinerary.challenge):[]);
      continue;
    }
    // Preserve the time policy for legacy rooms and the original agreement tier checks.
    const local=scoring ? {...pack,scoringPolicy:scoring.timePolicy} : pack;
    engines.set(ref,prepareCase(local,config));
    if (Object.hasOwn(local,'fieldControl')) controlled.set(ref,withRoomControl(local,engines.get(ref),scoring));
    const events=config.cases[ref].events??[];
    if (!Array.isArray(events) || events.some(e=>!e || typeof e.flag!=='string' || !e.flag ||
        !['complete','action'].includes(e.on??'complete') || !['run','persistent'].includes(e.scope??'run') ||
        (e.on==='action' && !e.action) || (e.action && !pack.actions.some(a=>a.id===e.action)) ||
        !(e.evidence??[]).every(id=>pack.evidence.some(row=>row.id===id))))
      throw new TypeError('无效的关卡事件声明：'+ref);
    progressEvents.set(ref,events);
  }
  if(shared) checkStoryCapacity(config.itinerary,engines,progressEvents,options);
  const gear = new Map(config.equipment.map(row=>[row.item.instanceId,row]));
  if (!config.version || gear.size!==config.equipment.length || !natural(config.costLimit) ||
      !positive(config.scorePerCurrency) || !positive(config.scorePerSupplyPoint) ||
      [...gear.values()].some(g=>!positive(g.cost)||!positive(g.points)||g.item.origin!=='bureau'||
        !packBox([g.item])||g.upgrades.some(u=>!positive(u.price)||!positive(u.maxUses))))
    throw new TypeError('房间整备配置无效。');
  const fee = (reports, divisor) => reports.reduce((sum,r)=>sum+Math.floor(Math.max(0,r.breakdown?.total??0)/divisor),0);
  const caseRef = s => s.plan.stages[s.index].caseRef;
  const localEngine = s => (s.version===config.version && controlled.get(caseRef(s))) || engines.get(caseRef(s));
  function createV03Run() {
    return {version:config.version,...(mixed?{manifestHash:options.manifestHash}:{}),revision:0,phase:'room',wallet:0,levels:{},selected:[],round:0,
      plan:null,index:0,field:null,flags:[],reports:[],bag:[],points:0,lastSettlement:null,health:null,progressFlags:[],departureFlags:[],history:[]};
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
    const index=s.index+1,plan=plannerFor(s).enterNext(s.plan,index,[...s.progressFlags,...s.flags],s.departureFlags);
    return {...s,index,plan};
  }
  function fitsDeparture(s,bag) {
    const next=upcoming(s);
    return localEngine(next).fits(next.plan.stages[next.index].seed,bag,s.bureauHold);
  }
  const storable=i=>i.origin==='bureau'&&!i.story&&i.instanceId!==tool.id;
  const supplies=s=>[...s.bag,...(s.bureauHold??[])];
  function manifestFor(s,mode) {
    return inventoryManifest(shared?supplies(s):s.bag,mode,config.exchangePoints);
  }
  function finalReceipt(s) {
    if (!carriesInventory || s.phase!=='settlement' || s.field.phase!=='complete') return null;
    return inventoryManifest(supplies(s),'finalReturn',config.exchangePoints);
  }
  function returnedItems(s,manifest) {
    return {bag:transferInventory(s.bag,manifest),
      ...(shared&&s.bureauHold?{bureauHold:transferInventory(s.bureauHold,manifest)}:{})};
  }
  // Only move explicitly selected instances. The resulting checkpoint is
  // committed together with departure or a successful bureau preflight.
  function rearrange(s,ids) {
    const selected=new Set(ids),stored=s.bureauHold??[];
    const chosen=i=>selected.has(i.instanceId);
    const deposit=s.bag.filter(chosen),retrieve=stored.filter(chosen);
    if(!ids.length||deposit.length+retrieve.length!==ids.length||!deposit.every(storable)) return null;
    const keep=items=>items.filter(i=>!chosen(i));
    const bag=packBox([...keep(s.bag),...retrieve]);
    return bag&&{...s,bag,bureauHold:[...keep(stored),...deposit]};
  }
  const adjustFailure=()=>({reason:{code:'arrivalBoxFull',text:'这组携带安排无法出发，请调整寄存或取回的支给。'}});
  function swap(s,id,category,commit=false) {
    if(!tool||id!==tool.id||!['between','supply'].includes(s.phase)) return null;
    const item=s.bag.find(i=>i.instanceId===id);
    const index=s.index+1;
    // Only an explicitly public, unconditional story slot can affect the UI.
    // Private flags are consulted by replaceNext after a real submission.
    if(!config.itinerary.challenge&&config.itinerary.replacements.some(r=>
       r.public===true&&r.stage===index+1&&!r.flags.length&&!r.atDeparture?.length))
      return {reason:{code:'fixedStage',text:'下一关已指定，不能换关。'}};
    if(!item||!positive(item.usesLeft)) return {reason:{code:'spent',text:'没有剩余次数。'}};
    // Starting kits are static. Check the held layout without rolling a seed.
    const fits=ref=>engines.get(ref).fits(0,s.bag,s.bureauHold);
    const reason=planner.replacementReason(s.plan,index,category,fits);
    if(reason||!commit) return {reason};
    const result=planner.replaceNext(s.plan,index,category,[...s.progressFlags,...s.flags],s.departureFlags,fits);
    if(!result.ok) return {reason:result.reason};
    const bag=s.bag.map(i=>i===item?{...i,usesLeft:i.usesLeft-1}:i);
    // One accepted command replaces the reservation, spends the instance and
    // lands in the new field. Do not run the ordinary chaos roll afterwards.
    return nextField({...s,index,plan:result.plan,bag});
  }
  function equipment(s) {
    const rows=[...gear].map(([id,g])=>({id,label:g.item.label,cost:g.cost,points:g.points,selected:s.selected.includes(id),
      remaining:issued(s,id).maxUses,unit:g.item.useUnit,level:levelOf(s,id),nextPrice:g.upgrades[levelOf(s,id)]?.price??null}));
    if (shared || s.phase!=='supply') return rows;
    const stored=s.bureauHold??[];
    const fits=fitsDeparture(s,s.bag);
    for (const item of [...s.bag,...stored]) {
      if (!gear.has(item.instanceId)) rows.push({id:item.instanceId,label:item.label});
    }
    return rows.map(row=>({...row,stored:stored.some(i=>i.instanceId===row.id),
      refundable:exchangedHere(s,row.id),canStore:!fits && s.bag.some(i=>i.instanceId===row.id && i.origin==='bureau')}));
  }
  function v03View(s) {
    const fixedField=s.field&&mixed?.get(caseRef(s))?.contract==='system-exploration';
    const child = s.field ? localEngine(s).v03View(s.field,shared||fixedField?s.bag:undefined) : {};
    const controls = {phase:s.phase,stage:s.index+1,count:config.itinerary.chaosChances.length,
      wallet:s.wallet,points:s.points,round:s.round,loadoutCost:s.selected.reduce((v,id)=>v+gear.get(id).cost,0),
      limit:config.costLimit,equipment:equipment(s),reports:s.reports,lastSettlement:s.lastSettlement,
      earned:fee(s.reports,config.scorePerCurrency),failed:s.field?.phase==='failed',bag:s.bag};
    if(fixedField) controls.fixedField=true;
    if (tool&&['between','supply'].includes(s.phase)) {
      // This list is independent of the upcoming draw and private flags.
      controls.capacity=supplies(s).filter(storable).map(item=>({...item,stored:!s.bag.includes(item)}));
      controls.swap={id:tool.id,label:tool.label,usesLeft:s.bag.find(i=>i.instanceId===tool.id)?.usesLeft??0,
        choices:ordinaryCategories.map(category=>({category,reason:swap(s,tool.id,category).reason}))};
    }
    if (shared) {
      controls.sharedInventory=true;
      if (s.phase==='between' || s.phase==='supply') controls.reportPoints=fee(s.reports.slice(-1),config.scorePerSupplyPoint);
      if (s.phase==='between') controls.returnPreview=manifestFor(s,'resupply');
      if (s.phase==='supply') controls.returnReceipt=s.returnReceipt;
    }
    const receipt=finalReceipt(s);
    if (receipt) controls.returnPreview=receipt;
    return {...child,revision:s.revision,run:controls};
  }
  function nextField(s) {
    const field=localEngine(s).enter(s.plan.stages[s.index].seed,s.bag,s.health,s.bureauHold??[]);
    if (field) {
      if (!shared) return {state:{...s,phase:'field',field}};
      const carried=localEngine(s).carry(field,s);
      if (!carried.bag) return packingRefusal('请先腾出空间。');
      const {returnReceipt,...rest}=s;
      return {state:{...rest,phase:'field',field,...carried}};
    }
    if (tool&&s.phase!=='room') return adjustFailure();
    if (shared) return packingRefusal(s.phase==='between'?'可以回管理局补给。':'未进入现场。');
    const hint={room:'请调整携带的支给。',between:'可以回管理局整理。',supply:'请撤回兑换或暂存随行支给。'};
    return packingRefusal(hint[s.phase]);
  }
  function packingRefusal(hint) {
    return {reason:{code:'arrivalBoxFull',text:'手提箱装不下这组物品。'+hint}};
  }
  // The first explicit room operation and a confirmed return open a new draw.
  // Its entropy belongs to the persisted command, never to replay or the view.
  function needsDraw(s,c) {
    if (c?.type!=='run' || c.revision!==s.revision) return false;
    if (s.phase==='room' && s.pendingSeed===undefined)
      return c.actionId==='launch' || (!shared && ['select','upgrade'].includes(c.actionId));
    return s.phase==='settlement' && c.actionId==='home';
  }
  function reduce(s,c,replaying,recordField) {
    if (c?.revision!==s.revision) return null;
    if (c.type!=='run') {
      if (s.phase!=='field') return null;
      const result = localEngine(s).v03Dispatch(s.field,{...c,revision:s.field.revision},
        {recordField,held:s.bag,health:s.health,replaying});
      if (!result.ok) return {reason:result.reason};
      const field = result.state;
      let next = {...s,field,...localEngine(s).carry(field,s,result.layout)};
      if (shared && !next.bag) return packingRefusal('请先腾出空间。');
      if (field.phase!=='failed') {
        for (const event of progressEvents.get(caseRef(s))) {
          if ((event.on!=='action' && field.phase!=='complete') || (event.action && event.action!==c.actionId) ||
              !(event.evidence??[]).every(id=>field.evidence.includes(id))) continue;
          const key=event.scope==='persistent'?'progressFlags':'flags';
          if (!next[key].includes(event.flag)) next[key]=[...next[key],event.flag];
        }
      }
      if (field.phase==='complete') {
        next = {...next,reports:[...s.reports,localEngine(s).report(field)],
          phase:s.index+1===s.plan.stages.length?'settlement':'between'};
      } else if (field.phase==='failed') next.phase='settlement';
      return {state:next,scene:result.scene,fieldRecord:result.fieldRecord,message:result.message};
    }
    const params=c.args??{};
    if (!params || typeof params!=='object' || Array.isArray(params)) return null;
    const adjust=tool&&['advance','resupply'].includes(c.actionId)&&Object.hasOwn(params,'transfer');
    const oldLaunch=!fieldRound && s.version!=='room-script-pool-1' && (!previous || s.version===previous.version) && replaying &&
      c.actionId==='launch' && s.pendingSeed===undefined && c.draw===undefined;
    const keys=adjust?['transfer']:tool&&c.actionId==='swap'?['category','id']:
      ['select','upgrade','exchange','refund','store','retrieve'].includes(c.actionId)?['id']:oldLaunch?['seed']:[];
    if ((adjust&&!Array.isArray(params.transfer)) || !sameJSON(Object.keys(params).sort(),keys)) return null;
    const id = params.id;
    if(tool&&c.actionId==='swap') return swap(s,id,params.category,true);
    const g = gear.get(id);
    const level=levelOf(s,id);
    const ok = state => ({state});
    if (c.actionId==='withdraw' && (!shared || s.phase!=='room')) {
      const {pendingSeed,bureauHold,returnReceipt,...roomState}=s;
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
        const bag = tool?inventory.initial():packBox(s.selected.map(key=>issued(s,key)));
        const {pendingSeed,bureauHold,...departing}=s;
        const entry=nextField({...departing,round:s.round+1,plan:plannerFor(s).generate(seed,s.progressFlags),index:0,bag,health:null,departureFlags:[...s.progressFlags],flags:[],reports:[],points:0});
        // A previously saved room may have a loadout but no draw yet. Pin that
        // first rejected draw once without starting the round or spending anything.
        if (!shared && c.draw!==undefined && entry.reason?.code==='arrivalBoxFull')
          return {state:s,message:entry.reason.text};
        return entry;
      }
    }
    if (carriesInventory && s.phase==='between' && c.actionId==='resupply') {
      const manifest=manifestFor(s,'resupply');
      const returned={...s,...returnedItems(s,manifest)};
      const next=adjust?rearrange(returned,params.transfer):returned;
      if (shared && (!next||!fitsDeparture(next,next.bag))) return tool?adjustFailure():packingRefusal('补给未结算。');
      return ok({...next,phase:'supply',health:null,
        ...(shared?{field:null,returnReceipt:manifest}:{}),
        points:s.points+manifest.supplyPoints+fee(s.reports.slice(-1),config.scorePerSupplyPoint)});
    }
    if (!shared && s.phase==='supply') {
      const owned=s.bag.find(i=>i.instanceId===id);
      const stored=s.bureauHold??[];
      const reserved=stored.find(i=>i.instanceId===id);
      if (c.actionId==='exchange' && g && s.points>=g.points && !owned && !reserved) {
        const bag=packBox([...s.bag,issued(s,id)]);
        // Published histories may contain an exchange accepted before arrival checks.
        // The reader still verifies the whole snapshot; live commands always preflight.
        if (!bag) return packingRefusal('请换一件支给。');
        if (!fitsDeparture(s,bag)) {
          const publishedPrefix=replaying && !s.history.some(cmd=>cmd.type==='run' &&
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
      const next=adjust?rearrange(s,params.transfer):s;
      return next?nextField(upcoming(next)):adjustFailure();
    }
    if (s.phase==='settlement' && c.actionId==='home') {
      const earned=fee(s.reports,config.scorePerCurrency);
      const {bureauHold,...roomState}=s;
      const finished=s.field.phase==='complete';
      const receipt=finalReceipt(s);
      const points=receipt?s.points+receipt.supplyPoints:0;
      // Loadout rooms reissue selected gear at launch. Only persistent bags survive home.
      const items=shared && receipt?returnedItems(s,receipt):{bag:[]};
      return ok({...roomState,...items,phase:'room',wallet:s.wallet+earned,plan:null,field:null,index:0,
        points,flags:[],departureFlags:[],reports:[],
        lastSettlement:{round:s.round,finished,reports:s.reports,earned,
          ...(receipt?{returnReceipt:receipt,supplyPoints:points}:{})}});
    }
    return null;
  }
  // The slot reuses a room record after home/withdraw. Keep an active
  // departure (including its selected loadout) on the original planner.
  function startRoom(s) {
    if (!previous || s.version!==previous.version || s.phase!=='room' ||
        (s.revision && !['home','withdraw'].includes(s.history.at(-1).actionId))) return s;
    return {...s,version:config.version,...(s.revision ? {legacyRevision:s.revision} : {})};
  }
  function apply(s,c,ledger=null,recordField=false) {
    const reject=reason=>({ok:false,state:s,reason:reason??{code:'unavailable',text:'当前不能执行这项操作。'}});
    if(mixed&&(!c||Object.keys(c).some(k=>!['type','actionId','revision','args','draw'].includes(k)))) return reject();
    // Shared rooms have no loadout arguments. Validate before drawing, and
    // only accept a recorded draw when replaying the corresponding command.
    if (shared && c?.type==='run' && c.args!==undefined && !sameJSON(c.args,{})) {
      if (!tool || !c.args || !['swap','advance','resupply'].includes(c.actionId)) return reject();
    }
    const draw=needsDraw(s,c);
    if ((shared||mixed) && ledger===null && c?.draw!==undefined) return reject();
    if (ledger===null && draw) c={...c,draw:crypto.getRandomValues(new Uint32Array(1))[0]};
    if ((shared||mixed) && draw && c.draw===undefined) return reject();
    if (c?.draw!==undefined && (!draw || !natural(c.draw) || c.draw>0xffffffff)) return reject();
    // Mixed rooms have no legacy command formats or preflight exemptions.
    const result=reduce(ledger ? s : startRoom(s),c,ledger!==null&&!mixed,recordField);
    if (!result?.state) return reject(result?.reason);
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
    const legacy=previous && saved?.version===previous.version;
    if ((!legacy && saved?.version!==config.version) || !Array.isArray(saved.history) || saved.revision!==saved.history.length) return null;
    let state=createV03Run(),scene=null;
    if (previous && (legacy || saved.legacyRevision!==undefined)) state.version=previous.version;
    const ledger=[];
    const fieldHistory=until==='field'?createFieldHistory():null;
    for (const command of saved.history) {
      if (!legacy && state.revision===saved.legacyRevision) state=startRoom(state);
      const before=state;
      const result=apply(state,command,ledger,!!fieldHistory);
      if (!result.ok) return null;
      state=result.state;
      const currentStage=state.round===saved.round && state.index===saved.index;
      if (until===state.revision && (!(fieldRound||mixed) || (currentStage && saved.field))) scene=result.scene??null;
      if (fieldHistory && currentStage) {
        forgetRemovedEvidenceDialogue(fieldHistory.evidence,before.field?.evidence,state.field?.evidence);
        collectEvidenceDialogue(fieldHistory.evidence,result.scene);
        collectFieldRecord(fieldHistory,result.fieldRecord);
      }
    }
    return sameJSON(saved,state)?{state,scene,fieldHistory}:null;
  }
  return {createV03Run,v03View,v03Dispatch(s,c) {
    // Only the room ledger can prove a carried item's origin or that a
    // locally valid encounter belongs to this draw and command prefix.
    if((mixed || s.field && controlled.has(caseRef(s))) && !replay(s))
      return {ok:false,state:s,reason:{code:'unavailable',text:'现场记录无效。'}};
    if(fieldRound&&s.phase==='field'&&c?.type!=='run') {
      const {optionalGear}=localEngine(s);
      const carried=shared&&optionalGear&&Object.hasOwn(s.field.inventory,optionalGear)&&
        !s.field.history.some(h=>h.event.type==='equipped');
      if((carried||packs.get(caseRef(s)).world.fieldControl)&&!replay(s))
        return {ok:false,state:s,view:v03View(s),reason:{code:'unavailable',text:'现场记录无效。'}};
    }
    const result=apply(s,c);
    return {...result,view:v03View(result.state)};
  },loadV03Save(raw) {try{return replay(raw)?.state??null;}catch{return null;}},
    review(s,revision){return replay(s,revision)?.scene??null;},
    reviewField(s){return (s?.field && replay(s,'field')?.fieldHistory) || createFieldHistory();}};
}
