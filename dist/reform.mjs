import {hotspot,collect,travel,finish} from './case-data.mjs';

export const REFORM_ITEMS = {
  clamp:{id:'clamp',name:'回声夹',detail:'先采集召唤残响，再对在场人物使用，辨认召唤留下的联系。',width:2,height:1},
  gauge:{id:'gauge',name:'旁通标尺',detail:'泵站的便携工具。可读取渡口仓房旧货梯的旁通刻度。',width:1,height:1,tradeIn:1},
};

const ev=(title,text,kind='fact',source)=>({title,text,kind,source});
const claim=(title,text,source)=>ev(title,text,'claim',source);
const fact=(title,text,source)=>ev(title,text,'fact',source);

// Fixed case facts, names and locations; these profiles only change conduct and remedies.
export const REFORM_PROFILES=Object.freeze({
  justice:{
    label:'正义感',
    opening:'伊芙守在闸轮旁，说没有独立读数，她不会签下工务会递来的保证书。',
    request:claim('伊芙拒绝背书','「我想回去，但不能带着『外来的技师保证安全』这种签名走。先让值班工人当场核对超压，再撤销召唤。」','eve'),
    witness:fact('值班员的交接签底','签底记载值班员亲眼见到伊芙从接收环落下；他交接给本地技师的人是埃达。','watch'),
    condition:fact('独立压力试纸','未接工务会仪表的试纸留下越线刻度。公开空转验证能够重现超压。','pressure-strip'),
    conditionAction:'验证独立试纸',conditionCost:2,exposure:3,
    eveDescription:'她把保证书搁在闸轮旁，请值班工人先留下。',
    witnessLabel:'值班交接簿',witnessDescription:'值班员自行保管的交接签底，不是工务会的抄件。',
    witnessAction:'请值班员出示交接签底',
    remedy:'公开复验，修订工约后送返',
    remedyDetail:'用独立读数当众复验，告知值班工人风险，再由伊芙自行返程。工务会会失去体面。',
    resolution:'伊芙当众复现了超压。值班工人取得停机复核权，工务会撤去召唤，伊芙自行返程。',
  },
  wary:{
    label:'多疑',
    opening:'伊芙避开工务会的值班席。所有验签都要求写下去向，她只肯当面谈。',
    request:claim('伊芙的顾虑','「我想回去。别在他们的台账里写我走哪扇门；给我看一条离开后不会再被追踪的路。」','eve'),
    witness:fact('装卸员的封袋底片','底片拍下接收环与落地后的伊芙；装卸员把未交给工务会的原片封进工具袋。','loader'),
    condition:fact('离线回路的自检纸带','你使回路离线空转，纸带仅印出中性检修码，没有追踪档案或回执。','offline-loop'),
    conditionAction:'试走离线回路',conditionCost:3,exposure:0,
    eveDescription:'她让出半步，绕到排风管后面，免得交谈被工务会听到。',
    witnessLabel:'装卸员的封袋',witnessDescription:'装卸员把接收环的底片单独装袋，未交给工务会。',
    witnessAction:'核对装卸员的封袋底片',
    remedy:'隔离回路，不登记去向，送返',
    remedyDetail:'现场展示离线回路的自检纸带，让伊芙自行启程。不让工务会掌握出发记录。',
    resolution:'伊芙亲手核过回路纸带，确认未留下去向才启动返程。工务会只收到设备停用回执。',
  }
});
const common={
  name:'改革：泵站的新规', category:'标准', subtype:'改革', world:'蒸汽朋克',
  start:'works', truth:'eve', summoner:'works-board',
  places:{
    works:{image:'reform-works.svg',name:'泵站前庭',description:'铜管从栈桥下穿过。工务会的告示把工约修订和「异界专家」绑在了一起。'},
    control:{image:'reform-control.svg',name:'调压机房',description:'黄铜泵阀不断振动；墙上留着接收环的旧线路和用于检修的超压旁路。'},
  },
  people:{
    eve:{name:'伊芙',detail:'袖口刻着陌生的调压刻度，正在检查新工约附表。'},
    eda:{name:'埃达',detail:'旧工牌上的编号能在本地领班名册查到。'},
  },
  dialogue:{
    'reform-wish':{speaker:'eve',mode:'speech'},
    'reform-repeat':{speaker:'foreman',mode:'speech'},
  },
  speakerLabels:{foreman:'领班'},
  proof:['arrival','arrival-copy','witness','match'],
  identityRule:{
    minSources:2,
    insufficient:'需两份来源独立的身份事实：同一记录的不同抄本只算一份。可找现场见证或用回声夹复核。',
  },
  sources:{'works-board':'工务会公告',intake:'接收环',watch:'值班员',loader:'装卸员',
    instrument:'回声夹比对','echo-capture':'回声夹采集',eve:'伊芙','pressure-strip':'独立试纸','offline-loop':'离线回路'},
  evidence:{
    poster:claim('工务会公告','「公告：从异界召来的专家是埃达，已为新工约担保。」公告没有原始附页。','works-board'),
    repetition:claim('领班转述','「我只知道公告写了埃达。我那班不在接收环，没看见人落地。」','works-board'),
    arrival:fact('接收环原始记录','接收环刻录的来者是伊芙。埃达是本地值班技师，名单只登记在场，不是接收项。','intake'),
    'arrival-copy':fact('接收记录副印','副印有接收环的档号，内容与原记录相同：经环进入的人叫伊芙。','intake'),
    echo:fact('接收环残响','回声夹采集到接收环残响，可以在前庭与两人比对。','echo-capture'),
    match:fact('伊芙：残响吻合','独立比对表明伊芙身上的残响与接收环吻合。','instrument'),
    mismatch:fact('埃达：未检出吻合','未在埃达身上检出接收环残响。','instrument'),
  },
};
export const reformCases=Object.fromEntries(Object.entries(REFORM_PROFILES).map(([key,profile])=>[key,{
  ...common,intro:'工务会违规召来一名技师为新工约背书，公告却只认一个名字。'+profile.opening,
  evidence:{...common.evidence,wish:profile.request,witness:profile.witness,condition:profile.condition},
  actions:{
    works:[
      travel('control',1),
      collect('reform-poster','阅读工务会公告',1,'poster'),
      collect('reform-copy','查看接收记录副印',2,'arrival-copy'),
      collect('reform-repeat','请领班说明公告来历',1,'repetition',{group:'talk'}),
      collect('reform-wish','询问伊芙想怎么处理',2,'wish',{group:'talk'}),
      collect('reform-witness',profile.witnessAction,2,'witness'),
      ...Object.entries(common.people).map(([id,p])=>collect('compare-'+id,'对'+p.name+'使用回声夹',1,
        id===common.truth?'match':'mismatch',{group:'item',itemId:'clamp',target:p.name,requires:{evidence:['echo']}})),
      finish('ideal',profile.remedy,5,profile.remedyDetail,profile.resolution,'已按伊芙的意愿完成交接。',
        {optimal:true,requires:{identity:true,evidence:['wish','condition']},deltas:{relation:-2,exposure:profile.exposure}}),
      finish('compromise','停机解约，立即送返',3,'先关闭压力机并安全送返，不处理新工约或既有登记。',
        '你停机解除召唤，当场送返伊芙。新工约与召唤登记仍由工务会处置。','伊芙已安全送返。'),
      finish('assist-repair','接受工务会的检修交换',4,'协助工务会修正旁通阀。委员会会解除召唤，并交给你旁通标尺。既有工约和登记不变。',
        '旁通阀恢复安全，工务会按约解除召唤并交给你一把旁通标尺。既有工约和登记未被修改。',
        '伊芙已安全送返。旁通标尺已放入手提箱。',{deltas:{relation:1},rewards:['gauge']}),
    ],
    control:[
      travel('works',1),
      collect('reform-arrival','读取接收环原始记录',2,'arrival'),
      collect('scan-echo','对接收环使用回声夹',2,'echo',{group:'item',itemId:'clamp',target:'接收环'}),
      collect('reform-condition',profile.conditionAction,profile.conditionCost,'condition'),
    ],
  },
  hotspots:{
    works:[
      hotspot('control-door','调压机房','穿过连廊可检查接收环和调压系统。','door',.86,.40,['go-control']),
      hotspot('reform-poster','工务会公告','盖着工务会的章。你可以阅读公告或问领班消息来自哪。','notice',.17,.43,['reform-poster','reform-repeat']),
      hotspot('reform-copy','接收副印','凭档号核对抄件与原件是否同源。','book',.44,.43,['reform-copy']),
      hotspot('reform-witness',profile.witnessLabel,profile.witnessDescription,'notice',.67,.43,['reform-witness']),
      hotspot('eve','伊芙',profile.eveDescription,'worker',.36,.75,['reform-wish','compare-eve','ideal','compromise','assist-repair']),
      hotspot('eda','埃达','本地工牌上刻着一串旧编号。','clerk',.60,.75,['compare-eda']),
    ],
    control:[
      hotspot('works-door','返回前庭','通往泵站前庭。','door',.16,.48,['go-works']),
      hotspot('reform-arrival','接收环原簿','环形仪表在铜纸上压出与接收事件同刻的记录。','book',.39,.63,['reform-arrival']),
      hotspot('reform-condition','调压检修台','这里能核实伊芙要求的条件。','plinth',.75,.63,['reform-condition']),
      hotspot('reform-echo','接收环残响','回声夹让环上的召唤残响显形。','crate',.55,.43,['scan-echo'],'tool'),
    ],
  },
}]));

const liftTool={items:['gauge']};
const liftReady={items:['gauge'],evidence:['bypass']};
// An authored optional route added to the legacy ferry episode.
export const liftExtension={
  evidence:{bypass:{title:'旧货梯已校准',text:'旁通标尺记录了货梯的平衡刻度：现在可以用吊篮直接下到仓房。',kind:'fact'}},
  actions:{
    pier:[
      collect('diagnose-lift','对旧货梯使用旁通标尺',2,'bypass',
        {group:'item',itemId:'gauge',target:'旧货梯',requires:liftTool,hideWhenLocked:true}),
      travel('store',1,{id:'ride-lift',label:'乘已校准的旧货梯',map:false,detail:'搭乘吊篮从码头下降到仓房。',
        notice:'你沿吊索下降，抵达仓房。',requires:liftReady,visibleIf:liftTool}),
    ],
    store:[
      travel('pier',1,{id:'ride-lift',label:'乘已校准的旧货梯',map:false,detail:'搭乘吊篮回到码头。',
        notice:'你沿吊索上行，回到渡口。',requires:liftReady,hideWhenLocked:true}),
    ],
  },
  hotspots:{
    pier:[hotspot('old-lift','旧货梯','停在码头的检修吊篮。可先校准路轨，再乘它往返仓房。',
      'plinth',.53,.46,['diagnose-lift','ride-lift'],'visible',true)],
    store:[hotspot('old-lift','旧货梯','先前校准的吊篮在仓房等候。',
      'plinth',.79,.50,['ride-lift'],'visible',true)],
  },
};
