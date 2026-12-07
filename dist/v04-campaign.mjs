import {collectFieldRecord,createFieldHistory} from './field-actions.mjs';
import { collectEvidenceDialogue, forgetRemovedEvidenceDialogue, withSceneContext } from './v04-investigation.mjs';
import {inventoryManifest,transferInventory,validateExchangeItems} from './v03-campaign.mjs';
import {sameJSON} from './v03-engine.mjs';
import {campaignDefinition,legacyCampaignDefinition} from './v04-campaign-data.mjs';
import {startFalseEnding,advanceFalseEnding,falseEndingView,endingActionIds} from './v04-false-ending.mjs';

const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const boundaryLabels = {
  direct:'带物直行',resupply:'回管理局补给',depart:'出发前往下一案',
  finalReturn:'通关归局',restart:'开始下一轮出征',
};
const boundaryDetails = {
  direct:'保留箱中物件和当前次数，进入下一案。',
  resupply:'交回所有随身异界物件，支给件保留并补满次数。确认后停在管理局。',
  depart:'携管理局补给后的手提箱前往下一案。',
  finalReturn:'交回所有随身异界物件，支给件保留并补满次数。确认后结束本轮。',
  restart:'开始一轮新出征，保留已记录的真相进度。',
};

function campaignRules(config,allowAbandon) {
  const routes = new Map(Object.entries(config.routes).map(([profile,order]) => [
    profile,order.map(id => config.stages[id]),
  ]));
  if (!config.id || !routes.has(config.defaultProfile) || !config.requiredFragmentIds.length ||
      config.requiredFragmentIds.some(id => !Object.hasOwn(config.fragments,id))) {
    throw new TypeError('Invalid campaign definition');
  }
  for (const route of routes.values()) {
    if (!route.length || route.some(stage => !stage || !Number.isSafeInteger(stage.eventLimit) || stage.eventLimit < 1)) {
      throw new TypeError('Invalid campaign route');
    }
  }
  const instances = new Map();
  const tokenIds = Object.keys(config.tokens ?? {});
  for (const stage of Object.values(config.stages)) {
    validateExchangeItems(stage.items,config.exchangePoints);
    for (const item of stage.items) {
      if (instances.has(item.instanceId) && !sameJSON(item,instances.get(item.instanceId))) {
        throw new TypeError('Campaign instance definitions differ: '+item.instanceId);
      }
      instances.set(item.instanceId,item);
    }
    if (Object.values(stage.fragmentActions ?? {}).some(id => !Object.hasOwn(config.fragments,id))) {
      throw new TypeError('Unknown campaign fragment');
    }
    for (const {tokenId,kind} of Object.values(stage.tokenActions ?? {})) {
      if (!tokenIds.includes(tokenId) || !['inspect','collect'].includes(kind)) {
        throw new TypeError('Invalid campaign token action');
      }
    }
  }
  for (const id of [config.failureFlashbackId,...Object.values(config.fragments).map(f => f.flashbackId)].filter(Boolean)) {
    if (!Object.hasOwn(config.flashbacks,id)) throw new TypeError('Unknown campaign flashback: '+id);
  }

  const stageAt = s => routes.get(s.profile)[s.caseIndex];
  const nextStage = s => routes.get(s.profile)[s.caseIndex+1];
  const hasFragment = (s,id) => s.truth.fragments.some(row => row.id === id);
  const allFragments = s => config.requiredFragmentIds.every(id => hasFragment(s,id));
  const lookup = (actions,id) => actions && Object.hasOwn(actions,id) ? actions[id] : undefined;
  const tokensUnlocked = s => s.truth.falseEndingUnlocked && s.truth.falseEndingCompleted;
  const allTokens = s => !!s.collectedTokens && tokenIds.every(id => s.collectedTokens.includes(id));
  const seedFor = (seed,runNumber) => (seed+runNumber-1) >>> 0;

  function tokenBlock(s,actionId,token) {
    if (!token) return null;
    if (!s.collectedTokens) return {code:'unavailable',text:'当前没有这项操作。'};
    if (s.collectedTokens.includes(token.tokenId) || s.local.history.includes(actionId)) {
      return {code:'alreadyDone',text:'本轮已完成这项调查。'};
    }
    return null;
  }

  function begin(s,runNumber) {
    const local = routes.get(s.profile)[0].engine.createV03Run(seedFor(s.seed,runNumber));
    const next = {...s,runNumber,caseIndex:0,status:'active',local,reports:[],supplyPoints:0,lastTransition:null};
    // An encounter belongs to this run. Its completion milestone remains in truth across runs.
    delete next.falseEnding;
    if (tokenIds.length && tokensUnlocked(s)) next.collectedTokens = [];
    return next;
  }

  function createV03Run(seed = 0, profile = config.defaultProfile) {
    if (!routes.has(profile)) throw new RangeError('未开放的出征配置');
    return begin({version:config.version,campaignId:config.id,profile,
      seed:Number.isFinite(seed) ? seed >>> 0 : 0,revision:0,history:[],
      truth:{fragments:[],flashbacks:[],falseEndingUnlocked:false,falseEndingCompleted:false}},1);
  }

  function boundaryChoices(s,replaying = false) {
    switch (s.status) {
      case 'awaitingTransition': return nextStage(s) ? ['direct','resupply'] : ['finalReturn'];
      case 'resupply': return ['depart'];
      case 'falseEnding': {
        const stage = config.falseEnding.stages[s.falseEnding.stage];
        // A retired restart is legal only while replaying an existing save.
        const archivedRestart = replaying && stage?.replayRestart === true;
        return stage?.restart || archivedRestart ? ['restart'] : [];
      }
      case 'finished':
      case 'abandoned':
      case 'failed': return ['restart'];
      default: return [];
    }
  }

  function endingChoices(s) {
    if (!config.falseEnding) return [];
    if (s.status === 'finished' && s.truth.falseEndingUnlocked && !s.falseEnding) return ['ending-enter'];
    return s.status === 'falseEnding' ? endingActionIds(s.falseEnding,config.falseEnding) : [];
  }

  function manifest(s,mode) {
    const inventory = inventoryManifest(s.local.items,mode,config.exchangePoints);
    return {mode,actionId:'transition-'+mode,label:boundaryLabels[mode],
      targetLabel:mode === 'direct' ? nextStage(s).title : config.bureau.title,
      nextCaseTitle:nextStage(s)?.title ?? null,...inventory,
      supplyPointsAfter:s.supplyPoints+inventory.supplyPoints};
  }

  function truthView(s) {
    const {fragments,flashbacks,falseEndingUnlocked,falseEndingCompleted} = s.truth;
    return {version:1,fragments:fragments.map(row => ({...row,label:config.fragments[row.id].label})),
      flashbacks:flashbacks.map(row => ({...structuredClone(config.flashbacks[row.id]),...row})),
      milestones:{requiredFragmentCount:config.requiredFragmentIds.length,
        allFragmentsCollected:allFragments(s),
        falseEndingUnlocked,falseEndingCompleted,tokensUnlocked:tokensUnlocked(s),
        trueEndingCompleted:s.truth.trueEndingCompleted === true}};
  }

  function offFieldView(s,ending) {
    const inEnding = s.status === 'falseEnding';
    const {title,description} = inEnding ? ending : config.bureau;
    const id = inEnding ? 'fifth-replacement' : config.bureau.id;
    const finished = s.status === 'finished';
    return {contractVersion:'0.4',caseId:inEnding ? id : null,configId:null,profile:null,title,position:id,
      phase:inEnding ? 'explore' : finished ? 'complete' : 'resupply',description,
      region:{id,nodes:[{id,label:title,x:.5,y:.5,visited:true,description,terminal:finished}],edges:[]},
      elapsed:null,timeLimit:null,parTime:null,firstEntrance:null,actions:[],hotspots:[],
      box:{width:3,height:3,items:structuredClone(s.local.items)},evidence:[],identity:null,report:null};
  }

  function v03View(s) {
    const ending = s.falseEnding ? falseEndingView(s.falseEnding,config.falseEnding) : null;
    const offField = s.status === 'resupply' || s.status === 'finished' || s.status === 'falseEnding';
    const local = offField ? offFieldView(s,ending) : stageAt(s).engine.v03View(s.local);
    const modes = boundaryChoices(s);
    const transitions = modes.map(mode => ({id:'transition-'+mode,type:'transition',entry:'campaign',target:mode,
      label:boundaryLabels[mode],detail:mode === 'restart' && s.collectedTokens
        ? '开始下一轮，四个信物标记将全部熄灭。已记录的真相和信物暗线的开放资格会保留。'
        : boundaryDetails[mode],requiresConfirmation:true,cost:0,
      enabled:true,disabledReason:null,args:{mode}}));
    const storyActions = endingChoices(s).map(id => {
      const action = config.falseEnding.actions[id];
      const label = action.hit ? action.label+' · '+action.hit+'+／'+action.damage+'伤' : action.label;
      return {id,type:'interact',entry:'campaign',target:local.position,label,detail:action.detail,
        cost:action.cost ?? 0,requiresConfirmation:action.requiresConfirmation === true,
        enabled:true,disabledReason:null,args:{}};
    });
    const options = s.status === 'falseEnding' ? [...storyActions,...transitions] : [...transitions,...storyActions];
    const stage = stageAt(s);
    const actions = local.actions.filter(a => !hasFragment(s,lookup(stage.fragmentActions,a.id)) &&
      !tokenBlock(s,a.id,lookup(stage.tokenActions,a.id)));
    const visible = new Set(actions.map(a => a.id));
    const hotspots = local.hotspots.map(p => ({...p,actions:p.actions.filter(id => visible.has(id))}))
      .filter(p => p.actions.length);
    return {...local,publicTitle:offField ? local.title : stage.publicTitle ?? local.title,revision:s.revision,campaignVersion:1,campaignId:s.campaignId,campaignProfile:s.profile,
      campaignTitle:config.title,campaignStatus:s.status,runNumber:s.runNumber,caseIndex:s.caseIndex,
      totalCaseCount:routes.get(s.profile).length,nextCaseTitle:nextStage(s)?.title ?? null,
      reports:structuredClone(s.reports),publicReportTitles:s.reports.map(r=>routes.get(s.profile)[r.caseIndex]?.publicTitle),supplyPoints:s.supplyPoints,
      scoreTotal:s.reports.reduce((total,report) => total+report.breakdown.total,0),
      transitionPreview:s.status === 'awaitingTransition' ? modes.map(mode => manifest(s,mode)) : null,
      lastTransition:structuredClone(s.lastTransition),truth:truthView(s),...(ending ? {falseEnding:ending} : {}),
      ...(s.collectedTokens ? {runTokens:{slots:tokenIds.map(id => ({id,label:config.tokens[id].label,
        lit:s.collectedTokens.includes(id)})),allCollected:allTokens(s)}} : {}),
      hotspots,actions:[...actions,...options]};
  }

  function enterNext(s,items) {
    const local = nextStage(s).engine.createV03Run(s.local.seed);
    // Case facts reset. Bring the actual packed instances and issuance history forward.
    const taken = [...new Set([...s.local.taken,...s.local.items.map(i => i.instanceId)])];
    return {...s,caseIndex:s.caseIndex+1,status:'active',local:{...local,items,taken}};
  }

  function transition(s,mode) {
    if (mode === 'depart') return enterNext(s,s.local.items);
    const receipt = manifest(s,mode);
    const items = transferInventory(s.local.items,receipt);
    const prepared = {...s,supplyPoints:receipt.supplyPointsAfter,lastTransition:{...receipt,revision:s.revision+1}};
    if (mode === 'direct') return enterNext(prepared,items);
    const final = mode === 'finalReturn';
    const unlock = final && allFragments(s);
    return {...prepared,status:final ? 'finished' : 'resupply',local:{...s.local,items},
      truth:{...s.truth,falseEndingUnlocked:s.truth.falseEndingUnlocked || unlock}};
  }

  function commit(s,next,command) {
    return {...next,revision:s.revision+1,history:[...s.history,structuredClone(command)]};
  }

  function recordTruth(s,fragmentId,flashbackId) {
    const stamp = {runNumber:s.runNumber,caseIndex:s.caseIndex,revision:s.revision};
    let {fragments,flashbacks} = s.truth;
    if (fragmentId && !hasFragment(s,fragmentId)) {
      fragments = [...fragments,{id:fragmentId,...stamp}];
    }
    if (flashbackId && !flashbacks.some(row => row.id === flashbackId)) {
      flashbacks = [...flashbacks,{id:flashbackId,fragmentId:fragmentId ?? null,...stamp}];
    }
    return {...s,truth:{...s.truth,fragments,flashbacks}};
  }

  function step(s,input,restart = begin,replaying = false,recordField = false) {
    if (!object(input) || input.revision !== s.revision) {
      return {reason:{code:'staleRevision',text:'请刷新当前操作。'}};
    }
    const {type,actionId,args = {},revision} = input;
    const command = {type,actionId,args,revision};
    if (allowAbandon && type==='withdraw' && actionId==='withdraw-run' && object(args) && !Object.keys(args).length &&
        !['finished','abandoned'].includes(s.status)) {
      const checkpoint = {...begin(s,s.runNumber),status:'abandoned'};
      return {state:commit(s,checkpoint,command)};
    }
    if (type === 'transition') {
      const mode = args?.mode;
      if (!boundaryChoices(s,replaying).includes(mode) || actionId !== 'transition-'+mode) {
        return {reason:{code:'unavailable',text:'当前出征阶段没有这项转场。'}};
      }
      if (!object(args) || Object.keys(args).length !== 1) {
        return {reason:{code:'invalidArgs',text:'转场仅接受所选方式。'}};
      }
      const next = mode === 'restart' ? restart(s,s.runNumber+1) : transition(s,mode);
      if (next.version !== s.version) command.upgradeTo = next.version;
      return {state:commit(s,next,command)};
    }
    if (type === 'interact' && endingChoices(s).includes(actionId)) {
      if (!object(args) || Object.keys(args).length) {
        return {reason:{code:'invalidArgs',text:'替换关行动不接受附加参数。'}};
      }
      const ending = actionId === 'ending-enter'
        ? startFalseEnding(seedFor(s.seed,s.runNumber),config.falseEnding,allTokens(s))
        : advanceFalseEnding(s.falseEnding,actionId,config.falseEnding);
      const completed = ending.stage === 'completed';
      const status = completed || ending.stage === 'withdrawn' ? 'finished' : 'falseEnding';
      let truth = s.truth;
      if (completed) truth = {...truth,falseEndingCompleted:true};
      if (config.falseEnding.stages[ending.stage]?.trueEndingComplete === true) {
        truth = {...truth,trueEndingCompleted:true};
      }
      return {state:commit(s,{...s,status,falseEnding:ending,truth},command)};
    }
    if (s.status !== 'active') return {reason:{code:'unavailable',text:'请从当前阶段的出征选项继续。'}};
    const stage = stageAt(s);
    const fragmentId = lookup(stage.fragmentActions,actionId);
    if (hasFragment(s,fragmentId)) return {reason:{code:'alreadyDone',text:'这条真相碎片已记录。'}};
    const token = lookup(stage.tokenActions,actionId);
    const blocked = tokenBlock(s,actionId,token);
    if (blocked) return {reason:blocked};
    const result = stage.engine.v03Dispatch(s.local,{...command,revision:s.local.revision},{recordField});
    if (!result.ok) return {reason:result.reason};
    const local = result.state;
    const complete = local.phase === 'complete';
    const failed = local.phase === 'failed';
    let next = commit(s,{...s,local,status:complete ? 'awaitingTransition' : failed ? 'failed' : 'active'},command);
    if (complete) {
      const report = {...result.view.report,caseIndex:s.caseIndex,title:result.view.title,
        revision:next.revision,evidence:result.view.evidence};
      next = {...next,reports:[...s.reports,report]};
    }
    if (!failed && token?.kind === 'collect') next.collectedTokens = [...s.collectedTokens,token.tokenId];
    if (failed) next = recordTruth(next,null,config.failureFlashbackId);
    else if (fragmentId) next = recordTruth(next,fragmentId,config.fragments[fragmentId].flashbackId);
    const context = {revision:next.revision,caseIndex:s.caseIndex,
      caseId:result.view.caseId,configId:result.view.configId,runNumber:s.runNumber};
    const scene = withSceneContext(result.scene,context) ?? null;
    return {state:next,message:result.message,scene,
      ...(result.fieldRecord ? {fieldRecord:{...result.fieldRecord,revision:next.revision,
        scene:withSceneContext(result.fieldRecord.scene,context)}} : {})};
  }

  function eventLimit(profile) {
    const route = routes.get(profile);
    // Story scenes are traversed once per encounter. Entry and ending/withdrawal each cost one command.
    const intermediate = Object.values(config.falseEnding?.stages ?? {}).filter(stage =>
      Object.values(stage.choices ?? {}).some(next => next !== 'completed' && next !== 'withdrawn'));
    const ending = config.falseEnding ? config.falseEnding.timeLimit+2+intermediate.length : 0;
    return ending+2*route.length+Number(!!allowAbandon)+route.reduce((sum,stage) => sum+stage.eventLimit,0);
  }
  return {createV03Run,v03View,step,begin,eventLimit};
}

function campaignRuntime(config,legacyConfig,allowAbandon=false) {
  const current = campaignRules(config,allowAbandon);
  const legacy = legacyConfig && campaignRules(legacyConfig,allowAbandon);
  const rulesFor = s => legacy && s.version === legacyConfig.version ? legacy : current;
  const v03View = s => rulesFor(s).v03View(s);

  // Preserve old runs, including restarts that happened in the three-case version.
  // Only a legal restart issued after upgrading can introduce this replay boundary.
  function upgrade(s,runNumber) {
    return current.begin({...s,version:config.version},runNumber);
  }

  function v03Dispatch(s,command) {
    const rules = rulesFor(s);
    const {state,scene,reason,message} = rules.step(s,command,rules === legacy ? upgrade : undefined);
    if (!state) return {ok:false,state:s,view:v03View(s),reason};
    const view = v03View(state);
    return {ok:true,state,view,reason:null,scene,
      flashbacks:view.truth.flashbacks.filter(row => row.revision === state.revision),
      ...(message ? {message} : {})};
  }

  // Rebuild from the opening. Only this history path enables retired, replay-only choices.
  function* historySteps(saved,profile,recordField=false) {
    if (!object(saved) || (saved.version !== config.version && (!legacy || saved.version !== legacyConfig.version)) ||
        saved.campaignId !== config.id || (profile !== undefined && saved.profile !== profile) ||
        !Object.hasOwn(config.routes,saved.profile) ||
        saved.seed !== (saved.seed >>> 0) || !Number.isSafeInteger(saved.runNumber) || saved.runNumber < 1 ||
        !Array.isArray(saved.history) || saved.history.length !== saved.revision) return;
    const rules = rulesFor(saved);
    const maxEvents = Math.max(rules.eventLimit(saved.profile),legacy?.eventLimit(saved.profile) ?? 0);
    if (saved.runNumber > saved.revision+1 || saved.revision > maxEvents*saved.runNumber) return;
    const upgradeIndex = saved.history.findIndex(command => command?.upgradeTo === config.version);
    if (upgradeIndex >= 0 && (!legacy || rules === legacy)) return;
    const initial = upgradeIndex >= 0 ? legacy : rules;
    let state = initial.createV03Run(saved.seed,saved.profile);
    yield {state,scene:null};
    for (const command of saved.history) {
      const boundary = state.revision === upgradeIndex;
      const result = rulesFor(state).step(state,command,boundary ? upgrade : undefined,true,recordField);
      if (!result.state || !sameJSON(result.state.history.at(-1),command)) return;
      state = result.state;
      yield result;
    }
  }

  function replay(raw,profile,reviewRevision) {
    try {
      const saved = typeof raw === 'string' ? JSON.parse(raw) : raw;
      let state;
      let scene = null;
      const fieldHistory = reviewRevision === 'field' ? createFieldHistory() : null;
      for (const step of historySteps(saved,profile,!!fieldHistory)) {
        const before = state;
        state = step.state;
        if (state.revision === reviewRevision) scene = step.scene ?? null;
        if (fieldHistory && state.runNumber === saved.runNumber && state.caseIndex === saved.caseIndex) {
          forgetRemovedEvidenceDialogue(fieldHistory.evidence,before?.local?.evidence,state.local?.evidence);
          collectEvidenceDialogue(fieldHistory.evidence,step.scene);
          collectFieldRecord(fieldHistory,step.fieldRecord);
        }
      }
      return state && sameJSON(saved,state) ? {state,scene,fieldHistory} : null;
    } catch {
      return null;
    }
  }

  const engine = {createV03Run:current.createV03Run,v03View,v03Dispatch,
    loadV03Save:(raw,profile) => replay(raw,profile)?.state ?? null,
    reviewField:state => replay(state,state?.profile,'field')?.fieldHistory ?? createFieldHistory(),
    v04Review:(state,revision) => Number.isInteger(revision) && revision >= 1 && revision <= state?.revision
      ? replay(state,state.profile,revision)?.scene ?? null : null,
  };
  return {engine,historySteps};
}

export function createCampaignEngine(config,legacyConfig,allowAbandon=false) {
  return campaignRuntime(config,legacyConfig,allowAbandon).engine;
}

// Offline comparison needs every checkpoint. Ordinary sessions expose only the engine.
export function createCampaignHistoryReader(config,legacyConfig) {
  const {engine,historySteps} = campaignRuntime(config,legacyConfig);
  return function* checkpoints(saved,profile) {
    for (const {state,scene} of historySteps(saved,profile)) yield {state,view:engine.v03View(state),scene:scene ?? null};
  };
}

export const V04_CAMPAIGN_PROFILES = Object.freeze(Object.keys(campaignDefinition.routes));
export function v04CampaignSaveKeyForProfile(profile) {
  return V04_CAMPAIGN_PROFILES.includes(profile) ? 'summoning-prototype-v04:campaign:'+profile : null;
}
export const {
  createV03Run:createV04CampaignRun, v03View:v04CampaignView, v03Dispatch:v04CampaignDispatch,
  loadV03Save:loadV04CampaignSave, v04Review:v04CampaignReview,
} = createCampaignEngine(campaignDefinition,legacyCampaignDefinition);
