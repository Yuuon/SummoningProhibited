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
    conditionAction:'验证独立试纸',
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
    conditionAction:'试走离线回路',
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
    works:{name:'泵站前庭',description:'铜管从栈桥下穿过。工务会的告示把工约修订和「异界专家」绑在了一起。'},
    control:{name:'调压机房',description:'黄铜泵阀不断振动；墙上留着接收环的旧线路和用于检修的超压旁路。'},
  },
  people:{
    eve:{name:'伊芙',detail:'袖口刻着陌生的调压刻度，正在检查新工约附表。'},
    eda:{name:'埃达',detail:'旧工牌上的编号能在本地领班名册查到。'},
  },
  proof:['arrival','arrival-copy','witness','match'],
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
  ...common,profile,intro:'工务会违规召来一名技师为新工约背书，公告却只认一个名字。'+profile.opening,
  evidence:{...common.evidence,wish:profile.request,witness:profile.witness,condition:profile.condition},
}]));
