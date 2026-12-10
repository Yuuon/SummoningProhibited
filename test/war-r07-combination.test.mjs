import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {mapping,row} from '../tools/story-migration/war-r07-combination.mjs';
import {json,sha256} from '../tools/story-migration/producer.mjs';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {choice,comparison,reject,state,submit} from './candidate-world-comparison-qa.mjs';
import {pinnedConsumers} from './four-regular-pins.mjs';
import {plans} from './war-r07-routes.mjs';

const {WORLD_COMPARISON_SOURCE:source,WAR_COMBINATION_OUTPUT:output,WAR_WORLD_COMMIT:worldRef}=process.env;
const file=async path=>JSON.parse(await readFile(path,'utf8'));
const outcome=run=>[run.view().revision,run.view().elapsed,run.view().report?.score];
const caseId='war-r07-candidate-combination';

function refuse(session,command) {
  const raw=session.raw;
  const result=session.submit({...command,revision:session.view().revision});
  assert.equal(result.ok,false,command.actionId);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
}

test('fixed candidate, source distinction and exactly two manual return protocols',{skip:!source||!output},async t=>{
  const consumers=await pinnedConsumers({worldRef:worldRef??null});
  const qa=await comparison(output,caseId,consumers);
  const {reference,pack,map,id,replay,prior,original,binding,candidate}=qa;
  const {rows}=await file(new URL('../docs/story-migration/ledger.json',import.meta.url));
  const ledger=rows[row];
  assert.deepEqual(await file(join(output,'comparison-entry.json')),[]);
  assert.equal(map.kind,'candidate-combination');
  assert.equal(map.sourceDifference,ledger.sourceDifference);
  assert.deepEqual(map.sourceReference,mapping.sourceReference);
  assert.equal(map.sourceReference.originalRowCompletion,false);
  assert.equal(map.sourceReference.officialEntry,false);
  assert.deepEqual(map.tiers,{agree:'/fieldNegotiation/agreements/agree/tier',accept:'/fieldNegotiation/agreements/accept/tier'});
  assert.equal(pack.evaluation.best.offer,'agree');
  assert.equal(pack.world.entities.filter(entity=>entity.kind==='person').length,3);
  for(const edge of ['go-1-0','go-2-0']) {
    const link=pack.world.links.find(link=>link.id===edge);
    assert.deepEqual([link.to,link.hotspot.label,pack.nodes.find(node=>node.id===link.to).label],['site0','城下铁匠铺','城下区']);
  }
  assert.deepEqual(Object.keys(map.producedFacts).sort(),reference.evidence.map(({id})=>id).sort());

  const oldRaw=await prior.createRun(original,7), newRaw=await candidate.createRun(binding,7);
  assert.deepEqual(newRaw.view().box.items,[]);
  const send=id('send');
  const watched=['do-withdraw','do-doctor','do-reason','do-receipt','do-refusal0','agree','accept','send'];
  const visibility=(run,key)=>choice(run,key)?.enabled;
  const witnessed=[];
  let finalOld, finalNew;
  for(const [scenario,{main,result}] of Object.entries(plans)) {
    const done=await replay(main,{inspect:async ({name,run,old,was,now})=>{
      const next=run.view();
      for(const action of watched) assert.equal(visibility(run,id(action)),visibility(old,action),`${name}: ${action}`);
      assert.deepEqual(next.sceneActors,old.view().sceneActors,name);
      assert.deepEqual(next.box.items.map(({name,...item})=>item),old.view().box.items,name);
      if(next.phase==='explore'&&!next.consentReceipt) {
        reject(run,send);
        reject(old,'send');
      }
      if(name==='pickup-receipt') {
        assert.deepEqual([now.fieldRecord.action.id,now.fieldRecord.acquired,now.scene,was.scene],
          [id(name),[],undefined,undefined]);
        const [item]=next.box.items;
        assert.deepEqual([item.instanceId,item.origin,item.x,item.y,item.width,item.height,item.rotation,item.rotatable,item.usesLeft],
          ['original','world',0,0,1,1,0,false,null]);
        reject(run,id(name));
        assert(!next.actions.some(action=>action.type==='discard'));
        assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
      }
      if(name==='do-receipt') {
        assert.deepEqual(state(run).history.at(-1).event,{type:'used',target:'subject',facts:['receipt']});
        assert.equal(next.box.items[0].usesLeft,null);
        assert.equal(next.consentReceipt,null);
        assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
      }
      if(name==='do-withdraw') {
        assert.deepEqual(next.sceneActors,[]);
        assert.deepEqual(state(run).actorPositions,{instructor:'site0',helper:'site0',subject:'site2'});
        assert.deepEqual(state(run).history.at(-1).event,{type:'relocated',target:'point-site2-5',variant:'do-withdraw',
          from:'site2',to:'site0',actors:['instructor','helper'],facts:['withdraw']});
        reject(run,id('do-doctor'));
        reject(run,id('accept'));
      }
      if(name==='go-2-0'&&state(run).evidence.includes('withdraw')) {
        assert.deepEqual(next.sceneActors.map(({id})=>id).sort(),['helper','instructor']);
        assert.deepEqual((await candidate.loadSave(run.raw)).view(),next);
      }
      if(name==='do-doctor') {
        assert.deepEqual(state(run).history.at(-1).event.facts,['doctor']);
        assert.equal(next.consentReceipt,null);
        reject(run,id('do-withdraw'));
        reject(run,id('agree'));
      }
      if(name==='do-refusal0') {
        assert.equal(next.evidence.find(fact=>fact.id==='refusal0').kind,'claim');
        assert.equal(next.consentReceipt,null);
        assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
      }
      if(next.consentReceipt&&next.phase==='explore') {
        assert.equal(next.report,null);
        reject(run,send,{targetId:'helper'});
        reject(old,'send',{targetId:'helper'});
        assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
      }
      if(name==='send') {
        finalNew=run; finalOld=old;
        assert.deepEqual((await candidate.loadSave(run.raw)).reviewField(),run.reviewField());
        assert.deepEqual((await prior.loadSave(old.raw)).reviewField(),old.reviewField());
        reject(old,'send');
      }
    }});
    if(result) {
      assert.deepEqual(outcome(done),result);
      witnessed.push([scenario,...result]);
    }
  }
  qa.checkCoverage();
  const beforeOpen=await replay(['do-id-a','go-0-1','do-id-b','go-1-2','do-instructor','do-helper','identify']);
  assert.deepEqual(beforeOpen.view().sceneActors.map(({id})=>id).sort(),['helper','instructor']);
  for(const action of ['do-withdraw','do-doctor']) {
    assert(!choice(beforeOpen,id(action)));
    reject(beforeOpen,id(action));
  }
  const beforeReceipt=await replay(plans.original.main.slice(0,8));
  assert(choice(beforeReceipt,id('do-receipt'))?.enabled);
  const receiptCommand=buildV03Command(beforeReceipt.view(),choice(beforeReceipt,id('do-receipt')));
  refuse(beforeReceipt,{...receiptCommand,args:{...receiptCommand.args,instanceId:'other'}});
  refuse(beforeReceipt,{...receiptCommand,args:{...receiptCommand.args,targetId:'point-site2-5'}});
  const noReceipt=await replay(plans.private.main.slice(0,6));
  const unopenedWithReceipt=await replay(plans.original.main.slice(0,6));
  assert.equal(unopenedWithReceipt.view().box.items[0].instanceId,'original');
  for(const run of [noReceipt,unopenedWithReceipt]) {
    assert(!choice(run,id('do-receipt')));
    refuse(run,receiptCommand);
  }
  refuse(beforeReceipt,{type:'discard',actionId:'discard:original',args:{instanceId:'original'}});
  const lookalike=structuredClone(pack);
  lookalike.world.inventory.push({...lookalike.world.inventory[0],id:'lookalike',x:1});
  const bytes=Buffer.from(json(lookalike)), variant={...binding,packSha256:sha256(bytes)};
  const lookalikeConsumer=consumers.worldConsumer({manifest:[variant],readPack:()=>bytes});
  let onlyLookalike=await lookalikeConsumer.createRun(variant,7);
  for(const action of plans.private.main.slice(0,6)) {
    const step=submit(onlyLookalike,id(action));
    assert(step.ok,action);
    onlyLookalike=step.session;
  }
  assert.deepEqual(onlyLookalike.view().box.items.map(item=>item.instanceId),['lookalike']);
  assert(!onlyLookalike.view().actions.some(action=>action.type==='use'));
  refuse(onlyLookalike,{...receiptCommand,actionId:'use:subject:lookalike',args:{targetId:'subject',instanceId:'lookalike'}});

  const backAndForth=Array.from({length:15},()=>['go-0-1','go-1-0']).flat();
  const latePickup=await replay(['do-id-a',...backAndForth],{inspect:({name,run,old})=>{
    if(name==='go-1-0'&&run.view().elapsed===31) {
      assert.equal(choice(old,'pickup-receipt')?.disabledReason.code,'insufficientTime');
      reject(old,'pickup-receipt');
    }
  }});
  assert.equal(choice(latePickup,id('pickup-receipt'))?.enabled,false);
  reject(latePickup,id('pickup-receipt'));
  assert.deepEqual(latePickup.view().box.items,[]);

  const badHistory=JSON.parse(finalNew.raw);
  const movement=badHistory.state.history.find(entry=>entry.id===id('do-withdraw'));
  movement.event.actors.pop();
  await assert.rejects(candidate.loadSave(JSON.stringify(badHistory)),{code:'invalid-save-state'});
  await assert.rejects(candidate.loadSave(finalOld.raw),{code:'pack-not-registered'});
  await assert.rejects(prior.loadSave(finalNew.raw),{code:'pack-not-registered'});
  assert.equal((await prior.loadSave(oldRaw.raw)).raw,oldRaw.raw);

  function rejectSource(mutate,path) {
    const changed=structuredClone(reference);
    mutate(changed);
    const bytes=Buffer.from(json(changed)), sha=sha256(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,row,{...ledger,candidate:{...ledger.candidate,sha256:sha}},
      {...mapping,sha256:sha}),error=>error.message.includes(path));
  }
  rejectSource(p=>{delete p.actions[6].visibleWhen.completedAction;},'/actions/6/visibleWhen/completedAction');
  rejectSource(p=>{p.actions[6].actorMoves.pop();},'/actions/6/actorMoves');
  rejectSource(p=>{delete p.actions[8].visibleWhen.excludes;},'/actions/8/visibleWhen/excludes');
  rejectSource(p=>{p.actions[13].target='point-site2-5';},'/actions/13');
  rejectSource(p=>{p.inventory.items[0].origin='bureau';},'/inventory/items/0/origin');
  rejectSource(p=>{p.inventory.discardable=['original'];},'/inventory/discardable');
  rejectSource(p=>{p.fieldNegotiation.agreements.accept.tier='optimal';},'/fieldNegotiation/agreements/accept/tier');

  t.diagnostic(JSON.stringify({worldRef,witnessed,executed:{actions:15,edges:6,locations:4,protocols:2,scenes:12},
    declaredHotspots:Object.keys(map.layouts).length,cards:Object.keys(map.cards).length,relations:Object.keys(map.relations).length,
    originalRowCompletions:0,officialEntries:0}));
});
