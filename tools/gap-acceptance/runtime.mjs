import assert from 'node:assert/strict';
import {digest,sha256,json} from '../story-migration/producer.mjs';
import {cameraTraceSha256,justiceDesireSha256,references} from './baseline.mjs';
import {comparisonFor,rowCells} from './pending.mjs';
import {readerCommit} from './pinned-tree.mjs';
import {desireJusticeRoutes,reformRoute,worldRoutes} from './routes.mjs';

const seed = 7;
const receipt = view => view.consentReceipt ?? view.confrontation?.exchange ?? null;
const score = report => report?.score ?? report?.breakdown?.total ?? null;
const facts = view => view.evidence.map(fact => fact.id);

function snapshot(raw,view,state,label) {
  const field = state.field ?? state;
  return {label,rawSha256:sha256(raw),viewSha256:digest(view),caseId:view.caseId,configId:view.configId,
    revision:view.revision,fieldRevision:field.revision,position:view.position,elapsed:view.elapsed,
    phase:state.phase,facts:facts(view),receipt:receipt(view),report:view.report};
}

function publicCommand(build,view,id) {
  const action = view.actions.find(entry => entry.id === id);
  assert(action?.enabled,id+' not enabled at '+view.position);
  return build(view,action);
}

async function legacySession(resolve,build,entry,initialSeed) {
  let registered = await resolve(entry);
  let engine = registered.session.engine;
  let state = engine.createV03Run(initialSeed);
  const commands = [], checkpoints = [];
  const view = () => engine.v03View(state);
  function dispatch(command,reason = null) {
    const raw = JSON.stringify(state);
    const result = engine.v03Dispatch(state,command,{recordField:true});
    assert.equal(result.ok,reason === null,`${entry} ${command.actionId}: ${JSON.stringify(result.reason)}`);
    assert.equal(JSON.stringify(state),raw,'dispatch changed its input');
    if (reason) {
      assert.equal(result.reason.code,reason);
      assert.equal(JSON.stringify(result.state),raw);
    }
    state = result.state;
    const next = view();
    commands.push({command,ok:result.ok,reason,revision:next.revision,position:next.position,elapsed:next.elapsed});
    return next;
  }
  return {
    view,dispatch,commands,checkpoints,
    state:() => state,
    registration:() => registered,
    run:id => dispatch(publicCommand(build,view(),id)),
    deny(command,reason) { dispatch(command,reason); },
    async cold(label,testWrongEntry) {
      const raw = JSON.stringify(state), before = view();
      registered = await resolve(entry);
      engine = registered.session.engine;
      const reopened = engine.loadV03Save(raw);
      assert(reopened,`${entry} cold read of ${label}`);
      assert.deepEqual(reopened,state);
      assert.equal(JSON.stringify(reopened),raw);
      assert.deepEqual(engine.v03View(reopened),before);
      if (testWrongEntry) {
        const wrong = (await resolve(testWrongEntry)).session.engine;
        assert.equal(wrong.loadV03Save(raw),null,'cross-profile archive accepted');
      }
      checkpoints.push({...snapshot(raw,before,reopened,label),...(testWrongEntry ? {crossProfileRejected:true} : {})});
      state = reopened;
      return before;
    },
  };
}

function assertOpening(run,expected) {
  const state = run.state().field ?? run.state();
  assert.deepEqual([state.configId,state.profile,state.version],[expected.configId,expected.profile,expected.version]);
}

async function probeWary(run,old) {
  const fixture = 'test/fixtures/trace-camera.json';
  const bytes = old.read(fixture);
  assert.equal(sha256(bytes),cameraTraceSha256);
  const trace = JSON.parse(bytes);
  const start = run.state();
  assert.deepEqual([start.configId,start.profile,start.version,start.seed],[trace.configId,trace.profile,trace.version,trace.seed]);
  for (const step of trace.steps) {
    const view = run.dispatch(step.command,step.ok ? null : step.reason);
    const camera = view.box.items.find(item => item.instanceId === 'camera-1');
    assert.deepEqual([view.position,view.revision,view.elapsed,camera?.usesLeft,facts(view),view.identity.verifiedSources],
      [step.position,step.revision,step.elapsed,step.usesLeft,step.evidence,step.verifiedSources],step.command.actionId);
  }
  const filed = await run.cold('wary-private');
  assert.deepEqual([filed.elapsed,filed.report.endingId,score(filed.report)],[21,'wary-private',74]);
  assert.deepEqual([run.commands.filter(step => step.ok).length,run.commands.filter(step => !step.ok).length],[18,5]);
  run.run('transition-direct');
  const pump = await run.cold('pump-handoff');
  assert.deepEqual([pump.caseId,pump.configId,pump.position,pump.elapsed],['pump-handoff','g01-handoff-trial-1','G01',0]);
  return {fixture,traceSha256:cameraTraceSha256,expeditionEnding:filed.report.endingId,elapsed:filed.elapsed,score:score(filed.report),
    accepted:18,rejected:5,continuation:{caseId:pump.caseId,configId:pump.configId,position:pump.position}};
}

async function probeReform(run,profile) {
  for (const id of reformRoute) run.run(id);
  const other = profile === 'justice' ? 'wary' : 'justice';
  const filed = await run.cold('ideal',`?reform=${other}`);
  assert.equal(filed.phase,'resupply');
  assert.equal(filed.revision,8);
  const condition = filed.evidence.find(fact => fact.id === 'condition');
  const publicResult = filed.currentReport ?? filed.report;
  assert.equal(publicResult.summary,filed.report.summary);
  if (profile === 'justice') {
    assert.match(condition.text,/公开空转验证能够重现超压/);
    assert.match(publicResult.summary,/当众复现了超压。值班工人取得停机复核权/);
    assert.equal(publicResult.elapsed,15);
  } else {
    assert.match(condition.text,/回路离线空转.*没有追踪档案/);
    assert.match(publicResult.summary,/确认未留下去向.*只收到设备停用回执/);
    assert.equal(publicResult.elapsed,16);
  }
  return {phase:filed.phase,condition:{id:condition.id,text:condition.text},publicResult,
    crossProfileRejected:true,distinctFiledNarration:true,
    unverified:profile === 'justice' ? ['contract-amendment','enforceable-worker-stop-right'] : ['enforced-route-record-suppression']};
}

function callbackPointers(value,path = '') {
  if (typeof value === 'function') return [path];
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key,child]) =>
    callbackPointers(child,path+'/'+key.replaceAll('~','~0').replaceAll('/','~1')));
}

async function probeJusticeDesire(makeRun,old,seedRun) {
  const path = references['desire.r04'].source;
  assert.equal(sha256(old.read(path)),justiceDesireSha256);
  const {default:pack} = await old.load(path);
  const {createFixedCaseConsumer} = await old.load('tools/fixed-case/consumer.mjs');
  const bytes = Buffer.from(JSON.stringify(pack));
  const invalid = {path:'serialized-diagnostic',contract:'legacy-v03',caseId:pack.id,configId:pack.configId,
    packVersion:pack.version,readerVersion:'1',bundleSha256:null,packSha256:sha256(bytes)};
  const diagnostic = createFixedCaseConsumer({manifest:[invalid],readPack:() => bytes});
  await assert.rejects(diagnostic.createRun(invalid,seed),error =>
    error.code === 'invalid-pack' && error.cause?.message === '案包缺少对白说话者表。');
  const callbacks = callbackPointers(pack).sort();
  assert(callbacks.includes('/investigation/investigationSpeakerLabel'));

  const witnesses = [];
  for (const route of desireJusticeRoutes) {
    const run = seedRun ?? await makeRun();
    seedRun = null;
    for (const id of route.actions.slice(0,-2)) run.run(id);
    let view = run.view();
    assert(view.evidence.some(fact => fact.id === route.material && fact.kind === 'fact'));
    assert.equal(receipt(view),null);
    assert.equal(view.report,null);
    assert.equal(view.position,'DJ01');
    run.deny({revision:view.revision,type:'interact',actionId:'return-writer',args:{targetId:'petition-writer'}},'unavailable');
    run.run(route.id);
    view = await run.cold(route.id);
    assert(facts(view).includes(route.consent));
    assert.equal(view.report,null);
    assert.deepEqual([receipt(view).recipientId,receipt(view).consent,receipt(view).offerId],
      ['petition-writer',true,route.id]);
    assert.deepEqual([view.confrontation.returnGate.position,view.confrontation.returnGate.enabled],['DJ01',true]);
    const recipient = view.confrontation.returnGate.targetId;
    const returnAction = view.actions.find(action => action.id === 'return-writer');
    assert.deepEqual([returnAction.cost,returnAction.args.targetId],[0,recipient]);
    run.run('return-writer');
    const finished = await run.cold('return-writer');
    assert.deepEqual([finished.phase,finished.elapsed,view.elapsed,finished.report.endingId,score(finished.report)],
      ['complete',route.elapsed,route.elapsed,route.id,route.score]);
    assert.match(finished.report.outcome.result,route.result);
    assert.equal(run.commands.filter(step => step.ok).length,route.actions.length);
    witnesses.push({id:route.id,material:route.material,commands:run.commands,checkpoints:run.checkpoints});
  }
  return {witnesses,routes:witnesses.map(({id,checkpoints}) => {
    const {elapsed,report} = checkpoints.at(-1);
    return {id,elapsed,score:score(report),recipient:checkpoints[0].receipt.recipientId};
  }),serializationRejection:{reason:'invalid-pack',source:path,sourceSha256:justiceDesireSha256,callbacks}};
}

async function probeLost(run,resolve,old) {
  const crypto = Object.getOwnPropertyDescriptor(globalThis,'crypto');
  let draws = 0;
  // Only the entry's entropy is fixed. The ordinary room engine still constructs and dispatches.
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues(array) {
    assert.equal(++draws,1);
    array[0] = 1;
    return array;
  }}});
  try {
    assert.equal(run.state().revision,0);
    run.dispatch({type:'run',actionId:'launch',args:{},revision:0});
  } finally {
    Object.defineProperty(globalThis,'crypto',crypto);
  }
  assert.equal(draws,1);
  assert.equal(run.state().phase,'field');
  assertOpening(run,references['lost.r04']);
  run.run('read-route-notice');
  const entered = await run.cold('preview-field');
  assert.deepEqual([entered.caseId,entered.revision,entered.elapsed,facts(entered)],['lost',2,1,['route-notice']]);

  const {campaignDefinition} = await old.load('dist/v04-campaign-data.mjs');
  const stage = campaignDefinition.stages.lost;
  const field = stage.engine.v03View(stage.engine.createV03Run(seed));
  assert.equal(field.configId,entered.configId);
  const tokenActions = Object.keys(stage.tokenActions);
  assert(tokenActions.length);
  const campaignReferences = [];
  for (const profile of ['justice','wary']) {
    const entry = '?campaign='+profile;
    const registered = await resolve(entry);
    assert.equal(registered.session.profile,profile);
    assert.equal(campaignDefinition.routes[profile][3],'lost');
    campaignReferences.push({entry,stage:4,configId:field.configId,tokenActions,evidenceLevel:'fixed-stage-registration'});
  }
  return {draw:1,fieldConfigId:entered.configId,campaignReferences};
}

export async function verifyLegacy(old,ledger) {
  const {resolveEntry,loadRegisteredEntry,entrySaveKey} = await old.load('dist/runtime-entries.mjs');
  const {buildV03Command} = await old.load('dist/v03-adapter.mjs');
  const resolve = async entry => {
    const registration = resolveEntry(new URL(entry,'http://localhost/'));
    assert.equal(registration.error,undefined);
    assert.equal('?'+registration.entry?.selector,entry);
    const attached = await loadRegisteredEntry(registration.entry);
    assert(attached?.session?.engine,entry+' has no runtime reader');
    return attached;
  };
  assert.deepEqual(Object.keys(ledger.rows).filter(id => ledger.rows[id].status === 'running-reference').sort(),
    Object.keys(references).sort());
  const results = [];
  for (const [rowId,expected] of Object.entries(references)) {
    const {entry,profile,source,reader,configId,version} = expected;
    assert(ledger.rows[rowId].references.includes(entry),rowId+' is absent from the original entry registry');
    const makeRun = () => legacySession(resolve,buildV03Command,entry,rowId === 'war.r08' ? 0 : seed);
    const run = await makeRun();
    if (rowId !== 'lost.r04') assertOpening(run,expected);
    let observedResult;
    switch (rowId) {
      case 'war.r08': observedResult = await probeWary(run,old); break;
      case 'reform.r04':
      case 'reform.r08': observedResult = await probeReform(run,profile); break;
      case 'desire.r04': observedResult = await probeJusticeDesire(makeRun,old,run); break;
      case 'lost.r04': observedResult = await probeLost(run,resolve,old); break;
      default: {
        const action = rowId === 'war.r05' ? 'hear-war-rumor' : 'ask-weigher';
        run.run(action);
        const cold = await run.cold(action);
        assert.equal(cold.revision,1);
        observedResult = {action,facts:facts(cold),elapsed:cold.elapsed};
      }
    }
    const registered = run.registration();
    const {witnesses,...result} = observedResult;
    results.push({rowId,cells:rowCells(ledger,rowId),entry,profile,configId,version,saveKey:entrySaveKey(registered),
      reader:{path:reader,commit:old.commit,sha256:sha256(old.read(reader))},
      source:{path:source,sha256:sha256(old.read(source))},
      packSha256:null,packSha256Reason:'runtime-module-or-overlay',
      checkpoint:witnesses ? witnesses.map(({id,checkpoints}) => ({id,checkpoints})) : run.checkpoints,
      commands:witnesses ? witnesses.map(({id,material,commands}) => ({id,material,commands})) : run.commands,
      observedResult:result,evidenceLevel:'legacy-entry-cold-read'});
  }
  return results;
}

export async function verifyWorld({world,ledger,bridge,legacy}) {
  const {createFixedCaseConsumer} = await import(bridge);
  const {buildV03Command} = await world.load('dist/v03-adapter.mjs');
  const engineSha256 = sha256(world.read('dist/system-exploration.mjs'));
  const results = [];
  for (const row of legacy.filter(row => references[row.rowId].world)) {
    const {rowId} = row;
    const expected = comparisonFor(ledger,rowId);
    const module = 'tools/story-migration/'+expected.id+'.mjs';
    const compile = (await world.load(module))[expected.producer];
    const {pack,sourceMap,registration} = await compile();
    assert.equal(sourceMap.original?.row ?? sourceMap.row,rowId);
    assert.equal(sourceMap.original?.cells ?? sourceMap.cells,row.cells);
    assert.equal(pack.id,expected.id);
    assert.equal(registration.id,expected.id);
    assert.equal(registration.localPreview,true);
    const bytes = Buffer.from(json(pack));
    assert.equal(sha256(bytes),expected.sha256,rowId+' canonical pack SHA-256');
    const path = 'cases/'+pack.id+'.json';
    const mapPath = rowId === 'desire.r05' ? 'source-maps/'+pack.id+'.json' : 'source-map.json';
    const files = {[path]:sha256(bytes),[mapPath]:digest(sourceMap),
      'comparison-entry.json':digest(rowId === 'desire.r05' ? [registration] : registration)};
    const binding = {contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      readerVersion:'1',packSha256:files[path],bundleSha256:rowId === 'desire.r05' ? digest({packSha256:files[path],sourceMap}) : digest(files),path};
    const fresh = () => createFixedCaseConsumer({manifest:[binding],readPack:requested => {
      assert.equal(requested,path);
      return bytes;
    }});
    const actions = new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([id,ref]) => [ref.id,id]));
    const witnesses = [];
    for (const route of worldRoutes[rowId]) {
      let session = await fresh().createRun(binding,seed);
      const commands = [], checkpoints = [];
      const take = id => {
        const view = session.view(), runtimeId = actions.get(id);
        assert(runtimeId,rowId+' source action absent '+id);
        const command = publicCommand(buildV03Command,view,runtimeId);
        const result = session.submit(command);
        assert(result.ok,`${rowId} ${id}: ${JSON.stringify(result.reason)}`);
        session = result.session;
        const after = session.view();
        assert.notEqual(after.phase,'failed');
        commands.push({sourceId:id,command,elapsed:after.elapsed,position:after.position,revision:after.revision});
        return {before:view,after};
      };
      async function cold(label) {
        const raw = session.raw, view = session.view();
        const opened = await fresh().loadSave(raw);
        assert.equal(opened.raw,raw);
        assert.deepEqual(opened.view(),view);
        const state = JSON.parse(opened.raw).state;
        checkpoints.push(snapshot(raw,view,state,label));
        session = opened;
        return state;
      }
      for (const id of route.actions.slice(0,-1)) {
        const {after} = take(id);
        if (id === 'receive-guide') {
          assert.equal(receipt(after),null);
          assert(facts(after).includes('guide-sheltered'));
          await cold('placement');
        }
        if (id === route.consent) {
          assert.equal(after.report,null);
          assert.deepEqual([receipt(after)?.recipientId,receipt(after)?.consent],[route.recipient,true]);
          const archived = await cold('consent');
          if (rowId === 'desire.r05') {
            assert.equal(archived.transaction.payment.amount,route.id === 'one' ? 1 : 2);
            assert.equal(archived.objectHolders[pack.world.transfer.reverse.object],pack.world.transfer.reverse.to);
          }
        }
      }
      const {before,after} = take(route.actions.at(-1));
      assert.deepEqual([after.phase,after.elapsed,before.elapsed],['complete',route.elapsed,route.elapsed]);
      const state = await cold('settlement');
      assert.equal(score(session.view().report) ?? score(state.report),route.score);
      assert.deepEqual(state.report.returnAuthorization,{target:route.recipient,kind:'voluntary',consent:true});
      if (route.id === 'two-photo') {
        assert.equal(session.view().box.items.find(item => item.instanceId === 'camera-1')?.usesLeft,3);
        assert.match(state.report.outcome.result,/账页影像/);
      }
      const duplicate = session.submit({...commands.at(-1).command,revision:after.revision});
      assert.equal(duplicate.ok,false);
      witnesses.push({id:route.id,commands,checkpoints,elapsed:after.elapsed,score:route.score});
    }
    results.push({rowId,cells:row.cells,entry:'?case='+pack.id,reader:{consumerCommit:readerCommit,worldCommit:world.commit,engineSha256},
      configId:pack.configId,packSha256:binding.packSha256,binding,producer:{module,sha256:sha256(world.read(module))},
      sourceMapSha256:digest(sourceMap),checkpoint:witnesses.map(({id,checkpoints}) => ({id,checkpoints})),
      observedResult:witnesses.map(({id,elapsed,score,commands}) => ({id,elapsed,score,commands})),
      evidenceLevel:'fixed-world-produced-and-consumed'});
  }
  return results;
}
