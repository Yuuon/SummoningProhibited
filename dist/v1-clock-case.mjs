import {clock,items,gridItem} from './v1-field-data.mjs';
import {legacyScenePoints} from './v1-scene-points.mjs';
import {gradeReport} from './v1-settlement.mjs';
import {investigationWording as wording,selectionFeedback} from './v1-journal.mjs';
import {createV03Engine} from './v03-engine.mjs';
import {filedCheckpointField} from './v1-handoff-continuation.mjs';

// The two openings share a source slot. Only the register and its transfer
// note move; seed selection does not select a different rules engine.
export {prototypeSourceKey} from './v1-field-data.mjs';
const layouts = [
  [{id:'inspect-register',at:'office',label:'阅读召唤登记簿',cost:2,grant:'register',discoveryHint:'登记簿把「本人自愿」记在当班交接处。'}],
  [{id:'inspect-register',at:'square',label:'查看公示架上的登记簿',cost:2,grant:'register',discoveryHint:'登记簿把「本人自愿」记在当班交接处。'},
   {id:'inspect-note',at:'office',label:'查看交接便条',cost:1,grant:'note'}],
];
const images = {square:'plaza.svg',office:'records.svg',tower:'belfry.svg'};
const wrong = '身份确认没有通过。现有案卷尚不能支持你把此人列为被召唤者。';
const endings = [
  {id:'ideal',label:'公开撤契，由弥娅决定返程',cost:5,ending:'optimal',requires:['wish','register'],
    requiresHint:missing => '需先'+missing.map(id => ({wish:'了解弥娅的意愿',register:'查看召唤登记簿'})[id]).join('并'),
    detail:'需要知道弥娅的意愿和契约条款；执政官可能反对。',adjust:{relation:-2,exposure:3},
    summary:'弥娅让钟敲完本班。你请她当众确认当班承诺和长期契约不是一回事，公开撤契；何时返程由她决定。执政官不再同你说话。',
    notice:'公开撤契已完成。'},
  {id:'compromise',label:'私下中止契约，立即送返',cost:3,ending:'other',
    detail:'不公开交涉，不等当前工班结束。',adjust:{relation:1},
    summary:'你私下撤去了拘束，护送弥娅立即离开。人群没收到任何通告，也没人继续追究她未做完的工作。',
    notice:'私下送返已完成。'},
  {id:'forced',label:'正式终止召唤',cost:2,ending:'other',visibleWhen:{opponentDefeated:true},
    detail:'守卫已败退；此行动会让当地关系紧张。',adjust:{relation:-2,exposure:4},
    summary:'守卫退下后，你强制中止了召唤。弥娅脱离了拘束，当地把这次行动视为冲突。',notice:'强制终止已完成。'},
];
const diceEncounter = {health:6,enemyHealth:4,hit:3,damage:2,counterHit:3,counterDamage:2,
  recoveryCost:8,recoveryHealth:3,recoveryPlace:clock.start,roundNotice({attack,counter,outcome}) {
    if (outcome === 'victory') return '你掷出 '+attack+'，守卫败退。可以正式终止召唤，也可以改变处理方式。';
    const note = '你掷出 '+attack+'，守卫掷出 '+counter+'。';
    if (outcome === 'exhausted') return note+' 你倒地，剩余行动时间耗尽。';
    if (outcome === 'recovered') return note+' 你倒地，消耗 8 行动时间后在广场恢复至重伤状态。';
    return note;
  }};
const candidates = Object.entries(clock.people).map(([id,p]) => ({id,label:p.name,detail:p.detail}));
const protocol = 'echo-reading';

export function clockCasePack(seed) {
  const layout = (seed >>> 0) % layouts.length;
  const nodes = Object.entries(clock.places).map(([id,place],i) => ({
    id,label:place.name,description:place.description,image:images[id],x:[.5,.2,.8][i],y:[.7,.3,.3][i],
    ...(id === 'square' ? {descriptionVariants:[{when:{elapsedAtLeast:12},
      description:place.description+' 黄昏了，围观人群散去，钟楼仍有人值班。'}]} : {}),
  }));
  const actions = [
    ...layouts[layout],
    {id:'talk-official',at:'square',label:'与执政官交谈',cost:2,group:'talk',grant:'official'},
    {id:'talk-miya',at:'square',label:'与弥娅交谈',cost:2,group:'talk',grant:'wish'},
    {id:'talk-ino',at:'square',label:'与伊诺交谈',cost:2,group:'talk',grant:'badge'},
    {id:'press',at:'square',label:'当众逼问执政官',detail:'更直接的问法，可能引来旁人关注。',cost:2,
      group:'talk',grant:'official',repeat:true,adjust:{exposure:2,relation:-1},
      notice:'看热闹的人转过身来。执政官确认是他发起召唤，但对以后的交涉没了耐心。'},
    {id:'take-key',at:'office',label:'拾取铜纹钥',detail:'可携带到下一关，或交给管理局。',cost:1,
      type:'pickup',instanceId:'key',allowExpiry:true,showWhenTaken:'铜纹钥已放入手提箱。',notice:'铜纹钥已放入手提箱。'},
    {id:'scan-echo',at:'tower',label:'对召唤台使用回声夹',targetLabel:'召唤台',discoveryHint:'已录下石台残响，可以回广场比对。',grant:'echo',cost:2,
      type:'use',instanceId:'clamp',allowExpiry:true},
    ...candidates.map(p => ({id:'compare-'+p.id,at:'square',label:'对'+p.label+'使用回声夹',targetLabel:p.label,
      cost:1,type:'use',instanceId:'clamp',allowExpiry:true,requires:['echo'],publicHints:{evidenceRequired:'需先采集召唤残响'},
      grant:p.id === clock.truth ? 'match' : 'mismatch'})),
    ...endings.map(e => ({...e,at:'square',afterIdentity:true})),
    {id:'fight',at:'square',label:'强制终止：与守卫交手',cost:0,detail:'先战胜守卫，再决定是否强制终止。',
      visibleWhen:{opponentDefeated:false},afterIdentity:true,encounter:'enter',requiresConfirmation:true,
      notice:'守卫挡住了召唤台。先掷骰决定交手结果。'},
    {id:'roll',at:'square',label:'掷骰交手',cost:1,encounter:'roll',requiresConfirmation:true,detail:'每方掷 d6，3 点及以上命中。'},
  ].map(a => ({...a}));
  const edges = [], hotspots = {}, targets = [];
  for (const node of nodes) {
    const at = node.id;
    const file = {id:'file-'+at,label:'调查案卷',kind:'folder',mode:'visible',u:.07,v:.79,actions:[]};
    for (const candidate of candidates) {
      const id = 'identify-'+at+'-'+candidate.id;
      actions.push({id,at,target:file.id,entry:'case-file',label:'提交身份 · '+candidate.label,identify:true,
        visibleWhen:{identified:false},candidateId:candidate.id,cost:0,notice:candidate.id === clock.truth ?
          wording.confirmed(candidate.label) : wrong});
      file.actions.push(id);
    }
    const wait = {id:'wait-'+at,at,target:file.id,label:'原地等候',cost:1,wait:true,detail:'让当地时间推进。',
      notice:'你停了一会儿，看看周围动静。'};
    actions.push(wait);
    file.actions.push(wait.id);
    hotspots[at] = [file];
    for (const point of legacyScenePoints[at]) {
      const ids = [];
      for (const id of point.actions) {
        const action = actions.find(a => a.id === id && a.at === at);
        if (action) {
          action.target = point.id;
          if (action.type === 'use') targets.push({id:point.id,at,label:action.targetLabel,protocol});
          if (action.grant) {
            action.notice ??= clock.evidence[action.grant].text;
            action.detail ??= action.requires ? '比对召唤残响。' : action.type === 'use' ? '记录现场痕迹。' :
              clock.evidence[action.grant].kind === 'claim' ? '了解当事人的说法。' : '查看现场记录。';
          }
          ids.push(id);
        }
      }
      if (ids.length) hotspots[at].push({...point,actions:ids});
    }
  }
  for (const [from,to,point] of [['square','office','office-door'],['square','tower','tower-door'],
    ['office','square','square-door'],['tower','square','square-door']]) {
    const id = 'travel-'+from+'-'+to, place = clock.places[to];
    edges.push({id,from,to,cost:1,label:'前往'+place.name,detail:place.description,notice:wording.arrival(place.name)});
    hotspots[from].push({...legacyScenePoints[from].find(p => p.id === point),actions:[id]});
  }
  return {id:'clock',version:'v1-clock-field-1',configId:'clock-layout-'+layout,profile:'prototype',
    title:clock.name,intro:clock.intro,start:clock.start,settlement:clock.start,regionId:'clock',timeLimit:30,parTime:30,
    fieldNotices:{expired:wording.expired,recorded:wording.recorded},counters:{exposure:0,relation:0},diceEncounter,
    scoringPolicy:{id:'v1-grades',tiers:['optimal','other'],report:(a,elapsed,s) =>
      gradeReport(clock.name,{...s.counters,fights:s.encounter.starts},elapsed,a.ending === 'optimal',a.summary)},
    nodes,edges,actions,hotspots,evidence:Object.entries(clock.evidence).map(([id,{title,...e}]) => ({id,label:title,...e})),
    identityRule:{suspectId:clock.truth,proof:clock.proof,sources:[],unselectable:['echo'],candidateCheck:{candidates,anyListedProof:true,incorrectCost:1}},
    inventory:{items:[gridItem(items.clamp,'bureau'),gridItem(items.key,'world')],initial:['clamp'],discardable:[],
      endpoints:[],targets,tools:[{instanceId:'clamp',protocol,removeWhenEmpty:false}]}};
}

const modes = layouts.map((_,i) => {
  const pack = clockCasePack(i);
  return {pack,engine:createV03Engine(pack),rules:new Map(pack.actions.map(a => [a.id,a]))};
});
const mode = seed => modes[(seed >>> 0) % modes.length];

function fieldView(native) {
  const {encounter,counters} = native;
  return {...native,caseIndex:0,parTime:null,time:native.timeLimit-native.elapsed,
    health:encounter.health,rng:encounter.rng,guard:native.phase === 'combat' ? encounter.enemyHealth : null,fights:encounter.starts,
    exposure:counters.exposure,relation:counters.relation,
    continuation:native.phase === 'complete' ? 'awaitingHandoff' :
      native.phase === 'failed' ? 'awaitingSettlement' : native.phase};
}

export function filedClockView(source,items) {
  const {pack,engine} = mode(source.seed);
  const state = filedCheckpointField(engine,pack,source,items);
  // Held pickups also prove their site. The reader rejects ambiguous visits.
  const heldSites = pack.actions.filter(a => a.type === 'pickup' && source.items.includes(a.instanceId)).map(a => a.at);
  state.visited = [...new Set([...state.visited,...heldSites])];
  state.encounter = {health:source.health,enemyHealth:source.guard,rng:source.rng,starts:source.fights,lastRoll:null};
  state.counters = {relation:source.relation,exposure:source.exposure};
  state.notice = source.notice;
  return fieldView(engine.v03View(state));
}

// New field sessions only. Legacy flat JSON requires a separate checkpoint proof.
export const prototypeRuntime = {
  createV03Run(seed=0) { return mode(seed).engine.createV03Run(seed); },
  v03View(s) { return fieldView(mode(s.seed).engine.v03View(s)); },
  v03Dispatch(s,command) {
    const {engine,pack,rules} = mode(s.seed);
    const result = engine.v03Dispatch(s,command);
    return {...result,view:fieldView(result.view),reason:result.ok ? null :
      selectionFeedback(pack.identityRule,s,rules.get(command?.actionId),command?.args,result.reason)};
  },
  reviewField(s) { return mode(s.seed).engine.reviewField(s); },
  loadV03Save(raw) {
    try {
      const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return mode(s.seed).engine.loadV03Save(s);
    } catch { return null; }
  },
};
