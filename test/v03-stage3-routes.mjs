import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import * as api from '../dist/v03-engine.mjs';
import base from '../dist/v03-expedition.json' with {type:'json'};
import two from '../dist/v03-stage2.json' with {type:'json'};
import three from '../dist/v03-stage3.json' with {type:'json'};
import {stageTwoPack,stageThreePack} from '../dist/v03-overlay.mjs';

export function trialPack(profile = 'wary') {
  return stageThreePack(stageTwoPack(base,two,profile),three);
}

export function noCameraEngine() {
  const pack = trialPack();
  pack.configId += '-T04-no-camera';
  pack.inventory.initial = [];
  return api.createV03Engine(pack);
}

function trace(engine = api) {
  let state = engine.createV03Run();
  const steps = [];
  function action(id) { return engine.v03View(state).actions.find(a => a.id === id); }
  function submit(command,expected = null) {
    const id = command.actionId;
    const before = structuredClone(state);
    const r = engine.v03Dispatch(state,command);
    assert.equal(r.reason?.code ?? null,expected,id);
    assert.deepEqual(state,before);
    if (!r.ok) assert.equal(r.state,state);
    state = r.state;
    assert.deepEqual(engine.loadV03Save(JSON.stringify(state)),state,id);
    steps.push({command,ok:r.ok,reason:r.reason?.code ?? null,position:state.position,
      revision:state.revision,elapsed:state.elapsed,items:r.view.box.items.map(i =>
        [i.instanceId,i.x,i.y,i.rotation,i.usesLeft]),added:state.evidence.filter(id => !before.evidence.includes(id)),
      removed:before.evidence.filter(id => !state.evidence.includes(id)),sources:r.view.identity.verifiedSources});
    return command;
  }
  function step(id,extra = {},expected = null) {
    const a = action(id);
    return submit({type:a.type,actionId:id,revision:state.revision,args:{...a.args,...extra}},expected);
  }
  function play(...ids) { for (const id of ids) step(id); }
  function cancel(id) {
    const before = structuredClone(state);
    const preview = action(id);
    assert.deepEqual(preview,action(id));
    assert.deepEqual(state,before);
    steps.push({cancel:id,revision:state.revision,elapsed:state.elapsed,
      preview:preview.pickupPreview ?? preview.pairOptions});
  }
  function finish() {
    const view = engine.v03View(state);
    return {configId:view.configId,seed:state.seed,steps,firstEntrance:view.firstEntrance,
      phase:view.phase,box:view.box,identity:view.identity,score:view.report?.breakdown};
  }
  return {action,step,submit,play,cancel,finish};
}

export function stageThreeTraces() {
  const box = trace(noCameraEngine());
  box.play('take-cup','read-receipt','take-original','station-freight','wait-freight','compare-waybill');
  box.cancel('take-cabinet');
  box.step('take-cabinet',{},'invalidArgs');
  box.step('take-cabinet',{discardInstanceIds:['receipt-1']},'invalidArgs');
  const option = box.action('take-cabinet').pickupPreview.discardOptions[0];
  const args = {discardInstanceIds:option.instanceIds,placements:option.placements};
  box.step('take-cabinet',{...args,placements:[]},'invalidArgs');
  const accept = box.step('take-cabinet',args);
  // Replay the same revision directly: the pickup has disappeared from the current View.
  box.submit(accept,'staleRevision');
  const t04 = box.finish();

  const samples = trace();
  samples.play('shoot-receipt','read-receipt','station-gate','sign-gate','register-gate','take-strip','touch-stone');
  samples.cancel('match-residue-at-stone');
  samples.step('match-residue-at-stone',{firstTargetId:'stone-residue',secondTargetId:'object-residue'},'pairIncomplete');
  samples.play('ask-registrar','post-warehouse','match-notch','touch-object');
  samples.cancel('match-residue');
  samples.step('match-residue',{firstTargetId:'photo-receipt',secondTargetId:'object-residue'},'invalidArgs');
  samples.step('match-residue',{firstTargetId:'object-residue',secondTargetId:'object-residue'},'invalidArgs');
  samples.step('match-residue',{firstTargetId:'object-residue',secondTargetId:'stone-residue'});
  samples.step('identify',{},'identityProofRequired');
  samples.play('warehouse-post','ask-medic','post-warehouse','match-wrist');
  samples.step('identify',{evidenceIds:['notch-match','residue-match']},'invalidProof');
  samples.step('identify',{evidenceIds:['wrist-match','residue-match']});
  samples.play('wary-neutral');

  const freight = trace();
  freight.play('read-receipt','station-freight','take-wedge');
  freight.step('use-wedge',{targetId:'unmarked-cart'},'invalidArgs');
  freight.play('use-wedge','compare-waybill','shed-freight','wait-freight','shed-post',
    'ask-medic','ask-registrar','post-warehouse','match-wrist','match-notch','identify','wary-neutral');

  const gate = trace();
  gate.play('read-receipt','station-gate','sign-gate','check-window','register-gate','ask-medic','ask-registrar',
    'post-warehouse','match-wrist','match-notch','identify','wary-neutral');
  return {T04:t04,T05:samples.finish(),T09Freight:freight.finish(),T09Gate:gate.finish()};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(stageThreeTraces(),null,2));
