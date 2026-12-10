import {sameJSON} from './v03-engine.mjs';
import {parseSnapshot} from './v1-save-json.mjs';
import {collectFieldRecord,createFieldHistory,fieldChoiceKey} from './field-actions.mjs';
import {associateEvidenceDialogue,collectEvidenceDialogue,projectInvestigation} from './v04-investigation.mjs';

const verbs = {
  move:{type:'travel',category:'navigate',cost:1},
  observe:{label:'查看现场',category:'inspect',cost:1},
  talk:{label:'当面询问',category:'talk',cost:1},
  focus:{label:'圈定为调查对象',category:'action',cost:1},
  verify:{label:'核对身份',category:'identify',cost:1},
  persuade:{label:'据实交涉',category:'talk',cost:1},
  confront:{label:'开始非致命对峙',category:'action',cost:2},
  secure:{label:'控制现场',category:'action',cost:2},
  withdraw:{label:'停止对峙',category:'action',cost:1},
  operate:{label:'请在场人员开放通道',category:'action',cost:1},
  wait:{label:'等候 1 行动时',category:'wait',cost:1},
  use:{type:'use',category:'item',cost:1},
  return:{label:'现场送还',category:'action',cost:0},
};

const isText = value => typeof value === 'string' && !!value.trim();
const key = value => isText(value) && /^[a-z][a-z0-9_-]*$/.test(value);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const point = value => Number.isFinite(value) && value >= 0 && value <= 1;
const only = (record,keys) => record && typeof record === 'object' && !Array.isArray(record) &&
  Object.keys(record).every(key=>keys.includes(key));
const person = entity => entity.kind === 'person';
const busy = stance => ['engaged','yielded','controlled'].includes(stance);

function requireWorld(condition) {
  if (!condition) throw new TypeError('自由探索世界数据无效。');
}

function index(rows) {
  requireWorld(Array.isArray(rows) && rows.every(row => key(row?.id)));
  const byId=new Map(rows.map(row=>[row.id,row]));
  requireWorld(byId.size===rows.length);
  return byId;
}

export function createSystemExploration(definition) {
  const pack=structuredClone(definition);
  const {world,evaluation,legacySave,story={}}=pack;
  requireWorld(only(world,['entities','facts','links','inventory','identitySources','returnSites'])&&
    Array.isArray(world.returnSites));
  const places=index(pack.nodes), entities=index(world.entities), facts=index(world.facts);
  const links=index(world.links), items=index(world.inventory);
  const atPlace=(s,id)=>entities.get(id)?.at===s.position;
  const travellers=[...entities.values()].filter(e=>person(e)&&e.summoned===true);
  const sites=new Map(world.returnSites.map(site=>[site.at,site]));
  const subject=travellers[0]?.id;
  const positive=value=>nonnegative(value)&&value>0;
  const records=ids=>Array.isArray(ids)&&ids.every(id=>facts.has(id));
  const validTopicList=topics=>Array.isArray(topics)&&topics.every(key)&&new Set(topics).size===topics.length;
  requireWorld(places.has(pack.start)&&places.get(pack.settlement)?.terminal===true&&positive(pack.timeLimit)&&
    positive(evaluation?.ordinary)&&positive(evaluation.optimal)&&evaluation.optimal>evaluation.ordinary&&
    nonnegative(evaluation.parTime)&&nonnegative(evaluation.timeWeight)&&
    (evaluation.best===undefined||only(evaluation.best,['basis','facts'])&&
      evaluation.best.basis==='voluntary'&&records(evaluation.best.facts)&&evaluation.best.facts.length>0&&
      evaluation.best.facts.every(id=>facts.get(id).kind==='fact'))&&
    travellers.length===1&&positive(world.identitySources)&&world.identitySources<=new Set(
      [...facts.values()].filter(f=>f.identifies===subject).map(f=>f.source)).size&&
    sites.size>0&&sites.size===world.returnSites.length&&world.returnSites.every(site=>
      ['point','gate'].includes(entities.get(site.passage)?.kind)&&entities.get(site.passage).at===site.at&&
      ['voluntary','pilot-controlled'].includes(site.policy))&&
    [...places.values()].every(place=>isText(place.label)&&point(place.x)&&point(place.y))&&
    [...links.values()].every(link=>!entities.has(link.id)&&places.has(link.from)&&places.has(link.to)&&link.from!==link.to&&
      !places.get(link.from).terminal&&!places.get(link.to).terminal&&positive(link.cost)&&point(link.u)&&point(link.v))&&
    [...facts.values()].every(f=>isText(f.label)&&isText(f.text)&&key(f.source)&&['fact','claim'].includes(f.kind)&&
      (f.identifies===undefined||f.kind==='fact'&&person(entities.get(f.identifies)??{}))&&
      (f.bearing===undefined||f.kind==='fact'&&key(f.bearing.topic)&&positive(f.bearing.weight)))&&
    [...entities.values()].every(entity=>
      ['person','object','point','gate'].includes(entity.kind)&&places.has(entity.at)&&!places.get(entity.at).terminal&&
      isText(entity.label)&&point(entity.u)&&point(entity.v)&&records(entity.records??[])&&records(entity.testimony??[])&&
      (entity.reading===undefined||key(entity.reading.medium)&&records(entity.reading.records))&&
      (entity.kind!=='point'||typeof entity.stable==='boolean')&&
      (entity.kind!=='gate'||person(entities.get(entity.operator)??{})&&positive(entity.window))&&
      (!person(entity)||nonnegative(entity.willingness)&&positive(entity.resolve)&&positive(entity.resistance)&&
        validTopicList(entity.concerns))&&
      (entity.offer===undefined||person(entity)&&facts.has(entity.offer.fact)&&
        key(entity.offer.topic)&&positive(entity.offer.threshold)))&&
    [...items.values()].every(item=>isText(item.label)&&key(item.visual)&&key(item.medium)&&positive(item.uses)&&
      [item.x,item.y].every(value=>nonnegative(value)&&value<3))&&
    new Set([...items.values()].map(item=>item.x+3*item.y)).size===items.size);

  // Story nodes describe presentation. A selected reply also identifies what can be reviewed.
  const nodes=story.nodes??[], endings=story.endings??[];
  const notices=story.notices??[], legacyNotices=legacySave?.notices??[];
  const outcomes=['moved','observed','talked','focused','identified','persuaded','confronted','secured',
    'withdrawn','operated','waited','used','returned'];
  const validWhen=when=>only(when,['event','target','outcome','basis','facts'])&&
    outcomes.includes(when.event)&&(when.target===undefined||entities.has(when.target))&&records(when.facts??[])&&
    (when.outcome===undefined||key(when.outcome))&&(when.basis===undefined||
      ['voluntary','controlled'].includes(when.basis));
  const validNotices=list=>Array.isArray(list)&&list.every(n=>only(n,['when','text'])&&validWhen(n.when)&&isText(n.text));
  requireWorld(only(story,['intro','nodes','endings','notices'])&&validNotices(notices)&&
    (legacySave===undefined||only(legacySave,['version','notices'])&&isText(legacySave.version)&&
      legacySave.version!==pack.version&&validNotices(legacyNotices))&&Array.isArray(nodes)&&nodes.every(n=>
    only(n,['when','lines'])&&validWhen(n.when)&&Array.isArray(n.lines)&&n.lines.length&&
    n.lines.every(line=>only(line,['speaker','text'])&&isText(line.text)&&(line.speaker===undefined||entities.has(line.speaker))))&&
    Array.isArray(endings)&&endings.every(r=>only(r,['when','result'])&&validWhen(r.when)&&r.when.event==='returned'&&
      isText(r.result)));

  const investigation={
    investigationLanes:[{id:'identity',label:'身份材料'},{id:'scene',label:'现场事实'}],
    investigationCards:Object.fromEntries([...facts.values()].map(f=>[f.id,{lane:f.identifies?'identity':'scene',
      title:f.label,summary:f.text,keywords:[]}])),
    investigationLeads:[],investigationLinks:[],
  };

  function createV03Run(seed=0) {
    return {caseId:pack.id,configId:pack.configId,version:pack.version,profile:pack.profile,
      seed:Number.isFinite(seed)?seed>>>0:0,revision:0,phase:'explore',elapsed:0,position:pack.start,
      visited:[pack.start],selected:null,verified:null,evidence:[],people:{},passages:{},
      inventory:Object.fromEntries([...items].map(([id,item])=>[id,item.uses])),history:[],report:null};
  }

  const stance=(s,id)=>s.people[id]??'neutral';
  function support(s,topic) {
    const weights=new Map();
    for(const id of s.evidence) {
      const {bearing,source}=facts.get(id);
      if(bearing?.topic===topic) weights.set(source,Math.max(weights.get(source)??0,bearing.weight));
    }
    return [...weights.values()].reduce((sum,n)=>sum+n,0);
  }
  function talkReply(s,entity) {
    const offer=entity.offer;
    const terms=offer&&support(s,offer.topic)>=offer.threshold?[offer.fact]:[];
    const offered=[...new Set([...(entity.testimony??[]),...terms])];
    const acquired=offered.filter(id=>!s.evidence.includes(id));
    const event={type:'talked',target:entity.id};
    const {node,notice}=talkPresentation({evidence:[...s.evidence,...acquired]},event);
    // The selected branch identifies the reply. Evidence receipts are tracked separately.
    const condition=entry=>entry ? [entry.when.target??null,[...new Set(entry.when.facts??[])].sort()] : null;
    const visible=node ? ['node',condition(node)] : notice ? ['notice',condition(notice)] : ['default'];
    return {visibleKey:JSON.stringify(visible),recordKey:JSON.stringify([visible,acquired]),
      previousKey:JSON.stringify([condition(node),offered]),node,notice,acquired};
  }
  function hasReadReply(s,entity,reply,key='visibleKey') {
    const known={evidence:[]};
    for(const {event} of s.history) {
      if(event.type==='talked'&&event.target===entity.id&&talkReply(known,entity)[key]===reply[key]) return true;
      known.evidence.push(...(event.facts??[]));
    }
    return false;
  }
  function identitySources(s,id) {
    return new Set(s.evidence.map(ref=>facts.get(ref)).filter(f=>f.identifies===id).map(f=>f.source));
  }
  function returnBlock(s,entity) {
    if(s.verified!==entity.id||entity.id!==subject) return '尚未核实该对象身份。';
    const site=sites.get(s.position);
    if(!site) return '此处没有现场送还通道。';
    const condition=stance(s,entity.id);
    if(condition!=='consented'&&!(condition==='controlled'&&site.policy==='pilot-controlled')) return '尚无送还依据。';
    const passage=entities.get(site.passage);
    const observed=s.passages[passage.id];
    return (passage.kind==='point' ? observed?.verified&&passage.stable : observed?.until>s.elapsed)
      ? null : '送还通道目前不安全。';
  }

  function candidates(s) {
    if(s.phase!=='explore') return [];
    const picks=[];
    function add(verb,target,{label,link,item,blocked,reply}={}) {
      const spec=verbs[verb], id=[verb,target, item?.id].filter(Boolean).join(':');
      const args=link?{edgeId:link.id}:item?{targetId:target,instanceId:item.id}:{targetId:target};
      const alreadyRead=reply&&!reply.acquired.length&&hasReadReply(s,entities.get(target),reply);
      picks.push({verb,id,type:spec.type??'interact',target,args,reply,cost:alreadyRead?0:link?.cost??spec.cost,
        label:label??spec.label,enabled:!blocked&&!alreadyRead,
        disabledReason:alreadyRead?{code:'alreadyDone',text:'这段问话已记录，可回顾。'}:
          blocked?{code:'worldConditionRequired',text:blocked}:null,
        entry:link?'map':'hotspot',fieldChoice:{category:spec.category,order:Object.keys(verbs).indexOf(verb),
          node:reply?.recordKey??null,repeatable:!reply,publicBlocked:true},
        ...(verb==='return'?{fieldReturn:true,requiresConfirmation:true}:{}),
        ...(item?{itemId:item.id,toolName:item.label}:{}),
      });
    }
    for(const link of links.values()) if(link.from===s.position) {
      add('move',link.id,{link,label:'前往'+places.get(link.to).label});
    }
    for(const entity of entities.values()) if(entity.at===s.position) {
      const {id}=entity;
      add('observe',id);
      if(entity.kind==='gate') {
        if(atPlace(s,entity.operator)&&!busy(stance(s,entity.operator))) add('operate',id);
        add('wait',id);
      }
      for(const item of items.values()) if(s.inventory[item.id]>0&&entity.reading?.medium===item.medium) {
        add('use',id,{item,label:'使用'+item.label});
      }
      if(!person(entity)) continue;
      if(!busy(stance(s,id))) add('talk',id,{reply:talkReply(s,entity)});
      if(s.selected!==id) {
        add('focus',id);
        continue;
      }
      if(s.verified!==id) add('verify',id);
      const posture=stance(s,id);
      if(posture==='neutral') {
        add('persuade',id);
        add('confront',id);
      }
      if(['engaged','yielded'].includes(posture)) add('secure',id);
      if(busy(posture)) add('withdraw',id);
      add('return',id,{blocked:returnBlock(s,entity)});
    }
    return picks;
  }

  function storyMatches(s,event,when) {
    return when.event===event.type&&['target','outcome','basis'].every(key=>
      when[key]===undefined||when[key]===event[key])&&(when.facts??[]).every(id=>s.evidence.includes(id));
  }

  function storyNode(s,event) {
    return nodes.find(node=>storyMatches(s,event,node.when));
  }

  function storyNotice(s,event) {
    return event&&notices.find(notice=>storyMatches(s,event,notice.when));
  }

  function talkPresentation(s,event) {
    const node=storyNode(s,event);
    return {node,notice:node ? null : storyNotice(s,event)};
  }

  const isLegacy = s => legacySave!==undefined&&s.version===legacySave.version;
  const gateOutcome = (s,id) => s.passages[id]?.until>s.elapsed?'open':'closed';
  function presentationEvent(s,event) {
    if(event?.type==='observed'&&entities.get(event.target)?.kind==='gate') {
      return {...event,outcome:event.outcome??gateOutcome(s,event.target)};
    }
    return event;
  }
  function passageNotice(event) {
    if(event?.type==='operated') return '通道已开放。';
    if(event?.type==='observed'&&event.outcome==='open') return '通道当前开放。';
    if(event?.type==='observed'&&event.outcome==='closed') return '通道当前关闭。';
  }
  function noticeFor(s) {
    const event=presentationEvent(s,s.history.at(-1)?.event);
    const notice=event?.type==='talked' ? talkPresentation(s,event).notice : storyNotice(s,event);
    return notice?.text??passageNotice(event)??s.notice;
  }

  function reduce(s,choice) {
    const next={...s,revision:s.revision+1,elapsed:Math.min(pack.timeLimit,s.elapsed+choice.cost)};
    const {verb,target,args}=choice;
    if(next.elapsed>=pack.timeLimit) {
      next.phase='failed';
      next.notice='行动时数已耗尽。';
      next.history=[...s.history,{id:choice.id,args:{...args},event:{type:'exhausted',target}}];
      return {state:next,message:next.notice};
    }
    const entity=entities.get(target);
    const event={type:'',target}, previous=stance(s,target);
    let message;
    function learn(ids) {
      const acquired=ids.filter(id=>!next.evidence.includes(id));
      next.evidence=[...new Set([...next.evidence,...acquired])];
      event.facts=[...new Set(acquired)];
      return event.facts.length ? '已记入案卷：'+event.facts.map(id=>facts.get(id).label).join('、')+'。' : null;
    }
    const posture=value=>{next.people={...next.people,[target]:value};};
    function release() {
      next.people=Object.fromEntries(Object.entries(next.people).filter(([,value])=>!busy(value)));
    }
    switch(verb) {
      case 'move': {
        const {to}=links.get(target);
        event.type='moved';
        next.position=to;
        next.visited=[...new Set([...s.visited,to])];
        release();
        message='已到达'+places.get(to).label+'。';
        break;
      }
      case 'observe':
        event.type='observed';
        message=learn(entity.records??[])??'现场没有新增记录。';
        if(person(entity)&&!event.facts.length) {
          message=({
            controlled:'此人仍处于受控状态。',
            yielded:'此人已经停止抵抗。',
            engaged:'对峙仍在进行。',
          })[previous]??(entity.resistance>2?'对方戒备严密，贸然控制容易失败。':'对方没有摆出抵抗姿态。');
        }
        if(entity.kind==='point'&&entity.stable) {
          next.passages={...s.passages,[target]:{verified:true}};
          event.outcome='verified';
          message='现场通道状态已核验。';
        } else if(entity.kind==='gate') {
          const outcome=gateOutcome(next,target);
          if(!isLegacy(s)) event.outcome=outcome;
          message=passageNotice({...event,outcome});
        }
        break;
      case 'talk':
        event.type='talked';
        message=learn(choice.reply.acquired)??'询问结束，未取得新的陈述。';
        break;
      case 'focus':
        event.type='focused';
        release();
        next.selected=target;
        message='已圈定此人为调查对象。';
        break;
      case 'verify': {
        event.type='identified';
        const verified=target===subject&&identitySources(s,target).size>=world.identitySources;
        if(verified) next.verified=target;
        event.outcome=verified?'confirmed':'unverified';
        message=verified?'已用独立材料核实身份。':'现有材料无法确认此人的身份。';
        break;
      }
      case 'persuade': {
        event.type='persuaded';
        const factsScore=entity.concerns.reduce((sum,topic)=>sum+support(s,topic),0);
        const outcome=entity.willingness+factsScore>=4?'consented':factsScore>=entity.resolve?'yielded':'refused';
        event.outcome=outcome;
        if(outcome!=='refused') posture(outcome);
        message={consented:'当事人本人同意送还。',yielded:'对方停止抵抗，现场尚待控制。',refused:'对方拒绝配合。仍可调查或采取其他办法。'}[outcome];
        break;
      }
      case 'confront':
        event.type='confronted';
        posture('engaged');
        message='非致命对峙已开始。可尝试控制现场，或停手撤离。';
        break;
      case 'secure': {
        event.type='secured';
        const controlled=previous==='yielded'||entity.resistance<=2;
        posture(controlled?'controlled':'neutral');
        event.outcome=controlled?'controlled':'resisted';
        message=controlled?'现场已受控。':'对方抵抗，未能控制现场。可重新调查或换一种办法。';
        break;
      }
      case 'withdraw':
        event.type='withdrawn';
        posture('neutral');
        message='已解除对峙，可继续调查。';
        break;
      case 'operate':
        event.type='operated';
        next.passages={...s.passages,[target]:{until:next.elapsed+entity.window}};
        message=passageNotice(event);
        break;
      case 'wait':
        event.type='waited';
        message='等候了一行动时。';
        break;
      case 'use':
        event.type='used';
        next.inventory={...s.inventory,[args.instanceId]:s.inventory[args.instanceId]-1};
        message=learn(entity.reading.records)??'读数与已有记录相符。';
        break;
      case 'return': {
        event.type='returned';
        event.basis=previous==='consented'?'voluntary':'controlled';
        const ending=endings.find(r=>storyMatches(s,event,r.when));
        const ordinary=evaluation.ordinary+(evaluation.parTime-next.elapsed)*evaluation.timeWeight;
        const best=evaluation.best;
        const optimal=best?.basis===event.basis&&best.facts.every(id=>s.evidence.includes(id));
        const score=optimal?evaluation.optimal:Math.max(0,Math.min(evaluation.optimal-1,ordinary));
        next.report={score,endingLabel:event.basis==='voluntary'?'本人同意后送还':'受控送还',
          outcome:{result:ending?.result??'已在现场执行送还。'},
          returnAuthorization:{target,kind:event.basis,consent:event.basis==='voluntary'}};
        next.phase='complete';
        next.position=pack.settlement;
        message='已执行现场送还。';
        break;
      }
    }
    next.notice=(isLegacy(s)?legacyNotices.find(n=>storyMatches(next,presentationEvent(next,event),n.when))?.text:null)??message;
    next.history=[...s.history,{id:choice.id,args:{...args},event}];
    const feedback=choice.reply ? choice.reply.notice?.text??next.notice : noticeFor(next);
    return {state:next,message:feedback};
  }

  function v03View(s) {
    const choices=candidates(s);
    const visible=s.phase==='complete' ? new Set([pack.settlement]) :
      new Set([...s.visited,...[...links.values()].filter(link=>s.visited.includes(link.from)).map(link=>link.to)]);
    const local=[...entities.values()].filter(entity=>entity.at===s.position);
    const localLinks=[...links.values()].filter(link=>link.from===s.position);
    const appearance=(entity,label)=>({id:entity.id,label,kind:entity.portraitKind??(person(entity)?'person':'object'),
      ...(entity.portraitKind?{portraitKind:entity.portraitKind}:{}),...(person(entity)?{dialogue:true}:{}),
      u:entity.u,v:entity.v,mode:'visible'});
    const hotspots=[
      ...local.map(entity=>appearance(entity,s.verified===entity.id?entity.confirmedLabel??entity.label:entity.label)),
      ...localLinks.map(link=>({...appearance(link,places.get(link.to).label),kind:'exit'})),
    ].map(point=>({...point,actions:choices.filter(choice=>choice.target===point.id).map(choice=>choice.id)}));
    const evidence=s.evidence.map(id=>{
      const {identifies,bearing,...fact}=facts.get(id);
      return {...fact,capabilities:identifies?['identity']:[]};
    });
    const current=places.get(s.position);
    return {contractVersion:'0.4',caseId:s.caseId,configId:s.configId,profile:s.profile,title:pack.title,
      publicTitle:pack.title,phase:s.phase,position:s.position,elapsed:s.elapsed,revision:s.revision,
      timeLimit:pack.timeLimit,description:s.report?.outcome.result??current.description,image:current.image,notice:noticeFor(s),
      intro:story.intro,region:{id:pack.regionId,nodes:pack.nodes.filter(n=>visible.has(n.id))
        .map(n=>({...n,visited:s.visited.includes(n.id)||n.id===s.position})),
      edges:[...links.values()].filter(link=>visible.has(link.from)&&visible.has(link.to))
        .map(({id,from,to,cost})=>({id,from,to,cost}))},
      hotspots,actions:choices.map(({verb,reply,...choice})=>choice),
      box:{width:3,height:3,items:[...items.values()].map(item=>({instanceId:item.id,itemId:item.visual,
        name:item.label,label:item.label,x:item.x,y:item.y,width:1,height:1,usesLeft:s.inventory[item.id],maxUses:item.uses}))},
      evidence,identity:{confirmed:!!s.verified,suspectId:s.verified,
        verifiedSources:s.verified?[...identitySources(s,s.verified)]:[]},
      investigation:projectInvestigation({...s,confirmed:!!s.verified},evidence,investigation),
      resultOnly:true,report:s.report?structuredClone(s.report):null};
  }

  function sceneFor(before,after,choice) {
    if(after.phase==='failed') return null;
    const event=presentationEvent(after,after.history.at(-1).event);
    const node=choice.reply ? choice.reply.node : storyNode(after,event);
    if(!node) return null;
    const previous=v03View(before);
    const scene={version:1,revision:after.revision,actionId:choice.id,feedback:[],
      backdrop:{description:previous.description,image:previous.image,hotspots:previous.hotspots},
      beats:node.lines.map(line=>{
        const speaker=entities.get(line.speaker);
        return {mode:speaker?'speech':'thought',role:speaker?'field':'player',
          speakerId:speaker?.id??'investigator',speakerLabel:speaker?.label??'调查员',
          ...(speaker&&atPlace(before,speaker.id)?{anchorId:speaker.id}:{}),text:line.text};
      })};
    return associateEvidenceDialogue(scene,event.facts??[]);
  }

  function dispatch(s,command,recordField,replaying=false) {
    const reject=(code,text)=>({ok:false,state:s,view:v03View(s),reason:{code,text}});
    if(command?.revision!==s.revision) return reject('staleRevision','请刷新当前操作。');
    const choice=candidates(s).find(a=>command.actionId===a.id);
    if(!choice||choice.type!==command.type||!sameJSON(choice.args,command.args)) return reject('unavailable','现场没有这项可用操作。');
    // Retain paid actions under the original or previous reply rule only during history replay.
    const oldPaidTalk=replaying&&choice.verb==='talk'&&choice.disabledReason?.code==='alreadyDone'&&
      (isLegacy(s)||!hasReadReply(s,entities.get(choice.target),choice.reply,'previousKey'));
    if(!choice.enabled&&!oldPaidTalk) return reject(choice.disabledReason.code,choice.disabledReason.text);
    const result=reduce(s,oldPaidTalk?{...choice,cost:verbs.talk.cost}:choice);
    const scene=sceneFor(s,result.state,choice);
    const entity=entities.get(choice.target);
    return {...result,ok:true,view:v03View(result.state),...(scene?{scene}:{}),
      ...(recordField&&entity&&result.state.phase!=='failed'?
        {fieldRecord:{key:fieldChoiceKey(choice),revision:result.state.revision,
          action:{id:choice.id,label:choice.label,fieldChoice:choice.fieldChoice},
          position:s.position,positionLabel:places.get(s.position).label,targetId:entity.id,targetLabel:entity.label,
          scene,feedback:scene?[]:[result.message],acquired:result.state.history.at(-1).event.facts??[]}}:{})};
  }

  function replay(raw,revision) {
    const checked=typeof raw==='string'?parseSnapshot(raw):{ok:true,value:raw};
    if(!checked.ok) return null;
    const input=checked.value;
    const legacy=!!input&&isLegacy(input);
    if((!legacy&&input?.version!==pack.version)||input?.configId!==pack.configId||
      !nonnegative(input.seed)||!Array.isArray(input.history)||input.history.length>pack.timeLimit) return null;
    let state=createV03Run(input.seed), scene=null;
    if(legacy) state.version=legacySave.version;
    const fieldHistory=revision==='field'?createFieldHistory():null;
    for(const entry of input.history) {
      const option=candidates(state).find(a=>a.id===entry?.id);
      if(!option) return null;
      const result=dispatch(state,{revision:state.revision,actionId:entry.id,args:entry.args,type:option.type},
        !!fieldHistory,true);
      if(!result.ok) return null;
      state=result.state;
      if(state.revision===revision) scene=result.scene??null;
      if(fieldHistory) {
        collectEvidenceDialogue(fieldHistory.evidence,result.scene);
        collectFieldRecord(fieldHistory,result.fieldRecord);
      }
    }
    return sameJSON(input,state)?{state,scene,fieldHistory}:null;
  }

  return {createV03Run,v03View,v03Dispatch:(s,command,{recordField=false}={})=>dispatch(s,command,recordField),
    loadV03Save:raw=>replay(raw)?.state??null,
    review:(s,revision)=>replay(s,revision)?.scene??null,
    reviewField:s=>replay(s,'field')?.fieldHistory??createFieldHistory()};
}
