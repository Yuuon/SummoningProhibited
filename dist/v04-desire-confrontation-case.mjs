import * as base from './v04-desire-case.mjs';

export const investigationDataVersion = 3;
export const nodes = base.nodes.filter(n => n.id !== 'lodging');
export const edges = base.edges.filter(e => e.from !== 'lodging' && e.to !== 'lodging');
export const inventory = {...base.inventory,
  targets:base.inventory.targets.map(target => target.at === 'lodging' ? {...target,at:'market'} : target)};
export const dispute = {id:'account-redemption', label:'原契赎价与旧账差额'};
export const contractRecipientId = 'witch';
export const returnedStep = '调查员经本人同意，当面送还';
export const returnRule = {targetId:'hero', position:'market', actionId:'return-hero'};
export const returnReasons = {
  returnAlreadyUsed:'本次送还已完成。',
  returnNotAuthorized:'须当面称足、交契，并由本人同意。',
  returnTargetUnavailable:'须在交割现场找到同意送还的本人。',
};

const evidenceOverrides = {
  'clerk-lead':{text:'“他拿着票问：今天能换多少现银？”柜员指向集市：“在公秤旁等着的就是他。”'},
  'price-agreed':{source:'parties-negotiation', sourceLabel:'公秤前双方当面议定', label:'双方同意按二两现银交割',
    text:'勇者请她补足原契所欠，魔女同意出二两赎签名，仍不认召唤责任。双方约在公秤称足，由勇者亲自收银。'},
};
export const evidence = Object.fromEntries(Object.entries(base.evidence).map(([id,item]) =>
  [id,{...item,...evidenceOverrides[id]}]));

const handoverSteps = ['勇者展开原契','公秤员读约款',paid => '现银'+paid+'上秤','勇者先收银再交契','勇者同意送还'];
export const offers = {
  'settle-one':{id:'settle-one',stage:'offered',label:'一两现银赎契',amount:1,unit:'两',
    detail:'魔女愿再付一两赎签名，勇者答应收到一两现银后了结余款。',
    steps:[...handoverSteps]},
  'settle-two':{id:'settle-two',stage:'agreed',label:'二两现银赎契',amount:2,unit:'两',
    detail:'双方同意按已核旧账另付二两，由勇者在公秤亲自收银。',
    steps:[...handoverSteps]},
};

export const settlementPresentation = {
  account:{
    promised:{evidenceId:'contract-terms',amount:3,unit:'两'},
    received:{evidenceId:'receipt-verified',amount:1,unit:'两'},
    unredeemable:{evidenceId:'seal-checked',amount:2,unit:'两'},
  },
  receiptPhotoAction:'show-ledger-photo',
  witness:{source:'public-scale',scope:['当场展开的契文','本次银重','当场收付']},
  notes:[{evidenceId:'photo-contract',text:'已留存契文影像，可供复查'}],
  terms:{'settle-one':'双方约定余款就此了结。'},
  formatMoney:({amount,unit}) => ('零一二三四五六七八九'[amount] ?? String(amount))+unit,
  endingLabel:paid => paid+'赎契',
  solutionLabel:paid => '当面交割 · 另付'+paid,
  result({paid,previous,total,shortfall,terms,verifiedFromPhoto}) {
    const verification = verifiedFromPhoto ? '勇者对照付款账页影像复核' : '原账页经本人复核';
    const payment = previous ? verification+'，原先实收'+previous+'，本次另收'+paid+
      (total ? '，合计现银'+total : '')+'。' : '';
    const debt = shortfall ? '据原契、本人核过的账页及本地印鉴簿，旧账短付'+shortfall+'。' : '';
    return '公秤员见证本次称付现银'+paid+'。勇者收足后亲手交契，自愿送返。'+
      (terms ?? '')+payment+debt+'魔女赎回签名，仍拒认召唤责任。';
  },
};

const overrides = {
  'inspect-clinic-record':{dataVersion:investigationDataVersion},
  'compare-archive':{visibleIf:'clerk-lead'},
  'read-wrist':{visibleIf:'clerk-lead'},
  'confirm-identity':{type:'interact', confirmIdentity:true, visibleIf:'clerk-lead', entry:'hotspot', requiresConfirmation:true},
  'show-contract':{visibleIf:'clerk-lead'},
  'shoot-contract':{visibleIf:'clerk-lead'},
  'agree-price':{target:'scale', label:'续谈原争点 · 提交已查旧账', negotiation:'agree', offerId:'settle-two', requiresConfirmation:true},
  'settle-one':{negotiation:'exchange', offerId:'settle-one', detail:offers['settle-one'].detail},
  'settle-two':{negotiation:'exchange', offerId:'settle-two', detail:offers['settle-two'].detail},
};
export const interactions = [
  ...base.interactions.map(a => ({...a, at:a.at === 'lodging' ? 'market' : a.at,...overrides[a.id]})),
  {id:'hear-offer', at:'market', target:'scale', label:'听双方的一两报价', negotiation:'offer',
    offerId:'settle-one'},
  {id:returnRule.actionId, at:returnRule.position, target:returnRule.targetId, label:'当面送还勇者',
    detail:'勇者已收足现银并自愿送还。', cost:0, negotiation:'return', entry:'hotspot', requiresConfirmation:true},
];

const [, hero, contract] = base.hotspots.lodging;
const scale = base.hotspots.market.find(p => p.id === 'scale');
const weigher = base.investigationBackdrops['ask-weigher'].hotspots.find(p => p.id === 'weigher');
const witch = {...base.hotspots.witch.find(p => p.id === 'witch'), u:.85, v:.39};
const fieldHero = {...hero,u:.81,v:.78};
const fieldContract = {...contract,u:.57,v:.47,label:'当事人手中的原契'};
export const hotspots = {...base.hotspots,
  market:[...base.hotspots.market,fieldHero,fieldContract,witch,weigher],
};
export const fieldDescriptions = {
  holder:'柜员所指的持契人就在公秤旁，手里护着折起的纸。',
  convened:'公秤员在秤旁，持契人带着原契，魔女带了现银。',
  exchanged:'银钱和原契已经当面交清。勇者留在秤旁，等你来送还。',
};
const withParties = {description:fieldDescriptions.convened,
  hotspots:[scale,weigher,{...fieldHero,label:'勇者'},witch,fieldContract]};
const afterExchange = {description:fieldDescriptions.exchanged,hotspots:[scale,weigher,{...fieldHero,label:'勇者'},witch]};
const atHolder = before => ({
  hotspots:[{...fieldHero,label:investigationSpeakerLabel(fieldHero.id,before)},fieldContract],
  description:fieldDescriptions.holder,
});
export const investigationBackdrops = {
  ...base.investigationBackdrops,
  'show-contract':atHolder,
  'compare-archive':atHolder,
  'read-wrist':atHolder,
  'confirm-identity':atHolder,
  'shoot-contract':atHolder,
  'show-ledger-photo':atHolder,
  'invite-parties':withParties,
  'hear-offer':withParties,
  'agree-price':withParties,
  'settle-one':withParties,
  'settle-two':withParties,
  'return-hero':afterExchange,
};
export const investigationSpeakerLabel = base.investigationSpeakerLabel;
export const investigationThoughtSpeaker = base.investigationThoughtSpeaker;
export const investigationFeedback = base.investigationFeedback;
export const investigationBeats = {
  ...base.investigationBeats,
  'ask-clerk':[
    ['clerk','有个人拿着兑票，问今天能换多少现银。'],
    ['clerk','你回集市公秤，他还在那儿等价。'],
  ],
  'trace-ticket':[
    ['clerk','辛七？拿这张票的人问过现银价。'],
    ['clerk','就在集市公秤边，手里还拿着折起来的契。'],
  ],
  'hear-offer':[
    ['witch','我带得来一两现银。你现在把签名还我，余款就此了结。'],
    ['hero','真称足一两给我，我拿到手就交契。'],
  ],
  'agree-price':[
    ['investigator','原契约三两，他认过账页上的一两手印。辛七那张二两票，印鉴簿上查不到。','speech'],
    ['hero','手印是我的，银子只进袋一两。票在这儿兑不出来，我要余下二两现银。'],
    ['witch','印鉴簿对不上，我出二两赎签名。召唤的事，我还是不认。'],
    ['hero','那就二两。上公秤，称足了我亲自收。'],
  ],
  'settle-one':[
    ['hero','原契在这里，你读吧。'],
    ['weigher','报酬三两，契上是这么写的。'],
    ['weigher','秤平了，现银一两。'],
    ['hero','这一两我收好了，余款就此了结。'],
    ['hero','契给你。'],
    ['hero','我同意跟你回去。'],
  ],
  'settle-two':[
    ...base.investigationBeats['settle-two'].slice(0,-1),
    ['hero','这回账清了。我跟你回去，怎么走？'],
  ],
  'return-hero':[
    ['investigator','收付已经见证。现在我送你回去。','speech'],
    ['hero','好，我跟你走。'],
  ],
};
export const investigationBeatVariants = {
  'read-wrist':base.investigationBeatVariants['read-wrist'],
  'market-broker':{when:(_before,after) => after.escort, beats:[
    ['hero','带我去柜前，原页上的手印我能认。'],
  ]},
  'broker-market':{when:before => before.escort, beats:[
    ['hero','对完了，我跟你回公秤。'],
  ]},
  'invite-parties':{when:before => before.confrontation.offerId !== null, beats:[
    ['hero','契还在我手里。接着说刚才那笔赎价。'],
    ['witch','我把银袋带回来了。'],
  ]},
};

export const investigationLanes = base.investigationLanes;
export const investigationLinks = base.investigationLinks;
export const investigationCards = {...base.investigationCards,
  'clerk-lead':{...base.investigationCards['clerk-lead'],summary:'柜员说拿票询价的人还在集市公秤旁。'},
  'price-agreed':{...base.investigationCards['price-agreed'],title:'公秤前双方议定的赎价',
    summary:'双方同意在公秤称足二两，由持契人亲自收银。'},
  'scale-exchange':{...base.investigationCards['scale-exchange'],summary:'当场称足，持契人亲收后交契，并同意送还。'},
};
export function investigationCard(id, state) {
  if (id === 'price-agreed' && offers[state.confrontation.offerId]?.stage !== 'agreed') return base.investigationCards[id];
}
export function investigationConditions(state) {
  return [...(state.escort && state.position === 'broker' ? ['#with-holder-at-counter'] : []),
    ...(state.attendance.hero && state.attendance.witch ? ['#convened'] : [])];
}

function prompt(lane, id, question, text, showWhen, hideWhen = [], anchor) {
  const [cardId,keyword] = anchor?.split('/') ?? [];
  return {lane,id,question,text,priority:0,showWhen,hideWhen,anchor:anchor ? {cardId,keyword} : null};
}

// Ordered from the latest applicable question to the starting lead, once per lane.
export const investigationLeads = [
  prompt('identity','submit-identity','两处核验齐了，怎样确认本人？','回集市公秤旁，在本人热点提交两处核验。',['archive-match','clinic-match'],['#confirmed'],'archive-match/身份'),
  prompt('identity','compare-face','档案照能和本人对上吗？','在集市找本人，当面比对档案照。',['clinic-match'],['archive-match'],'clinic-match/身份'),
  prompt('identity','find-wrist','施救簿联能和本人对上吗？','回集市找本人，请他出示腕上的一联。',['clinic-record'],['clinic-match'],'clinic-record/乙九'),
  prompt('identity','find-register','腕签能和医棚的记录对上吗？','带着腕签所记的日期和编号去问医棚当班人。',['wrist-tag'],['clinic-match'],'wrist-tag/乙九'),
  prompt('identity','find-rescue','还有谁见过他来到集市？','在集市请本人出示腕签。',['archive-match'],['wrist-tag','clinic-record','clinic-match'],'archive-match/辨貌'),
  prompt('identity','meet-holder','柜员说的询价人是谁？','回集市公秤旁，找本人对照失踪档案照。',['clerk-lead'],['archive-match'],'clerk-lead/询价'),
  prompt('identity','find-holder','在哪里能找到询价人？','到中介所问询价窗口的柜员。',[],['clerk-lead']),
  prompt('account','send-back','交割完成后怎么送还？','在秤旁找已同意的本人，确认送还。',['#exchanged'],[],'scale-exchange/公秤'),
  prompt('account','pay-now','怎样按双方议定的价交割？','在公秤提交已议定的交割。',['#agreed','#convened'],[],'price-agreed/公秤'),
  prompt('account','pay-agreed','怎样按双方议定的价交割？','回公秤，请双方回到原来的秤前。',['#agreed'],[],'price-agreed/公秤'),
  prompt('account','negotiate','双方怎么回应已查实的旧账？','回公秤续谈原争点，向双方出示已经核过的材料。',['#offered',...base.oldAccount],[],'contract-terms/约款'),
  prompt('account','check-at-counter','当日收讫栏记的是什么？','请同来的本人在柜前辨认原页上的手印与票号。',['#offered','ledger-read','#with-holder-at-counter'],['receipt-verified'],'ledger-read/手印'),
  prompt('account','show-copy','本人认得账上的收讫栏吗？','把账页相片带到集市公秤旁，请本人核对。',['#offered','photo-ledger','contract-terms'],['receipt-verified'],'photo-ledger/手印'),
  prompt('account','check-payment','当日收讫栏记的是什么？','从集市带本人去柜前，请他认一认手印和票号。',['#offered','contract-terms','ledger-read'],['receipt-verified','photo-ledger'],'ledger-read/手印'),
  prompt('account','inspect-seal','这笔票在哪里能兑？','依辛七票号查中介柜台的本地印鉴簿。',['#offered','ledger-read'],['seal-checked'],'ledger-read/辛七'),
  prompt('account','open-page','旧账的原页写了什么？','到中介所查付款账页。',['#offered'],['ledger-read']),
  prompt('account','hear-offer','双方愿意怎样当面交割？','双方都在秤前，听听各自的报价条件。',['#confirmed','contract-terms','#convened'],['#offered'],'contract-terms/约款'),
  prompt('account','convene-offer','双方愿意怎样当面交割？','到公秤邀双方到场。',['#confirmed','contract-terms'],['#offered'],'contract-terms/约款'),
  prompt('account','inspect-terms','原契怎么约定？','回集市请本人展开原契。',['clerk-lead'],['contract-terms']),
  prompt('account','ask-number','辛七是谁拿来问过的？','把辛七报给柜员，问问谁来询过价。',['ledger-read'],['clerk-lead'],'ledger-read/辛七'),
  prompt('account','identify-holder','谁能带原契到秤前？','在集市公秤旁核实持契人的身份。',['contract-terms'],['#confirmed'],'contract-terms/约款'),
  prompt('account','visit-counter','她说的结清依据在哪里？','去中介所翻她说的那天的账页。',['witch-claim'],['ledger-read'],'witch-claim/付款账页'),
  prompt('account','start-account','旧账有哪些凭据？','到中介所查付款账页。',[],['ledger-read']),
  prompt('account','follow-ledger','怎样追查这笔旧账？','在集市请持票人展开原契，再到公秤听价。',['ledger-read'],[],'ledger-read/辛七'),
];
