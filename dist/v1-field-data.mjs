import {REFORM_ITEMS,liftExtension} from './reform.mjs';

export const prototypeSourceKey = 'summoning-prototype-v01';
export const MAX_TIME = 30;
export const MAX_HEALTH = 6;
export const healthLabel = health => health >= 5 ? '无碍' : health >= 4 ? '受伤' : '重伤';

export function gridItem(item, origin) {
  const {id,name,detail,width,height} = item;
  return {instanceId:id,itemId:id,label:name,detail,width,height,rotatable:false,origin,maxUses:null};
}

export const items = {
  ...REFORM_ITEMS,
  key: {id:'key', name:'铜纹钥', detail:'异世界取得。渡口仓房近门可用，交回管理局值 1 点。', width:1, height:1, tradeIn:1},
  lockpick: {id:'lockpick', name:'制式开锁器', detail:'管理局补给。可打开渡口仓房近门。', width:1, height:1},
};
export const ev = (title, text, kind='fact') => ({title,text,kind});
export const ferry = {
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
    ...liftExtension.evidence,
  },
  proof:['match'],
  actions:liftExtension.actions,hotspots:liftExtension.hotspots,
};

export const clock = {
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
