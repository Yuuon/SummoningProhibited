import stageTwoItems from './v03-stage2.json' with {type:'json'};

// Both entrances and all equipment share the published scoring configuration.
export const caseId = 'desire';
export const profile = 'self-interested';
export const configId = 'desire-s2';
export const title = '欲望 · 利己';
export const timeLimit = 40;
export const scoring = {parTime:15, pointsPerUnit:2, base:{other:70, optimal:90}};

export const nodes = [
  {id:'market', label:'集市街口 · 公秤', shortLabel:'集市', x:.20, y:.25,
    description:'中介所柜员记得，有个外来者拿着一张兑票来问现银价。魔女住在集市另一头，她愿意谈那页签名。'},
  {id:'broker', label:'中介所', x:.77, y:.25,
    description:'柜员守着询价窗口。付款账页摊在柜上，承兑用的印鉴簿就放在手边。'},
  {id:'witch', label:'魔女住处', x:.49, y:.06,
    description:'魔女坐在临街的桌边。听你提起签名，她拉开一把椅子。'},
  {id:'lodging', label:'勇者落脚处', x:.77, y:.78, requires:'clerk-lead',
    description:'外来者坐在门边，一手护着折好的纸：“我手里就剩这张纸，契得跟着我。”'},
  {id:'clinic', label:'集市医棚', x:.20, y:.78, requires:'wrist-tag',
    description:'值班人翻开当日的施救簿。簿脊还系着一联诊签，可以同腕上那一联核对。'},
];

const roads = [['market','broker',1], ['broker','lodging',2], ['lodging','clinic',1], ['clinic','market',1],
  ['market','witch',1,2], ['witch','broker',1,2]];
const streetExits = {
  'market-broker':{entrance:'A', entranceLabel:'先找外来者 · 前往中介所'},
  'market-clinic':{hotspot:'clinic-road'},
  'market-witch':{entrance:'B', entranceLabel:'先追问魔女 · 前往魔女住处', hotspot:'witch-road'},
};
export const edges = roads.flatMap(([a,b,cost,since]) => [[a,b],[b,a]].map(([from,to]) => ({
  id:from+'-'+to, from, to, cost, since, ...streetExits[from+'-'+to],
})));

export const evidence = {
  'witch-claim': {kind:'claim', source:'witch', sourceLabel:'魔女当面陈述', label:'魔女所说的结清依据',
    text:'“账上三两都结清了。他要肯把那页签名还我，价钱还可以谈。”她指向中介所：“翻那天的付款账页，总栏就在那里。”'},
  'witness-scope': {kind:'claim', source:'weigher', sourceLabel:'集市公秤员', label:'公秤员说明见证范围',
    text:'“我领集市的定俸，和两家、中介都没分成。我只见证眼前的契文、银重和收付。过去付过多少，要找当时的凭据。”'},
  'clerk-lead': {kind:'claim', source:'broker-clerk', sourceLabel:'中介所柜员', label:'询价人的去向',
    text:'“他拿着票问：今天能换多少现银？他说就住在后巷。”柜员指出落脚处。'},
  'ledger-read': {kind:'fact', source:'payment-ledger', sourceLabel:'中介所付款账页', label:'同一张付款账页',
    sections:[{label:'总栏',text:'列账三两。'}, {label:'现银栏',text:'一两，旁有收讫手印。'},
      {label:'兑票栏',text:'二两，票号辛七。'}],
    text:'总栏三两。现银栏一两旁留有收讫手印，另列二两兑票，票号辛七。已抄下票号，账页留柜。'},
  'seal-checked': {kind:'fact', source:'seal-register', sourceLabel:'本地承兑印鉴簿', label:'辛七兑票在本地无法兑付',
    text:'依辛七票号逐项对印，本地承兑簿没有对应行会的印鉴登记。这张二两票在本地兑不到现银。'},
  'contract-terms': {kind:'fact', source:'original-contract', sourceLabel:'勇者持有的签名原契', label:'原契约定三两',
    text:'勇者自己把原契展开。魔女签名上方写着报酬三两。他让你读完，又把它折回掌中。'},
  'archive-match': {kind:'fact', source:'missing-archive', sourceLabel:'管理局失踪档案与当面辨貌', label:'面貌与左耳旧缺口相符',
    text:'对照失踪档案照片，眼前人的面貌和左耳上缘的旧缺口均相符。'},
  'wrist-tag': {kind:'fact', source:'clinic-rescue', sourceLabel:'本人腕上的医棚诊签', label:'腕签上的施救线索',
    text:'他露出左腕。诊签写着初六、乙九、左臂灼伤。另一联留在医棚，须找当天施救的人核对。'},
  'clinic-match': {kind:'fact', source:'clinic-rescue', sourceLabel:'医棚值班人亲历与双联诊签', label:'当日到场与施救记录核合',
    text:'值班人亲眼看见他从亮起的阵中跌出，亲手给他包扎左臂。施救簿所系诊签与本人腕签同记初六、乙九、左臂灼伤。'},
  'receipt-verified': {kind:'fact', source:'payment-ledger', sourceLabel:'柜上原账页，由勇者当面复核', label:'本人核实原先实收一两',
    text:'勇者在柜前指出自己的收讫手印，又对过辛七票号：“进袋的是一两银子。这一栏给我的是票。”'},
  'price-agreed': {kind:'fact', source:'hero-negotiation', sourceLabel:'与勇者逐项核账后议价', label:'勇者同意按短付二两议价',
    text:'原契约定三两，旧账实收一两，二两票在此无法兑现。勇者选了集市公秤：“让她带二两来。称完我自己收。”'},
};

export const identityProofs = ['archive-match','clinic-match'];
export const oldAccount = ['contract-terms','receipt-verified','seal-checked'];

const camera = stageTwoItems.camera;
const subjects = [
  {id:'ledger-page', at:'broker', hotspot:'ledger', label:'账页的收讫栏和票号', parent:'ledger-read',
    shot:'shoot-ledger', photo:'photo-ledger', capabilities:['paper.signature','paper.number'],
    text:'影像中可辨收讫手印和同笔票号。账页仍在柜上，可带影像请本人核对。'},
  {id:'held-contract', at:'lodging', hotspot:'contract', label:'勇者手中的原契', parent:'contract-terms',
    shot:'shoot-contract', photo:'photo-contract', capabilities:['paper.wording','paper.signature'],
    text:'影像留存三两报酬条款与签名，原契仍由勇者持有。'},
];
for (const subject of subjects) {
  const parent = evidence[subject.parent];
  evidence[subject.photo] = {kind:parent.kind, source:parent.source, sourceLabel:parent.sourceLabel,
    label:subject.label+'影像', role:'photo', derivedFrom:subject.parent, capabilities:subject.capabilities,
    text:subject.text, limitationText:'仅供复查纸面内容。原件的持有和处置仍归原持有人。'};
}
export const inventory = {items:[camera], initial:[], discardable:[], endpoints:[],
  tools:[{instanceId:camera.instanceId,protocol:'photograph',removeWhenEmpty:false}],
  targets:subjects.map(({id,at,label}) => ({id,at,label,protocol:'photograph'}))};

export const interactions = [
  {id:'equip-camera', at:'market', hotspot:'kit', target:camera.instanceId, type:'pickup', since:3,
    instanceId:camera.instanceId, cost:0, label:'出勤装备 · 领取即时相机',
    detail:'开始调查前可领用，占用箱中一格，随本次出勤支给相纸。也可直接从任一出口空手出发。'},
  ...subjects.map(s => ({id:s.shot, at:s.at, hotspot:s.hotspot, target:s.id, type:'use', since:3,
    cost:stageTwoItems.photoCost, instanceId:camera.instanceId, label:'拍下'+s.label, requires:[s.parent],
    grant:s.photo, detail:s.id === 'held-contract' ? '请勇者亲手展开原契，对准他手里的契文拍摄，耗相纸一张。'
      : '在柜前将原页的收讫栏和票号同框拍下，耗相纸一张。'})),
  {id:'show-ledger-photo', at:'lodging', target:'hero', since:3, label:'出示账页影像，请勇者核对',
    visibleIf:'photo-ledger', requires:['photo-ledger','contract-terms'], grant:'receipt-verified'},
  {id:'ask-weigher', at:'market', target:'scale', label:'问公秤员能见证什么', grant:'witness-scope'},
  {id:'invite-parties', at:'market', target:'scale', label:'邀双方到公秤', detail:'请勇者带原契、魔女带现银到场，当面听取报价。'},
  {id:'settle-one', at:'market', target:'scale', label:'当面交割 · 另付一两', tier:'other', amount:1},
  {id:'settle-two', at:'market', target:'scale', label:'当面交割 · 另付二两', tier:'optimal', amount:2},
  {id:'ask-witch', at:'witch', target:'witch', label:'追问结款依据', grant:'witch-claim', since:2},
  {id:'trace-ticket', at:'broker', target:'clerk', label:'拿辛七票号追问柜员',
    visibleIf:'ledger-read', grant:'clerk-lead', since:2,
    detail:'报出账页上抄下的辛七号，请柜员回想谁拿这同一笔兑票问过价。'},
  {id:'ask-clerk', at:'broker', target:'clerk', label:'打听来问价的外来者', grant:'clerk-lead'},
  {id:'read-ledger', at:'broker', target:'ledger', label:'查阅账页与票号', grant:'ledger-read'},
  {id:'check-seal', at:'broker', target:'register', label:'依票号核对承兑印鉴', requires:['ledger-read'], grant:'seal-checked'},
  {id:'verify-receipt', at:'broker', target:'accompanying-hero', label:'请勇者在原页辨认收讫手印与票号',
    requires:['contract-terms','ledger-read'], grant:'receipt-verified'},
  {id:'show-contract', at:'lodging', target:'contract', label:'请本人展开原契', grant:'contract-terms', repeat:true},
  {id:'compare-archive', at:'lodging', target:'hero', label:'当面比对档案照与耳廓', grant:'archive-match'},
  {id:'read-wrist', at:'lodging', target:'hero', label:'请本人出示腕签', grant:'wrist-tag'},
  {id:'check-clinic', at:'clinic', target:'medic', label:'问当日目击者并核对双联诊签', requires:['wrist-tag'], grant:'clinic-match'},
  {id:'confirm-identity', at:'lodging', target:'hero', type:'identify', label:'持两处核验记录向本人确认', requires:identityProofs},
  {id:'agree-price', at:'lodging', target:'contract', label:'向勇者说明旧账，商量赎价', requires:oldAccount, grant:'price-agreed'},
];

function point(id, label, kind, u, v) {
  return {id, label, kind, u, v, mode:'visible'};
}
export const hotspots = {
  market:[point('kit','出勤装备箱','crate',.16,.79),point('road','中介所方向','door',.22,.56), point('witch-road','魔女住处方向','door',.78,.56),
    point('clinic-road','医棚方向','door',.37,.49), point('scale','公秤与值秤员','scale',.53,.76)],
  broker:[point('road','中介所门口','door',.12,.54), point('clerk','柜员','clerk',.40,.62),
    point('ledger','柜上付款账页','ledger',.62,.77), point('register','本地印鉴簿','book',.83,.64),
    point('accompanying-hero','同来的勇者','worker',.28,.78)],
  witch:[point('road','临街小门','door',.20,.56), point('witch','魔女','clerk',.66,.72)],
  lodging:[point('road','巷口','door',.18,.55), point('hero','外来者','worker',.54,.72),
    point('contract','勇者手中的原契','folder',.79,.73)],
  clinic:[point('road','医棚出口','door',.18,.56), point('medic','当班施救人与簿册','clerk',.63,.71)],
};
