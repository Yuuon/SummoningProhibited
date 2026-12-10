import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {copyFile,mkdir,mkdtemp,readFile,rm,symlink,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {createV03RunForProfile,loadV03Engine,saveKeyForExpedition} from '../dist/v03-adapter.mjs';
import {createFixedCaseConsumer} from '../tools/fixed-case/consumer.mjs';
import {coldStep,commandFor,executeStep} from '../tools/legacy-batch/observations.mjs';
import {categoryCounts,denominators} from '../tools/legacy-batch/sources.mjs';
import calibration from './fixtures/calibration.json' with {type:'json'};

const repo = fileURLToPath(new URL('../',import.meta.url));
const cli = fileURLToPath(new URL('../tools/legacy-batch/cli.mjs',import.meta.url));
const node = promisify(execFile);
const run = (...args) => node(process.execPath,[cli,...args],{cwd:repo});
const readJson = async path => JSON.parse(await readFile(path,'utf8'));
const readLines = async path => (await readFile(path,'utf8')).trimEnd().split('\n').map(line => JSON.parse(line));
const storyDrafts = process.env.LEGACY_BATCH_STORY_DRAFTS;

test('the existing indecisive chain files its own report and enters its pump continuation',async () => {
  const {ok,engine} = await loadV03Engine();
  assert(ok);
  const profile = 'indecisive';
  assert.equal(saveKeyForExpedition(profile),'summoning-prototype-v03:expedition:indecisive');
  let state = createV03RunForProfile(engine,7,profile);
  assert.deepEqual([state.caseId,state.configId,state.version],['campaign','expedition-indecisive-stage2-1','v03-stage2']);
  function advance(ids) {
    for (const id of ids) {
      const view = engine.v03View(state);
      const action = view.actions.find(action => action.id === id);
      assert(action?.enabled,id);
      const reply = engine.v03Dispatch(state,commandFor(view,action));
      assert(reply.ok,id);
      state = reply.state;
    }
    const raw = JSON.stringify(state);
    state = engine.loadV03Save(raw,profile);
    assert.equal(JSON.stringify(state),raw);
    return engine.v03View(state);
  }
  const expedition = advance(calibration[profile]['gate-optimal'].actions);
  assert.equal(expedition.report.endingId,'choose-return');
  assert.equal(expedition.elapsed,20);
  const next = advance(['transition-direct']);
  assert.deepEqual([next.caseId,next.configId,next.position,next.elapsed],['pump-handoff','g01-handoff-trial-1','G01',0]);
  const pump = advance(['visit-intake','ask-intake','back-intake','visit-outlet','ask-outlet','back-outlet','link-rows',
    'visit-pump','inspect-gauge','back-pump','discuss-handoff','confirm-handoff','operator-handoff']);
  assert.equal(pump.report.endingId,'file-handoff');
});

test('bound 106-pack batch can be produced, audited in stages, and independently falsified',
  {skip:!storyDrafts && 'Set LEGACY_BATCH_STORY_DRAFTS to the external, read-only story-drafts directory'},async t => {
    const tmp = await mkdtemp(join(tmpdir(),'legacy-batch-audit-'));
    t.after(() => rm(tmp,{recursive:true,force:true}));
    const root = join(tmp,'story-drafts');
    await symlink(resolve(storyDrafts),root,'dir');
    const inputs = join(tmp,'inputs');
    const repeat = join(tmp,'repeat');
    const buildArgs = ['build','docs/story-migration/ledger.json','docs/节点大纲.md',root];
    await run(...buildArgs,inputs);
    await run(...buildArgs,repeat);
    for (const name of ['manifest.json','source-index.json']) {
      assert.deepEqual(await readFile(join(inputs,name)),await readFile(join(repeat,name)));
    }

    // The independent process only gets the fixed manifest, witness and candidate bytes.
    const manifestPath = join(tmp,'manifest.json');
    await copyFile(join(inputs,'manifest.json'),manifestPath);
    const manifest = await readJson(manifestPath);
    const replay = async (name,witnessPath,packRoot=root,bindings=manifestPath) => {
      const out = join(tmp,name+'.json');
      await run('replay',packRoot,bindings,witnessPath,out);
      return readJson(out);
    };
    async function stage(name,count,expected) {
      const path = join(tmp,name+'.jsonl');
      await run('discover',root,inputs,name,path);
      const result = await replay(name,path);
      assert.equal(result.verifiedSourceRows,106);
      assert.equal(result.invokedRows,count);
      assert.deepEqual(result.batchDenominators,denominators);
      for (const [kind,n] of Object.entries(expected)) assert.deepEqual(result.totals[kind],{covered:n,total:n});
      return result;
    }
    const calibrated = await stage('calibration',2,{places:7,edges:8,actions:26,agreements:2,hotspots:18,beats:22,cards:18,links:14});
    const examples = await stage('representatives',6,{places:23,edges:32,actions:74,agreements:8,hotspots:63,beats:61,cards:47,links:27});
    const all = await stage('all',106,denominators);
    for (const [category,count] of Object.entries(categoryCounts)) assert.equal(all.categories[category].rows,count);
    const row = (report,rowId) => report.rows.find(row => row.rowId === rowId);
    for (const [rowId,elapsed,score,refusals] of [['lost.r05',11,100,1],['reform.r05',13,96,2]]) {
      const {replays} = row(calibrated,rowId);
      assert.deepEqual(replays.find(trace => trace.id === 'calibration').ending,{id:'agree',elapsed,score});
      const probes = replays.flatMap(trace => trace.probes.filter(({probe}) => probe?.option === 'refusal' &&
        probe.kind === 'consent-after-option'));
      assert.equal(probes.length,refusals);
      assert(probes.every(probe => probe.declaredExclusion && probe.reason === 'unavailable'));
    }
    const war = row(examples,'war.r07');
    assert.match(war.sourceDifference,/K7:Q7.*Z06B／T08/);
    assert.deepEqual(war.replays.filter(trace => trace.kind === 'historical-route').map(trace => trace.ending),
      [{id:'agree',elapsed:11,score:100},{id:'accept',elapsed:8,score:86}]);
    assert.equal(war.replays.find(trace => trace.id.endsWith('-then-accept')).ending.id,'accept');
    assert.deepEqual(war.coverage.actions.witnesses.find(witness => witness.actorDestinations).actorDestinations
      .map(({actorId,to}) => [actorId,to]),[['instructor','site0'],['helper','site0']]);
    const use = war.coverage.actions.witnesses.find(witness => witness.key.endsWith(':do-receipt'));
    assert.deepEqual([use.instanceId,use.target,use.beforeUses,use.afterUses],['original','subject',null,null]);

    async function altered(name,stage,change) {
      const lines = await readLines(join(tmp,stage+'.jsonl'));
      const path = join(tmp,name+'.jsonl');
      await writeFile(path,change(lines).map(line => JSON.stringify(line)).join('\n')+'\n');
      return replay(name,path);
    }
    await t.test('deleting one refusal witness exposes its exact action, beat and card',async () => {
      const result = await altered('missing-refusal','calibration',lines => lines.filter(line =>
        !(line.rowId === 'lost.r05' && line.id === 'public-/actions/9')));
      const missing = row(result,'lost.r05').coverage;
      assert.deepEqual(missing.actions.missing.map(node => node.key),['lost.r05:/actions/9:do-refusal0']);
      assert.deepEqual(missing.beats.missing.map(node => node.id),['do-refusal0']);
      assert.deepEqual(missing.cards.missing.map(node => node.id),['refusal0']);
      assert.equal(missing.agreements.covered,1);
    });
    await t.test('deleting the reverse command witness does not erase the forward direction',async () => {
      const result = await altered('missing-reverse','calibration',lines => lines.filter(line =>
        !(line.rowId === 'reform.r05' && line.id === 'public-/edges/2')));
      const {edges} = row(result,'reform.r05').coverage;
      assert.deepEqual(edges.missing.map(node => [node.key,node.from,node.to]),
        [['reform.r05:/edges/2:go-1-0','site1','site0']]);
      assert(edges.witnesses.some(node => node.key.endsWith(':go-0-1')));
    });
    await t.test('an agreement without the cold receipt witness leaves that agreement missing',async () => {
      const result = await altered('missing-cold','representatives',lines => lines.map(line =>
        line.rowId === 'royal-mandate.r10' && line.id === 'history-2' ?
          {...line,steps:line.steps.filter(step => step.stage !== 'after-consent')} : line));
      const coverage = row(result,'royal-mandate.r10').coverage;
      assert.deepEqual(coverage.agreements.missing.map(entry => entry.id),['accept']);
      assert.equal(coverage.actions.covered,coverage.actions.total);
    });
    await t.test('visible and executing on the deadline does not witness a grant',async () => {
      const binding = manifest.find(entry => entry.caseId === 'lost-r05');
      const consumer = createFixedCaseConsumer({manifest,readPack:path => readFile(join(root,path))});
      let session = await consumer.createRun(binding,7);
      const initial = coldStep(session,session.view(),'initial').expected;
      const steps = [];
      while (session.view().phase !== 'failed') {
        const view = session.view();
        const id = view.elapsed === view.timeLimit-1 ? 'do-promise' : view.actions.find(a => a.type === 'travel').id;
        const action = view.actions.find(action => action.id === id);
        assert(action?.enabled);
        const transition = executeStep(session,view,commandFor(view,action));
        assert(transition.result.ok);
        steps.push(transition.step);
        session = transition.after;
      }
      assert.equal(steps.at(-1).command.actionId,'do-promise');
      const result = await altered('expiry','calibration',lines => [
        ...lines.filter(line => !(line.type === 'witness' && line.rowId === 'lost.r05')),
        {type:'witness',rowId:'lost.r05',id:'expiry',binding:session.binding,seed:7,
          origin:{kind:'public-discovery'},initial,steps},
      ]);
      const lost = row(result,'lost.r05');
      assert.equal(lost.replays[0].expired,1);
      assert(lost.coverage.actions.missing.some(entry => entry.id === 'do-promise'));
      assert(lost.coverage.cards.missing.some(entry => entry.id === 'promise'));
      assert(lost.coverage.beats.missing.some(entry => entry.id === 'do-promise'));
    });
    await t.test('a changed byte, unknown reader, and duplicate binding block at the specific row',async () => {
      const first = all.rows[0].rowId, second = all.rows[1].rowId;
      const cloneRoot = join(tmp,'changed');
      await mkdir(join(cloneRoot,'candidate-data'),{recursive:true});
      const original = await readFile(join(root,manifest[0].path));
      const changed = Buffer.from(original);
      changed[changed.length-1] ^= 1;
      await writeFile(join(cloneRoot,manifest[0].path),changed);
      for (const {path} of manifest.slice(1)) await symlink(join(root,path),join(cloneRoot,path));
      const witnessPath = join(tmp,'calibration.jsonl');
      await assert.rejects(replay('bad-bytes',witnessPath,cloneRoot),error =>
        error.stderr.includes(first+': pack-digest-mismatch '+manifest[0].path));
      assert.deepEqual(await readFile(join(root,manifest[0].path)),original);

      for (const [name,index,change,expected] of [
        ['unknown-reader',0,{readerVersion:'2'},first+': unsupported-reader 2'],
        ['duplicate-pack',1,{path:manifest[0].path},second+': duplicate or empty path'],
      ]) {
        const bindings = join(tmp,name+'-manifest.json');
        await writeFile(bindings,JSON.stringify(manifest.map((entry,i) => i === index ? {...entry,...change} : entry)));
        await assert.rejects(replay(name,witnessPath,root,bindings),error => error.stderr.includes(expected));
      }
    });
  });
