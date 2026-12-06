import stageTwo from './v03-stage2.json' with {type:'json'};
import {createV03Engine} from './v03-engine.mjs';
import expedition from './v04-expedition-case.mjs';
import * as desire from './v04-desire-confrontation-case.mjs';
import {title as desireTitle,timeLimit as desireTimeLimit} from './v04-desire-case.mjs';
import {createDesireCaseEngine} from './v04-desire.mjs';
import {clamp,gaugeExchangePoints,reformPack,reformProfiles} from './v04-reform-case.mjs';
import lost from './v04-lost-case.mjs';
import {withTokenNodes,tokenActionMap,tokenDefinitions} from './v04-token-nodes.mjs';
import {recognitionDefinition} from './v04-false-ending.mjs';
import {defenseApproach} from './v04-true-ending.mjs';

const camera = stageTwo.camera;
const warrant = {itemId:'royal-warrant',instanceId:'royal-warrant',label:'王室手谕',origin:'world',
  story:true,width:1,height:1,rotatable:false,maxUses:null,
  detail:'王室发给核办分赏旧案的原件，可请异地行会按本地规矩协助核账。'};
const warrantProtocol = 'inspect-accounts-by-warrant';
const tool = (item,protocol) => ({instanceId:item.instanceId,protocol,removeWhenEmpty:false});
const thought = 'investigator';

const expeditionInventory = {
  items:[camera,clamp,warrant],initial:[camera.instanceId,clamp.instanceId],discardable:[warrant.instanceId],
  endpoints:[],tools:[tool(camera,'photograph')],
  targets:[{id:'scribe',at:'Z01B',label:'王室分赏令',protocol:'photograph'}],
};
const expeditionAdditions = [
  {id:'shoot-royal-pledge',at:'Z01B',target:'scribe',type:'use',instanceId:camera.instanceId,
    cost:stageTwo.photoCost,requires:['royal-pledge'],grant:'photo-royal-pledge',label:'留存分赏令影像',
    detail:'拍下盖印分赏令，耗用一张相纸。'},
  {id:'take-royal-warrant',at:'Z06',target:'quartermaster',type:'pickup',instanceId:warrant.instanceId,
    cost:1,requires:['issued-order'],visibleIf:['issued-order'],label:'签领王室手谕原件',
    requiresConfirmation:true,detail:'军需官按发文号登记领用。这道手谕准持件人到行会柜前核办外来者旧账，原件随身。'},
  {id:'return-royal-warrant',at:'Z06',target:'quartermaster',type:'discard',instanceId:warrant.instanceId,
    cost:0,label:'把手谕交还档房',requiresConfirmation:true,detail:'原件交还档房，发文簿保留签领记录。'},
];
const photo = {id:'photo-royal-pledge',kind:'fact',source:'posted-edict',sourceLabel:'兵营门口王室分赏令',
  label:'王室分赏令影像',text:'可读出原令上列的分赏对象及缴获来源。仅保留纸面内容。',
  role:'photo',derivedFrom:'royal-pledge',capabilities:['paper.wording']};
const expeditionInvestigation = expedition.investigation;
const expeditionPack = {...expedition,configId:'expedition-self-interested-cycle',inventory:expeditionInventory,
  actions:[...expedition.actions,...expeditionAdditions],evidence:[...expedition.evidence,photo],
  hotspots:Object.fromEntries(Object.entries(expedition.hotspots).map(([at,points]) =>
    [at,points.map(p => ({...p,actions:[...p.actions,...expeditionAdditions.filter(a => a.at === at && a.target === p.id).map(a => a.id)]}))])),
  investigation:{...expeditionInvestigation,
    investigationCards:{...expeditionInvestigation.investigationCards,
      [photo.id]:{lane:'terms',title:photo.label,summary:photo.text,keywords:[photo.label]}},
    investigationBeats:{...expeditionInvestigation.investigationBeats,
      'shoot-royal-pledge':[[thought,'盖印和分赏条款都拍进去了。']],
      'take-royal-warrant':[['quartermaster','我把领用号写上了。到别处查账，仍要照人家当地的规矩。']],
      'return-royal-warrant':[['quartermaster','原件收回了。我在领用栏上记一笔。']],
    },
    investigationBackdrops:{...expeditionInvestigation.investigationBackdrops,
      'shoot-royal-pledge':expeditionInvestigation.investigationBackdrops['read-royal-pledge'],
      'take-royal-warrant':expeditionInvestigation.investigationBackdrops['verify-order-dispatch'],
      'return-royal-warrant':expeditionInvestigation.investigationBackdrops['verify-order-dispatch'],
    },
  },
};

const useWarrant = {id:'use-royal-warrant',at:'broker',hotspot:'clerk',target:'account-counter',
  type:'use',instanceId:warrant.instanceId,cost:1,visibleIf:'witch-claim',hiddenIf:'ledger-read',
  grant:'ledger-read',alsoGrant:['seal-checked'],label:'出示王室手谕，请柜员联查账页与印鉴',
  detail:'按付款日期在柜前调出账页，再依票号与本地印鉴簿逐项核对。原件仍由你保管。',
  timeReason:'剩余时间不足以在柜前完成两份材料的核对。',requiresConfirmation:true};
const warrantTarget = {id:useWarrant.target,at:useWarrant.at,label:'中介所核账窗口',protocol:warrantProtocol};
const warrantBeats = [
  ['clerk','这份手谕写的是替外来人核办旧账。报个日期，我把那日账页和本地印鉴簿都翻出来。'],
  ['clerk','原页列现银一两和辛七兑票二两。对过了，本地印鉴簿没有印主。'],
  ['investigator','我把两处查到的内容分别记下。收讫手印还得请本人认。'],
];
function withWarrantInventory(inventory) {
  return {...inventory,items:[...inventory.items,warrant],tools:[...inventory.tools,tool(warrant,warrantProtocol)],
    targets:[...inventory.targets,warrantTarget]};
}
const desirePack = {...desire,title:desireTitle,publicTitle:'欲望',timeLimit:desireTimeLimit,configId:'desire-self-interested-cycle',
  inventory:withWarrantInventory(desire.inventory),interactions:[...desire.interactions,useWarrant],
  investigationBeats:{...desire.investigationBeats,[useWarrant.id]:warrantBeats},
};

function runtimeDesireStage(pack) {
  const {hotspot,visibleIf,hiddenIf,timeReason,...action} = useWarrant;
  const {configId} = desirePack;
  const {fieldOffers} = pack;
  const {witnessedExchange} = fieldOffers;
  const points = pack.hotspots[action.at];
  if (!points?.some(point => point.id === hotspot)) throw new TypeError('Missing campaign extension hotspot');
  return {...pack,version:'v04-desire-account-runtime-campaign-1',configId,
    fieldOffers:{...fieldOffers,witnessedExchange:{...witnessedExchange,
      reporting:{...witnessedExchange.reporting,configId}}},
    inventory:withWarrantInventory(pack.inventory),
    actions:[...pack.actions,{...action,entry:'hotspot',visibleIf:[visibleIf],visibleWhen:{excludes:[hiddenIf]},
      checkPrerequisitesBeforeTime:true,publicHints:{insufficientTime:timeReason,
        invalidArgs:'请使用当前动作所列的目标与核验记录。'}}],
    hotspots:{...pack.hotspots,[action.at]:points.map(point =>
      point.id === hotspot ? {...point,actions:[...point.actions,action.id]} : point)},
    investigation:{...pack.investigation,
      evidenceDialogueCuts:{...pack.investigation.evidenceDialogueCuts,[action.id]:{
        'ledger-read':[0,2],'seal-checked':[1,2],
      }},
      investigationBeats:{...pack.investigation.investigationBeats,[action.id]:warrantBeats}},
  };
}

const fragmentId = 'return-ring-reflection';
const readFragment = {id:'inspect-return-ring-reflection',at:'control',target:'return-ring-reflection',cost:1,
  entry:'hotspot',visibleIf:['condition'],label:'察看检修空转后的环壁倒影',
  detail:'调压验证后，机房铜壁上留着一瞬重叠的倒影。'};
function withFragment(pack) {
  return {...pack,actions:[...pack.actions,readFragment],
    hotspots:{...pack.hotspots,[readFragment.at]:[...pack.hotspots[readFragment.at],
      {id:readFragment.target,label:'环壁倒影',kind:'plinth',u:.82,v:.48,mode:'visible',actions:[readFragment.id]}]},
  };
}
// Keep the published route and its original case data available for command-history replay.
function configureStages(fourCases,{first,second,secondEngine}) {
  function stage(key,base,createEngine,eventLimit,extras) {
    const pack = fourCases ? withTokenNodes(base,key) : base;
    return {title:pack.title,publicTitle:pack.publicTitle ?? pack.title,items:pack.inventory.items,engine:createEngine(pack),eventLimit,
      ...(fourCases ? {tokenActions:tokenActionMap(key)} : {}),...extras};
  }

  const stages = {
    expedition:stage('expedition',first,createV03Engine,first.timeLimit+2),
    desire:stage('desire',second,secondEngine,second.timeLimit+2),
  };
  for (const profile of reformProfiles) {
    const pack = withFragment(reformPack(profile));
    stages['reform-'+profile] = stage('reform',pack,createV03Engine,pack.timeLimit+1,{
      fragmentActions:{[readFragment.id]:fragmentId},
    });
  }
  if (fourCases) stages.lost = stage('lost',lost,createV03Engine,lost.timeLimit+2);
  return stages;
}

const publishedStages = {first:expeditionPack,second:desirePack,secondEngine:createDesireCaseEngine};

export const legacyCampaignDefinition = {
  id:'field-cycle',version:'v04-campaign-s1',title:'异世界召唤？禁止！ · 三案出征',
  defaultProfile:'justice',
  routes:Object.fromEntries(reformProfiles.map(profile => [profile,['expedition','desire','reform-'+profile]])),
  stages:configureStages(false,publishedStages),
  exchangePoints:{[warrant.itemId]:2,gauge:gaugeExchangePoints},
  bureau:{id:'bureau',title:'时空管理局',
    description:'管理局收下本次交回的异界物件，并补满随身支给件的可用次数。'},
  // Prototype balance for the fifth-stage replacement. Narrative follows the ending outline.
  falseEnding:{
    timeLimit:30,playerHealth:6,downCost:8,recoverHealth:3,
    rulesText:'试作规则：每回合耗时 1。你先投骰，敌人仍能行动时反击。敌方掷出 3 点及以上造成 2 点伤害。倒地再耗 8 时恢复，敌伤保留；时间耗尽须撤回。',
    enemies:{
      summoner:{title:'流浪的召唤者',health:4,nextStage:'seal',description:'穿过异世界的街廊，你遇到了那位一直在不同世界尝试召唤的流浪者。'},
      seal:{title:'失控的封印物',health:6,nextStage:'commendation',description:'流浪的召唤者已经倒下。接下来要对付的是失控的封印物。'},
    },
    stages:{
      commendation:{title:'管理局的嘉奖',choices:{'ending-wake':'completed'},description:'失控的封印物被击败了。时空管理局嘉奖了你。你却感到一阵莫名的空虚。'},
      completed:{title:'又是第一天',description:'第二天醒来，你又回到了出征开始的时间点。前四关的四件信物暗线将从下一轮出征起开放。'},
      exhausted:{title:'行动时间耗尽',choices:{'ending-withdraw':'withdrawn'},description:'替换关的行动时间已经耗尽。本轮调查到此为止。'},
      withdrawn:{title:'已撤回管理局',description:'本轮的替换关行动结束。再度出征并完成归局后，可以重新挑战。'},
    },
    actions:{
      'ending-enter':{label:'进入第五关替换关',detail:'异世界的街廊与管理局的走廊重合。沿着重叠的通路，可以进入第五关替换关。',requiresConfirmation:true},
      'ending-strike':{label:'普通攻击',detail:'耗时 1，掷出 3 点及以上命中，造成 2 点伤害。',hit:3,damage:2,cost:1},
      'ending-heavy':{label:'重击',detail:'耗时 1，掷出 5 点及以上命中，造成 4 点伤害。',hit:5,damage:4,cost:1},
      'ending-wake':{label:'迎接次日',detail:'醒来并记录这次结局。',requiresConfirmation:true},
      'ending-withdraw':{label:'撤回管理局',detail:'保存本次撤回记录。'},
    },
  },
  fragments:{[fragmentId]:{label:'重叠的接收环',flashbackId:'return-ring'}},
  requiredFragmentIds:[fragmentId],
  failureFlashbackId:'first-expiry',
  flashbacks:{
    'return-ring':{title:'重叠的接收环',beats:[
      {mode:'thought',speakerId:thought,speakerLabel:'调查员',text:'铜壁里那排回程灯，怎么和管理局走廊一模一样？'},
      {mode:'thought',speakerId:thought,speakerLabel:'调查员',text:'灯后面还有一扇门。有人从里面敲了两下。'},
    ]},
    'first-expiry':{title:'停在原刻的钟',beats:[
      {mode:'thought',speakerId:thought,speakerLabel:'调查员',text:'钟针停了。我记得有人隔着门叫我回家。'},
    ]},
  },
};

const legacyEnding = legacyCampaignDefinition.falseEnding;
export const campaignDefinition = {
  ...legacyCampaignDefinition,
  version:'v04-campaign-s2',title:'异世界召唤？禁止！ · 四案出征',
  routes:Object.fromEntries(reformProfiles.map(profile =>
    [profile,[...legacyCampaignDefinition.routes[profile],'lost']])),
  stages:configureStages(true,publishedStages),tokens:tokenDefinitions,
  falseEnding:{...legacyEnding,
    stages:{...legacyEnding.stages,...recognitionDefinition.stages,...defenseApproach.stages,
      cooperation:{...recognitionDefinition.stages.cooperation,choices:defenseApproach.cooperationChoices}},
    enemies:{...legacyEnding.enemies,...defenseApproach.enemies},
    actions:{...legacyEnding.actions,...recognitionDefinition.actions,...defenseApproach.actions}},
};

// New histories share the physical instance definitions when crossing case boundaries.
export function createSharedRuntimeCampaignDefinition(desireAccountRuntimePack,{threeCase=false} = {}) {
  const sharedItems = new Map(desireAccountRuntimePack.inventory.items.map(item => [item.instanceId,item]));
  const first = {...expeditionPack,inventory:{...expeditionInventory,
    items:expeditionInventory.items.map(item => sharedItems.get(item.instanceId) ?? item)}};
  const base = threeCase ? legacyCampaignDefinition : campaignDefinition;
  return {...base,version:threeCase ? 'v04-campaign-runtime-three-1' : 'v04-campaign-runtime-1',
    stages:configureStages(!threeCase,{first,second:runtimeDesireStage(desireAccountRuntimePack),secondEngine:createV03Engine})};
}
