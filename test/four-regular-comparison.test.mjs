import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import test from 'node:test';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {fourRegularComparisons} from '../tools/story-migration/four-regular-comparison.mjs';
import {json,sha256} from '../tools/story-migration/producer.mjs';
import {choice,comparison,reject,state,submit} from './candidate-world-comparison-qa.mjs';
import {pinnedConsumers} from './four-regular-pins.mjs';
import {routes} from './four-regular-routes.mjs';

const {WORLD_COMPARISON_SOURCE:source,FOUR_REGULAR_OUTPUT:output}=process.env;
const result=run=>[run.view().revision,run.view().elapsed,run.view().report?.score??null];
const file=async path=>JSON.parse(await readFile(path,'utf8'));
const originalLedger=new URL('../docs/story-migration/ledger.json',import.meta.url);

async function alteredSave(consumer,run,alter) {
  const save=JSON.parse(run.raw);
  alter(save.state);
  await assert.rejects(consumer.loadSave(JSON.stringify(save)),{code:'invalid-save-state'});
}

function alteredSource(row,reference,ledgerRow,alter,expected) {
  const pack=structuredClone(reference);
  alter(pack);
  const raw=Buffer.from(json(pack)), sha=sha256(raw);
  assert.throws(()=>compileCandidateComparison(raw,row,{...ledgerRow,candidate:{...ledgerRow.candidate,sha256:sha}},
    {...fourRegularComparisons[row],sha256:sha}),expected);
}

async function absentHandler(createConsumer,{pack,binding,id,reference},handler,room,actions,blocked,withMaterials) {
  const variant=structuredClone(pack);
  variant.world.entities.find(entity=>entity.id===handler).at=room;
  const bytes=Buffer.from(json(variant)), altered={...binding,packSha256:sha256(bytes)};
  const consumer=createConsumer({manifest:[altered],readPack:()=>bytes});
  let run=await consumer.createRun(altered,7);
  for(const name of actions) {
    const step=submit(run,id(name));
    assert(step.ok,name);
    run=step.session;
  }
  assert(!choice(run,id(blocked)));
  reject(run,id(blocked));
  assert(!state(run).evidence.includes(reference.actions.find(action=>action.id===blocked).grant));

  // Both material facts are still defined and the good archive contains them.
  // With this pack binding, replay must still check who produced the facts.
  const rebound=JSON.parse(withMaterials.raw);
  assert(['filter','guarantor'].every(id=>rebound.state.evidence.includes(id)));
  rebound.binding.packSha256=altered.packSha256;
  await assert.rejects(consumer.loadSave(JSON.stringify(rebound)),{code:'invalid-save-state'});
}

test('four generated comparisons through fixed Git readers', {skip:!output||!source},async t=>{
  const consumers=await pinnedConsumers();
  const {rows}=await file(originalLedger);
  const registrations=await file(join(output,'comparison-entry.json'));
  const totals={locations:0,edges:0,actions:0,agreements:0,hotspots:0,beats:0,cards:0,relations:0};
  const report=[];
  for(const [row,plan] of Object.entries(routes)) await t.test(row,async()=>{
    const caseId=row.replace('.','-')+'-comparison';
    const qa=await comparison(output,caseId,consumers);
    const {candidate,prior,reference,pack,map,id,checkCoverage}=qa;
    const title=reference.publicTitle??reference.title;
    assert.equal(pack.publicTitle??pack.title,title);
    assert.deepEqual(registrations.find(entry=>entry.id===caseId),{id:caseId,label:title,localPreview:true});
    const offer=Object.keys(reference.fieldNegotiation.agreements)[0];
    const send=reference.fieldNegotiation.returnRule.actionId;
    const choices=reference.actions.filter(action=>action.negotiation==='agree'||action.afterIdentity&&
      reference.evidence.some(fact=>fact.id===action.grant&&fact.kind==='claim')).map(action=>action.id);
    const replay=(route,{inspect}={})=>qa.replay(route,{inspect:async step=>{
      for(const name of choices) assert.equal(choice(step.run,id(name))?.enabled,choice(step.old,name)?.enabled,name);
      await inspect?.(step);
    }});
    const counts={locations:reference.nodes.length,edges:reference.edges.length,actions:reference.actions.length,agreements:1,
      hotspots:Object.values(reference.hotspots).flat().length,beats:Object.keys(reference.investigation.investigationBeats).length,
      cards:Object.keys(reference.investigation.investigationCards).length,relations:reference.investigation.investigationLinks.length};
    for(const key of ['locations','edges','actions','agreements','cards','relations']) assert.equal(Object.keys(map[key]).length,counts[key],key);
    assert.equal(Object.keys(map.layouts).length,counts.hotspots);
    for(const [key,pointer] of Object.entries(map.layouts)) {
      const [,,at,index]=pointer.split('/');
      const {id:sourceId,label,kind,u,v,actions}=reference.hotspots[at][index];
      assert.equal(map.projections[at+':'+key],sourceId);
      if(kind==='exit') {
        const link=pack.world.links.find(link=>link.id===actions[0]);
        assert.deepEqual([link.from,link.hotspot?.label??pack.nodes.find(node=>node.id===link.to).label,link.u,link.v],[at,label,u,v]);
      } else {
        const entity=pack.world.entities.find(entity=>entity.id===key);
        assert.deepEqual([entity.at,entity.label,entity.visualKind,entity.u,entity.v],[at,label,kind,u,v]);
      }
    }
    assert.equal(pack.story.nodes.length,counts.beats);
    for(const key of Object.keys(counts)) totals[key]+=counts[key];
    let beforeConsent, afterConsent, legacyArchive;
    const run=await replay(plan.main,{inspect:async ({name,run,old,from,before,oldBefore,now})=>{
      if(name===reference.fieldNegotiation.opening.id) {
        reject(run,id(send));
        reject(old,send);
        assert.equal(run.view().publicTitle,title);
      }
      if(name===offer) {
        beforeConsent=from.revision;
        afterConsent=run;
        reject(run,id(send),{targetId:'wrong-person'});
        reject(old,send,{targetId:'wrong-person'});
        assert.equal(run.view().report,null);
      }
      if(name===send) legacyArchive=old;
      if(row==='triumph.r08'&&name==='act_question_fake_insider') {
        const {undertakingReceipt,history,evidence}=state(run);
        assert.deepEqual(undertakingReceipt,{undertakingId:'insider-handover',signerId:'hs_fake_route_insider',at:'reg-registry',revision:7});
        assert.equal(history[6].event.type,'signed');
        assert(evidence.includes('doc_postwar_crest'));
        assert.equal(run.view().identity.confirmed,false);
        assert.equal(run.view().consentReceipt,null);
        await alteredSave(candidate,run,value=>{delete value.history[6].event.undertaking;});
      }
      if(row==='triumph.r08'&&name==='act_talk_envoy') {
        const names=['act_retell_south_avenue','act_retell_north_postroad',offer];
        assert.deepEqual(names.map(name=>before.actions.find(row=>row.id===id(name))?.enabled),[true,true,undefined]);
        assert.deepEqual(names.map(name=>oldBefore.actions.find(row=>row.id===name)?.enabled),[true,true,undefined]);
        assert(names.every(name=>choice(run,id(name))?.enabled));
      }
      if((row==='pursuit.r07'&&name==='do-avoid')||(row==='trend.r09'&&name==='do-cross')) {
        assert.equal(state(run).history.at(-1).event.type,'compared');
        assert.deepEqual(before.actions.find(action=>action.id===id(name)).args.materialIds,
          row==='pursuit.r07'?['filter','guarantor']:['id-a','id-b','typo']);
      }
      if(row==='trend.r09'&&name==='do-warn') {
        assert.deepEqual([from.history.at(-1).event.type,now.fieldRecord.acquired,run.view().elapsed-from.elapsed],
          ['compared',['warn'],1]);
        await alteredSave(candidate,run,value=>{value.history.at(-2).args.materialIds=['typo','typo','typo'];});
      }
      if(row==='royal-mandate.r12'&&name==='do-id-b') {
        assert.deepEqual(run.view().box.items,before.box.items);
        const [stone]=run.view().box.items;
        const {name,...item}=stone;
        assert.equal(name,item.label);
        assert.deepEqual([item],old.view().box.items);
        assert.deepEqual([stone.instanceId,stone.origin,stone.x,stone.y,stone.width,stone.height,stone.rotation,
          stone.rotatable,stone.usesLeft,stone.maxUses],['stone','bureau',0,0,1,1,0,false,null,null]);
        await alteredSave(candidate,run,value=>{value.history.at(-1).args.instanceId='other';});
      }
      if(row==='royal-mandate.r12'&&name==='do-fake') {
        assert.equal(run.view().evidence.find(fact=>fact.id==='fake').kind,'claim');
        assert.deepEqual(run.view().identity.verifiedSources.toSorted(),reference.identityRule.sources.toSorted());
      }
    }});
    assert.deepEqual(result(run),plan.result);
    assert.equal((await candidate.loadSave(afterConsent.raw)).raw,afterConsent.raw);
    assert.equal((await candidate.loadSave(run.raw)).raw,run.raw);
    assert.equal((await prior.loadSave(legacyArchive.raw)).raw,legacyArchive.raw);
    await assert.rejects(candidate.loadSave(legacyArchive.raw),{code:'pack-not-registered'});
    await assert.rejects(prior.loadSave(run.raw),{code:'pack-not-registered'});

    const extra=[];
    for(const route of plan.extras) extra.push(await replay(route));
    checkCoverage();
    if(row==='triumph.r08') {
      assert.deepEqual(result(extra[0]),[14,13,90]);
      const wrong=await replay(plan.extras[0].slice(0,-3));
      assert.equal(wrong.view().consentReceipt,null);
      reject(wrong,id(send));
      for(const name of ['act_retell_south_avenue','act_retell_north_postroad',offer]) assert.equal(choice(extra[1],id(name))?.enabled,false,name);
      alteredSource(row,reference,rows[row],p=>{delete p.actions[5].grant;},/签收/);
    } else if(row==='pursuit.r07') {
      assert.deepEqual(result(extra[0]),[6,6,null]);
      reject(extra[0],id(send));
      const oneSource=await replay(['go-0-1','do-id-b','do-guarantor']);
      assert.equal(oneSource.view().identity.confirmed,false);
      reject(oneSource,id('identify'));
      const ready=await replay(plan.main.slice(0,-3));
      await absentHandler(consumers.worldConsumer,qa,'lao-zhou','site0',['do-id-a','go-0-1'],'do-guarantor',ready);
      await absentHandler(consumers.worldConsumer,qa,'independent-intermediary','site1',['do-record'],'do-filter',ready);
      reject(ready,id('do-avoid'),{materialIds:['record','guarantor']});
      reject(ready,id('do-avoid'),{targetId:'lao-zhou'});
      assert(!state(ready).evidence.includes('avoid'));
    } else if(row==='trend.r09') {
      assert.deepEqual(result(extra[0]),[11,11,null]);
      reject(extra[0],id(send));
      const unprepared=await replay(['go-0-1','do-id-a','do-id-b']);
      assert(!choice(unprepared,id('identify')));
      reject(unprepared,id('identify'));
      const reprints=await replay(['do-first','do-typo','go-0-1','do-id-a']);
      reject(reprints,id('identify'));
      const ready=await replay(plan.main.slice(0,-4));
      reject(ready,id('do-cross'),{materialIds:['typo','typo','typo']});
      reject(ready,id('do-cross'),{targetId:'point-site1-3'});
      const compared=await replay(plan.main.slice(0,-3));
      assert.equal(choice(compared,id(offer))?.enabled,false);
      reject(compared,id(offer));
      alteredSource(row,reference,rows[row],p=>{p.actions[9].requires=['cross'];},/唯一的现场核对与当面说明/);
      alteredSource(row,reference,rows[row],p=>{p.actions.splice(7,1);},/动作或短拍分母/);
      assert.deepEqual(map.comparisonChain,{comparison:'/actions/6/grant',statement:'/actions/7',
        statementRequires:'/actions/7/requires/0',agreementRequires:'/actions/9/requires/0'});
    } else {
      assert.deepEqual(result(extra[0]),[15,14,94]);
      const refused=await replay(plan.extras[0].slice(0,7));
      assert.deepEqual(result(refused),[7,7,null]);
      reject(refused,id(send));
      const atStone=await replay(plan.main.slice(0,3));
      reject(atStone,id('do-id-b'),{instanceId:'other'});
      assert(!state(atStone).evidence.includes('id-b'));
      alteredSource(row,reference,rows[row],p=>{p.evidence.find(fact=>fact.id==='fake').kind='fact';},/须保留为陈述/);
    }
    report.push({row,baseline:result(run),preConsentRevision:beforeConsent,coldConsentRevision:afterConsent.view().revision,
      declared:counts,executed:{locations:counts.locations,edges:counts.edges,actions:counts.actions,agreements:counts.agreements,
        emittedBeats:counts.beats},comparedReadOnly:{cards:counts.cards,relations:counts.relations}});
  });
  assert.deepEqual(totals,{locations:14,edges:16,actions:47,agreements:4,hotspots:39,beats:41,cards:31,relations:16});
  t.diagnostic(JSON.stringify({totals,rows:report,scope:{browserClicksCounted:false,exhaustiveStateCoverage:false}}));
});
