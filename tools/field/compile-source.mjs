import {bind,checkRegistration} from './build.mjs';
import {digest,json} from './producer.mjs';
import {eventTypes} from '../../dist/field-interactions.mjs';
import {createV03Engine} from '../../dist/v03-engine.mjs';
import {validateRoomActions,withRoomControl} from '../../dist/run-field-control.mjs';
import {exitKinds,propKinds,characterKinds} from '../../dist/hotspot-kinds.mjs';
import {sourceMember} from './source-location.mjs';

const hotspotKinds=[...exitKinds,...propKinds,...characterKinds];

function check(ok,path) {
  if(!ok) throw new TypeError('源稿无效：'+path);
}
function fields(row,names,path) {
  const keys=names.split(' ');
  check(row && typeof row==='object' && !Array.isArray(row) &&
    Object.keys(row).length===keys.length && keys.every(k=>Object.hasOwn(row,k)),path);
}
const text=s=>typeof s==='string' && s.trim()===s && s.length>0;
const key=s=>text(s) && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(s) && !Object.hasOwn(Object.prototype,s);
const positive=n=>Number.isSafeInteger(n) && n>0;

// Validate only newly authored 0.4 points. A portrait or a line of dialogue
// cannot classify the underlying field object. Legacy packs bypass this step.
function validateHotspotKinds(draft) {
  function checkPoints(points,path,scene) {
    if(!Array.isArray(points)) throw Object.assign(new TypeError('源稿「'+draft.编号+'」 · '+scene+' · '+path+' 应为热点数组'),{sourcePath:path});
    for(const [i,point] of points.entries()) {
      if(hotspotKinds.includes(point?.kind)) continue;
      const node=path+'['+i+']';
      const missing=!point || !Object.hasOwn(point,'kind');
      const reason=missing?'缺少 kind，请在热点对象内明确填写类型':'无效类型 '+JSON.stringify(point.kind);
      throw Object.assign(new TypeError('Invalid kind: 源稿「'+draft.编号+'」 · '+scene+
        ' · 热点「'+(point?.id??'#'+i)+'」 · '+node+'.kind · '+reason+'。可选值 '+hotspotKinds.join('、')),
        {sourcePath:missing?node:node+'.kind'});
    }
  }
  for(const [at,points] of Object.entries(draft.scene.hotspots??{})) {
    checkPoints(points,'scene.hotspots.'+sourceMember(at),'场景「'+at+'」');
  }
  for(const [id,backdrop] of Object.entries(draft.investigation?.investigationBackdrops??{})) {
    if(!backdrop || !Object.hasOwn(backdrop,'hotspots')) continue;
    const at=draft.actions?.find?.(a=>a?.id===id)?.at ?? draft.scene.edges?.find?.(e=>e?.id===id)?.from;
    checkPoints(backdrop.hotspots,'investigation.investigationBackdrops.'+sourceMember(id)+'.hotspots',
      (at?'场景「'+at+'」 · ':'')+'回放「'+id+'」');
  }
}

function compileActions(draft) {
  fields(draft,'用途 编号 稿版 替换 scriptId contractVersion scene actors roomFieldControl identityRule actions fieldOffers investigation','根字段');
  const {用途:purpose,编号:id,稿版:version,替换:replace,scriptId,scene,roomFieldControl:fieldControl,...rules}=structuredClone(draft);
  check(purpose==='隔离机制测试' && key(id) && text(version) && text(scriptId) && key(replace) && replace!==id,'稿本信息');
  fields(scene,'profile title publicTitle regionId start settlement timeLimit parTime scoringPolicy nodes edges hotspots evidence inventory','scene');
  validateHotspotKinds(draft);
  const sourceMap={row:scriptId,source:{id,version,purpose,sha256:digest(draft)}};
  const configId=id+'-local';
  const pack={id,configId,version,...scene,...rules,fieldControl,sourceMap};
  const reporting=pack.fieldOffers?.witnessedExchange?.reporting;
  check(reporting && !Object.hasOwn(reporting,'configId'),'reporting');
  reporting.configId=configId;
  validateRoomActions(pack);
  withRoomControl(pack,createV03Engine(pack));
  const row={id,replace,binding:bind(pack,sourceMap)};
  checkRegistration([row]);
  return {pack,sourceMap,row,bytes:Buffer.from(json(pack))};
}

// One static site per entity, two-way paths, one flag per investigation.
// Input is a parsed JSON manuscript. Digest the same canonical form as bind().
export function compileSource(draft) {
  if(draft?.contractVersion==='0.4') return compileActions(draft);
  fields(draft,'用途 编号 稿版 题名 时限 起点 地点 通路 人物 缘由 召唤者 被召唤者 物件 旗标 调查 送还','根字段');
  const {编号:id,稿版:version,题名:title,时限:timeLimit,起点:start,被召唤者:subject,送还:end,旗标:flags}=draft;
  check(draft.用途==='隔离机制测试' && key(id) && text(version) && text(title) && positive(timeLimit),'稿本信息');
  for(const name of ['地点','通路','人物','物件','旗标','调查']) check(Array.isArray(draft[name]),name);
  const ids=new Set();
  function rows(name,columns) {
    return draft[name].map((row,i)=>{
      const path=name+'['+i+']';
      fields(row,columns,path);
      const id=row.编号;
      check(key(id) && !ids.has(id),path+'.编号');
      ids.add(id);
      return {...row,id,path};
    });
  }
  const sites=rows('地点','编号 名 所见');
  const places=new Set(sites.map(s=>s.id));
  check(places.has(start),'起点');
  const nodes=sites.map(({id,名:label,所见:description,path},i)=>{
    check(text(label) && text(description),path);
    const angle=2*Math.PI*i/sites.length;
    return {id,label,description,x:.5-.32*Math.cos(angle),y:.5-.32*Math.sin(angle)};
  });
  const settlement='case_closed';
  nodes.push({id:settlement,label:'结案',terminal:true,x:.5,y:.5});

  const links=[];
  for(const [i,pair] of draft.通路.entries()) {
    check(Array.isArray(pair) && pair.length===2 && pair.every(p=>places.has(p)) && pair[0]!==pair[1],'通路['+i+']');
    for(const [from,to] of [pair,[pair[1],pair[0]]]) {
      const id=from+'_to_'+to;
      check(!links.some(l=>l.id===id),'重复通路 '+id);
      links.push({id,from,to,cost:1});
    }
  }
  const reached=new Set([start]);
  for(const at of reached) for(const l of links) if(l.from===at) reached.add(l.to);
  check(reached.size===places.size,'有地点不可达');

  function entitiesOf(name,kind) {
    return rows(name,'编号 名 所在').map(({id,名:label,所在:at,path})=>{
      check(text(label) && places.has(at),path);
      return {id,label,kind,at,...(id===subject?{summoned:true}:{})};
    });
  }
  const people=entitiesOf('人物','person');
  const recipient=people.find(p=>p.id===subject);
  check(recipient && people.some(p=>p.id===draft.召唤者) && text(draft.缘由),'召唤关系');
  const entities=[...people,...entitiesOf('物件','object')];
  for(const at of places) {
    for(const [points,v] of [[entities.filter(e=>e.at===at),.62],[links.filter(l=>l.from===at),.27]]) {
      points.forEach((point,i)=>Object.assign(point,{u:(i+1)/(points.length+1),v}));
    }
  }

  check(flags.every(f=>key(f) && !/^(pending|supplemented)-/.test(f)) && new Set(flags).size===flags.length,'旗标');
  const choices={},feedback=[],sources={};
  const actions=rows('调查','编号 对象 动作 耗时 写入 反馈').map(row=>{
    const {id,path,对象:target,动作:label,耗时:cost,写入:flag,反馈:line}=row;
    const entity=entities.find(e=>e.id===target);
    check(entity && text(label) && text(line) && positive(cost) && flags.includes(flag) &&
      !/^(pending|supplemented)-/.test(id),path);
    const talk=entity.kind==='person',verb=talk?'inquire':'survey';
    const actionId=[verb,target,id].join(':');
    sources[actionId]={id,path};
    choices[actionId]={label};
    feedback.push({when:{event:eventTypes[verb],target,variant:id},
      lines:[talk?{speaker:target,text:line}:{mode:'thought',text:line}]});
    return {id,verb,target,at:entity.at,outcomes:[{id:'done',cost,set:[flag]}]};
  });
  fields(end,'同意所需 提议 答复 结果','送还');
  check(actions.some(a=>a.outcomes[0].set.includes(end.同意所需)),'送还.同意所需');
  check([end.提议,end.答复,end.结果].every(text),'送还反馈');
  const offer={id:'handover',label:end.提议,resultLabel:end.结果,requires:[],condition:{flags:[end.同意所需]}};
  feedback.push({when:{event:'agreed',target:subject,offer:offer.id},lines:[{speaker:subject,text:end.答复}]});

  const pack={id,configId:id+'-local',version,title,profile:'local',regionId:id,start,settlement,timeLimit,nodes,
    world:{entities,links,facts:[],inventory:[],fieldwork:{topics:[]},
      fieldControl:{participants:people.map(p=>p.id)},
      returnSites:[{at:recipient.at,policy:'voluntary-or-controlled'}],
      negotiation:{offers:[],publicOffers:[offer]}},
    interactions:{flags:[...flags],actions},story:{choices,nodes:feedback},
    // Required by the fixed reader. No time weighting or production balance.
    evaluation:{ordinary:1,optimal:2,parTime:0,timeWeight:0,best:{basis:'voluntary',offer:offer.id}}};
  const sourceMap={source:{id,version,sha256:digest(draft),purpose:draft.用途},
    summoner:draft.召唤者,summoned:subject,cause:draft.缘由,actions:sources,
    publicOffers:{[offer.id]:'送还.同意所需'}};
  const binding=bind(pack,sourceMap);
  const row={id,localPreview:true,roundOnly:true,binding,round:{scriptId:id,category:'standard',weight:1}};
  checkRegistration([row]);
  return {pack,sourceMap,row,bytes:Buffer.from(json(pack))};
}
