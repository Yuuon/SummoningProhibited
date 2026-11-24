import {reformCases} from './reform.mjs';

export const VERSION = 1;
export const STORAGE_KEY = 'summoning-prototype-v01';
export const MAX_TIME = 30;
export const MAX_HEALTH = 6;

const items = {
  clamp: {id:'clamp', name:'回声夹', detail:'先采集召唤残响，再对在场人物使用，辨认召唤留下的联系。', width:2, height:1},
  gauge: {id:'gauge', name:'旁通标尺', detail:'泵站的便携工具。可读取渡口仓房旧货梯的旁通刻度。', width:1, height:1},
  key: {id:'key', name:'铜纹钥', detail:'异世界取得。渡口仓房近门可用，交回管理局值 1 点。', width:1, height:1},
  lockpick: {id:'lockpick', name:'制式开锁器', detail:'管理局补给。可打开渡口仓房近门。', width:1, height:1},
};
const ev = (title, text, kind='fact') => ({title,text,kind});
const clock = {
  name:'钟楼借来的客人', start:'square', truth:'miya', summoner:'magistrate',
  intro:'钟还没敲响，人群已经围住塔下一个戴着「异客」胸牌的人。执政官说：来的是个自愿修钟的客人。你的出征记录上，只写了三个字：查证后处理。',
  places:{
    square:{name:'钟楼广场',description:'铜钟悬在街尽头，塔脚下的布告架挤满了看热闹的人。'},
    office:{name:'文书房',description:'半扇门被旧账本撑住。冷空气里有纸浆和火漆的味道。'},
    tower:{name:'钟楼内侧',description:'应当放工具的石台上，残留着一层断断续续的召唤余响。'},
  },
  people:{
    miya:{name:'弥娅',detail:'临时钟匠，袖口还沾着修钟用的铜粉。'},
    ino:{name:'伊诺',detail:'城中抄写员，佩着写有「异客」的胸牌。'},
  },
  evidence:{
    official:ev('执政官的说法','「我确实让人启动了召唤。来者自愿帮忙，按当班登记就行了。」','claim'),
    wish:ev('弥娅的意愿','「今班的钟得有人看着；我愿意做完。但没人问过我想不想一直留在这里。」','claim'),
    badge:ev('伊诺的胸牌','「文书叫我把它戴上，省得看客堵着钟匠问话。我从小住在这条街。」','claim'),
    register:ev('召唤登记簿','登记的接收人是临时钟匠弥娅；「本人自愿」标注在当班交接处。另一张条款才谈到长期留驻。'),
    note:ev('登记簿交接便条','「登记簿移至钟楼广场公示架，便于市民查阅。」'),
    echo:ev('钟楼召唤残响','回声夹收录了石台上的残响，可以比对广场上的嫌疑人。'),
    match:ev('弥娅：残响吻合','回声夹贴近弥娅时，指针与召唤台的读数一致。'),
    mismatch:ev('伊诺：未检出吻合','胸牌不影响回声夹的读数；伊诺和召唤台没有残响联系。'),
  },
  proof:['register','match'],
};
const ferry = {
  name:'渡口的误召', start:'pier', truth:'shipwright', summoner:'warehouse-rite',
  intro:'渡口贴了张「异界货主已到」的字条。靠在绳桩旁的人攥着一袋潮湿的工具。他说，他是来修船的。',
  places:{
    pier:{name:'渡口',description:'湿木栈桥向暗处伸去，运货的人隔着绳桩争论那张召唤告示。'},
    store:{name:'仓房',description:'油灯晃过空货箱。召唤留下的余响仍在手推车旁。'},
  },
  people:{
    shipwright:{name:'修船人',detail:'手边是一袋受潮的工具，没带货运凭据。'},
    merchant:{name:'货主',detail:'正在清点船货，在本地的收货名册上有姓名。'},
  },
  evidence:{
    sign:ev('渡口告示','告示声称「异界货主已到」，只记录货主身份，并未登记是谁从召唤阵中出现。','claim'),
    wish:ev('修船人的请求','「让我借宿一晚吧。工具散得七零八落，天亮前收不齐。我想自己收拾好再走。」','claim'),
    echo:ev('仓房召唤残响','回声夹在手推车旁采得残响，能与渡口的人比对。'),
    match:ev('修船人：残响吻合','修船人身上的读数与仓房召唤残响一致。'),
    mismatch:ev('货主：未检出吻合','回声夹没有检出货主与这次召唤有联系。'),
    bypass:ev('旧货梯已校准','旁通标尺记录了货梯的平衡刻度：现在可以用吊篮直接下到仓房。'),
  },
  proof:['match'],
};
const cases = [clock,ferry];
const badgeTable = {S:{bonus:3,reward:4}, A:{bonus:2,reward:3}, B:{bonus:1,reward:2}, C:{bonus:0,reward:1}};
const integer = (x,min,max) => Number.isSafeInteger(x) && x>=min && x<=max;
const has = (s,id) => s.items.includes(id);
const knows = (s,id) => s.evidence.includes(id);
export const knownProfile = id => typeof id==='string' && Object.hasOwn(reformCases,id);
export const saveKeyForProfile = profile => knownProfile(profile)?STORAGE_KEY+':reform:'+profile:STORAGE_KEY;
const isReform = s => s.caseIndex===0 && knownProfile(s.reform);
const caseAt = (s,index) => index===0 && knownProfile(s.reform)?reformCases[s.reform]:cases[index];
const current = s => caseAt(s,s.caseIndex);
const phaseSet = new Set(['explore','combat','resupply','complete','failed']);

function initCase(s,caseIndex,health,inventory) {
  const c = caseAt(s,caseIndex);
  return {...s, phase:'explore',caseIndex,time:MAX_TIME,health,area:c.start,items:inventory,evidence:[],
    identity:null,exposure:0,relation:0,fights:0,guard:4,notice:c.intro};
}
export function createRun(seed=0,wallet=0,reform) {
  const normalized = (Number.isFinite(Number(seed)) ? Number(seed) : 0) >>> 0;
  const balance = integer(wallet,0,Number.MAX_SAFE_INTEGER-8) ? wallet : 0;
  return initCase({version:VERSION,seed:normalized,rng:(normalized^0x9e3779b9)>>>0||1,
    ...(knownProfile(reform)?{reform}:{}),wallet:balance, reports:[], award:0, paid:false, resupply:null},0,MAX_HEALTH,['clamp']);
}
export function loadSave(raw) {
  try {
    const s=typeof raw==='string'?JSON.parse(raw):raw;
    if (!s || s.version!==VERSION || !phaseSet.has(s.phase) || !integer(s.caseIndex,0,1) ||
        (Object.hasOwn(s,'reform')&&!knownProfile(s.reform)) ||
        !integer(s.seed,0,0xffffffff) || !integer(s.rng,1,0xffffffff) ||
        !integer(s.time,0,30) || !integer(s.health,0,6) || !integer(s.guard,0,4) ||
        !integer(s.wallet,0,Number.MAX_SAFE_INTEGER) || !integer(s.exposure,0,200) ||
        !integer(s.fights,0,30) || !integer(s.relation,-50,50) || !integer(s.award,0,8) ||
        !Object.hasOwn(current(s).places,s.area) || typeof s.paid!=='boolean' || typeof s.notice!=='string' ||
        !Array.isArray(s.items) || s.items.length>3 || !s.items.includes('clamp') ||
        !s.items.every(x=>Object.hasOwn(items,x)&&(x!=='gauge'||knownProfile(s.reform))) ||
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
  const award=s.reports.reduce((sum,r)=>sum+badgeTable[r.grade].reward,0);
  return {...s,phase,paid:true,award,wallet:Math.min(Number.MAX_SAFE_INTEGER,s.wallet+award)};
}
function expire(s) {
  return tell(pay(s,'failed'),'行动时间耗尽。本案未结案，不计入这轮报酬。');
}
function takeTime(s,cost) {
  const n=time(s,cost);
  return n.time===0?expire(n):n;
}
function dice(s) {
  let rng=s.rng;
  rng^=rng<<13; rng^=rng>>>17; rng^=rng<<5; rng>>>=0;
  return [{...s,rng},1+rng%6];
}
function regularScore(s) {
  const adjustment=s.relation*(s.relation<0?5:2);
  return Math.min(100,Math.max(0,100-12*s.fights-2*Math.max(0,MAX_TIME-s.time-8)-3*s.exposure+adjustment));
}
function seal(s,optimal,summary,notice) {
  const score=optimal?null:regularScore(s);
  const grade=optimal?'S':score>=85?'A':score>=65?'B':'C';
  const report={title:current(s).name,grade,summary,score,elapsed:MAX_TIME-s.time,
    reasons:optimal?['按被召唤者的意愿与处境处理，使用独立评价。',s.relation<0?'当地关系受损已如实记录，不扣最优评价。':'局内交接已记录。']:
      [s.fights?'动用了战斗。':'未动用战斗。',s.exposure?'行动曾引来当地注意。':'行动较低调。',
        s.relation<0?'当地关系紧张。':s.relation>0?'当地关系有所缓和。':'当地关系无明显变化。']};
  const n={...s,reports:[...s.reports,report],notice};
  return s.caseIndex===0?{...n,phase:'resupply'}:pay(n,'complete');
}
function budgetOf(s) {
  const grade=s.reports[0]?.grade;
  return grade?(badgeTable[grade].bonus+(has(s,'key')||has(s,'gauge')?1:0)):0;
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
  out.push({id,label,cost,detail,group,apply,disabled:false,...extra});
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
    const local=items[has(s,'gauge')?'gauge':has(s,'key')?'key':''];
    const info=local?'交回'+local.name+'；':'无当地物品上交；';
    add('continue','带物直行',0,local?'保留'+local.name+'和当前健康，进入渡口。':'保留当前健康，不兑换装备。','resupply',
      n=>tell({...initCase(n,1,n.health,[...n.items]),resupply:'carry'},ferry.intro));
    add('refill','回局补给',0,info+'健康恢复，不兑换道具。','resupply',
      n=>({...initCase(n,1,MAX_HEALTH,['clamp']),resupply:'refill'}));
    add('exchange','回局并兑换开锁器',0,info+'健康恢复，消耗 2 补给点兑换。','resupply',
      n=>({...initCase(n,1,MAX_HEALTH,['clamp','lockpick']),resupply:'exchange'}),{disabled:budget<2});
    return out;
  }
  const move=(to,cost,detail='')=>add('go-'+to,'前往'+c.places[to].name,cost,detail||c.places[to].description,'navigate',
    n=>tell({...n,area:to},'已到达'+c.places[to].name+'。'),{target:to});
  const note=(id,label,cost,key,group='inspect',extra={})=>add(id,label,cost,
    knows(s,key)?'已记录，见调查案卷。':group==='item'?(id.startsWith('compare-')?'比对召唤残响。':'记录现场痕迹。'):
    group==='talk'?'了解当事人的说法。':'查看现场记录。',group,
    n=>tell(collect(n,key),c.evidence[key].text),{...extra,disabled:knows(s,key)||!!extra.disabled});
  const directlyAtStart=s.area===c.start;
  const matching=knows(s,'echo');
  if(isReform(s)) {
    const p=c.profile;
    if(s.area==='works') {
      move('control',1);
      note('reform-poster','阅读工务会公告',1,'poster');
      note('reform-copy','查看接收记录副印',2,'arrival-copy');
      note('reform-repeat','请领班说明公告来历',1,'repetition','talk');
      note('reform-wish','询问伊芙想怎么处理',2,'wish','talk');
      note('reform-witness',p.witnessAction,2,'witness');
    } else {
      move('works',1);
      note('reform-arrival','读取接收环原始记录',2,'arrival');
      note('scan-echo','对接收环使用回声夹',2,'echo','item',{itemId:'clamp',target:'接收环'});
      note('reform-condition',p.conditionAction,s.reform==='justice'?2:3,'condition');
    }
  } else if(s.caseIndex===0) {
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
        n=>tell({...n,items:[...n.items,'key']},'铜纹钥已放入手提箱。'),{disabled:has(s,'key')});
    }
    if(s.area==='tower') {
      move('square',1);
      note('scan-echo','对召唤台使用回声夹',2,'echo','item',{itemId:'clamp',target:'召唤台'});
    }
  } else {
    const key=has(s,'key')||has(s,'lockpick');
    const other=s.area==='pier'?'store':'pier';
    move(other,key?1:4,key?'使用手提箱里的工具走仓房近门。':'没有近门工具，沿栈桥绕行。');
    if(s.area==='pier') {
      if(has(s,'gauge')) {
        note('diagnose-lift','对旧货梯使用旁通标尺',2,'bypass','item',{itemId:'gauge',target:'旧货梯'});
        add('ride-lift','乘已校准的旧货梯',1,'搭乘吊篮从码头下降到仓房。','navigate',
          n=>tell({...n,area:'store'},'你沿吊索下降，抵达仓房。'),{disabled:!knows(s,'bypass')});
      }
      note('inspect-sign','阅读渡口告示',2,'sign');
      note('talk-shipwright','与修船人交谈',2,'wish','talk');
    } else {
      if(has(s,'gauge') && knows(s,'bypass'))
        add('ride-lift','乘已校准的旧货梯',1,'搭乘吊篮回到码头。','navigate',
          n=>tell({...n,area:'pier'},'你沿吊索上行，回到渡口。'));
      note('scan-echo','对召唤痕迹使用回声夹',2,'echo','item',{itemId:'clamp',target:'召唤痕迹'});
    }
  }
  if(directlyAtStart) {
    for(const [id,p] of Object.entries(c.people)) {
      note('compare-'+id,'对'+p.name+'使用回声夹',1,id===c.truth?'match':'mismatch','item',
        {itemId:'clamp',target:p.name,disabled:!matching});
    }
    if(s.identity) {
      if(isReform(s)) {
        add('ideal',c.profile.remedy,5,c.profile.remedyDetail,'close',
          n=>seal({...n,relation:n.relation-2,exposure:n.exposure+(n.reform==='justice'?3:0)},true,
            c.profile.resolution,'已按伊芙的意愿完成交接。'),
          {disabled:!(knows(s,'wish')&&knows(s,'condition'))});
        add('compromise','停机解约，立即送返',3,'先关闭压力机并安全送返，不处理新工约或既有登记。','close',
          n=>seal(n,false,'你停机解除召唤，当场送返伊芙。新工约与召唤登记仍由工务会处置。','伊芙已安全送返。'));
        add('assist-repair','接受工务会的检修交换',4,'协助工务会修正旁通阀。委员会会解除召唤，并交给你旁通标尺。既有工约和登记不变。','close',
          n=>seal({...n,relation:n.relation+1,items:[...n.items,'gauge']},false,
            '旁通阀恢复安全，工务会按约解除召唤并交给你一把旁通标尺。既有工约和登记未被修改。',
            '伊芙已安全送返。旁通标尺已放入手提箱。'));
      } else if(s.caseIndex===0) {
        add('ideal','公开撤契，由弥娅决定返程',5,'需要知道弥娅的意愿和契约条款；执政官可能反对。','close',ideal,
          {disabled:!(knows(s,'wish')&&knows(s,'register'))});
        add('compromise','私下中止契约，立即送返',3,'不公开交涉，不等当前工班结束。','close',compromise);
        if(s.guard===0)
          add('forced','正式终止召唤',2,'守卫已败退；此行动会让当地关系紧张。','close',forced);
        else add('fight','强制终止：与守卫交手',0,'先战胜守卫，再决定是否强制终止。','close',
          n=>tell({...n,fights:n.fights+1,phase:'combat'},'守卫挡住了召唤台。先掷骰决定交手结果。'));
      } else {
        add('ideal','安排安全落脚，随后自愿返程',4,'先听听修船人想怎么处理。','close',ideal,{disabled:!knows(s,'wish')});
        add('compromise','立即送返修船人',3,'立即送返，留在渡口的工具不另作安排。','close',compromise);
      }
    }
  }
  add('wait','原地等候',1,'让当地时间推进。','wait',n=>tell(n,'你停了一会儿，看看周围动静。'));
  return out;
}
export function dispatch(state, event) {
  const s=state;
  if(!event||typeof event!=='object'||s.paid) return s;
  if(event.type==='identify') {
    const c=current(s);
    if(s.phase!=='explore'||s.identity) return s;
    if(!Object.hasOwn(c.people,event.suspectId)||!knows(s,event.evidenceId)||event.evidenceId==='echo') {
      return tell(s,'先选择一位候选人和一条已取得的相关证据。');
    }
    if(!c.proof.includes(event.evidenceId)) {
      return tell(s,'这条材料不能单独支持身份判断。尝试查找登记记录或比对召唤残响。');
    }
    if(isReform(s)) {
      const sources=new Set(c.proof.filter(id=>knows(s,id)&&c.evidence[id].kind==='fact').map(id=>c.evidence[id].source).filter(Boolean));
      if(sources.size<2) return tell(s,'需两份来源独立的身份事实：同一记录的不同抄本只算一份。可找现场见证或用回声夹复核。');
    }
    if(event.suspectId!==c.truth) {
      const n=takeTime(s,1);
      return n.phase==='failed'?n:tell(n,'身份确认没有通过。现有案卷尚不能支持你把此人列为被召唤者。');
    }
    return tell({...s,identity:event.suspectId},'已确认被召唤者：'+c.people[event.suspectId].name+'。请回到主要区域选择收尾方式。');
  }
  if(event.type!=='act') return s;
  const selected=caseActions(s).find(a=>a.id===event.id);
  if(!selected||selected.disabled) return s;
  const n=selected.spentInside?s:takeTime(s,selected.cost);
  return n.phase==='failed'?n:selected.apply(n);
}
export function view(s) {
  const c=current(s), evening=MAX_TIME-s.time>=12;
  const evidence=s.evidence.map(id=>({id,...c.evidence[id]}));
  const area=c.places[s.area];
  return {
    phase:s.phase,caseIndex:s.caseIndex,title:c.name,reform:s.reform,identitySourcesRequired:isReform(s)?2:1,
    area:{id:s.area,...area,description:area.description+(evening&&s.area==='square'?' 黄昏了，围观人群散去，钟楼仍有人值班。':'')},
    areas:Object.entries(c.places).map(([id,p])=>({id,name:p.name,current:s.area===id})),
    time:s.time, health:s.health, healthLabel:s.health>=5?'无碍':s.health>=4?'受伤':'重伤',
    moment:evening?'黄昏':'日间', wallet:s.wallet, seed:s.seed, notice:s.notice, award:s.award,
    actions:caseActions(s).map(({apply,spentInside,...a})=>a),
    items:s.items.map(id=>items[id]), evidence,suspects:Object.entries(c.people).map(([id,p])=>({id,...p})),
    identity:s.identity,reports:s.reports,currentReport:s.reports.at(-1)??null,budget:s.phase==='resupply'?budgetOf(s):0,
    guard:s.phase==='combat'?s.guard:null,
  };
}
