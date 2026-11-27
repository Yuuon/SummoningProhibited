import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as api from '../dist/v03-engine.mjs';
import base from '../dist/v03-expedition.json' with {type:'json'};
import additions from '../dist/v03-stage2.json' with {type:'json'};
import {stageTwoPack} from '../dist/v03-overlay.mjs';
import {commandFor,stageOneRoutes} from './v03-routes.mjs';
import {play,calibrate,cameraReplay} from './v03-stage2-routes.mjs';

const fixture = name => JSON.parse(readFileSync(new URL('./fixtures/'+name,import.meta.url),'utf8'));
const gate = stageOneRoutes.gate.slice(0,-1);
const start = profile => api.createV03Run(0,profile);
const action = (s,id) => api.v03View(s).actions.find(a => a.id === id);
function refused(s,id,code,args) {
  const before = structuredClone(s);
  const a = action(s,id);
  const result = api.v03Dispatch(s,{actionId:id,type:a?.type ?? 'interact',revision:s.revision,args:args ?? a?.args});
  assert.equal(result.ok,false,id);
  assert.equal(result.reason.code,code,id);
  assert.equal(result.state,s);
  assert.deepEqual(result.state,before);
}

test('New slots dispatch by profile; a stage-one wary save resumes its original rules and report', () => {
  const old = api.createV03Engine(base);
  const active = JSON.parse(readFileSync(new URL('./fixtures/v03-stage1-active.json',import.meta.url),'utf8'));
  const raw = JSON.stringify(active);
  const resumed = api.loadV03Save(raw,'wary');
  assert.deepEqual(resumed,active);
  assert.equal(api.v03View(resumed).box.items.length,0);
  assert.deepEqual(play(resumed,['wary-neutral']),play(active,['wary-neutral'],old));
  assert.equal(api.loadV03Save(raw,'indecisive'),null);
  assert.deepEqual(api.createV03Run(4),api.createV03Run(4,'wary'));
  assert.equal(api.V03_SAVE_KEY,api.v03SaveKeyForProfile('wary'));
  assert.equal(api.v03SaveKeyForProfile('indecisive'),'summoning-prototype-v03:expedition:indecisive');
  assert.equal(api.v03SaveKeyForProfile('toString'),null);
  for (const profile of api.V03_PROFILES) {
    const other = profile === 'wary' ? 'indecisive' : 'wary';
    const s = play(start(profile),['shoot-receipt']);
    assert.deepEqual(api.loadV03Save(JSON.stringify(s),profile),s);
    assert.equal(api.loadV03Save(s,other),null);
    const swapped = {...s,profile:other};
    assert.throws(() => api.v03View(swapped));
    assert.equal(api.v03Dispatch(swapped,{}).reason.code,'invalidState');
    for (const bad of [swapped,{...s,cameraUsesLeft:5},{...s,history:['shoot-rumor']},
      {...s,version:'v03-stage1'},{...s,profile:'unknown'}]) assert.equal(api.loadV03Save(bad),null);
  }
  assert.throws(() => api.createV03Run(0,'toString'),RangeError);
  assert.throws(() => api.createV03Run(0,null),RangeError);
});

test('T03: photo target, provenance, visible capabilities and courier fallback replay exactly', () => {
  const trace = fixture('trace-camera.json');
  assert.deepEqual(cameraReplay(),trace);
  let s = start('wary');
  for (const step of trace.steps) {
    const result = api.v03Dispatch(s,step.command);
    assert.equal(result.ok,step.ok);
    if (!result.ok) assert.equal(result.state,s);
    assert.deepEqual(result.state,api.loadV03Save(result.state,'wary'));
    s = result.state;
  }
  assert.equal(trace.photo.derivedFrom,'receipt');
  assert.equal(trace.photo.source,'dispatch-batch');
  assert.deepEqual(trace.photo.capabilities,['paper.number','paper.date']);
  assert.equal(s.cameraUsesLeft,4);
  assert.equal(s.report.endingId,'wary-private');
  const photoFirst = play(start(),['shoot-receipt','read-receipt']);
  const evidence = api.v03View(photoFirst).evidence;
  assert.deepEqual(evidence[0].capabilities,evidence[1].capabilities);
  assert.equal(new Set(evidence.map(e=>e.source)).size,1);
  assert.deepEqual(api.v03View(photoFirst).identity.verifiedSources,[]);
  const atWarehouse = play(photoFirst,gate.slice(1,-1));
  const identify = commandFor(api.v03View(atWarehouse),'identify');
  refused(atWarehouse,'identify','invalidProof',{...identify.args,evidenceIds:['photo-receipt','notch-match']});
  const confronted = play(atWarehouse,['identify','show-receipt-photo']);
  refused(confronted,'inspect-seal','evidenceRequired');
  refused(confronted,'compare-chains','evidenceRequired');
  assert.equal(play(confronted,['wary-neutral']).phase,'complete');
  const withOriginal = play(start(),['read-receipt','take-original',...gate.slice(1),'inspect-seal','compare-chains','wary-private']);
  assert.equal(withOriginal.report.endingId,'wary-private');
  assert.ok(!withOriginal.evidence.includes('seal'));
});

for (const order of [['shoot-receipt','read-receipt'], ['read-receipt','shoot-receipt']]) {
  test('Receipt provenance survives save/resume: '+order.join(' then '), () => {
    function resumeAfter(state,id) {
      const advanced = play(state,[id]);
      const resumed = api.loadV03Save(JSON.stringify(advanced),'wary');
      assert.deepEqual(resumed,advanced);
      return resumed;
    }

    let state = start('wary');
    const paper = ['paper.number','paper.date'];
    for (const id of order) {
      state = resumeAfter(state,id);
      const view = api.v03View(state);
      assert.deepEqual(view.identity.verifiedSources,[]);
      assert.equal(view.evidence.length,state.revision);
      for (const clue of view.evidence) {
        assert.equal(clue.source,'dispatch-batch');
        assert.deepEqual(clue.capabilities,paper);
      }
    }
    const beforeCourier = api.v03View(state);
    const photo = beforeCourier.evidence.find(e => e.id === 'photo-receipt');
    const receipt = beforeCourier.evidence.find(e => e.id === 'receipt');
    assert.equal(photo.derivedFrom,receipt.id);
    assert.equal(photo.source,receipt.source);

    const atWarehouse = play(state,gate.slice(1,-1));
    const args = commandFor(api.v03View(atWarehouse),'identify').args;
    refused(atWarehouse,'identify','invalidProof',{...args,evidenceIds:[photo.id,'notch-match']});
    const shown = resumeAfter(play(atWarehouse,['identify']),'show-receipt-photo');
    const shownPaper = api.v03View(shown).evidence.find(e => e.id === 'photo-shown');
    assert.equal(shownPaper.source,photo.source);
    assert.deepEqual(shownPaper.capabilities,paper);
    refused(shown,'inspect-seal','evidenceRequired');
    refused(shown,'compare-chains','evidenceRequired');

    const verified = api.v03View(resumeAfter(state,'ask-courier'));
    assert.deepEqual(verified.evidence.slice(0,-1),beforeCourier.evidence);
    const seal = verified.evidence.at(-1);
    assert.deepEqual([seal.id,seal.kind,seal.source],['seal','fact','courier']);
    assert.deepEqual(new Set(verified.evidence.map(e => e.source)),new Set(['dispatch-batch','courier']));
    assert.deepEqual(verified.identity.verifiedSources,[]);
  });
}

test('I06: only published local subjects work; exact args, replay, expiry and real five-use limit', () => {
  let s = start();
  const shot = commandFor(api.v03View(s),'shoot-receipt');
  for (const args of [{},{instanceId:'invalid',targetId:'receipt'},{instanceId:'camera-1',targetId:'seal'}]) {
    refused(s,'shoot-receipt','invalidArgs',args);
  }
  refused(s,'shoot-signature','unavailable');
  s = play(s,['shoot-receipt']);
  assert.equal(api.v03Dispatch(s,shot).reason.code,'staleRevision');
  refused(s,'shoot-receipt','alreadyDone');
  s = play(s,['shoot-rumor','read-receipt','station-barracks','shoot-barracks-log','barracks-gate']);
  assert.equal(action(s,'shoot-signature'),undefined);
  s = play(s,['sign-gate','check-window','shoot-signature','register-gate','post-shed','shoot-waybill',
    'compare-waybill','shed-post','post-warehouse']);
  assert.equal(s.cameraUsesLeft,0);
  assert.equal(api.v03View(s).evidence.filter(e=>e.role === 'photo').length,5);
  refused(s,'shoot-wrist','noUsesLeft');
  let late = start();
  while (late.elapsed < base.timeLimit-1) late = play(late,[late.position === 'Z01'?'station-barracks':'barracks-station']);
  refused(late,'shoot-barracks-log','insufficientTime');
  const config = stageTwoPack(base,additions,'wary');
  config.camera.width = 2;
  config.camera.maxUses = 2;
  const tuned = api.createV03Engine(config);
  const after = play(tuned.createV03Run(),['shoot-receipt'],tuned);
  const [camera] = tuned.v03View(after).box.items;
  assert.deepEqual([camera.width,camera.maxUses,camera.usesLeft],[2,2,1]);
  config.camera.width = config.camera.height = 3;
  assert.throws(() => api.createV03Engine(config),/overlapping/);
});

test('Trait observations are learned in the field on both entrances and never identify the guest', () => {
  const first = play(start('indecisive'),['station-warehouse']);
  assert.doesNotMatch(JSON.stringify(api.v03View(first)),/教官|接应人|医官|登记员|guard-cue|medic-cue|Z06B/);
  for (const entrance of ['gate','freight']) {
    const prelude = ['station-barracks','check-barracks','barracks-station'];
    const prefix = stageOneRoutes[entrance].slice(0,stageOneRoutes[entrance].indexOf('ask-medic')+1);
    const s = play(start('indecisive'),[...prelude,...prefix]);
    assert.equal(s.firstEntrance,entrance);
    const v = api.v03View(s);
    const cues = v.evidence.filter(e => e.role === 'traitCue');
    assert.deepEqual(cues.map(e=>e.source),['training-guard','M']);
    assert.ok(cues.every(e => !e.capabilities.includes('identity')));
    assert.deepEqual(v.identity.verifiedSources,[]);
    const encounter = play(s,['ask-registrar','post-warehouse','match-wrist','match-notch']);
    const args = commandFor(api.v03View(encounter),'identify').args;
    refused(encounter,'identify','invalidProof',{...args,evidenceIds:cues.map(e=>e.id)});
    const finished = play(encounter,['identify','explain-return','personal-confirm']);
    assert.deepEqual(api.v03View(finished).identity.verifiedSources,['M','R']);
    assert.equal(finished.report.outcome.speaker,'勇者');
    assert.match(finished.report.outcome.result,/送回原来的世界/);
  }
  const wary = play(start('wary'),['station-barracks','check-barracks','barracks-station',...gate]);
  assert.ok(!api.v03View(wary).evidence.some(e=>e.role === 'traitCue'));
});

test('T08: original, photo and courier cannot substitute for the two concerns, withdrawal or personal choice', () => {
  const s = play(start('indecisive'),['read-receipt','take-original','shoot-receipt','ask-courier',...gate.slice(1)]);
  assert.ok(api.v03View(s).box.items.some(i=>i.itemId === 'I01'));
  assert.ok(s.evidence.includes('seal'));
  assert.match(api.v03View(s).description,/谁说了算/);
  for (const id of ['inspect-seal','wary-private','personal-confirm','choose-return']) refused(s,id,'unavailable');
  refused(s,'ask-both-to-leave','evidenceRequired');
  const coach = play(s,['warehouse-station','station-barracks','check-barracks','ask-coach',
    'barracks-station','station-warehouse']);
  refused(coach,'ask-both-to-leave','evidenceRequired');
  const both = play(coach,['warehouse-post','post-shed','compare-waybill','ask-escort','shed-post','post-warehouse']);
  refused(both,'choose-return','unavailable');
  const chosen = play(both,['ask-both-to-leave','choose-return']);
  assert.equal(chosen.report.breakdown.baseTier,'optimal');
  assert.deepEqual(api.loadV03Save(chosen),chosen);
  assert.match(chosen.report.outcome.quote,/我想回家.*不愿替王国出征/);
  assert.match(chosen.report.outcome.result,/留在门外.*送回原来的世界/);
});

test('Z06B scene and map follow the witnesses’ departure through save/resume', () => {
  const initial = start('indecisive');
  const warehouse = view => view.region.nodes.find(n => n.id === 'Z05');
  const early = api.v03View(initial);
  assert.equal(warehouse(early).visited,false);
  assert.equal(warehouse(early).description,'');
  assert.doesNotMatch(JSON.stringify(early),/谁说了算|勇者独自站在粮仓里/);

  const route = fixture('calibration.json').indecisive['gate-optimal'].actions;
  const before = play(initial,route.slice(0,route.indexOf('ask-both-to-leave')));
  const arguing = api.v03View(before);
  assert.match(arguing.description,/那谁说了算/);
  assert.equal(warehouse(arguing).description,arguing.description);

  const after = play(before,['ask-both-to-leave']);
  const restored = api.loadV03Save(JSON.stringify(after),'indecisive');
  assert.deepEqual(restored,after);
  const quiet = '教官和接应人已经退到门外。勇者独自站在粮仓里，准备说出自己的选择。';
  for (const state of [after,restored]) {
    const view = api.v03View(state);
    assert.equal(view.description,quiet);
    assert.equal(warehouse(view).description,quiet);
  }
  const away = api.v03View(play(restored,['warehouse-station']));
  assert.notEqual(away.description,quiet);
  assert.equal(warehouse(away).description,quiet);
});

test('Confrontation description variants require known evidence references', () => {
  const pack = stageTwoPack(base,additions,'indecisive');
  pack.confrontation = {...pack.confrontation,descriptionVariants:[
    {requires:['absent-from-case'],description:'条件文案'}
  ]};
  assert.throws(() => api.createV03Engine(pack),/Invalid confrontation description variant/);
});

test('Recompute both entrances × both endings for each personality with one time-weighted par', () => {
  const frozen = fixture('calibration.json');
  for (const profile of api.V03_PROFILES) {
    const actual = calibrate(profile);
    assert.deepEqual(actual,frozen[profile]);
    assert.equal(actual.shared.elapsed,13);
    for (const entrance of ['gate','freight']) for (const tier of ['other','optimal']) {
      const route = actual[entrance+'-'+tier];
      const s = play(start(profile),route.actions);
      assert.equal(s.firstEntrance,entrance);
      assert.equal(s.report.breakdown.baseTier,tier);
      assert.equal(s.elapsed,route.elapsed);
      assert.equal(s.cameraUsesLeft,5);
      assert.deepEqual(api.v03View(s).box.items.map(i=>i.itemId),['I06']);
      assert.equal(s.report.breakdown.timeAdjustment,2*(13-s.elapsed));
    }
  }
});
