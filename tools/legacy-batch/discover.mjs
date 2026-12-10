import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createFixedCaseConsumer} from '../fixed-case/consumer.mjs';
import {sha256} from '../story-migration/producer.mjs';
import {calibration,candidateReadme,representatives} from './sources.mjs';
import {coldLoad,coldStep,commandFor,exchange,executeStep,makeObservations,optionKind,rejectionCommand,wrongRecipientCommand} from './observations.mjs';

const seed = 7;

export function readHistoricalRoutes(markdown,row) {
  const issues = [], routes = [], mentions = [];
  for (const [index,line] of markdown.split(/\r?\n/).entries()) {
    const source = {file:candidateReadme,line:index+1};
    const link = '('+row.path.slice('candidate-data/'.length)+')';
    if (line.includes(link)) mentions.push(source);
    const cells = line.split('|').slice(1,-1).map(cell => cell.trim());
    if (!cells[0]?.endsWith(link)) continue;
    const sequences = [...(cells[2] ?? '').matchAll(/`([^`]+)`/g)];
    const elapsed = [...(cells[1] ?? '').matchAll(/(\d+)\/(\d+)/g)];
    if (!row.packSha256.startsWith(cells[4]?.replaceAll('`','') || '!') ||
        !sequences.length || sequences.length !== elapsed.length) {
      issues.push({code:'unresolved-route-record',source});
      continue;
    }
    for (const [i,[,sequence]] of sequences.entries()) {
      routes.push({source,ordinal:i+1,expectedBrowserElapsed:Number(elapsed[i][1]),
        tokens:sequence.split('→').map(token => token.trim())});
    }
    if (cells[3]) issues.push({code:'prose-refusal-without-command-order',source,column:'另验拒绝项'});
  }
  if (!routes.length && !issues.length) {
    issues.push({code:'no-ordered-historical-trace',sources:mentions,bindingSource:row.source});
  }
  return {routes,issues};
}

function transitions(row,session,view,allowed) {
  const moves = [];
  for (const action of view.actions) {
    const rule = row.byId.get(action.id);
    if (!action.enabled || (allowed && !allowed(rule))) continue;
    const result = session.submit(commandFor(view,action));
    if (result.ok && result.view.phase !== 'failed') {
      moves.push({id:action.id,session:result.session,view:result.view});
    }
  }
  return moves;
}

function arrivals(row,session) {
  const start = session.view();
  const queue = [{session,view:start,ids:[]}];
  const seen = new Set([start.position]);
  for (const from of queue) {
    for (const next of transitions(row,from.session,from.view,rule => rule.type === 'travel')) {
      if (seen.has(next.view.position)) continue;
      seen.add(next.view.position);
      queue.push({...next,ids:[...from.ids,next.id]});
    }
  }
  return queue;
}

function resolveHistory(row,start,route) {
  let session = start;
  const ids = [], omittedMoves = [];
  for (const token of route.tokens) {
    const candidates = [...row.byId.values()].filter(rule => rule.id === token || rule.grant === token);
    const matches = [];
    const observed = [];
    for (const spot of arrivals(row,session)) {
      for (const rule of candidates.filter(rule => rule.at === spot.view.position)) {
        const action = spot.view.actions.find(action => action.id === rule.id && action.target === rule.target);
        if (!action?.enabled) {
          observed.push({id:rule.id,at:rule.at,target:rule.target,reason:action?.disabledReason?.code ?? 'unavailable'});
          continue;
        }
        const result = spot.session.submit(commandFor(spot.view,action));
        if (result.ok && result.view.phase !== 'failed') matches.push({rule,spot,session:result.session});
        else observed.push({id:rule.id,at:rule.at,target:rule.target,reason:result.reason?.code ?? 'deadline'});
      }
    }
    if (matches.length !== 1) {
      return {ids,omittedMoves,issue:{code:matches.length ? 'ambiguous-route-token' : 'no-witness-for-route-token',
        source:route.source,ordinal:route.ordinal,token,from:session.view().position,
        candidates:matches.length ? matches.map(({rule}) => ({id:rule.id,at:rule.at,target:rule.target})) : observed}};
    }
    const [{rule,spot,session:next}] = matches;
    if (spot.ids.length) omittedMoves.push({before:token,edges:spot.ids});
    ids.push(...spot.ids,rule.id);
    session = next;
  }
  if (session.view().phase !== 'complete') {
    return {ids,omittedMoves,issue:{code:'historical-trace-has-no-settlement',source:route.source,ordinal:route.ordinal}};
  }
  return {ids,omittedMoves};
}

function prerequisites(row,ids) {
  const {pack,byId} = row;
  const needed = new Set();
  const addFact = fact => {
    for (const action of pack.actions.filter(action => action.grant === fact)) add(action.id);
  };
  const addIdentity = () => {
    for (const action of pack.actions.filter(action => action.identify)) add(action.id);
  };
  function add(id) {
    const rule = byId.get(id);
    if (!rule || needed.has(id)) return;
    needed.add(id);
    for (const fact of [...(rule.requires ?? []),...(rule.visibleIf ?? []),...(rule.visibleWhen?.requires ?? [])]) {
      addFact(fact);
    }
    add(rule.visibleWhen?.completedAction);
    if (rule.identify) for (const fact of pack.identityRule.proof) addFact(fact);
    if (rule.afterIdentity) addIdentity();
    if (rule.negotiation === 'agree') add(pack.fieldNegotiation.opening.id);
    if (rule.instanceId && rule.type !== 'pickup') {
      for (const action of pack.actions.filter(action => action.instanceId === rule.instanceId && action.type === 'pickup')) {
        add(action.id);
      }
    }
    if (rule.visibleWhen?.actorPresent) {
      for (const action of pack.actions.filter(action =>
        action.actorMoves?.some(move => move.actorId === rule.visibleWhen.actorPresent && move.to === rule.at))) add(action.id);
    }
  }
  for (const id of ids) add(id);
  return needed;
}

function search(row,start,goal,preferred) {
  // For these raw packs, progress predicates depend on completed non-travel acts,
  // acquired facts, identified subject, position, and inventory/actor effects.
  // Earlier elapsed time with the same completed set dominates a later arrival.
  const queue = [{session:start,view:start.view(),ids:[],completed:[],agree:null}];
  const best = new Map();
  for (let head=0;head<queue.length;head++) {
    const state = queue[head];
    queue[head] = null;
    if (goal(state)) return state;
    if (state.view.phase === 'complete') continue;
    const key = JSON.stringify([state.view.position,state.completed,state.agree]);
    if (best.get(key) <= state.view.elapsed) continue;
    best.set(key,state.view.elapsed);
    for (const next of transitions(row,state.session,state.view,rule => rule.type === 'travel' ||
      (!state.completed.includes(rule.id) && (!preferred || preferred.has(rule.id))))) {
      const rule = row.byId.get(next.id);
      queue.push({...next,ids:[...state.ids,next.id],agree:exchange(next.view)?.offerId ?? null,
        completed:rule.type === 'travel' ? state.completed : [...state.completed,next.id].sort()});
    }
  }
  return null;
}

function goalRoute(row,start,kind,entry) {
  const {pack} = row;
  const returnId = pack.fieldNegotiation.returnRule.actionId;
  let ids = [entry.id], goal = state => state.ids.at(-1) === entry.id;
  if (kind === 'places') {
    ids = pack.nodes.find(node => node.id === entry.id).terminal
      ? [...Object.keys(pack.fieldNegotiation.agreements),returnId] : [];
    goal = state => state.view.position === entry.id;
  } else if (kind === 'agreements' || (kind === 'actions' && entry.id === returnId)) {
    ids = kind === 'agreements' ? [entry.id,returnId] : [...Object.keys(pack.fieldNegotiation.agreements),returnId];
    goal = state => state.view.phase === 'complete' && (kind === 'actions' || state.agree === entry.id);
  } else if (kind === 'hotspots') {
    ids = pack.hotspots[entry.at].find(point => point.id === entry.id).actions;
    goal = state => state.view.position === entry.at && state.view.hotspots.some(point => point.id === entry.id);
  } else if (kind === 'cards' || kind === 'links') {
    const link = kind === 'links' && pack.investigation.investigationLinks.find(link => link.id === entry.id);
    const facts = link ? [link.from.cardId,link.to.cardId,...link.requires] : [entry.id];
    ids = pack.actions.filter(action => facts.includes(action.grant)).map(action => action.id);
    goal = state => state.view.investigation.board[kind].some(item => item.id === entry.id);
  }
  const preferred = prerequisites(row,ids);
  const path = search(row,start,goal,preferred) ?? search(row,start,goal);
  if (!path) return null;
  for (const destination of new Set(row.byId.get(entry.id)?.actorMoves?.map(move => move.to))) {
    if (kind !== 'actions') break;
    const arrived = arrivals(row,path.session).find(spot => spot.view.position === destination);
    if (!arrived) return null;
    path.ids.push(...arrived.ids);
    path.session = arrived.session;
  }
  return path.ids;
}

/** Reconstruct the opening command of a B1 witness without walking its saved trace. */
export function firstWitnessAction(row,start,readme) {
  const historical = !calibration.includes(row.rowId) && readHistoricalRoutes(readme,row).routes[0];
  if (historical) {
    const prefix = resolveHistory(row,start,{...historical,tokens:historical.tokens.slice(0,1)});
    if (prefix.ids?.length) return {id:prefix.ids[0],trace:'history-'+historical.ordinal,source:historical.source};
  }
  for (const entry of row.entries.agreements) {
    const ids = goalRoute(row,start,'agreements',entry);
    if (ids?.length) return {id:ids[0],trace:calibration.includes(row.rowId) ? 'calibration' : 'public-'+entry.pointer};
  }
  return null;
}

async function composeWitness(row,consumer,start,ids,origin,add,option) {
  let session = start, view = session.view();
  const steps = [], issues = [], followups = [];
  const observations = makeObservations(row,add);
  observations.start(view);
  const returnRule = row.byId.get(row.pack.fieldNegotiation.returnRule.actionId);
  async function cold(stage) {
    const step = coldStep(session,view,stage);
    session = await coldLoad(consumer,session,view,step);
    steps.push(step);
  }
  function recordRejection(tag,outcome,expectedCode) {
    assert(!outcome.result.ok,`${row.rowId} ${tag}: command unexpectedly succeeded`);
    if (expectedCode) assert.equal(outcome.result.reason.code,expectedCode,tag);
    assert.equal(outcome.after,session);
    assert.deepEqual(outcome.view,view,`${tag}: rejected command changed view`);
    steps.push(outcome.step);
  }
  function probe(tag,command,expectedCode) {
    recordRejection(tag,executeStep(session,view,command,tag),expectedCode);
  }
  function submit(id) {
    const action = view.actions.find(action => action.id === id);
    assert(action?.enabled,`${row.rowId} ${id}: source route stopped at ${view.position}`);
    const command = commandFor(view,action);
    const next = executeStep(session,view,command);
    assert(next.result.ok,`${row.rowId} ${id}: ${next.result.reason?.code}`);
    assert(observations.success(row.byId.get(id),command,view,next.view,next.result),`${id}: expired`);
    steps.push(next.step);
    session = next.after;
    view = next.view;
  }

  for (const id of ids) {
    const rule = row.byId.get(id);
    if (rule.negotiation === 'agree') {
      probe('premature-return',rejectionCommand(view,returnRule),'unavailable');
      await cold('before-consent');
    }
    if (rule.negotiation === 'return') {
      probe('wrong-recipient',wrongRecipientCommand(row,view,returnRule),'invalidArgs');
    }
    submit(id);
    if (rule.negotiation === 'agree') await cold('after-consent');
    if (rule.negotiation === 'return') {
      await cold('after-settlement');
      probe('duplicate-return',rejectionCommand(view,returnRule),'unavailable');
      observations.agreement(exchange(view),view.revision);
    }
  }
  if (option) {
    const {actionId,kind} = option;
    const toField = arrivals(row,session).find(spot => spot.view.position === returnRule.at);
    for (const id of toField?.ids ?? []) submit(id);
    if (view.position === returnRule.at) {
      for (const id of Object.keys(row.pack.fieldNegotiation.agreements)) {
        const tag = {kind:'consent-after-option',option:kind,actionId,agreementId:id};
        const trial = executeStep(session,view,rejectionCommand(view,row.byId.get(id)),tag);
        if (!trial.result.ok) recordRejection(tag,trial);
        else if (trial.view.phase !== 'failed' && exchange(trial.view)?.offerId === id) {
          followups.push({id,ids:[...ids,...toField.ids,id,returnRule.id]});
        } else {
          issues.push({code:'option-attempt-without-consent',...tag,at:view.position,revision:view.revision,
            phase:trial.view.phase});
        }
      }
      probe({kind:'return-after-option',option:kind,actionId},rejectionCommand(view,returnRule),'unavailable');
    } else {
      issues.push({code:'option-followup-location-unwitnessed',actionId,from:view.position,to:returnRule.at});
    }
  }
  const trace = {id:origin.id,rowId:row.rowId,binding:start.binding,seed,origin,
    initial:coldStep(start,start.view(),'initial').expected,steps,issues};
  return {trace,followups};
}

export async function* discoverBatch(batch,candidateRoot,stage) {
  const {rows,manifest,readPack} = batch;
  const readmeBytes = await readFile(join(candidateRoot,candidateReadme));
  assert.equal(sha256(readmeBytes),batch.sourceIndex.recordSha256[candidateReadme],`${candidateReadme}: historical source digest`);
  const readme = readmeBytes.toString('utf8');
  const selection = stage === 'calibration' ? calibration : stage === 'representatives' ? representatives :
    stage === 'all' ? [...representatives,...rows.map(row => row.rowId).filter(id => !representatives.includes(id))] : null;
  assert(selection,`unknown batch stage: ${stage}`);
  const consumer = createFixedCaseConsumer({manifest,readPack});

  for (const rowId of selection) {
    const row = rows.find(row => row.rowId === rowId);
    const start = await consumer.createRun(row.binding,seed);
    const covered = new Set();
    const {routes,issues} = readHistoricalRoutes(readme,row);
    const witnesses = [];
    const append = async (ids,origin,option) => {
      const measured = new Set();
      const record = await composeWitness(row,consumer,start,ids,origin,(_,key) => measured.add(key),option)
        .catch(error => {
          issues.push({code:'candidate-witness-failed',origin,message:error.message});
          return null;
        });
      if (!record) return null;
      const {trace,followups} = record;
      witnesses.push(trace);
      for (const key of measured) covered.add(key);
      for (const followup of followups) {
        await append(followup.ids,{id:origin.id+'-then-'+followup.id,kind:'public-discovery',goal:origin.goal,
          option:option.actionId,agreementId:followup.id});
      }
      return trace;
    };
    // Use the shortest public commands for Astra's timing/score calibration.
    if (calibration.includes(rowId)) {
      const [entry] = row.entries.agreements;
      const ids = goalRoute(row,start,'agreements',entry);
      assert(ids,`${rowId}: no calibration route`);
      await append(ids,{id:'calibration',kind:'public-discovery',goal:entry.key});
    }
    for (const route of routes) {
      const resolved = resolveHistory(row,start,route);
      if (resolved.issue) {
        issues.push(resolved.issue);
        if (resolved.ids.length) await append(resolved.ids,{id:'history-'+route.ordinal,kind:'historical-prefix',
          ...route,omittedMoves:resolved.omittedMoves});
        continue;
      }
      const trace = await append(resolved.ids,{id:'history-'+route.ordinal,kind:'historical-route',...route,omittedMoves:resolved.omittedMoves});
      const elapsed = trace?.steps.at(-1).expected.elapsed;
      if (trace && elapsed !== route.expectedBrowserElapsed) {
        issues.push({code:'historical-browser-time-differs',source:route.source,ordinal:route.ordinal,
          expected:route.expectedBrowserElapsed,observed:elapsed});
      }
    }

    for (const kind of ['agreements','actions','edges','places','hotspots','beats','cards','links']) {
      for (const entry of row.entries[kind]) {
        const option = kind === 'actions' && optionKind(row,row.byId.get(entry.id));
        if (covered.has(entry.key) && !option) continue;
        const ids = goalRoute(row,start,kind,entry);
        if (ids) await append(ids,{id:'public-'+entry.pointer,kind:'public-discovery',goal:entry.key},
          option ? {kind:option,actionId:entry.id} : undefined);
      }
    }
    yield {rowId,issues,witnesses};
  }
}
