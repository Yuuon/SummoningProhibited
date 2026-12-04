import {reformCases} from './reform.mjs';
import {items,clock,ferry,prototypeSourceKey,MAX_TIME,MAX_HEALTH,healthLabel} from './v1-field-data.mjs';
import {badgeTable,gradeReport,payout,supplyBudget} from './v1-settlement.mjs';
import {availableAt,missingRequirements,validateCase} from './case-data.mjs';

import {dice,initialDiceRng} from './seeded-dice.mjs';
export {dice,initialDiceRng};

export const VERSION = 1;
export const STORAGE_KEY = prototypeSourceKey;
export {MAX_TIME,MAX_HEALTH};

const cases = [clock,ferry];
const integer = (x,min,max) => Number.isSafeInteger(x) && x>=min && x<=max;
const has = (s,id) => s.items.includes(id);
const knows = (s,id) => s.evidence.includes(id);
const phaseSet = new Set(['explore','combat','resupply','complete','failed']);
const maxItems=3;
const tradeInItem=s=>s.items.map(id=>items[id]).find(item=>item.tradeIn);

/** A fixture or a new case pack can use the same state machine without a live route. */
export function createEngine(authoredOpeners=reformCases) {
for(const c of [...Object.values(authoredOpeners),ferry]) validateCase(c,items);
const knownProfile=id=>typeof id==='string'&&Object.hasOwn(authoredOpeners,id);
const saveKeyForProfile=profile=>knownProfile(profile)?STORAGE_KEY+':reform:'+profile:STORAGE_KEY;
const caseAt=(s,index)=>index===0&&knownProfile(s.reform)?authoredOpeners[s.reform]:cases[index];
const current = s => caseAt(s,s.caseIndex);
const allowedRewards=s=>Object.values(caseAt(s,0).actions??{}).flatMap(actions=>actions.flatMap(a=>a.rewards??[]));

function initCase(s,caseIndex,health,inventory) {
  const c = caseAt(s,caseIndex);
  return {...s, phase:'explore',caseIndex,time:MAX_TIME,health,area:c.start,items:inventory,evidence:[],
    identity:null,exposure:0,relation:0,fights:0,guard:4,notice:c.intro};
}
function createRun(seed=0,wallet=0,reform) {
  const normalized = (Number.isFinite(Number(seed)) ? Number(seed) : 0) >>> 0;
  const balance = integer(wallet,0,Number.MAX_SAFE_INTEGER-8) ? wallet : 0;
  return initCase({version:VERSION,seed:normalized,rng:initialDiceRng(normalized),
    ...(knownProfile(reform)?{reform}:{}),wallet:balance, reports:[], award:0, paid:false, resupply:null},0,MAX_HEALTH,['clamp']);
}
function loadSave(raw) {
  try {
    const s=typeof raw==='string'?JSON.parse(raw):raw;
    if (!s || s.version!==VERSION || !phaseSet.has(s.phase) || !integer(s.caseIndex,0,1) ||
        (Object.hasOwn(s,'reform')&&!knownProfile(s.reform)) ||
        !integer(s.seed,0,0xffffffff) || !integer(s.rng,1,0xffffffff) ||
        !integer(s.time,0,30) || !integer(s.health,0,6) || !integer(s.guard,0,4) ||
        !integer(s.wallet,0,Number.MAX_SAFE_INTEGER) || !integer(s.exposure,0,200) ||
        !integer(s.fights,0,30) || !integer(s.relation,-50,50) || !integer(s.award,0,8) ||
        !Object.hasOwn(current(s).places,s.area) || typeof s.paid!=='boolean' || typeof s.notice!=='string' ||
        !Array.isArray(s.items) || s.items.length>maxItems || !s.items.includes('clamp') ||
        !s.items.every(x=>Object.hasOwn(items,x)&&(['clamp','key','lockpick'].includes(x)||allowedRewards(s).includes(x))) ||
        !Array.isArray(s.evidence) || !s.evidence.every(x=>Object.hasOwn(current(s).evidence,x)) ||
        !(s.identity===null || s.identity===current(s).truth) ||
        !Array.isArray(s.reports) || s.reports.length>2 || !s.reports.every(r=>r&&Object.hasOwn(badgeTable,r.grade)&&
          typeof r.title==='string'&&typeof r.summary==='string'&&Array.isArray(r.reasons)&&r.reasons.every(x=>typeof x==='string')&&
          integer(r.elapsed,0,30))) return null;
    const terminal = s.phase==='complete' || s.phase==='failed';
    if (s.paid!==terminal || s.award!==(terminal?s.reports.reduce((t,r)=>t+badgeTable[r.grade].reward,0):0) ||
        (s.phase==='complete'&&s.reports.length!==2) || (s.phase==='resupply'&&(s.caseIndex!==0||s.reports.length!==1)) ||
        (!terminal&&s.time===0) || (s.phase==='failed'&&s.time!==0)) return null;
    const added = s.resupply===null ? null : (typeof s.resupply==='string'?s.resupply:null);
    return {...s, items:[...s.items],evidence:[...s.evidence],reports:s.reports.map(r=>({...r,reasons:[...r.reasons]})),resupply:added};
  } catch {return null;}
}
function tell(s,notice) {return {...s,notice};}
function collect(s,id) {
  return knows(s,id)?s:{...s,evidence:[...s.evidence,id]};
}
function time(s,cost) {
  return {...s,time:Math.max(0,s.time-cost)};
}
function pay(s,phase) {
  if(s.paid) return {...s,phase};
  return {...s,phase,...payout(s.wallet,s.reports)};
}
function expire(s) {
  return tell(pay(s,'failed'),'行动时间耗尽。本案未结案，不计入这轮报酬。');
}
function takeTime(s,cost) {
  const n=time(s,cost);
  return n.time===0?expire(n):n;
}
function seal(s,optimal,summary,notice) {
  const report=gradeReport(current(s).name,s,MAX_TIME-s.time,optimal,summary);
  const n={...s,reports:[...s.reports,report],notice};
  return s.caseIndex===0?{...n,phase:'resupply'}:pay(n,'complete');
}
function budgetOf(s) {
  return supplyBudget(s.reports[0],tradeInItem(s)?.tradeIn??0);
}
function compromise(s) {
  return s.caseIndex===0 ? seal({...s,relation:s.relation+1},false,
    '你私下撤去了拘束，护送弥娅立即离开。人群没收到任何通告，也没人继续追究她未做完的工作。',
    '私下送返已完成。') : seal(s,false,'你确认修船人的安全后将他立即送返，散在渡口的工具留在了当地。',
    '修船人已送返。');
}
function ideal(s) {
  return s.caseIndex===0 ? seal({...s,relation:s.relation-2,exposure:s.exposure+3},true,
    '弥娅让钟敲完本班。你请她当众确认当班承诺和长期契约不是一回事，公开撤契；何时返程由她决定。执政官不再同你说话。',
    '公开撤契已完成。') : seal(s,true,'你为修船人安排了一晚住处。他收齐工具后，自行选择返回。',
    '临时安置已完成。');
}
function forced(s) {
  return seal({...s,relation:s.relation-2,exposure:s.exposure+4},false,
    '守卫退下后，你强制中止了召唤。弥娅脱离了拘束，当地把这次行动视为冲突。',
    '强制终止已完成。');
}
function combat(s) {
  let n=takeTime(s,1);
  if(n.phase==='failed') return n;
  let attack, counter;
  [n,attack]=dice(n);
  if(attack>=3) n={...n,guard:Math.max(0,n.guard-2)};
  if(n.guard===0) return tell({...n,phase:'explore'},'你掷出 '+attack+'，守卫败退。可以正式终止召唤，也可以改变处理方式。');
  [n,counter]=dice(n);
  if(counter>=3) n={...n,health:Math.max(0,n.health-2)};
  const note='你掷出 '+attack+'，守卫掷出 '+counter+'。';
  if(n.health>0) return tell(n,note);
  n=takeTime(n,8);
  return n.phase==='failed'?tell(n,note+' 你倒地，剩余行动时间耗尽。'):
    tell({...n,phase:'explore',health:3,area:current(n).start},note+' 你倒地，消耗 8 行动时间后在广场恢复至重伤状态。');
}
function action(out,id,label,cost,detail,group,apply,extra={}) {
  const disabled=!!extra.disabled;
  const posture=extra.posture??(disabled?'locked':'available');
  const toolName=extra.itemId?(items[extra.itemId]?.name??null):null;
  const tools=extra.meta?.tools??(toolName?[toolName]:[]);
  const consumes=extra.meta?.consumes??[];
  const meta={target:extra.meta?.target??extra.target??null,tools,consumes};
  out.push({id,label,cost,detail,group,apply,disabled:false,...extra,posture,
    disabledReason:posture==='locked'?(extra.disabledReason??null):null,toolName,meta});
}
function caseActions(s) {
  const c=current(s), out=[];
  const add=(...x)=>action(out,...x);
  if(s.phase==='complete'||s.phase==='failed') return out;
  if(s.phase==='combat') {
    add('roll','掷骰交手',1,'每方掷 d6，3 点及以上命中。','combat',combat,{spentInside:true});
    return out;
  }
  if(s.phase==='resupply') {
    const budget=budgetOf(s);
    const local=tradeInItem(s);
    const info=local?'交回'+local.name+'；':'无当地物品上交；';
    add('continue','带物直行',0,local?'保留'+local.name+'和当前健康，进入渡口。':'保留当前健康，不兑换装备。','resupply',
      n=>tell({...initCase(n,1,n.health,[...n.items]),resupply:'carry'},ferry.intro));
    add('refill','回局补给',0,info+'健康恢复，不兑换道具。','resupply',
      n=>({...initCase(n,1,MAX_HEALTH,['clamp']),resupply:'refill'}));
    add('exchange','回局并兑换开锁器',0,info+'健康恢复，消耗 2 补给点兑换。','resupply',
      n=>({...initCase(n,1,MAX_HEALTH,['clamp','lockpick']),resupply:'exchange'}),
      {disabled:budget<2,disabledReason:budget<2?'补给点数不足（需 2 点）':null,
        meta:{consumes:[{label:'补给点',amount:2}]}});
    return out;
  }
  const move=(to,cost,detail='',extra={})=>add('go-'+to,'前往'+c.places[to].name,cost,detail||c.places[to].description,'navigate',
    n=>tell({...n,area:to},'已到达'+c.places[to].name+'。'),{target:to,...extra,meta:{target:c.places[to].name,...(extra.meta??{})}});
  const note=(id,label,cost,key,group='inspect',extra={})=>{
    const done=knows(s,key);
    const disabled=done||!!extra.disabled;
    return add(id,label,cost,
      done?'已记录，见调查案卷。':group==='item'?(id.startsWith('compare-')?'比对召唤残响。':'记录现场痕迹。'):
      group==='talk'?'了解当事人的说法。':'查看现场记录。',group,
      n=>tell(collect(n,key),c.evidence[key].text),
      {...extra,disabled,posture:done?'completed':disabled?'locked':'available'});
  };
  const directlyAtStart=s.area===c.start;
  const matching=knows(s,'echo');
  const authored=()=> {
    for(const a of availableAt(s,c)) {
      const disabled=!a.ready||(a.itemId&&!has(s,a.itemId));
      const reasons=missingRequirements(s,a.requires,c,items);
      if(a.itemId&&!has(s,a.itemId)) {
        const need='需携带'+(items[a.itemId]?.name??a.itemId);
        if(!reasons.includes(need)) reasons.push(need);
      }
      const reqTools=[...(a.itemId?[a.itemId]:[]),...(a.requires?.items??[])]
        .filter((id,i,arr)=>arr.indexOf(id)===i)
        .map(id=>items[id]?.name??id);
      if(a.op==='collect') note(a.id,a.label,a.cost,a.evidence,a.group,
        {...(a.itemId?{itemId:a.itemId,target:a.target}:{}),disabled,
          disabledReason:reasons.join('；')||null,meta:{target:a.target??null,tools:reqTools,consumes:[]}});
      else if(a.op==='travel') add(a.id,a.label??'前往'+c.places[a.to].name,a.cost,a.detail??c.places[a.to].description,'navigate',
        n=>tell({...n,area:a.to},a.notice??'已到达'+c.places[a.to].name+'。'),
        {...(a.map===false?{}:{target:a.to}),disabled:!!disabled,
          disabledReason:reasons.join('；')||null,meta:{target:c.places[a.to].name,tools:reqTools,consumes:[]}});
      else if(a.op==='finish') {
        const reward=(a.rewards??[]).filter(id=>!has(s,id));
        const bagFull=s.items.length+reward.length>maxItems;
        if(bagFull) reasons.push('手提箱空间不足');
        add(a.id,a.label,a.cost,a.detail,'close',n=>seal({...n,items:[...n.items,...reward],
          relation:Math.max(-50,Math.min(50,n.relation+(a.deltas?.relation??0))),
          exposure:Math.min(200,n.exposure+(a.deltas?.exposure??0))},!!a.optimal,a.summary,a.notice),
          {disabled:!!disabled||bagFull,disabledReason:reasons.join('；')||null,
            meta:{target:c.people[c.truth]?.name??null,tools:reqTools,consumes:[]}});
      }
    }
  };
  const legacy=cases.includes(c);
  if(!legacy) authored();
  else if(s.caseIndex===0) {
    if(s.area==='square') {
      move('office',1); move('tower',1);
      note('talk-official','与执政官交谈',2,'official','talk');
      note('talk-miya','与弥娅交谈',2,'wish','talk');
      note('talk-ino','与伊诺交谈',2,'badge','talk');
      if(s.seed%2===1) note('inspect-register','查看公示架上的登记簿',2,'register');
      add('press','当众逼问执政官',2,'更直接的问法，可能引来旁人关注。','talk',
        n=>tell({...collect(n,'official'),exposure:n.exposure+2,relation:n.relation-1},'看热闹的人转过身来。执政官确认是他发起召唤，但对以后的交涉没了耐心。'));
    }
    if(s.area==='office') {
      move('square',1);
      if(s.seed%2===0) note('inspect-register','阅读召唤登记簿',2,'register');
      else note('inspect-note','查看交接便条',1,'note');
      add('take-key','拾取铜纹钥',1,'可携带到下一关，或交给管理局。','inspect',
        n=>tell({...n,items:[...n.items,'key']},'铜纹钥已放入手提箱。'),
        {disabled:has(s,'key'),posture:has(s,'key')?'completed':'available'});
    }
    if(s.area==='tower') {
      move('square',1);
      note('scan-echo','对召唤台使用回声夹',2,'echo','item',{itemId:'clamp',target:'召唤台'});
    }
  } else {
    const key=has(s,'key')||has(s,'lockpick');
    const shortcutTool=has(s,'key')?[items.key.name]:has(s,'lockpick')?[items.lockpick.name]:[];
    const other=s.area==='pier'?'store':'pier';
    move(other,key?1:4,key?'使用手提箱里的工具走仓房近门。':'没有近门工具，沿栈桥绕行。',
      {meta:{tools:shortcutTool,consumes:[]}});
    authored();
    if(s.area==='pier') {
      note('inspect-sign','阅读渡口告示',2,'sign');
      note('talk-shipwright','与修船人交谈',2,'wish','talk');
    } else {
      note('scan-echo','对召唤痕迹使用回声夹',2,'echo','item',{itemId:'clamp',target:'召唤痕迹'});
    }
  }
  if(legacy&&directlyAtStart) {
    for(const [id,p] of Object.entries(c.people)) {
      note('compare-'+id,'对'+p.name+'使用回声夹',1,id===c.truth?'match':'mismatch','item',
        {itemId:'clamp',target:p.name,disabled:!matching,disabledReason:!matching?'需先采集召唤残响':null});
    }
    if(s.identity) {
      if(s.caseIndex===0) {
        const missingIdeal=[];
        if(!knows(s,'wish')) missingIdeal.push('了解弥娅的意愿');
        if(!knows(s,'register')) missingIdeal.push('查看召唤登记簿');
        add('ideal','公开撤契，由弥娅决定返程',5,'需要知道弥娅的意愿和契约条款；执政官可能反对。','close',ideal,
          {disabled:!(knows(s,'wish')&&knows(s,'register')),
            disabledReason:missingIdeal.length?'需先'+missingIdeal.join('并'):null});
        add('compromise','私下中止契约，立即送返',3,'不公开交涉，不等当前工班结束。','close',compromise);
        if(s.guard===0)
          add('forced','正式终止召唤',2,'守卫已败退；此行动会让当地关系紧张。','close',forced);
        else add('fight','强制终止：与守卫交手',0,'先战胜守卫，再决定是否强制终止。','close',
          n=>tell({...n,fights:n.fights+1,phase:'combat'},'守卫挡住了召唤台。先掷骰决定交手结果。'));
      } else {
        add('ideal','安排安全落脚，随后自愿返程',4,'先听听修船人想怎么处理。','close',ideal,
          {disabled:!knows(s,'wish'),disabledReason:!knows(s,'wish')?'需先了解修船人的请求':null});
        add('compromise','立即送返修船人',3,'立即送返，留在渡口的工具不另作安排。','close',compromise);
      }
    }
  }
  add('wait','原地等候',1,'让当地时间推进。','wait',n=>tell(n,'你停了一会儿，看看周围动静。'));
  return out;
}
// Report whether the command ran, even when its in-game consequence is failure.
function dispatchResult(state, event) {
  const s=state;
  const reject=(code='unavailable',text=null)=>({ok:false,state:s,reason:{code,text}});
  const accept=next=>({ok:true,state:next});
  if(!event||typeof event!=='object'||s.paid) return reject();
  if(event.type==='identify') {
    const c=current(s);
    if(s.phase!=='explore'||s.identity) return reject();
    if(!Object.hasOwn(c.people,event.suspectId)||!knows(s,event.evidenceId)||(cases.includes(c)&&event.evidenceId==='echo')) {
      return reject('invalidEvidence','先选择一位候选人和一条已取得的相关证据。');
    }
    if(!c.proof.includes(event.evidenceId)) {
      return reject('invalidEvidence','这条材料不能单独支持身份判断。尝试查找登记记录或比对召唤残响。');
    }
    if(c.identityRule) {
      const sources=new Set(c.proof.filter(id=>knows(s,id)).map(id=>c.evidence[id].source));
      if(sources.size<c.identityRule.minSources) return reject('insufficientSources',c.identityRule.insufficient);
    }
    if(event.suspectId!==c.truth) {
      const n=takeTime(s,1);
      return accept(n.phase==='failed'?n:tell(n,'身份确认没有通过。现有案卷尚不能支持你把此人列为被召唤者。'));
    }
    return accept(tell({...s,identity:event.suspectId},'已确认被召唤者：'+c.people[event.suspectId].name+'。请回到主要区域选择收尾方式。'));
  }
  if(event.type!=='act') return reject();
  const selected=caseActions(s).find(a=>a.id===event.id);
  if(!selected||selected.disabled) return reject();
  const n=selected.spentInside?s:takeTime(s,selected.cost);
  return accept(n.phase==='failed'?n:selected.apply(n));
}
function dispatch(state, event) {
  const result=dispatchResult(state,event);
  return !result.ok&&result.reason.text ? tell(state,result.reason.text) : result.state;
}
function view(s) {
  const c=current(s), evening=MAX_TIME-s.time>=12;
  const evidence=s.evidence.map(id=>({id,...c.evidence[id],sourceLabel:c.sources?.[c.evidence[id].source]}));
  const area=c.places[s.area];
  return {
    phase:s.phase,caseIndex:s.caseIndex,title:c.name,reform:s.reform,identitySourcesRequired:c.identityRule?.minSources??1,
    authoredHotspots:c.hotspots?.[s.area]??[],
    area:{id:s.area,...area,description:area.description+(evening&&s.area==='square'?' 黄昏了，围观人群散去，钟楼仍有人值班。':'')},
    areas:Object.entries(c.places).map(([id,p])=>({id,name:p.name,current:s.area===id})),
    time:s.time, health:s.health, healthLabel:healthLabel(s.health),
    moment:evening?'黄昏':'日间', wallet:s.wallet, seed:s.seed, notice:s.notice, award:s.award,
    actions:caseActions(s).map(({apply,spentInside,...a})=>a),
    items:s.items.map(id=>items[id]), evidence,suspects:Object.entries(c.people).map(([id,p])=>({id,...p})),
    identity:s.identity,reports:s.reports,currentReport:s.reports.at(-1)??null,budget:s.phase==='resupply'?budgetOf(s):0,
    guard:s.phase==='combat'?s.guard:null,
  };
}

return {createRun,loadSave,dispatch,dispatchResult,view,knownProfile,saveKeyForProfile};
}

export const {createRun,loadSave,dispatch,dispatchResult,view,knownProfile,saveKeyForProfile}=createEngine();
