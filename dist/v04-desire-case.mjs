import stageTwoItems from './v03-stage2.json' with {type:'json'};

// Both entrances and all equipment share the published scoring configuration.
export const caseId = 'desire';
export const profile = 'self-interested';
export const configId = 'desire-s2';
export const investigationDataVersion = 2;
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
  'clinic-record': {kind:'fact', source:'clinic-rescue', sourceLabel:'当班人亲历及施救簿联', label:'值班人出示的施救簿联',
    text:'当班人亲见伤者从阵里跌出，给他包扎了左臂。簿联记着初六、乙九、左臂灼伤。'},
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
  {id:'inspect-clinic-record', at:'clinic', target:'medic', dataVersion:investigationDataVersion,
    hiddenIf:'wrist-tag', label:'请当班人出示施救簿联', grant:'clinic-record'},
  {id:'check-clinic', at:'clinic', target:'medic', label:'问当日目击者并核对双联诊签', visibleIf:'wrist-tag', requires:['wrist-tag'], grant:'clinic-match'},
  {id:'confirm-identity', at:'lodging', target:'hero', type:'identify', label:'持两处核验记录向本人确认', requires:identityProofs},
  {id:'agree-price', at:'lodging', target:'contract', label:'向勇者说明旧账，商量赎价', requires:oldAccount, grant:'price-agreed'},
];

function point(id, label, kind, u, v) {
  return {id, label, kind, u, v, mode:'visible'};
}
const marketExits = [point('road','中介所方向','door',.22,.56), point('witch-road','魔女住处方向','door',.78,.56),
  point('clinic-road','医棚方向','door',.37,.49)];
const scale = point('scale','公秤与值秤员','scale',.53,.76);
export const hotspots = {
  market:[point('kit','出勤装备箱','crate',.16,.79), ...marketExits, scale],
  broker:[point('road','中介所门口','door',.12,.54), point('clerk','柜员','clerk',.40,.62),
    point('ledger','柜上付款账页','ledger',.62,.77), point('register','本地印鉴簿','book',.83,.64),
    point('accompanying-hero','同来的勇者','worker',.28,.78)],
  witch:[point('road','临街小门','door',.20,.56), point('witch','魔女','clerk',.66,.72)],
  lodging:[point('road','巷口','door',.18,.55), point('hero','外来者','worker',.54,.72),
    point('contract','勇者手中的原契','folder',.79,.73)],
  clinic:[point('road','医棚出口','door',.18,.56), point('medic','当班施救人与簿册','clerk',.63,.71)],
};

// Investigation presentation v1. Action ids refer to the existing command rules above.
const speakerLabels = {investigator:'调查员', witch:'魔女', clerk:'柜员', hero:'外来者', medic:'值班人', weigher:'公秤员'};
export const investigationThoughtSpeaker = 'investigator';
export function investigationSpeakerLabel(speakerId, before) {
  return speakerId === 'hero' && before.confirmed ? '勇者' : speakerLabels[speakerId];
}
const weigher = {...point('weigher',speakerLabels.weigher,'clerk',.65,.75), dialogue:true, portraitKind:'clerk'};
const partiesAtScale = {description:'公秤员守在秤旁，勇者持着原契，魔女带着银袋。', hotspots:[...marketExits,scale,weigher]};
export const investigationBackdrops = {
  'ask-weigher': {description:'公秤员守在集市的公秤旁。', hotspots:[scale,weigher]},
  'invite-parties': partiesAtScale,
  'settle-one': partiesAtScale,
  'settle-two': partiesAtScale,
};

export const investigationBeats = {
  'ask-witch': [
    ['witch','账上三两都结清了。'],
    ['witch','你去中介所翻那天的付款账页。'],
    ['witch','他肯还我那页签名，价钱还能谈。'],
  ],
  'ask-clerk': [
    ['clerk','那人捏着一张票，问今天能换多少现银。'],
    ['clerk','他说住在后巷。'],
  ],
  'read-ledger': [
    ['investigator','总栏写着三两。'],
    ['investigator','现银栏写一两，旁边有枚手印。'],
    ['investigator','另有二两列在兑票栏，票号辛七。'],
  ],
  'trace-ticket': [
    ['clerk','辛七？拿这张票的人问过现银价。'],
    ['clerk','你去后巷找他。'],
  ],
  'check-seal': [
    ['investigator','辛七这枚印，在本地承兑簿里找不到。'],
    ['investigator','这张二两票在这里兑不到现银。'],
  ],
  'show-contract': [
    ['hero','我展开给你看，契得跟着我。'],
    ['investigator','签名上面写着报酬三两。'],
  ],
  'shoot-ledger': [
    ['investigator','手印和辛七票号在同一张相片上。'],
  ],
  'shoot-contract': [
    ['investigator','他手指旁边，三两的约款和签名都看得清。'],
  ],
  'show-ledger-photo': [
    ['hero','相片里这个收讫手印是我的。'],
    ['hero','我拿到一两银子。'],
    ['hero','辛七那一栏给的是票。'],
  ],
  'ask-weigher': [
    ['weigher','我领的是集市的定俸。'],
    ['weigher','谁收了秤前的银子，我能作证。'],
    ['weigher','以前给过多少，你得问当时的人。'],
  ],
  'compare-archive': [
    ['investigator','面貌对得上。'],
    ['investigator','左耳上缘那道旧缺口，档案照里也有。'],
  ],
  'read-wrist': [
    ['hero','包扎时给我系的，还在这儿。'],
    ['investigator','初六、乙九，左臂灼伤。'],
  ],
  'inspect-clinic-record': [
    ['medic','我见他从阵里跌出来，左臂是我包的。'],
    ['investigator','簿联上是初六、乙九。得看看伤者腕上的另一联。'],
  ],
  'check-clinic': [
    ['medic','我亲眼看见他从亮起来的阵里跌出来。'],
    ['medic','他左臂是我包的，簿联在这儿。'],
    ['investigator','初六、乙九，伤处也和腕签对上了。'],
  ],
  'confirm-identity': [
    ['investigator','档案照和眼前这个人对上了。'],
    ['investigator','医棚也查清了他到场的经过。'],
    ['hero','嗯，你要找的人是我。'],
  ],
  'verify-receipt': [
    ['hero','原页上这个收讫手印是我按的。'],
    ['hero','进袋的是一两银子。'],
    ['hero','辛七，那一笔给我的是票。'],
  ],
  'agree-price': [
    ['investigator','契上约了三两。'],
    ['investigator','实收的一两之外，余票在这里兑不了。'],
    ['hero','让她带二两到集市公秤来。'],
    ['hero','称完我自己收。'],
  ],
  'invite-parties': [
    ['hero','契我带来了，还在我手上。'],
    ['witch','我带了现银来赎签名。'],
  ],
  'settle-one': [
    ['hero','原契在这里，你读吧。'],
    ['weigher','报酬三两，契上是这么写的。'],
    ['witch','再付一两现银赎契，余款就此了结。'],
    ['hero','这一两现在给，我现在走。'],
    ['weigher','秤平了，现银一两。'],
    ['hero','这一两我收好了，余款就此了结。'],
    ['hero','契给你。'],
    ['hero','走吧，我跟你回去。'],
  ],
  'settle-two': [
    ['hero','我把契展开了。'],
    ['weigher','契上写的报酬是三两。'],
    ['witch','照谈好的价，这二两赎我的签名。'],
    ['weigher','现银二两，称足了。'],
    ['hero','银子进袋了。'],
    ['hero','原契还你。'],
    ['hero','这回账清了。你说的回家，怎么走？'],
  ],
};

// A review uses the balances of this exposure, even after another sheet is used.
export function investigationFeedback(before, after, actionId) {
  if (!subjects.some(subject => subject.shot === actionId)) return [];
  const paper = state => state.items.find(item => item.instanceId === camera.instanceId).usesLeft;
  const left = paper(after);
  return [`耗时 ${after.elapsed - before.elapsed} · 用纸 ${paper(before) - left} 张 · 余 ${left} 张`];
}

// Match against the states of this confirmation, including during historical review.
export const investigationBeatVariants = {
  'read-wrist': {when:before => before.evidence.includes('clinic-record'), beats:[
    ['hero','另一联在我腕上。'],
    ['investigator','初六、乙九、左臂灼伤，和当班人给我看的簿联对上了。'],
  ]},
  'lodging-broker': {when:(_before,after) => after.escort, beats:[
    ['hero','带我去柜前看看原页。'],
  ]},
  'broker-lodging': {when:before => before.escort, beats:[
    ['hero','我跟你回后巷。'],
  ]},
};

export const investigationLanes = [{id:'identity', label:'身份核实'}, {id:'account', label:'旧账与交割'}];

function card(lane, title, summary, ...keywords) {
  return {lane, title, summary, keywords};
}

export const investigationCards = {
  'witch-claim': card('account','魔女的说法','她说账上三两已经结清，让我查付款账页。','付款账页','结清'),
  'clerk-lead': card('identity','询价人的去向','柜员说持票人住在后巷。','后巷','询价'),
  'ledger-read': card('account','柜上的付款账页','总栏三两。现银栏一两旁有手印，兑票栏二两，票号辛七。','付款账页','手印','辛七'),
  'seal-checked': card('account','辛七的本地承兑记录','本地簿中没有对应印鉴，这张二两票在此兑不到现银。','辛七','本地承兑'),
  'contract-terms': card('account','手中的签名原契','本人展开原契，签名上方约定报酬三两。','原契','约款'),
  'archive-match': card('identity','当面辨貌','面貌和左耳旧缺口与失踪档案照相符。','辨貌','身份'),
  'wrist-tag': card('identity','腕上的诊签','本人腕签记着初六、乙九、左臂灼伤。','乙九','腕签'),
  'clinic-record': card('identity','医棚的簿联','当班人亲历施救，簿联记着初六、乙九、左臂灼伤。','乙九','簿联'),
  'clinic-match': card('identity','医棚核合记录','当值者亲见到场并施救，两联的日期、编号与伤处相符。','乙九','身份'),
  'receipt-verified': card('account','本人核过收讫栏','本人认出手印和辛七票号，确认原先到手一两现银。','手印','实收'),
  'price-agreed': card('account','本人同意的赎价','他要求在公秤称足二两，亲自收银。','赎价','公秤'),
  'witness-scope': card('account','公秤员的见证范围','值秤员只见证秤前的契文、银重和当场收付。','当场','公秤'),
  'photo-ledger': card('account','付款账页影像','镜头留住手印与票号，原页留柜。','手印','辛七'),
  'photo-contract': card('account','手持原契影像','拍到条款和签名，原件仍由本人持有。','原契','约款'),
  'scale-exchange': card('account','公秤交割记录','当场称足，持契人亲收银子后交契并自愿送返。','当场','公秤'),
};

function endpoint(ref) {
  const [cardId, keyword] = ref.split('/');
  return {cardId, keyword};
}

function link(id, from, to, label, ...requires) {
  return {id, from:endpoint(from), to:endpoint(to), label, requires};
}

export const investigationLinks = [
  link('claim-page','witch-claim/付款账页','ledger-read/付款账页','她指的是这一页'),
  link('inquiry','ledger-read/辛七','clerk-lead/询价','循票号问到去向','@trace-ticket'),
  link('redemption','ledger-read/辛七','seal-checked/辛七','同号查本地承兑'),
  link('terms-page','contract-terms/约款','ledger-read/付款账页','同笔约款与列账'),
  link('receipt','ledger-read/手印','receipt-verified/手印','本人指认收讫栏'),
  link('balance','contract-terms/约款','receipt-verified/实收','旧账短付二两','seal-checked'),
  link('disputed','witch-claim/结清','receipt-verified/实收','“已结清”与核实的旧账冲突','contract-terms','seal-checked'),
  link('two-proofs','archive-match/身份','clinic-match/身份','两处独立核验'),
  link('wrist-match','wrist-tag/乙九','clinic-match/乙九','腕签与施救记录合核'),
  link('clinic-first','clinic-record/乙九','clinic-match/乙九','回本人处核合簿联'),
  link('ledger-copy','ledger-read/手印','photo-ledger/手印','同一账页留影'),
  link('contract-copy','contract-terms/原契','photo-contract/原契','同一原契留影'),
  link('price-basis','receipt-verified/实收','price-agreed/赎价','按已核旧账议价','contract-terms','seal-checked'),
  link('witness','witness-scope/当场','scale-exchange/当场','本次在场见证'),
];

function lead(id, anchor, priority, showWhen, hideWhen, text) {
  const end = endpoint(anchor);
  return {id, lane:investigationCards[end.cardId].lane, anchor:end, priority, showWhen, hideWhen, text};
}

export const investigationLeads = [
  lead('visit-counter','witch-claim/付款账页',10,['witch-claim'],['ledger-read'],'去中介所翻她说的那天的账页。'),
  lead('ask-number','ledger-read/辛七',40,['ledger-read'],['clerk-lead'],'把辛七报给柜员，问问谁来询过价。'),
  lead('inspect-seal','ledger-read/辛七',30,['ledger-read'],['seal-checked'],'依辛七票号查本地承兑印鉴簿。'),
  lead('open-page','contract-terms/约款',25,['contract-terms'],['ledger-read'],'到中介所查看付款账页。'),
  lead('inspect-terms','seal-checked/本地承兑',20,['clerk-lead'],['contract-terms'],'去后巷请本人展开原契，看看约定。'),
  lead('check-payment','ledger-read/手印',50,['contract-terms','ledger-read'],['receipt-verified','photo-ledger'],'请本人同去柜前，认一认收讫手印与同笔票号。'),
  lead('show-copy','photo-ledger/手印',55,['contract-terms'],['receipt-verified'],'把账页相片带到落脚处，请本人核对。'),
  lead('negotiate','contract-terms/约款',60,['receipt-verified','seal-checked'],['price-agreed'],'把核清的旧账摊开，请本人定赎价。'),
  lead('meet-holder','clerk-lead/后巷',10,['clerk-lead'],['archive-match'],'对照失踪档案，核一核后巷询价人的面貌。'),
  lead('find-rescue','archive-match/辨貌',20,['archive-match'],['wrist-tag','clinic-record','clinic-match'],'再问问他到集市那天是谁照料的。'),
  lead('find-register','wrist-tag/乙九',40,['wrist-tag'],['clinic-match'],'去医棚找当值人，核对当日的另一联。'),
  lead('find-wrist','clinic-record/乙九',40,['clinic-record'],['clinic-match'],'回到落脚处，请本人出示腕上的另一联。'),
  lead('compare-face','clinic-match/身份',45,['clinic-match'],['archive-match'],'到本人面前比对失踪档案照。'),
  lead('submit-identity','archive-match/身份',50,['clinic-match'],['#confirmed'],'在落脚处选中本人，提交两处核验。'),
];
