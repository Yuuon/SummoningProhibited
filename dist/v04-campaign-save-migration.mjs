import {sameJSON} from './v03-engine.mjs';
import {createCampaignEngine,createCampaignHistoryReader,loadV04CampaignSave} from './v04-campaign.mjs';
import {campaignDefinition,legacyCampaignDefinition,createSharedRuntimeCampaignDefinition} from './v04-campaign-data.mjs';
import {desireAccountRuntimePack} from './v04-desire-account-runtime-case.mjs';
import {sameActionChoices,sameDesireCaseState} from './v04-desire-save-migration.mjs';

const four = createSharedRuntimeCampaignDefinition(desireAccountRuntimePack);
const three = createSharedRuntimeCampaignDefinition(desireAccountRuntimePack,{threeCase:true});
// Imports and target slots share these replay rules, including the historical three-case order.
export const createConvertedCampaignEngine = () => createCampaignEngine(four,three,true);

const sourceCheckpoints = createCampaignHistoryReader(campaignDefinition,legacyCampaignDefinition);
const targetCheckpoints = createCampaignHistoryReader(four,three);
const newUpgradable = createConvertedCampaignEngine();
const supportedStatuses = new Set(['active','failed','awaitingTransition','resupply','finished','falseEnding']);
const viewFields = ['caseIndex','totalCaseCount','nextCaseTitle','transitionPreview','scoreTotal',
  'elapsed','position','identity','evidence','confrontation','truth','falseEnding','runTokens'];
const fail = (code,revision) => ({ok:false,code,...(revision === undefined ? {} : {revision})});

function comparableLocal({items,...other}) {
  return {...other,items:items.map(({useUnit,useLabel,...fields}) => fields)};
}

function sameCheckpoint(old,current,verifyFieldScenes) {
  const {local:source,version,history,...outer} = old.state;
  const {local:target,version:nextVersion,history:nextHistory,...nextOuter} = current.state;
  const isThree = version === legacyCampaignDefinition.version;
  if (nextVersion !== (isThree ? three : four).version || history.length !== nextHistory.length ||
      !sameJSON(outer,nextOuter) || source.configId !== target.configId) return false;

  // Equal outer state covers every report and its evidence, stock transfer, supply
  // balance, accumulated truth, encounter, and presence/absence of this run's flags.
  if (!viewFields.every(key => sameJSON(old.view[key],current.view[key]))) return false;
  // During the ending, the encounter and RNG are in the outer state. Also verify
  // the live choices at each replayed frame, including the terminal frame's empty list.
  if (outer.status === 'falseEnding' && (!old.view.falseEnding ||
      !sameJSON(old.view.actions,current.view.actions))) return false;
  const route = (isThree ? legacyCampaignDefinition : campaignDefinition).routes[outer.profile];
  if (route[outer.caseIndex] === 'desire') {
    return sameDesireCaseState(source,target) && (!verifyFieldScenes || sameJSON(old.scene,current.scene));
  }
  return sameJSON(source,comparableLocal(target));
}

/** Return a cold-verified independent save, or a recovery code with no target state. */
export function migrateV04CampaignSave(raw,profile) {
  if (typeof raw !== 'string') return fail('invalidSource');
  let input;
  try { input = JSON.parse(raw); } catch { return fail('invalidSource'); }
  if (![campaignDefinition.version,legacyCampaignDefinition.version].includes(input?.version) ||
      input.campaignId !== campaignDefinition.id) return fail('unsupportedSource');
  if (typeof profile !== 'string' || !Object.hasOwn(campaignDefinition.routes,profile) ||
      input.profile !== profile) return fail('profileMismatch');

  const saved = loadV04CampaignSave(raw,profile);
  if (!saved) return fail('invalidHistory');
  if (!supportedStatuses.has(saved.status)) return fail('unsupportedCheckpoint');

  try { return convertVerifiedCampaign(saved); }
  catch { return fail('verificationFailed'); }
}

function convertVerifiedCampaign(saved) {
  const {profile} = saved;
  // The outer ledger records the exact args even when a case-local history only
  // recorded the action id. Never infer a missing target from today's inventory.
  const targetLedger = {...saved,
    version:saved.version === legacyCampaignDefinition.version ? three.version : four.version,
    history:saved.history.map(command => command.upgradeTo === campaignDefinition.version
      ? {...command,upgradeTo:four.version} : command),
  };
  const source = sourceCheckpoints(saved,profile);
  const target = targetCheckpoints(targetLedger,profile);
  const fieldSave = saved.status === 'active' || saved.status === 'failed';
  let old, current;
  for (let revision = 0; revision <= saved.revision; revision++) {
    old = source.next().value;
    if (!old) return fail('unsupportedHistoricalStep',revision);
    current = target.next().value;
    if (!current) return fail('unsupportedTargetStep',revision);
    if (!sameCheckpoint(old,current,fieldSave)) return fail('effectMismatch',revision);
  }
  if (!sameJSON(old.state,saved)) return fail('invalidHistory');
  if (fieldSave) {
    const fields = ['description','hotspots','investigation','phase','report','timeLimit','parTime'];
    if (!fields.every(key => sameJSON(old.view[key],current.view[key])) ||
        !sameActionChoices(old.view.actions,current.view.actions,old.view.hotspots)) return fail('effectMismatch',saved.revision);
  }
  const targetRaw = JSON.stringify(current.state);
  const rebuilt = newUpgradable.loadV03Save(targetRaw,profile);
  if (!rebuilt || !sameJSON(rebuilt,current.state)) return fail('invalidReadback');
  return {ok:true,state:rebuilt,raw:targetRaw};
}

export {migrateV04CampaignSave as migrateCampaignBoundarySave};
