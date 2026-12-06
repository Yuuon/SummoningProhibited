import {investigationWording,selectionFeedback} from './v1-journal.mjs';
import {createRun,dispatch,loadSave,saveKeyForProfile} from './game.mjs';
import {createV03Engine,sameJSON} from './v03-engine.mjs';
import {reformPack,reformProfiles} from './v04-reform-case.mjs';
import {gradeReport} from './v1-settlement.mjs';
import {ferryHandoff,ferryCrossingPack} from './v1-ferry-crossing.mjs';
import {createHandoffContinuation,filedCheckpointField} from './v1-handoff-continuation.mjs';
import {matchesLateReformSnapshot} from './v1-reform-late-proof.mjs';
import {parseSnapshot} from './v1-save-json.mjs';

const fail = code => ({ok:false,code});

/** Offline reader. A checkpoint is bound to the exact original slot, bytes and home marker. */
export function createReformCheckpointReader(profile) {
  if (!reformProfiles.includes(profile)) return null;
  const saveKey = saveKeyForProfile(profile);
  const pack = {...reformPack(profile,investigationWording),version:'v1-reform-checkpoint-1'};
  pack.settlement = pack.start;
  pack.scoringPolicy = {id:'v1-grades',tiers:['optimal','other'],report:(action,elapsed,state) => {
    const source = JSON.parse(state.checkpoint.rawSave);
    const effects = action.endingPresentation.localConsequences;
    return gradeReport(pack.title,{fights:source.fights,relation:source.relation+effects.relation,
      exposure:source.exposure+effects.exposure},elapsed,action.ending === 'optimal',action.outcome.result);
  }};
  const engine = createV03Engine(pack,undefined,checkpoint => verify(checkpoint).state);

  const investigation = new Map([...pack.edges,...pack.actions.filter(a => a.ending || a.grant || a.wait || a.identify)]
    .map(action => [action.id,action]));

  function readSource(checkpoint) {
    if (!checkpoint || !sameJSON(Object.keys(checkpoint).sort(),['homeMode','rawSave','saveKey']) ||
        checkpoint.saveKey !== saveKey) return fail('sourceSlotMismatch');
    if (![null,'saved','idle'].includes(checkpoint.homeMode)) return fail('unsupportedHomeMode');
    const parsed = parseSnapshot(checkpoint.rawSave);
    if (!parsed.ok) return parsed;
    const source = parsed.value;
    if (!loadSave(checkpoint.rawSave)) return fail('unreadableSource');
    if (source.reform !== profile) return fail('sourceProfileMismatch');

    const initial = createRun(source.seed,source.wallet,profile);
    if (!sameJSON(Object.keys(source).sort(),Object.keys(initial).sort())) return fail('unexpectedSnapshotFields');
    return {ok:true,source,initial};
  }

  function verify(checkpoint,read = readSource(checkpoint)) {
    if (!read.ok) return read;
    const {source,initial} = read;
    if (source.paid || source.phase === 'resupply') return fail('unsupportedSettlement');
    // Compare the parsed original, never the loader's normalized return value.
    if (!sameJSON(source,initial) && !sameJSON(source,dispatch(initial,{type:'act',id:'reform-poster'}))) {
      return fail(source.time >= pack.timeLimit-1 ? 'noncanonicalOpening' : 'unprovenCheckpoint');
    }
    const state = {...engine.createV03Run(source.seed),checkpoint:{...checkpoint},wallet:source.wallet,
      elapsed:pack.timeLimit-source.time,evidence:[...source.evidence]};
    return {ok:true,state};
  }

  function validSuffix(state) {
    return Array.isArray(state?.history) && state.history.length <= pack.timeLimit+1 &&
      state.history.every(entry => investigation.has(entry?.id ?? entry));
  }

  function restore(value) {
    return validSuffix(value) ? engine.loadV03Save(value) : null;
  }

  function convert(checkpoint) {
    const read = readSource(checkpoint);
    if (!read.ok) return read;
    if (read.source.phase === 'resupply' || read.source.caseIndex === 1 || read.source.paid) {
      return matchesLateReformSnapshot(read.source) ? {ok:true,anchor:read.source,profile} : fail('unprovenCheckpoint');
    }
    const proof = verify(checkpoint,read);
    if (!proof.ok) return proof;
    const raw = JSON.stringify(proof.state);
    const state = restore(JSON.parse(raw));
    return state && sameJSON(state,proof.state) ? {ok:true,raw,state} : fail('invalidReadback');
  }

  function advance(state,command) {
    const rule = investigation.get(command?.actionId);
    if (!rule) return fail('unsupportedContinuation');
    const result = engine.v03Dispatch(state,command);
    const projected = view(result.state);
    if (!result.ok) return {...result,reason:selectionFeedback(pack.identityRule,state,rule,command.args,result.reason),view:projected};
    return {...result,message:projected.notice,view:projected};
  }

  function view(state) {
    const native = engine.v03View(state);
    const last = state.history.at(-1);
    const exhausted = state.phase === 'failed';
    const notice = exhausted ? investigationWording.expired : last ? investigation.get(last.id ?? last).notice :
      JSON.parse(state.checkpoint.rawSave).notice;
    const actions = native.actions.map(a => {
      const rule = investigation.get(a.id);
      if (!rule) return {...a,enabled:false,disabledReason:{code:'unsupportedContinuation',text:'这项行动尚未承接。'}};
      if (rule.grant && a.disabledReason?.code === 'alreadyDone') return {...a,detail:investigationWording.recorded};
      return a;
    });
    return {...native,actions,wallet:state.wallet,notice};
  }

  function reviewField(state) {
    const records = engine.reviewField(state);
    const read = readSource(state.checkpoint);
    if (!read.ok) return records;
    // The only noninitial opening accepted here is the exact poster command.
    // Its checkpoint verifies the action but has no historical scene revision.
    const poster = engine.v03View(engine.createV03Run(state.seed)).actions.find(a => a.id === 'reform-poster');
    const opening = verify(state.checkpoint,read).state;
    if (opening && poster && !sameJSON(read.source,read.initial)) {
      const before = engine.createV03Run(state.seed);
      records.records.unshift(engine.fieldRecord(before,opening,poster,poster.args,null));
    }
    return records;
  }

  function review(state,revision) {
    return validSuffix(state) ? engine.review(state,revision) : null;
  }
  function fieldStatus(first,archive) {
    const source = archive ?? JSON.parse(first.checkpoint.rawSave);
    const effects = first.report && !archive ? investigation.get(first.history.at(-1)).endingPresentation.localConsequences : {};
    return {health:source.health,rng:source.rng,fights:source.fights,guard:source.guard,
      relation:source.relation+(effects.relation ?? 0),exposure:source.exposure+(effects.exposure ?? 0)};
  }
  // Only the verified repair shape reaches this view. The original register
  // proves a machine-room visit regardless of the order of earlier travel.
  function archivedView(source,items) {
    return engine.v03View(filedCheckpointField(engine,pack,source,items));
  }
  return createHandoffContinuation({convert,restore,advance,review,reviewField,view,fieldStatus,archivedView,acceptFiledField:true},
    ferryHandoff,ferryCrossingPack,investigationWording.expired,parseSnapshot);
}
