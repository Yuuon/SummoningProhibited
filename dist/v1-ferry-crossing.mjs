import {ferry,items,gridItem,MAX_HEALTH,MAX_TIME,healthLabel} from './v1-field-data.mjs';
import {gradeReport} from './v1-settlement.mjs';
import {investigationWording} from './v1-journal.mjs';

// Inventory cannot change during this crossing. Build the available paths from
// the verified handoff, including the old gate on its warehouse side.
export const ferryHandoff = {
  health:MAX_HEALTH,healthLabel,items,arrival:{guard:4,relation:0,exposure:0,fights:0},
  choices:[
    {id:'continue',mode:'carry',label:'带物直行',price:0},
    {id:'refill',mode:'refill',label:'回局补给',price:0,issue:['clamp']},
    {id:'exchange',mode:'exchange',label:'回局并兑换开锁器',price:2,issue:['clamp','lockpick']},
  ],
};

const links = [
  {from:'pier',to:'store',shortcut:['key','lockpick']},
  {from:'store',to:'pier',shortcut:['key','lockpick']},
];

// Published scene bindings. The journal can be opened in either location.
const fieldPoints = {
  pier:[
    {id:'ferry-sign',label:'渡口告示',description:'一张新贴的告示向来往行人说明召唤的事。',kind:'notice',u:.19,v:.53,actions:['inspect-sign']},
    {id:'shipwright',label:'修船人',description:ferry.people.shipwright.detail,kind:'worker',u:.37,v:.76,actions:['talk-shipwright','compare-shipwright','ideal','compromise']},
    {id:'merchant',label:'货主',description:ferry.people.merchant.detail,kind:'clerk',u:.65,v:.74,actions:['compare-merchant']},
  ],
  store:[{id:'warehouse-echo',label:'召唤残响',description:'回声夹使手推车附近的召唤残响显形。',kind:'crate',u:.60,v:.65,mode:'tool',actions:['scan-echo']}],
};
const fieldActions = [
  {id:'inspect-sign',label:'阅读渡口告示',group:'inspect',cost:2,grant:'sign',detail:'查看现场记录。'},
  {id:'talk-shipwright',label:'与修船人交谈',group:'talk',cost:2,grant:'wish',detail:'了解当事人的说法。'},
  {id:'scan-echo',label:'对召唤痕迹使用回声夹',cost:2,grant:'echo',instanceId:'clamp',
    targetLabel:'召唤痕迹',detail:'记录现场痕迹。'},
  ...Object.entries(ferry.people).map(([id,p]) => ({
    id:'compare-'+id,label:'对'+p.name+'使用回声夹',cost:1,grant:id === ferry.truth ? 'match' : 'mismatch',
    instanceId:'clamp',targetLabel:p.name,requires:['echo'],detail:'比对召唤残响。',
    publicHints:{evidenceRequired:'需先采集召唤残响'},
  })),
  {id:'ideal',ending:'optimal',afterIdentity:true,label:'安排安全落脚，随后自愿返程',cost:4,
    detail:'先听听修船人想怎么处理。',requires:['wish'],publicHints:{evidenceRequired:'需先了解修船人的请求'},
    summary:'你为修船人安排了一晚住处。他收齐工具后，自行选择返回。',notice:'临时安置已完成。'},
  {id:'compromise',ending:'other',afterIdentity:true,label:'立即送返修船人',cost:3,
    detail:'立即送返，留在渡口的工具不另作安排。',
    summary:'你确认修船人的安全后将他立即送返，散在渡口的工具留在了当地。',notice:'修船人已送返。'},
];

export function ferryCrossingPack(profile,carried) {
  const nodes = Object.entries(ferry.places).map(([id,p],i) => ({
    id,label:p.name,description:p.description,x:.2+i*.6,y:.5,
  }));
  const actions = [], edges = [], hotspots = {}, targets = [], tools = [];
  const evidence = Object.entries(ferry.evidence).map(([id,{title,...e}]) => ({id,label:title,...e}));
  const candidates = Object.entries(ferry.people).map(([id,p]) => ({id,label:p.name,detail:p.detail}));
  for (const link of links) {
    const {from,to,shortcut} = link;
    const near = shortcut.some(id => carried.includes(id));
    const dest = ferry.places[to].name;
    const path = {id:'go-'+to,from,to,label:'前往'+dest,cost:near ? 1 : 4,
      detail:near ? '使用手提箱里的工具走仓房近门。' : '没有近门工具，沿栈桥绕行。',notice:'已到达'+dest+'。'};
    const wait = {id:'wait-'+from,at:from,label:'原地等候',cost:1,wait:true,detail:'让当地时间推进。',
      notice:'你停了一会儿，看看周围动静。'};
    edges.push(path);
    actions.push(wait);
    hotspots[from] = [{id:'path-'+from,label:path.label,mode:'visible',u:.8,v:.5,actions:[path.id,wait.id]}];
    for (const point of fieldPoints[from]) {
      hotspots[from].push({mode:'visible',...point});
      for (const id of point.actions) {
        const a = fieldActions.find(rule => rule.id === id);
        actions.push({...a,at:from,target:point.id,notice:a.notice ?? ferry.evidence[a.grant].text,
          ...(a.instanceId ? {type:'use',allowExpiry:true} : {})});
        if (a.instanceId) targets.push({id:point.id,at:from,label:a.targetLabel,protocol:a.instanceId});
      }
    }
    const file = {id:'file-'+from,label:'调查案卷',kind:'folder',mode:'visible',u:.08,v:.80,actions:[]};
    for (const candidate of candidates) {
      const id = 'identify-'+from+'-'+candidate.id;
      actions.push({id,at:from,target:file.id,cost:0,entry:'case-file',identify:true,candidateId:candidate.id,
        visibleWhen:{identified:false},
        label:'提交身份 · '+candidate.label,detail:'选一条身份事实提交。误判消耗 1 时。',
        notice:candidate.id === ferry.truth ? investigationWording.confirmed(candidate.label) :
          '身份确认没有通过。现有案卷尚不能支持你把此人列为被召唤者。',
        publicHints:{identityProofRequired:investigationWording.unknownSelection}});
      file.actions.push(id);
    }
    hotspots[from].push(file);
    for (const point of ferry.hotspots[from]) {
      const ids = [];
      for (const rule of ferry.actions[from].filter(r => point.actions.includes(r.id))) {
        if (!(rule.requires?.items ?? []).every(id => carried.includes(id))) continue;
        const requires = rule.requires?.evidence;
        if (rule.op === 'travel') {
          const id = rule.id+'-'+from;
          edges.push({id,from,to:rule.to,label:rule.label,cost:rule.cost,detail:rule.detail,notice:rule.notice,
            map:rule.map,requires,visibleIf:rule.hideWhenLocked ? requires : rule.visibleIf?.evidence,
            ...(requires?.length ? {publicHints:{
              evidenceRequired:'需先取得：'+requires.map(id => ferry.evidence[id].title).join('、'),
            }} : {})});
          ids.push(id);
        } else if (rule.op === 'collect') {
          const protocol = rule.itemId;
          targets.push({id:point.id,at:from,label:rule.target,protocol});
          actions.push({id:rule.id,type:'use',at:from,target:point.id,instanceId:rule.itemId,
            cost:rule.cost,label:rule.label,grant:rule.evidence,allowExpiry:true,notice:ferry.evidence[rule.evidence].text});
          ids.push(rule.id);
        }
      }
      if (ids.length) hotspots[from].push({...point,actions:ids});
    }
  }
  for (const instanceId of new Set(actions.map(a => a.instanceId).filter(Boolean))) {
    tools.push({instanceId,protocol:instanceId,removeWhenEmpty:false});
  }
  return {id:'ferry',version:'v1-ferry-crossing-1',configId:'v1-ferry-crossing-'+profile,profile,
    title:ferry.name,intro:ferry.intro,regionId:'ferry-crossing',start:ferry.start,settlement:ferry.start,
    timeLimit:MAX_TIME,parTime:MAX_TIME,scoringPolicy:{id:'v1-grades',tiers:['optimal','other'],
      report:(a,elapsed) => gradeReport(ferry.name,ferryHandoff.arrival,elapsed,a.ending === 'optimal',a.summary)},
    identityRule:{suspectId:ferry.truth,proof:ferry.proof,sources:[],unselectable:['echo'],
      candidateCheck:{candidates,anyListedProof:true,incorrectCost:1}},
    nodes,edges,actions,hotspots,evidence,
    inventory:{items:carried.map(id => gridItem(items[id],items[id].tradeIn ? 'world' : 'bureau')),
      initial:carried,discardable:[],endpoints:[],tools,targets}};
}
