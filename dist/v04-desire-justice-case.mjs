const market = {id:'DJ01',label:'市集代书摊',shortLabel:'代书摊',x:.48,y:.48,
  description:'代书摊前摊着两张申诉。替人写字的陌生人逐句念给住客听。魔女就在斜对面的药摊。'};
const lodging = {id:'DJ02',label:'瓦檐旅舍',shortLabel:'旅舍',x:.19,y:.72,
  description:'街坊公所的值夜人守着住客簿。檐下钉着催缴告示，过街的公所过渡屋归他照看。'};
const office = {id:'DJ03',label:'租务所',shortLabel:'租务所',x:.79,y:.32,
  description:'送件人在门外收理当天回单。案吏在里间守着租契原卷和收征簿。'};
const settlement = {id:'DJ04',label:'管理局归档',shortLabel:'归档',x:.79,y:.79,terminal:true,
  description:'现场送还已经执行，保护住客的材料随案归档。'};
const guest = 'petition-writer';
const identityRule = {
  suspectId:guest,
  sources:['lodging-arrival-book','courier-route-book'],
  proof:['hand-verified','clip-verified'],
};

const clue = (id,kind,source,sourceLabel,label,text) => ({id,kind,source,sourceLabel,label,text});
const evidence = [
  clue('petition-lead','fact','writing-stall','代书摊的两份申诉','两份未送的申诉',
    '代书人替阿澄、弥莎写房租申诉，落款都是瓦檐旅舍。两人说没替任何人担保，门上却贴了催缴告示。'),
  clue('witch-denial','claim','market-witch','魔女药摊','魔女否认认识住客',
    '魔女说从没见过代书人和那两名住客。她叫调查员去租务所问送件人，别拿没送到的纸问她。'),
  clue('lodging-entry','fact','lodging-arrival-book','值夜人亲笔的住客簿','住客簿上的初到记录',
    '初六夜，值夜人亲见一人从旅舍后院的亮缝里跌出，亲手扶入门内。住客簿记着那人按印时右手虎口有一道分叉的旧疤。'),
  clue('delivery-entry','fact','courier-route-book','送件人独立填写的路簿原页','送件人的初六路簿',
    '初六夜，送件人在后巷投钥匙封套，亲见一人从院中的亮缝里跌出来。他把摔落的双孔铜夹递还，交物栏当晚拓印留痕，第三齿是横断的。次日投申诉纸时见那人在代书摊。'),
  clue('hand-verified','fact','lodging-arrival-book','住客簿原记与本人手印','本人右手旧疤符合住客簿',
    '代书人摊开右手并在废纸按印。虎口疤痕的分叉方向和断印位置与到场记录一致。'),
  clue('clip-verified','fact','courier-route-book','送件人原拓与本人出示的铜夹','本人铜夹符合送件原拓',
    '代书人取出铜夹。两孔距离和第三齿横断的轮廓与当晚路簿原拓相合。'),
  clue('arrears-notice','fact','lodging-collection-docket','催缴告示、房费日账与旅舍收征联','两名住客被列为连带欠款人',
    '瓦字九号的包租账欠六晚房费。日账显示阿澄和弥莎各自的分租房费已结，收征联却把两人列为连带欠款人，担保签押栏空着。送还时注销代书人的暂住登记，注销会触发催收，并收回两人的房门钥匙。'),
  clue('head-lease','fact','head-lease-original','租务所保管的原租契','原租契载明欠款承接条款',
    '瓦字九号包租原契载明，所列住客未签押的欠款由包租行承担。原契另明定包租欠缴期间，守约分租住客仍可留在原屋。'),
  clue('surety-verified','fact','effective-surety-register','租务所的保证登记簿','瓦字九号承接账户在册',
    '保证登记簿与原租契同号，东檐包租行已签押并开立有效承接账户。按原契更正收征簿即可转接这笔欠款。'),
  clue('protection-demand','claim','guest-conversation','代书摊当面对谈','勇者要求先保护两名住客',
    '勇者愿意回去。注销暂住登记前，他要看到阿澄和弥莎已有住处，而且眼下的催收也停下。'),
  clue('beds-reserved','fact','neighborhood-shelter','街坊公所预留单','预留过渡床位与停催安排',
    '过渡屋能留两张床三晚。两人须交回原钥匙，实际入住并登记后，三晚停催才开始。第三天另约复核旧账。'),
  clue('transfer-drafted','fact','rent-office-draft','租务所未入册的更正单','欠款转接拟单',
    '案吏拟将瓦字九号欠款转入东檐包租行账户，并撤掉两名住客名下的催收。更正单还在桌上，收征簿等候登记。'),
  clue('protection-in-force','fact','lodgers-handoff','本案生效手续的签收记录','两名住客的保护已生效',
    '阿澄和弥莎的住处及催收处理已经签收。生效范围记在相应的入住或收征凭据。'),
  clue('shelter-active','fact','neighborhood-shelter','入住簿与停催回联','两名住客已入住，催收暂停三晚',
    '阿澄和弥莎已领过渡屋床签并入住，旧房钥匙交回。值夜人在收征联登记停催三晚，复核预约在第三天。'),
  clue('transfer-active','fact','corrected-collection-docket','更正后的收征簿与送达签收','欠款已转接，两名住客留在原屋',
    '六晚欠款转入东檐包租行账户，更正通知由该行的驻所收件人签收。两名住客从催收及收钥匙栏划除，并签收留住回执。'),
  clue('shelter-consent','fact','guest-conversation','代书摊现场同意','本人核实入住后同意送还',
    '勇者核对两张入住床签和停催回联，记下第三天复核的时间，当面同意送还。'),
  clue('transfer-consent','fact','guest-conversation','代书摊现场同意','本人核实留住后同意送还',
    '勇者查过更正号和两名住客签收的留住回执，当面同意送还。'),
];

const action = (id,place,target,label,fields = {}) => ({id,at:place.id,target,label,cost:1,...fields});
const withGuest = (id,label,fields) => action(id,market,guest,label,{entry:'hotspot',...fields});
const shelterTerms = '两人须交回原房钥匙。过渡屋提供三晚床位，停催同样只保三晚，第三天复核旧账。';
const transferTerms = '更正收征簿、给包租行送达并请两名住客签收，使两人保留原屋且免于这笔欠款的追缴。';
const actions = [
  action('read-petitions',market,'petitions','查看代书摊上的申诉',{grant:'petition-lead'}),
  action('ask-witch',market,'witch','问魔女认不认识这几个人',{grant:'witch-denial'}),
  action('read-lodging-book',lodging,'keeper','核对值夜人的到场原记',{grant:'lodging-entry'}),
  action('read-arrears-notice',lodging,'arrears','查两名住客为何被催缴',{grant:'arrears-notice'}),
  action('read-delivery-book',office,'courier','查送件人的当晚原记',{grant:'delivery-entry'}),
  action('read-head-lease',office,'lease-clerk','按房号调阅原租契',{
    requires:['arrears-notice'],grant:'head-lease',
    publicHints:{evidenceRequired:{text:'先到瓦檐旅舍核对收征联，取得欠款房号。',requirement:'须先从收征联核实欠款房号。'}}}),
  action('verify-surety',office,'lease-clerk','核查包租行的保证登记',{
    visibleIf:['head-lease'],grant:'surety-verified'}),
  withGuest('match-hand','请代书人摊开右手',{
    requires:['lodging-entry'],grant:'hand-verified',
    publicHints:{evidenceRequired:{text:'先到瓦檐旅舍查值夜人亲笔的到场记录。',requirement:'还缺值夜人亲笔的到场记录。'}}}),
  withGuest('match-clip','请代书人出示随身铜夹',{
    requires:['delivery-entry'],grant:'clip-verified',
    publicHints:{evidenceRequired:{text:'去租务所门口找送件人查原拓。',requirement:'还缺送件人记录的原拓。'}}}),
  withGuest('confirm-identity','当面提交两份到场核验',{identify:true}),
  withGuest('hear-protection','问他回去前要办妥什么',{
    afterIdentity:true,negotiation:'open',grant:'protection-demand'}),
  action('reserve-shelter',lodging,'keeper','请公所预留过渡床位',{
    visibleIf:['protection-demand'],requires:['arrears-notice'],grant:'beds-reserved',detail:shelterTerms}),
  action('check-in-lodgers',lodging,'keeper','陪住客入住并办停催',{
    visibleIf:['beds-reserved'],grant:'protection-in-force',alsoGrant:['shelter-active'],
    cost:3,requiresConfirmation:true,detail:shelterTerms}),
  action('prepare-transfer',office,'lease-clerk','请案吏拟欠款更正单',{
    visibleIf:['protection-demand'],requires:['arrears-notice','head-lease','surety-verified'],grant:'transfer-drafted',
    publicHints:{evidenceRequired:'须查齐催缴收征联、原租契和包租行的保证登记。'}}),
  action('register-transfer',office,'lease-clerk','将转接与留住手续办妥',{
    visibleIf:['transfer-drafted'],grant:'protection-in-force',alsoGrant:['transfer-active'],
    cost:2,requiresConfirmation:true,detail:transferTerms}),
  withGuest('show-shelter-receipt','向本人核交入住与停催回联',{
    afterIdentity:true,negotiation:'agree',visibleIf:['shelter-active'],
    requires:['protection-in-force','shelter-active'],grant:'shelter-consent'}),
  withGuest('show-transfer-receipt','向本人核交更正及留住回执',{
    afterIdentity:true,negotiation:'agree',visibleIf:['transfer-active'],
    requires:['protection-in-force','transfer-active'],grant:'transfer-consent'}),
  withGuest('return-writer','经本人确认，现场送还',{
    afterIdentity:true,negotiation:'return',cost:0,detail:'本人已核过住客凭据并同意。确认后执行送还并归档。'}),
];

const edge = (from,to,id,label,extra = {}) => ({from:from.id,to:to.id,id,label,cost:1,...extra});
const edges = [
  edge(market,lodging,'market-lodging','沿檐廊去瓦檐旅舍',{
    entrance:'lodging',requiresAny:['petition-lead','delivery-entry'],
    publicHints:{evidenceRequired:{text:'在代书摊看住客的落款，或沿送件人的记录找到瓦檐旅舍。',
      requirement:'还缺能通往瓦檐旅舍的记录。'}}}),
  edge(lodging,market,'lodging-market','回市集代书摊'),
  edge(market,office,'market-rent-office','到租务所找送件人',{
    entrance:'rent-office',requiresAny:['witch-denial','arrears-notice'],
    publicHints:{evidenceRequired:{text:'在市集问魔女去哪里查收件，或从旅舍的催缴告示查到租务所。',
      requirement:'还缺能通往租务所的记录。'}}}),
  edge(office,market,'rent-office-market','回市集代书摊'),
];

const point = (id,label,kind,u,v,...actions) => ({id,label,kind,u,v,mode:'visible',actions});
const person = (...args) => {
  const p = point(...args);
  return {...p,dialogue:true,portraitKind:p.kind};
};
const writer = {...person(guest,'代书人','worker',.59,.74,...actions.filter(a => a.target === guest).map(a => a.id)),
  confirmedLabel:'勇者'};
const witch = person('witch','魔女','clerk',.83,.69,'ask-witch');
const keeper = person('keeper','值夜人','worker',.57,.72,'read-lodging-book','reserve-shelter','check-in-lodgers');
const courier = person('courier','送件人','worker',.43,.64,'read-delivery-book');
const clerk = person('lease-clerk','案吏','clerk',.74,.71,'read-head-lease','verify-surety','prepare-transfer','register-transfer');
// Opted into by the published room only. The shared case stays unchanged.
export const roomFieldControl = {participants:[writer,witch,keeper,courier,clerk].map(p=>p.id)};
const hotspots = {
  [market.id]:[point('eaves','瓦檐旅舍方向','door',.17,.45,'market-lodging'),
    point('office-road','租务所方向','door',.77,.43,'market-rent-office'),
    point('petitions','待送的申诉','folder',.42,.66,'read-petitions'),writer,witch],
  [lodging.id]:[point('market-road','回市集','door',.19,.49,'lodging-market'),
    point('arrears','催缴告示','notice',.78,.52,'read-arrears-notice'),keeper],
  [office.id]:[point('market-road','回市集','door',.18,.49,'rent-office-market'),courier,clerk],
  [settlement.id]:[],
};

const thought = 'investigator';
const lines = (speaker,...texts) => texts.map(text => [speaker,text]);
const investigationBeats = {
  'read-petitions':[[thought,'两份都落款瓦檐旅舍。问的是同一件事：没按过手印，怎么成了欠租人？'],
    [guest,'阿澄说她每晚都交了房钱。我替她写下来，得有人肯收。']],
  'ask-witch':lines(witch.id,'代书的和那两个住店的？我都没见过。','谁的纸送到了，去租务所问送件人。'),
  'read-lodging-book':lines(keeper.id,'那晚后院亮了一道缝。这人从半空摔下来，我扶进门来的。',
    '记在初六这一页。他右手有道分叉疤，按下去是这两条白线。'),
  'read-arrears-notice':[[thought,'瓦字九号的包租房费欠六晚。两人的分租账都结清了，却被挂为连带欠款人，担保栏也没按过印。'],
    [keeper.id,'代书人的暂住登记一注销，收征员就要收这两把钥匙。租务所在市集东面，可以凭号查。']],
  'read-delivery-book':lines(courier.id,'初六投封套时，我看见一个人从亮缝里摔出来。夹子落在巷里，是我捡了还他。',
    '依例在路簿拓过。两个孔，第三齿横断。第二天去市集送申诉纸，摊上接纸的就是他。'),
  'read-head-lease':lines(clerk.id,'瓦字九号的原契在这儿。住客没签押的欠款，包租行得承接。',
    '守约住客可以留在原屋。请再核保证登记，要有现行账户才能过账。'),
  'verify-surety':lines(clerk.id,'保证簿同号，东檐包租行的签押和账户都有效。办完更正，可以把收征名头改到该行。'),
  'match-hand':[[guest,'要印一下？摊边有废纸。'],[thought,'右手疤痕的分叉和断印的位置都对上了。']],
  'match-clip':[[guest,'铜夹还扣在我的旧本子上。'],[thought,'两孔的距离、第三齿的断口，都与路簿原拓相合。']],
  'confirm-identity':[[thought,'值夜人记的是手印，送件人留下的是铜夹原拓，两件都在本人身上核过了。'],
    [guest,'有人叫我来替她写讨债状。落地就找不着她了，是阿澄问我还有没有地方去。']],
  'hear-protection':lines(guest,'我想回去。可我的暂住登记一销，阿澄和弥莎就得交钥匙，还要替人背债。',
    '先让我看到他们今晚有门可进，催债的人也能停手。到时我就在这摊上。'),
  'reserve-shelter':lines(keeper.id,'可以给他们留三晚。搬去过渡屋，原屋两把钥匙得交回来。',
    '等两人真的住进去，我才签停催回联。三晚一过要查旧账，第三天我先替他们约上。'),
  'check-in-lodgers':[[keeper.id,'阿澄、弥莎都领了床签，已经进过渡屋。原来的两把钥匙也收回来了。'],
    [thought,'停催三晚已记入收征联。第三天复核的时辰有写在两张回执上。']],
  'prepare-transfer':lines(clerk.id,'我已把房号、两名住客和应承接的包租行填进更正单。',
    '单子还在我桌上。收征簿要正式登记，包租行和两名住客都得收到回执。'),
  'register-transfer':[[clerk.id,'六晚的欠款记到东檐包租行了。该行驻所的收件人已经签收。'],
    [clerk.id,'阿澄、弥莎的催收和收钥匙两栏都划掉了。两人刚签了留住回执，原钥匙由他们拿着。']],
  'show-shelter-receipt':[[thought,'两张床签都有入住时刻。停催回联也签了，第三天在公所复核旧账。'],
    [guest,'钥匙交了，今晚他们有屋住，催租的这几天也不能进门。复核的时辰我看到了。我同意回去。']],
  'show-transfer-receipt':[[thought,'更正号对得上。欠款改归包租行，两个人各签了留住回执。'],
    [guest,'阿澄和弥莎还能用自己的钥匙。这笔钱也不会再来找他们。现在我同意回去。']],
  'return-writer':[[guest,'我现在可以走了。'],[thought,'本人在场确认。送还已经执行。']],
};

const writerLabel = before => before.confirmed ? writer.confirmedLabel : writer.label;
const speakers = {[thought]:'调查员',[witch.id]:witch.label,[keeper.id]:keeper.label,
  [courier.id]:courier.label,[clerk.id]:clerk.label};
const nodes = [market,lodging,office,settlement];
const opened = '勇者在代书摊等两名住客的生效回执。';
const agreed = '勇者已核对住客的回执，在代书摊等你执行送还。';
const investigationBackdrops = Object.fromEntries(actions.map(a => [a.id,before => ({
  description:a.at === market.id && before.confrontation.opened ?
    (before.confrontation.receipt ? agreed : opened) : nodes.find(n => n.id === a.at).description,
  hotspots:hotspots[a.at].map(({actions:_actions,confirmedLabel,...p}) =>
    ({...p,label:p.id === guest ? writerLabel(before) : p.label})),
})]));
const identityCards = new Set(['lodging-entry','delivery-entry',...identityRule.proof]);
const cards = Object.fromEntries(evidence.map(e => [e.id,{
  lane:identityCards.has(e.id) ? 'identity' : 'housing',title:e.label,summary:e.text,keywords:[e.label],
}]));
const end = cardId => ({cardId,keyword:cards[cardId].keywords[0]});
const link = (id,from,to,label) => ({id,from:end(from),to:end(to),label,requires:[]});
const lead = (lane,id,priority,question,text,showWhen,hideWhen,anchor) => ({
  lane,id,priority,question,text,showWhen,hideWhen,...(anchor ? {anchor:end(anchor)} : {}),
});
const identify = (...args) => lead('identity',...args);
const protect = (...args) => lead('housing',...args);
const consentFacts = ['shelter-consent','transfer-consent'];
const investigation = {
  investigationThoughtSpeaker:thought,investigationBeats,investigationBackdrops,investigationBeatVariants:{},
  investigationSpeakerLabel:(id,before) => id === guest ? writerLabel(before) : speakers[id],
  investigationFeedback:() => [],
  investigationCards:cards,investigationLanes:[{id:'identity',label:'核实代书人'},{id:'housing',label:'住处与连带欠款'}],
  investigationLinks:[
    link('hand-match','lodging-entry','hand-verified','按当晚原记比对本人手印'),
    link('clip-match','delivery-entry','clip-verified','按送件路簿比对本人实物'),
    link('independent-arrivals','hand-verified','clip-verified','亲历者各自留存的独立到场记录'),
    link('noticed-debt','petition-lead','arrears-notice','申诉所指的是同一笔欠租'),
    link('matched-lease','arrears-notice','head-lease','房号相同，原契规定未签押欠款的归属'),
    link('accepted-surety','head-lease','surety-verified','登记簿核实了同号承接账户'),
    link('shelter-received','beds-reserved','shelter-active','住客办完入住，停催开始'),
    link('debt-reregistered','transfer-drafted','transfer-active','更正入簿，各方已签收'),
  ],
  investigationLeads:[
    identify('market-entries',10,'谁见过代书人到场？','看代书摊的申诉找旅舍，也可以向市集里的魔女打听。',[],['#confirmed']),
    identify('follow-petitions',20,'两张申诉从哪里来？','沿落款去瓦檐旅舍，查值夜人的住客簿和催缴告示。',['petition-lead'],['lodging-entry','#confirmed'],'petition-lead'),
    identify('follow-denial',20,'谁在那天送过件？','魔女叫你去租务所。问门口的送件人查亲笔路簿。',['witch-denial'],['delivery-entry','#confirmed'],'witch-denial'),
    identify('find-courier',30,'还有谁独立见过亮缝？','从市集去租务所找送件人。旅舍欠款的收征联也指向那里。',['lodging-entry'],['delivery-entry','#confirmed'],'lodging-entry'),
    identify('find-keeper',30,'另一份到场记录在哪里？','沿送件人的路簿回瓦檐旅舍，找当班值夜人的独立记录。',['delivery-entry'],['lodging-entry','#confirmed'],'delivery-entry'),
    identify('compare-in-person',40,'两份记录说的是摊上这个人吗？','回代书摊，在本人热点核手印和铜夹。',['lodging-entry','delivery-entry'],['#confirmed'],'lodging-entry'),
    identify('confirm-writer',50,'两处比对齐了，能否确认身份？','在代书人热点提交两份独立的现场核验。',identityRule.proof,['#confirmed'],'hand-verified'),
    protect('read-notice',10,'为什么申诉？','到瓦檐旅舍看催缴告示和收征联。',['petition-lead'],['arrears-notice'],'petition-lead'),
    protect('open-discussion',20,'勇者还在等什么？','认人后到代书摊问他回去前要办妥什么。',['#confirmed'],['protection-demand']),
    protect('find-housing',30,'怎么让两名住客今晚有门可进？','在旅舍办三晚过渡入住及停催，或凭房号去租务所查原契及承接账户。',['protection-demand'],['protection-in-force'],'protection-demand'),
    protect('rooms-reserved',40,'预留的床位生效了吗？','在瓦檐旅舍陪两人入住并办停催。交回原钥匙后，过渡屋和停催各有三晚。',['beds-reserved'],['protection-in-force'],'beds-reserved'),
    protect('surety-check',40,'原契上的承接人还有效吗？','在租务所按原契房号核保证登记。',['head-lease','protection-demand'],['surety-verified','protection-in-force'],'head-lease'),
    protect('draft-transfer',45,'如何保住原住处？','请案吏拟更正单，再办入簿与签收。',['surety-verified','protection-demand'],['transfer-drafted','protection-in-force'],'surety-verified'),
    protect('file-transfer',50,'更正单已经入册了吗？','在租务所确认转接与留住手续，取得已送达、已签收的回执。',['transfer-drafted'],['protection-in-force'],'transfer-drafted'),
    protect('resume-discussion',60,'如何让勇者知道保护已落实？','回到代书摊，在本人热点核交已生效的回执。',['protection-in-force'],consentFacts,'protection-in-force'),
    ...consentFacts.map(id => protect('return-'+id,70,'本人已同意，送还办了吗？','在代书摊点勇者，另行确认现场送还。',[id],[],id)),
  ],
};

const fieldNegotiation = {
  returnRule:{targetId:guest,position:market.id,actionId:'return-writer'},
  dispute:{id:'lodgers-liability',label:'离开后的住处与连带欠款'},
  opening:{id:'hear-protection',label:'勇者要求先安顿两名住客',detail:'他要确认两人确有住处，眼下的催收也已经停下。'},
  agreements:{
    'show-shelter-receipt':{
      tier:'other',offer:{label:'过渡安顿',detail:shelterTerms},
      receipt:{summary:'本人查看入住、停催回联与复核时辰后同意送还。',
        steps:['两名住客交回原钥匙，入住过渡屋','公所登记三晚停催，预约第三天复核旧账','向本人核交回执，本人同意送还']},
      outcome:{speaker:'勇者',quote:'我现在可以走了。',
        result:'阿澄和弥莎已交回原房钥匙，在过渡屋有三晚住处。催收已暂停三晚，旧账留到第三天复核。勇者核过入住及停催回执后接受现场送还。'},
    },
    'show-transfer-receipt':{
      tier:'optimal',offer:{label:'转接欠款，住客留居',detail:transferTerms},
      receipt:{summary:'本人核对更正及留住签收，两名住客能留在原屋。',
        steps:['查核欠款收征联、原租契及已登记的包租行账户','欠款转归包租行，更正簿撤掉两名住客名下的催缴和收钥匙指令','两名住客签收留住回执，向本人核交并取得同意']},
      outcome:{speaker:'勇者',quote:'我现在可以走了。',
        result:'欠款已转入东檐包租行的承接账户，两名住客名下的催缴与收钥匙指令已撤。他们签收回执并保留原屋。勇者核过回执后接受现场送还。'},
    },
  },
  copy:{
    offered:{statusPill:'待本人核验住客回执',guidanceLine:'查办住处和催收，再回代书摊向本人核交生效回执。'},
    away:{statusPill:'暂离代书摊 · 争点保留',guidanceLine:'拿到生效回执后，回代书摊继续谈。'},
    agreed:{statusTag:'可送还',statusPill:'本人已同意 · 待现场送还',headline:'勇者同意离开',guidanceLine:'在代书摊点勇者，另行确认现场送还。'},
    returned:{statusTag:'已送还',statusPill:'已执行并归档',headline:'本人已送还'},
    returnReasons:{
      returnAlreadyUsed:'本次送还已经执行。',
      returnNotAuthorized:'须先向本人核交生效回执，取得同意。',
      returnTargetUnavailable:'须在代书摊向已同意的本人执行送还。',
    },
    returnedStep:'本人在代书摊确认，调查员执行送还',
  },
};

export default {
  id:'desire',profile:'justice',title:'欲望 · 正义感',publicTitle:'欲望',regionId:'market-district',
  version:'v04-desire-justice-s1',configId:'desire-justice-s1',contractVersion:'0.4',
  start:market.id,settlement:settlement.id,timeLimit:32,parTime:19,
  scoringPolicy:{id:'v03-base-time',base:{optimal:90,other:70},pointsPerUnit:2},
  identityRule,fieldNegotiation,investigation,nodes,edges,actions,evidence,hotspots,
  confrontation:{at:market.id,description:'身份已核实。勇者留在代书摊替两名住客整理申诉。',
    descriptionVariants:[...consentFacts.map(id => ({requires:[id],description:agreed})),
      {requires:['protection-demand'],description:opened}]},
};
