const square = {id:'lost-square',label:'山口集散点',shortLabel:'集散点',x:.47,y:.55,
  description:'岔路口立着一块迷路告示。一个陌生人按住卷起的纸角，替别人画回程的路。'};
const arch = {id:'lost-arch',label:'界门道口',shortLabel:'道口',x:.18,y:.31,
  requires:['route-notice'],description:'山口立着两根旧门柱。两柱间的石面平整，一排脚印却在半路上凭空起头。'};
const station = {id:'lost-station',label:'山路接应站',shortLabel:'接应站',x:.77,y:.34,
  requires:['route-notice'],description:'值守员照管着歇脚棚和里间的通铺。与队伍走散的向导在这里，左手裹着一截灰布。'};
const archive = {id:'lost-file',label:'管理局归档',shortLabel:'归档',x:.77,y:.78,terminal:true,
  description:'向导的安置回联与误入者本人的送还记录一并归档。'};
const nodes = [square,arch,station,archive];

const traveler = 'lost-traveler';
const guide = 'lost-guide';
const keeper = 'station-keeper';
const notice = 'lost-notice';
const trace = 'arch-fold';
const thought = 'investigator';
const identityRule = {suspectId:traveler,sources:['arrival-fold','guide-eyewitness'],proof:['sole-verified','cloth-verified']};

const clue = (id,kind,source,sourceLabel,label,text) => ({id,kind,source,sourceLabel,label,text});
const evidence = [
  clue('route-notice','fact','crossroads-notice','集散点的迷路告示','一张替别人画的回程图',
    '图从界门道口画到接应站，又圈出向导明早要走的山路。画图人替向导标了归路，纸上没有他自己的去处。'),
  clue('arrival-imprint','fact','arrival-fold','道口的石面与裂隙压痕','裂隙里的半枚鞋印',
    '门柱间一条折缝仍把石面两侧的影子错开半尺。第一枚鞋印一半压在缝壁，一半落在石上，缝外没有来路。左跟有两枚斜钉，其中一枚只留下半圆。调查员拓下了原痕。'),
  clue('guide-witness','claim','guide-eyewitness','受助向导的亲眼所见','向导目击来人，又获他包扎',
    '向导守在门柱旁等队伍，亲眼看见一人从两柱之间跌到石上。来人撕下方格灰袖的一角，替他包住擦伤的手，随后送他到接应站。向导不知道那人原先住在哪里。'),
  clue('sole-verified','fact','arrival-fold','道口压痕原拓与本人鞋底','鞋跟吻合异常到达处的压痕',
    '画图人提起左脚。两枚斜钉的间距与道口原拓相同，断了一半的后钉正好嵌进半圆印。'),
  clue('cloth-verified','fact','guide-eyewitness','向导留下的布样与本人衣袖','灰袖的缺口吻合包扎布',
    '向导换好干净的绷带，留下包过手的布样。布样与画图人的袖口拼在一起，方格和参差的断线逐一接上，证实向导所指认的正是他。'),
  clue('handoff-request','claim','traveler-interview','集散点当面对谈','离开前要让向导有人接应',
    '误入者愿意回家。向导伤了手，又和队伍走散；要有人收他过夜，明早把他交到山路领队手里，他才放心走。'),
  clue('bunk-reserved','fact','station-register','值守员的床位簿','接应站预留床位',
    '值守员在床位簿上留了一铺，约好明早送向导去见领队。入住人签收与接班人承接两栏还空着。'),
  clue('guide-sheltered','fact','station-register','入住簿、向导签收及当班交接联','向导已经入住并得到接应',
    '值守员领向导认了床铺和夜铃。向导签收入住，接班人签明早送他见领队，交接联写明集合时刻和地点。向导留在接应站。'),
  clue('lost-consent','fact','traveler-interview','误入者本人当面核签','本人核对交接联后同意送还',
    '误入者在集散点看过向导签收的床号、接班人名字及明早的集合时刻，亲口同意接受送还。'),
];

const action = (id,at,target,label,fields = {}) => ({id,at:at.id,target,label,cost:1,...fields});
const atTraveler = (id,label,fields) => action(id,square,traveler,label,{entry:'hotspot',...fields});
const actions = [
  action('read-route-notice',square,notice,'查看迷路告示上的回程图',{grant:'route-notice'}),
  action('inspect-arrival-fold',arch,trace,'沿石面折缝拓取第一枚鞋印',{grant:'arrival-imprint'}),
  action('hear-guide',station,guide,'问向导在道口亲眼看见了什么',{grant:'guide-witness'}),
  atTraveler('match-sole','把道口鞋印与他的左鞋比一比',{
    requires:['arrival-imprint'],grant:'sole-verified',publicHints:{evidenceRequired:{text:'先到界门道口拓下第一枚鞋印。',requirement:'还缺第一枚鞋印的拓样。'}}}),
  atTraveler('match-cloth','把向导的灰布与他的袖口拼一拼',{
    requires:['guide-witness'],grant:'cloth-verified',publicHints:{evidenceRequired:{text:'先到接应站向受助向导问明经过，借到灰布。',requirement:'还缺向导见证的经过和灰布。'}}}),
  atTraveler('confirm-traveler','提交两项比对，确认误入者',{
    identify:true,publicHints:{identityProofRequired:'须把道口鞋印与向导留下的灰布分别比对到眼前人。'}}),
  atTraveler('hear-handoff','问他离开之前还惦记着谁',{
    afterIdentity:true,negotiation:'open',grant:'handoff-request'}),
  action('reserve-bunk',station,keeper,'请值守员预留床位和明早的接应',{
    visibleIf:['handoff-request'],grant:'bunk-reserved'}),
  action('receive-guide',station,keeper,'陪向导入住，办妥接班交接',{
    visibleIf:['bunk-reserved'],grant:'guide-sheltered',cost:2,requiresConfirmation:true,
    detail:'陪向导认床签收，请接班人在明早的接应栏签名，再带交接联回去。'}),
  atTraveler('show-handoff','向本人核交安置回联，询问送还意愿',{
    afterIdentity:true,negotiation:'agree',visibleIf:['guide-sheltered'],requires:['guide-sheltered'],grant:'lost-consent',
    detail:'他会当面核对向导的安置与接应，答复是否愿意离开。'}),
  atTraveler('return-lost-traveler','经本人同意，现场送还',{
    afterIdentity:true,negotiation:'return',cost:0,detail:'误入者本人已经同意。这一步执行送还，随后归档。'}),
];

const road = (id,from,to,label) => ({id,from:from.id,to:to.id,label,cost:1});
const edges = [
  road('square-arch',square,arch,'循图去界门道口'),road('arch-square',arch,square,'回山口集散点'),
  road('square-station',square,station,'循图去接应站'),road('station-square',station,square,'回山口集散点'),
];
const spot = (id,label,kind,u,v,...actions) => ({id,label,kind,u,v,mode:'visible',actions});
const person = (id,label,kind,u,v) => ({...spot(id,label,kind,u,v,...actions.filter(a => a.target === id).map(a => a.id)),
  portraitKind:kind,dialogue:true});
const writer = {...person(traveler,'画图的陌生人','clerk',.66,.69),confirmedLabel:'误入者'};
const helper = person(guide,'受助向导','worker',.43,.69);
const attendant = person(keeper,'值守员','official',.74,.64);
export const roomFieldControl = {
  participants:[traveler,guide,keeper],
  preparation:{targetId:traveler,actionId:'receive-guide',factId:'guide-sheltered',enemyHealth:2},
};
const hotspots = {
  [square.id]:[spot('arch-road','界门道口方向','door',.16,.43,'square-arch'),
    spot('station-road','接应站方向','door',.82,.4,'square-station'),
    spot(notice,'迷路告示','notice',.42,.59,'read-route-notice'),writer],
  [arch.id]:[spot('return-road','集散点方向','door',.19,.43,'arch-square'),
    spot(trace,'道口石面的折缝','plinth',.61,.69,'inspect-arrival-fold')],
  [station.id]:[spot('return-road','集散点方向','door',.17,.42,'station-square'),helper,attendant],
  [archive.id]:[],
};

const openText = '误入者守在迷路告示旁，等接应站捎回向导的安置回联。';
const consentText = '误入者收好交接联，在集散点等调查员执行送还。';
const beats = {
  'read-route-notice':[[traveler,'山道入夜分不清。把这两处圈起来，他明早跟着走，就不会错过领队了。'],
    [thought,'界门道口，山路接应站。他替向导画的回程图上，没有标他自己的去处。']],
  'inspect-arrival-fold':[[thought,'一枚鞋印横在折缝上，两半隔了半尺。石面在那头平平整整，没有前一步。'],
    [thought,'从这道缝里落下来的左脚跟有两枚斜钉，后面那枚只剩一半。把它拓下来。']],
  'hear-guide':[[guide,'我在门柱边等领队，亲眼看见他从两根柱子当中跌出来。至于他从哪儿来，我可说不上。'],
    [guide,'我摔破手，他扯了块袖子给我包上。这儿刚给我换了绷带，原来那块灰布你拿去问他。']],
  'match-sole':[[traveler,'是这只脚吗？后跟那颗钉子裂了，我一直没来得及换。'],
    [thought,'鞋跟压在原拓上，两枚斜钉同距，连半圆的断口都接得上。']],
  'match-cloth':[[traveler,'他换了药？那就好。你把布角凑过来。'],
    [thought,'方格在缺口两侧排成直线，断线也一根根合上了。这就是替向导包扎的那个人。']],
  'confirm-traveler':[[thought,'裂隙里的鞋印、向导亲见的来人，都对到了画图人身上。'],
    [traveler,'我原本在走一条平路，一步下去就摔到了这里。你知道怎么回去？']],
  'hear-handoff':[[traveler,'我想回去。可他是给队伍领路的，手伤了，连自己的队都没跟上。'],
    [traveler,'劳你去接应站一趟。今晚哪张床，明早谁领他去见队里的人，给我个准信。']],
  'reserve-bunk':[[keeper,'靠夜铃的那铺给他留着。我在簿上写了床号。'],
    [keeper,'先陪他进去认一认。床铺得他自己签收，明早送他的人也得留个名。']],
  'receive-guide':[[guide,'床和夜铃我都认过了。我签在这儿，今晚就睡这铺。'],
    [keeper,'接班的也签了，明早第一遍铃他领人去见领队。拿这张交接联给画图的人吧。']],
  'show-handoff':[[traveler,'这是他自己签的。明早谁来领、在哪儿会合，也都写齐了。'],
    [traveler,'他有人接应了。我愿意回家，请送我回去。']],
  'return-lost-traveler':[[traveler,'画好的那张图就留给他吧。'],[thought,'本人在场同意。送还已经执行，安置回联随案归档。']],
};
const speaker = (id,before) => id === traveler ? (before.confirmed ? writer.confirmedLabel : writer.label) :
  ({[guide]:helper.label,[keeper]:attendant.label,[thought]:'调查员'})[id];
const backdrops = Object.fromEntries(actions.map(a => [a.id,before => ({
  description:a.at === square.id && before.confrontation.opened ? (before.confrontation.receipt ? consentText : openText) :
    nodes.find(n => n.id === a.at).description,
  hotspots:hotspots[a.at].map(({actions:_actions,confirmedLabel,...p}) => ({
    ...p,label:confirmedLabel && before.confirmed ? confirmedLabel : p.label,
  })),
})]));
const identityCards = new Set(['route-notice','arrival-imprint','guide-witness',...identityRule.proof]);
const cards = Object.fromEntries(evidence.map(e => [e.id,{
  lane:identityCards.has(e.id) ? 'identity' : 'handoff',title:e.label,summary:e.text,keywords:[e.label],
}]));
const anchor = cardId => ({cardId,keyword:cards[cardId].keywords[0]});
const link = (id,from,to,label) => ({id,from:anchor(from),to:anchor(to),label,requires:[]});
const lead = (lane,id,priority,question,text,showWhen,hideWhen,cardId) => ({
  lane,id,priority,question,text,showWhen,hideWhen,...(cardId ? {anchor:anchor(cardId)} : {}),
});
const investigation = {
  investigationThoughtSpeaker:thought,investigationBeats:beats,investigationSpeakerLabel:speaker,
  investigationBackdrops:backdrops,investigationBeatVariants:{},investigationFeedback:() => [],
  investigationLanes:[{id:'identity',label:'道口来人'},{id:'handoff',label:'向导的去处'}],
  investigationCards:cards,
  investigationLinks:[
    link('check-shoe','arrival-imprint','sole-verified','本人鞋跟合上了折缝处的原拓'),
    link('check-sleeve','guide-witness','cloth-verified','向导用过的包扎布合上了本人袖口'),
    link('two-arrivals','sole-verified','cloth-verified','道口痕迹与向导指认相互印证'),
    link('receive-bunk','bunk-reserved','guide-sheltered','入住签收与接班人签名落实了预留的床位和接应'),
    link('verify-receipt','guide-sheltered','lost-consent','误入者看过生效的交接联，当面同意送还'),
  ],
  investigationLeads:[
    lead('identity','read-map',10,'画图的人在给谁指路？','查看集散点的迷路告示。',[],['route-notice']),
    lead('identity','follow-map',20,'图上的两处各留下了什么？','去界门道口查来时的痕迹，去接应站问受助向导亲眼见过什么。',
      ['route-notice'],['#confirmed'],'route-notice'),
    lead('identity','find-witness',30,'还有谁亲眼见过来人？','去接应站问受助向导，再回集散点核对。',['arrival-imprint'],['guide-witness'],'arrival-imprint'),
    lead('identity','find-fold',30,'落在道口时留下了什么？','从集散点去界门道口，查石面折缝。',['guide-witness'],['arrival-imprint'],'guide-witness'),
    lead('identity','match-traveler',40,'道口来人就是画图人吗？','在集散点找画图人，把鞋印和袖口分别比对。',['arrival-imprint','guide-witness'],['#confirmed'],'arrival-imprint'),
    lead('identity','identify',50,'两项比对都合上了吗？','在画图人面前提交两项比对，确认身份。',identityRule.proof,['#confirmed'],'sole-verified'),
    lead('handoff','ask-traveler',10,'他愿意离开吗？','在集散点问误入者，他离开前还惦记着谁。',['#confirmed'],['handoff-request']),
    lead('handoff','make-room',20,'谁能接应受助向导？','去接应站找值守员预留床铺，谈妥明早的接应。',['handoff-request'],['bunk-reserved'],'handoff-request'),
    lead('handoff','receive',30,'床位有人签收了吗？','找值守员陪向导入住，办妥接班交接。',['bunk-reserved'],['guide-sheltered'],'bunk-reserved'),
    lead('handoff','ask-consent',40,'怎么告诉误入者，向导已经安顿？','拿交接联回集散点，向误入者本人核交。',['guide-sheltered'],['lost-consent'],'guide-sheltered'),
    lead('handoff','return',50,'本人同意后怎样送还？','在集散点点误入者，确认现场送还。',['lost-consent'],[],'lost-consent'),
  ],
};
const fieldNegotiation = {
  returnRule:{targetId:traveler,position:square.id,actionId:'return-lost-traveler'},
  dispute:{id:'guide-handoff',label:'向导过夜与明早的接应'},
  opening:{id:'hear-handoff',label:'先让向导有个去处',detail:'误入者要确定向导已经入住，明早也有人领他见队伍。'},
  agreements:{'show-handoff':{
    tier:'optimal',offer:{label:'安置向导后送还',detail:'向导签收床位，接班人承接明早的照应。'},
    receipt:{summary:'本人已核对向导的入住与接应签收，愿意回家。',
      steps:['将道口的异常到达痕迹与向导的独立目击分别核到本人','陪向导入住，值守员和接班人办妥交接','本人核过交接联，同意送还']},
    outcome:{speaker:'误入者',quote:'有他自己的签字，还有明早来接他的人。这下我放心了。',
      result:'误入者在山口集散点接受送还。受助向导在接应站有床可睡，明早由签过字的接班人领他与队伍会合。'},
  }},
  copy:{
    offered:{statusPill:'待安置向导',guidanceLine:'去接应站办妥入住与接班，再回集散点向本人核交。'},
    away:{statusPill:'暂离集散点 · 等候安置回联',guidanceLine:'办好交接联后，可以回集散点找误入者。'},
    agreed:{statusTag:'可送还',statusPill:'本人已同意 · 待现场送还',headline:'误入者同意回家',guidanceLine:'在集散点点误入者，另行确认现场送还。'},
    returned:{statusTag:'已送还',statusPill:'已执行并归档',headline:'误入者已经回家'},
    returnReasons:{returnAlreadyUsed:'本次送还已经执行。',returnNotAuthorized:'须先取得本人对安置回联的确认和送还同意。',
      returnTargetUnavailable:'须在集散点向已同意的误入者执行送还。'},
    returnedStep:'在集散点向本人执行送还，随案附上向导的安置回联',
  },
};

export default {
  id:'lost',profile:'justice',title:'迷途 · 正义感',publicTitle:'迷途',regionId:'lost-crossroads',
  version:'v04-lost-justice-s1',configId:'lost-justice-s1',contractVersion:'0.4',
  start:square.id,settlement:archive.id,timeLimit:32,parTime:17,
  scoringPolicy:{id:'v04-base-time',base:{optimal:90,other:70},pointsPerUnit:2},
  inventory:{items:[],initial:[],discardable:[],targets:[],endpoints:[],tools:[]},
  nodes,edges,actions,evidence,hotspots,identityRule,fieldNegotiation,investigation,
  confrontation:{at:square.id,description:'身份已核实。误入者守着给向导画的路，等人来问。',
    descriptionVariants:[{requires:['lost-consent'],description:consentText},{requires:['handoff-request'],description:openText}]},
};
