import expedition from './v03-expedition.json' with {type:'json'};

const node = (id, fields) => ({...expedition.nodes.find(n => n.id === id),...fields});
const station = node('Z01',{description:'外城驿站的车夫刚从兵营回来。几辆空车上还挂着等装货的木牌。'});
const barracks = node('Z01B',{requires:['war-rumor'],
  description:'兵营门外贴着王室的分赏令。值勤书记官一边登记车队一边应付看榜的人。'});
const post = node('Z04',{requires:['royal-pledge'],
  description:'旧关卡的医官与登记员各在一处当值，两人都亲历了外来者抵达的那一天。'});
const warehouse = node('Z05',{requires:['royal-pledge'],
  description:'粮仓暂被王室征作议事处。来谈价的外来者等在门内，手里摩挲着一件边角磕缺的小物。'});
const archive = {id:'Z06',label:'王室军需档房',shortLabel:'档房',x:.57,y:.76,requires:['royal-pledge'],
  description:'军需官守着归档原页和发文簿。持同一分赏名册编号，可查名下对应的调令。'};
const settlement = node('Z07',{description:'现场送还已经执行，案卷移交管理局。'});

const edge = (from,to,id,label,extra = {}) => ({from,to,id,label,cost:1,...extra});
const identityRule = {
  ...expedition.identityRule,
  suspectId:'campaign-guest',
};
const guest = identityRule.suspectId;
const witnessDetails = {
  medic:{label:'医官亲历的到场和包扎',text:'医官亲见外来者落在阵上，左腕擦破。他亲手沿腕骨旁旧痣缠了绷带。'},
  registrar:{text:'登记员亲眼见过随人到场的薄金属片，认得斜缺口的角和断面。'},
};
const evidence = [
  {id:'war-rumor',kind:'claim',source:'station-carrier',sourceLabel:'外城驿站车夫',label:'外城的战争传言',
    text:'车夫说，王室称要守边，可赏令写的是先拿邻国城池，再分缴获。粮仓有位外来人正跟军需官谈份额。'},
  {id:'royal-pledge',kind:'fact',source:'posted-edict',sourceLabel:'兵营门口王室分赏令',label:'王室许诺按缴获分赏',
    text:'盖印告示以邻国城池缴获为赏源，列“外来勇者”为分赏人。军需档房可按名册编号查对应公文。'},
  ...expedition.evidence.filter(e => Object.hasOwn(witnessDetails,e.id) || identityRule.proof.includes(e.id))
    .map(e => ({...e,...witnessDetails[e.id]})),
  {id:'sealed-order',kind:'fact',source:'field-order',sourceLabel:'军需档房调令原页',label:'战后调令原页',
    text:'同一名册号下另附一页调令。城池一旦攻下，注销外来勇者的分赏名目；由首席法师接管，不准自行离开。原页有印，仍须查是否已经签发。'},
  {id:'issued-order',kind:'fact',source:'dispatch-register',sourceLabel:'军需档房发文簿',label:'战后调令已发出',
    text:'军需官按发文号核对原页、王室用印与签收栏。注销分赏及接管的副令已经发给粮仓值守，与公开分赏令使用同一名册号。'},
  {id:'compensation-demand',kind:'claim',source:'guest-negotiation',sourceLabel:'粮仓当面对谈',label:'勇者提出补偿',
    text:'勇者说已经替王室试练多日。要他现在撒手，就得先说清这几天的工夫怎么算。'},
  {id:'terms-consent',kind:'fact',source:'guest-negotiation',sourceLabel:'粮仓当面复述',label:'本人接受记明退出理由',
    text:'本人听过调查员复述调查笔录，认可记明出征条件与退出理由，并同意现场送还。'},
  {id:'order-consent',kind:'fact',source:'guest-negotiation',sourceLabel:'粮仓当面复述',label:'本人撤回出征答应',
    text:'本人核对公开分赏令和已发调令的相同名册号，要求把两份材料并入案卷，自愿退出并同意现场送还。'},
];

const oldAction = id => expedition.actions.find(a => a.id === id);
const act = (id,at,target,label,rest = {}) => ({id,at,target,label,cost:1,...rest});
const atGuest = (id,label,rest) => act(id,warehouse.id,guest,label,{entry:'hotspot',...rest});
const actions = [
  act('hear-war-rumor',station.id,'carrier','问车夫为何集结货车',{grant:'war-rumor'}),
  act('read-royal-pledge',barracks.id,'scribe','请书记官指出王室许诺',{grant:'royal-pledge'}),
  oldAction('ask-medic'),
  oldAction('ask-registrar'),
  {...oldAction('match-wrist'), target:guest,
    publicHints:{evidenceRequired:{text:'去旧关卡请亲手包扎过的医官描述左腕特征。',requirement:'还缺亲历者对左腕包扎特征的描述。'}}},
  {...oldAction('match-notch'), target:guest,
    publicHints:{evidenceRequired:{text:'去旧关卡请亲眼见过异界物的登记员描述缺口。',requirement:'还缺亲眼见过异界物的人对缺口的描述。'}}},
  atGuest('confirm-identity','当面提交两份独立核验',{identify:true,
    publicHints:{identityProofRequired:'请先当面对照医官描述的左腕和登记员记下的实物缺口。'},
    publicHintVariants:[
      {code:'identityProofRequired',when:{requires:['wrist-match'],excludes:['notch-match']},text:'还需当面对照登记员记下的实物缺口。'},
      {code:'identityProofRequired',when:{requires:['notch-match'],excludes:['wrist-match']},text:'还需当面对照医官描述的左腕。'},
    ]}),
  act('read-field-order',archive.id,'quartermaster','按名册号查军需调令',{grant:'sealed-order'}),
  act('verify-order-dispatch',archive.id,'quartermaster','核对调令用印与发文签收',
    {visibleIf:['sealed-order'],grant:'issued-order'}),
  atGuest('hear-compensation','问他怎样才肯放下这笔分成',{
    afterIdentity:true,negotiation:'open',grant:'compensation-demand',
    detail:'听本人说清已经投入的工夫和要求的补偿。'}),
  atGuest('argue-terms','请他比较继续等赏和现在退出',{
    afterIdentity:true,negotiation:'agree',grant:'terms-consent',
    detail:'把要等的条件逐项摆开，问他眼下哪一项能由自己决定。'}),
  atGuest('present-dismissal','并列出示分赏令与已签发调令',{
    afterIdentity:true,negotiation:'agree',visibleIf:['issued-order'],
    requires:['royal-pledge','sealed-order','issued-order'],grant:'order-consent',
    detail:'请本人核对同一名册号下的两份公文，决定是否继续为王室出征。'}),
  atGuest('return-guest','经本人确认，现场送还',{
    afterIdentity:true,negotiation:'return',cost:0,detail:'本人已同意。确认后执行送还并归档。'}),
];

const point = (id,label,kind,u,v,...actions) => ({id,label,kind,u,v,mode:'visible',actions});
const person = (id,label,kind,u,v,...actions) => ({...point(id,label,kind,u,v,...actions),dialogue:true,portraitKind:kind});
const carrier = person('carrier','车夫','worker',.61,.72,'hear-war-rumor');
const scribe = person('scribe','值勤书记官','guard',.61,.72,'read-royal-pledge');
const medic = person('Z04A','医官','worker',.50,.69,'ask-medic');
const registrar = person('Z04B','登记员','clerk',.76,.68,'ask-registrar');
const quartermaster = person('quartermaster','军需官','clerk',.63,.71,'read-field-order','verify-order-dispatch');
const holder = {...person(guest,'外来者','worker',.69,.73,'match-wrist','match-notch','confirm-identity',
  'hear-compensation','argue-terms','present-dismissal','return-guest'),confirmedLabel:'勇者'};
const roads = (...actions) => point('roads','外城道路','door',.22,.48,...actions);
const hotspots = {
  Z01:[roads('station-barracks'),carrier],
  Z01B:[roads('barracks-station','barracks-post','barracks-archive'),scribe],
  Z04:[roads('post-barracks','post-warehouse'),medic,registrar],
  Z05:[roads('warehouse-post','warehouse-archive'),holder],
  Z06:[roads('archive-barracks','archive-warehouse'),quartermaster],
  Z07:[],
};

const confirmedDescription = '身份已核实。勇者在粮仓门内等你和他谈出征的价码。';
const agreed = '调查笔录已经向本人读回。勇者等在粮仓门内，等你亲自执行送还。';
const spoken = (speaker,...lines) => lines.map(line => [speaker,line]);
const thought = 'investigator';
const investigationBeats = {
  'hear-war-rumor':spoken('carrier','嘴上说守边，空车却等着装邻国城里的缴获。',
    '你去兵营门口看赏令吧。粮仓还有个外来人，嫌王室给的份儿不够。'),
  'read-royal-pledge':spoken('scribe','榜上写着，攻下城池之后，外来勇者按缴获分赏。',
    '要问这张令怎么入的册，拿名册号去军需档房。勇者正占着粮仓议价。'),
  'ask-medic':spoken('Z04A','我就在场。他落地时左腕擦破了，手背靠腕骨有颗旧痣。我沿着痣边缠的绷带。'),
  'ask-registrar':spoken('Z04B','我登的是他从阵上带来的东西。一片薄金属，角上掉了一小块，缺口是斜的。'),
  'match-wrist':[[guest,'你要看左手？绷带是那位医官扎的。'],[thought,'腕骨旁的旧痣和包扎的位置都对得上。']],
  'match-notch':[[guest,'是我来时攥在手里的。我一直带着。'],[thought,'缺口在同一个角上，断面也是斜的。']],
  'confirm-identity':[[thought,'医官认的是伤和包扎，登记员认的是随身实物。两处都在本人身上核过了。'],
    [guest,'是我。王室把我叫来，说打下城就分我一份。']],
  'read-field-order':spoken('quartermaster','这个号只有一页附令。城一拿下，外来人从分赏册划掉，交首席法师接手。',
    '纸上有印。要知道是否真发下去了，还得对发文簿。'),
  'verify-order-dispatch':spoken('quartermaster','用印、发文号、粮仓值守的签收都能对上。不是一页还留在桌上的草稿。'),
  'hear-compensation':spoken(guest,'王室开个价，我就替他们试练了好几天。现在你让我走，那几天白干了？',
    '要我退出，你先说这笔账怎么补。'),
  'argue-terms':[
    [thought,'这几天回不来。要拿那份赏，你得再等王室开战、再等打赢、最后还要等他们发赏。','speech'],
    [guest,'我再等下去，就得先搭上还没花掉的那些天。'],
    [thought,'我能当面记下你是为分赏才答应出征，也能记下你今天自己撤回答应。你听过笔录再决定。','speech'],
    [guest,'把这两句记准。我听了，没错。这就是我要的交代。我同意回去。'],
  ],
  'present-dismissal':[
    [thought,'看看这两页的名册号。公开说你有份，已签发的调令却写着，攻下城就从分赏册除名。','speech'],
    [guest,'一个号。连谁来接管我都填好了……打赢那天，我就没资格领赏。'],
    [thought,'两份都并入笔录。你为这个条件才答应来，如今怎么选，由你说。','speech'],
    [guest,'一起记下。我撤回出征的答应。我同意回去。'],
  ],
  'return-guest':[[guest,'笔录我听过了。我现在就回去。'],[thought,'本人当面确认。送还已经执行。']],
};

const playbackPoint = ({actions:_actions,confirmedLabel,...p},confirmed) =>
  ({...p,label:confirmed && confirmedLabel ? confirmedLabel : p.label});
const investigationBackdrops = Object.fromEntries(actions.map(a => [a.id,(before) => ({
  description:a.negotiation === 'return' ? agreed :
    (a.at === warehouse.id && before.confrontation.opened ? '勇者仍在粮仓门内等答复。' :
      a.at === warehouse.id && before.confirmed ? confirmedDescription :
      [station,barracks,post,warehouse,archive].find(n => n.id === a.at).description),
  hotspots:hotspots[a.at].map(p => playbackPoint(p,before.confirmed)),
})]));
const speakers = {[thought]:'调查员',carrier:carrier.label,scribe:scribe.label,
  [medic.id]:medic.label,[registrar.id]:registrar.label,quartermaster:quartermaster.label};

const identityCards = new Set(['medic','registrar',...identityRule.proof]);
const investigationCards = Object.fromEntries(evidence.map(e => [e.id,{
  lane:identityCards.has(e.id) ? 'identity' : 'terms',title:e.label,summary:e.text,keywords:[e.label],
}]));
const end = cardId => ({cardId,keyword:investigationCards[cardId].keywords[0]});
const link = (id,from,to,label,...requires) => ({id,from:end(from),to:end(to),label,requires});
const lead = (lane,id,priority,question,text,showWhen,hideWhen,anchor) => ({
  lane,id,priority,question,text,showWhen,hideWhen,...(anchor ? {anchor:end(anchor)} : {}),
});
const identityLead = (...args) => lead('identity',...args);
const termsLead = (...args) => lead('terms',...args);
const consentFacts = ['terms-consent','order-consent'];
const investigation = {
  investigationThoughtSpeaker:thought,investigationBeats,investigationBackdrops,investigationBeatVariants:{},
  investigationSpeakerLabel:(id,before) => id === guest ? playbackPoint(holder,before.confirmed).label : speakers[id],
  investigationFeedback:() => [],
  investigationCards,
  investigationLanes:[{id:'identity',label:'谁被召唤'},{id:'terms',label:'战争许诺与交涉'}],
  investigationLinks:[
    link('medical-match','medic','wrist-match','在本人身上核过包扎特征'),
    link('registered-match','registrar','notch-match','与本人出示的实物相符'),
    link('independent-matches','wrist-match','notch-match','两处独立现场核验'),
    link('reported-pledge','war-rumor','royal-pledge','传言中的分赏见于公开告示'),
    link('order-issued','sealed-order','issued-order','发文簿与原页相合'),
    link('royal-contradiction','royal-pledge','issued-order','同一名册号，公开分赏与已发调令相反','sealed-order'),
  ],
  investigationLeads:[
    identityLead('hear-rumor',10,'外城为何集结货车？','在驿站问刚从兵营回来的车夫。',[],['war-rumor']),
    identityLead('follow-rumor',20,'谁在谈出征？','去兵营门口找值勤书记官，确认粮仓的去向。',['war-rumor'],['royal-pledge'],'war-rumor'),
    identityLead('find-witnesses',30,'谁亲历外来者到场？','去旧关卡分别问医官和登记员。',['royal-pledge'],['#confirmed'],'royal-pledge'),
    identityLead('match-in-person',40,'证词指的是同一个人吗？','到粮仓请本人出示左腕和随身实物。',['medic','registrar'],['#confirmed'],'medic'),
    identityLead('confirm-guest',50,'两处现场核验能否确认身份？','在粮仓本人热点提交两份核验记录。',identityRule.proof,['#confirmed'],'wrist-match'),
    termsLead('hear-demand',10,'勇者为什么还在谈价？','认人后，在粮仓问他需要什么补偿。',['#confirmed'],['compensation-demand']),
    termsLead('choose-investigation',20,'这份赏值得继续等吗？','可当面谈去留，也可按名册号去军需档房查调令。',['compensation-demand'],consentFacts,'compensation-demand'),
    termsLead('check-order',30,'调令是否已经发出？','请军需官核对发文簿上的用印和签收。',['sealed-order'],['issued-order',...consentFacts],'sealed-order'),
    termsLead('resume-with-order',40,'两份公文对得上谁？','回粮仓把告示和已签发调令并排给本人看。',['compensation-demand','issued-order'],consentFacts,'issued-order'),
    ...consentFacts.map(id => termsLead('return-'+id,50,'本人已经同意，送还办了吗？',
      '在粮仓找到勇者，亲自送他回去。',[id],[],id)),
  ],
};

const fieldNegotiation = {
  returnRule:{targetId:guest,position:warehouse.id,actionId:'return-guest'},
  dispute:{id:'war-spoils',label:'出征分赏与退出补偿'},
  opening:{id:'hear-compensation',label:'勇者要求补偿',detail:'他想要一份说得明白的交代，再决定是否放弃分赏。'},
  agreements:{
    'argue-terms':{
      tier:'other',offer:{label:'盘明去留 · 自愿退出',detail:'管理局笔录记明他原为分赏才答应出征、如今自愿退出。'},
      receipt:{summary:'本人已听读并认可退出笔录，表示愿意回去。',steps:['当面比较继续等赏与现在退出','向本人读回退出笔录','本人同意送还']},
      outcome:{speaker:'勇者',quote:'笔录我听过了。我现在就回去。',
        result:'调查员与勇者逐项算过等待的代价。勇者认可按本人所述记明出征条件和退出理由，自愿接受现场送还。'},
    },
    'present-dismissal':{
      tier:'optimal',offer:{label:'核明撤赏 · 自愿退出',detail:'分赏令与已签发调令一同入卷，本人撤回出征答应。'},
      receipt:{summary:'本人核对两份公文后撤回出征答应，表示愿意回去。',steps:['出示同一名册号的公开分赏令和已签发调令','按本人要求将两份公文并入案卷','本人同意送还']},
      outcome:{speaker:'勇者',quote:'笔录我听过了。我现在就回去。',
        result:'分赏令与已签发调令同号。勇者确认王室准备在攻下城池后撤赏并限制其离开，要求两份公文入卷，自愿接受现场送还。'},
    },
  },
  copy:{
    offered:{statusPill:'仍在协商 · 待本人同意',guidanceLine:'可当面谈去留，也可先调查，再回粮仓接着谈。'},
    away:{statusPill:'协商暂离 · 争点已保留',guidanceLine:'查完材料后回粮仓，继续与本人协商。'},
    agreed:{statusTag:'可送还',statusPill:'本人已同意 · 待现场送还',headline:'勇者同意离开',
      guidanceLine:'在粮仓找到勇者，亲自送他回去。'},
    returned:{statusTag:'已送还',statusPill:'已执行并归档',headline:'本人已送还'},
    returnReasons:{
      returnAlreadyUsed:'本次送还已经执行。',
      returnNotAuthorized:'须先在粮仓向本人取得同意。',
      returnTargetUnavailable:'须在粮仓向已同意的本人执行送还。',
    },
    returnedStep:'本人在场确认，调查员执行送还',
  },
};

export default {
  id:'expedition',profile:'self-interested',title:'征战 · 利己',publicTitle:'征战',regionId:'outer-city',
  version:'v04-expedition-s1',configId:'expedition-self-interested-s1',contractVersion:'0.4',
  start:station.id,settlement:settlement.id,timeLimit:28,parTime:14,
  scoringPolicy:expedition.scoringPolicy,identityRule,fieldNegotiation,investigation,
  confrontation:{at:warehouse.id,description:confirmedDescription,
    descriptionVariants:[{requires:['terms-consent'],description:agreed},{requires:['order-consent'],description:agreed},
      {requires:['compensation-demand'],description:'勇者仍在粮仓门内等答复。'}]},
  nodes:[station,barracks,post,warehouse,archive,settlement],
  edges:[
    edge('Z01','Z01B','station-barracks','循传言去兵营'),
    edge('Z01B','Z01','barracks-station','折返驿站'),
    edge('Z01B','Z04','barracks-post','去旧关卡',{entrance:'barracks'}),
    edge('Z04','Z01B','post-barracks','回兵营门口'),
    edge('Z04','Z05','post-warehouse','去外城粮仓'),
    edge('Z05','Z04','warehouse-post','返回旧关卡'),
    edge('Z01B','Z06','barracks-archive','去军需档房',{entrance:'archive'}),
    edge('Z06','Z01B','archive-barracks','回兵营门口'),
    edge('Z05','Z06','warehouse-archive','从后院去军需档房'),
    edge('Z06','Z05','archive-warehouse','从后院回粮仓'),
  ],
  actions,evidence,hotspots,
};
