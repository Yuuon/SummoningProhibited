import assert from 'node:assert/strict';
import ledger from '../docs/story-migration/ledger.json' with {type:'json'};
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {materialCheckMappings} from '../tools/story-migration/material-check-comparison.mjs';
import {sha256} from '../tools/story-migration/producer.mjs';
import {choice,comparison,comparisonAvailable,fieldRows,reject,state,submit} from './candidate-world-comparison-qa.mjs';

const {MATERIAL_CHECK_OUTPUT:output,MATERIAL_CHECK_B1:b1,WORLD_COMPARISON_SOURCE:source}=process.env;
const settle=['agree','send'];
const gate=['go-0-1','do-id-b','identify','open'];
const routes={
  'outsider-r09':{
    historical:['do-id-a','go-0-2','do-id-b','identify','open','go-2-0','do-receipt','go-0-1','do-order','go-1-2','do-chain',...settle],
    alternate:['go-0-1','do-order','go-1-0','do-receipt','do-id-a','go-0-2','do-id-b','identify','open','do-chain',...settle],
    refusalDetour:['go-2-1','go-1-2'], backAndForth:['go-2-0','go-0-2'], results:[[12,98],[11,100]], counts:[4,6,10,1,11,8,6,4],
  },
  'trend-r06':{
    historical:['do-id-a',...gate,'go-1-0','do-order','do-print','go-0-1','do-private',...settle],
    alternate:['do-id-a','do-order','do-print',...gate,'do-private',...settle],
    refusalFrom:['do-id-a',...gate], backAndForth:['go-1-0','go-0-1'], results:[[11,100],[9,104]], counts:[3,2,10,1,7,8,6,3],
  },
  'uprising-r09':{
    historical:['do-id-a',...gate,'go-1-0','do-stub','do-clean','go-0-1','do-cross',...settle],
    alternate:['do-bait','do-id-a','do-stub','do-clean',...gate,'do-cross',...settle],
    refusalFrom:['do-bait','do-id-a',...gate], expirySkip:'do-bait',
    backAndForth:['go-1-0','go-0-1'], results:[[11,100],[10,102]], counts:[3,2,11,1,8,9,7,5],
  },
  'pursuit-r09':{
    historical:['do-id-a',...gate,'go-1-0','do-missing','do-tags','go-0-1','do-past','do-now',...settle],
    alternate:['do-filtered','do-id-a','do-missing','do-tags',...gate,'do-past','do-now',...settle],
    refuseAfter:'do-past', backAndForth:['go-1-0','go-0-1'], results:[[12,98],[11,100]], counts:[3,2,12,1,8,10,8,6],
  },
};

const pointer=(doc,ref)=>ref.split('/').slice(1).reduce((row,key)=>row[key],doc);
const prefixes=(route,name)=>route.slice(0,route.indexOf(name));
const command=(run,id)=>buildV03Command(run.view(),choice(run,id));

for(const [name,row] of Object.entries(routes)) test(name+' fixed material-check comparison',
  {skip:!comparisonAvailable(output)||!b1},async t=>{
    const load=file=>import(pathToFileURL(join(b1,file)));
    const [{enumerate},{readHistoricalRoutes},{makeObservations}]=await Promise.all([
      load('sources.mjs'),load('discover.mjs'),load('observations.mjs'),
    ]);
    const {candidate,prior,original,reference,pack,map,id,replay,checkCoverage}=await comparison(output,name+'-comparison');
    const rules=pack.world.negotiation.materialChecks;
    const byAction=new Map(rules.map(rule=>['compare:'+rule.target+':'+rule.resultFact,rule]));
    const checks=row.historical.filter(action=>byAction.has(id(action)));
    const first=checks[0];
    const firstRule=byAction.get(id(first));
    const refuse='do-refusal0';
    const prepared=prefixes(row.alternate,first);
    const refused=row.refusalFrom??[...prepared,...(row.refusalDetour??[]),...(row.refuseAfter?[row.refuseAfter]:[])];
    const entries=enumerate(map.row,reference);

    await t.test('old and world readers witness every node, both scores and the authored refusal',async()=>{
      const history=readHistoricalRoutes(await readFile(join(source,'README.md'),'utf8'),{
        path:'candidate-data/'+map.source.file,packSha256:map.source.sha256,
      });
      const tokens=row.historical.filter(name=>map.actions[id(name)]).map(name=>{
        const action=pointer(reference,map.actions[id(name)].path);
        return action.grant??action.id;
      });
      assert.deepEqual(history.routes.map(route=>[route.tokens,route.expectedBrowserElapsed]),[[tokens,row.results[0][0]]]);
      assert.deepEqual(Object.values(entries).map(items=>items.length),row.counts);
      const verified=new Set(), hotspots=new Set(), cards=new Set(), relations=new Set();
      const observation=makeObservations({pack:reference,entries},(_kind,key)=>verified.add(key));
      const collect=view=>{
        for(const shown of view.hotspots) {
          const ref=map.projections[view.position+':'+shown.id];
          const original=pointer(reference,map.layouts[ref]);
          for(const key of ['u','v','kind','label']) assert.equal(shown[key],original[key]);
          hotspots.add(view.position+':'+ref);
        }
        for(const card of view.investigation.board.cards) {
          assert.deepEqual(card.keywords,pointer(reference,map.cards[card.id]).keywords);
          cards.add(card.id);
        }
        for(const link of view.investigation.board.links) {
          const {requires,...original}=pointer(reference,map.relations[link.id]);
          assert.deepEqual(link,original);
          relations.add(link.id);
        }
      };
      const inspect=async({name,from,before,oldBefore,run,old,now,was})=>{
        if(oldBefore.revision===0) observation.start(oldBefore);
        const view=run.view(), legacyView=old.view();
        const original=pointer(reference,(map.actions[id(name)]??map.edges[id(name)]).path);
        const originalRule=original.from?{...original,type:'travel',at:original.from}:original;
        observation.success(originalRule,buildV03Command(oldBefore,oldBefore.actions.find(action=>action.id===name)),
          oldBefore,legacyView,was,old);
        if(name==='agree') observation.agreement(state(old).confrontation.receipt,view.revision);
        collect(before);
        collect(view);
        const provenance=view=>view.evidence.map(({id,kind,source,sourceLabel})=>[id,kind,source,sourceLabel]);
        assert.deepEqual(provenance(view),provenance(legacyView));
        if(view.identity.confirmed) assert.deepEqual(view.identity,legacyView.identity);
        const cold=await prior.loadSave(old.raw);
        assert.equal(cold.raw,old.raw);
        assert.deepEqual(cold.view(),legacyView);
        const rule=byAction.get(id(name));
        if(rule) {
          const action=map.actions[id(name)];
          assert.deepEqual(action.materials.map(ref=>pointer(reference,ref)),rule.materials);
          assert.deepEqual(action.dependencies.map(ref=>pointer(reference,ref)),rule.requires);
          assert.equal(pointer(reference,action.opening),'open');
          assert.equal(pointer(reference,action.result),rule.resultFact);
          assert.deepEqual(state(run).history.at(-1),{id:id(name),args:{targetId:rule.target,materialIds:rule.materials},
            event:{type:'compared',target:rule.target,variant:rule.resultFact,at:rule.at,facts:[rule.resultFact]}});
          assert.equal(view.elapsed,from.elapsed+rule.cost);
          assert.deepEqual([view.position,view.consentReceipt,view.report],[rule.at,null,null]);
          assert.equal(submit(run,id(name)).reason.code,'alreadyDone');
          const resumed=await candidate.loadSave(run.raw);
          const review=fieldRows(resumed,rule.target).find(option=>option.id===id(name));
          assert.equal(review.status,'review');
          assert.deepEqual(review.record.scene,now.scene);
          assert.deepEqual(resumed.reviewField().evidence.get(rule.resultFact).scene.beats,now.scene.beats);
          assert.equal(resumed.raw,run.raw);
        }
        if(name==='identify'||name==='send') assert.equal(now.scene,undefined);
      };
      for(const [i,route] of [row.historical,row.alternate].entries()) {
        const done=await replay(route,{inspect});
        assert.deepEqual([done.view().elapsed,done.view().report.score],row.results[i]);
        assert.deepEqual(done.view().report.returnAuthorization,{target:'subject',kind:'voluntary',consent:true});
      }
      const rejected=await replay([...refused,refuse],{inspect});
      const after=await candidate.loadSave(rejected.raw);
      assert(after.view().evidence.some(card=>card.id==='refusal0'&&card.kind==='claim'));
      assert.equal(after.view().consentReceipt,null);
      assert.deepEqual(after.reviewField().evidence.get('refusal0').scene.beats,after.review(after.view().revision).beats);
      assert.equal(after.raw,rejected.raw);
      reject(after,id('agree'),{targetId:'subject',offerId:'agree'});
      reject(after,id('send'),{targetId:'subject'});
      reject(after,id(first),{targetId:'subject',materialIds:firstRule.materials});
      let old=await prior.createRun(original,7);
      for(const step of [...refused,refuse]) old=submit(old,step).session;
      old=await prior.loadSave(old.raw);
      for(const action of ['agree','send']) reject(old,action);
      checkCoverage();
      assert.deepEqual(verified,new Set(Object.values(entries).flat().map(item=>item.key)));
      assert.deepEqual(hotspots,new Set(entries.hotspots.map(point=>point.at+':'+point.id)));
      assert.deepEqual(cards,new Set(entries.cards.map(card=>card.id)));
      assert.deepEqual(relations,new Set(entries.links.map(link=>link.id)));
    });

    await t.test('recheck identity, open, materials, dependencies, source, position and revision',async()=>{
      const visit=name==='outsider-r09'?'go-0-2':'go-0-1';
      const single=await replay(['do-id-a',visit]);
      reject(single,id('identify'));
      const unopened=await replay(prefixes(row.alternate,'open'));
      assert.equal(unopened.view().identity.confirmed,true);
      assert(!choice(unopened,id(first)));
      assert(!choice(unopened,id(refuse)));
      reject(unopened,id(first),{targetId:firstRule.target,materialIds:firstRule.materials});
      reject(unopened,id('send'),{targetId:firstRule.target});
      const lacks=await replay(row.historical.slice(0,row.historical.indexOf('open')+1));
      assert.equal(submit(lacks,id(first)).reason.code,'worldConditionRequired');
      if(name==='trend-r06') assert(choice(lacks,id(refuse)).enabled);
      if(name==='uprising-r09') assert(!choice(await replay(prepared),id(refuse)),'clean closes the bait option');
      if(name==='outsider-r09') assert(choice(await replay(prepared),id(refuse)).enabled,'receipt may still be used alone');

      const ready=await replay(prepared);
      const correct=command(ready,id(first)), raw=ready.raw;
      for(const args of [{targetId:'other'},{materialIds:[]},{materialIds:['filtered']},
        {materialIds:[...firstRule.materials,firstRule.resultFact]},{cost:0}]) {
        const forged=ready.submit({...correct,args:{...correct.args,...args}});
        assert.equal(forged.reason.code,'unavailable');
        assert.deepEqual(forged.view,ready.view());
      }
      assert.equal(ready.submit({...correct,revision:correct.revision-1}).reason.code,'staleRevision');
      assert.equal(ready.raw,raw);
      const away=submit(ready,id(row.backAndForth[0])).session;
      reject(away,id(first),correct.args);
      const {engine}=catalogSession(pack);
      const actual=state(ready), missing={...actual,actorPositions:{...actual.actorPositions,subject:away.view().position}};
      assert.equal(engine.v03Dispatch(missing,correct).ok,false);
      assert.equal(engine.loadV03Save(JSON.stringify(missing)),null);

      const result=rules.at(-1).resultFact;
      const fake=JSON.parse(raw);
      fake.state.evidence.push(result);
      await assert.rejects(candidate.loadSave(JSON.stringify(fake)),{code:'invalid-save-state'});
      const view=engine.v03View(fake.state);
      const agree=view.actions.find(action=>action.id===id('agree'));
      assert.equal(agree.enabled,false);
      assert.equal(engine.v03Dispatch(fake.state,buildV03Command(view,agree)).ok,false);
      if(checks.length===2) {
        assert.equal(submit(ready,id(checks[1])).reason.code,'worldConditionRequired');
        const withFakePast={...actual,evidence:[...actual.evidence,firstRule.resultFact]};
        const changed=engine.v03View(withFakePast), second=changed.actions.find(action=>action.id===id(checks[1]));
        assert.equal(second.enabled,false);
        assert.equal(engine.v03Dispatch(withFakePast,buildV03Command(changed,second)).ok,false);
      }
      const checked=await replay([...prepared,...checks]);
      assert(!choice(checked,id(refuse)),'completed comparison closes the refusal');
      reject(checked,id('send'),{targetId:firstRule.target});
    });

    await t.test('deadline produces no comparison and both failed saves cold read',async()=>{
      const final=checks.at(-1), rule=byAction.get(id(final));
      const prefix=prefixes(row.alternate,final).filter(name=>name!==row.expirySkip);
      assert.equal((31-prefix.length)%2,0);
      const loops=Array.from({length:(31-prefix.length)/2},()=>row.backAndForth).flat();
      const last=await replay([...prefix,...loops]);
      assert.equal(last.view().elapsed,31);
      assert(choice(last,id(final)).enabled);
      const expired=await replay([...prefix,...loops,final],{inspect:async({name,old})=>{
        if(name===final) {
          assert.equal(old.view().phase,'failed');
          assert(!old.view().evidence.some(card=>card.id===rule.resultFact));
          assert.equal((await prior.loadSave(old.raw)).raw,old.raw);
        }
      }});
      assert.deepEqual([expired.view().phase,expired.view().elapsed,expired.view().consentReceipt,expired.view().report],
        ['failed',32,null,null]);
      assert.deepEqual(state(expired).evidence,state(last).evidence);
      assert.equal(state(expired).history.at(-1).event.type,'exhausted');
      assert.equal((await candidate.loadSave(expired.raw)).raw,expired.raw);
    });

    await t.test('unknown source stages and unproved results are rejected before execution',()=>{
      const mapping=materialCheckMappings[map.row];
      const other=structuredClone(reference), sourceAction=map.actions[id(first)];
      pointer(other,sourceAction.path).visibleWhen.completedAction='identify';
      const bytes=Buffer.from(JSON.stringify(other));
      const sha=sha256(bytes);
      assert.throws(()=>compileCandidateComparison(bytes,map.row,{status:'isolated-candidate',candidate:{...ledger.rows[map.row].candidate,sha256:sha}},
        {...mapping,sha256:sha}),error=>error.message.startsWith(map.row+sourceAction.opening+'：'));
      const sameSource=structuredClone(pack);
      sameSource.world.facts.find(fact=>fact.id===firstRule.resultFact).source='different-source';
      assert.throws(()=>catalogSession(sameSource),TypeError);
      const duplicate=structuredClone(pack);
      duplicate.world.fieldwork.topics[0].records.push(firstRule.resultFact);
      assert.throws(()=>catalogSession(duplicate),TypeError);
      if(firstRule.materials.length===2) {
        const duplicateSource=structuredClone(pack);
        const facts=duplicateSource.world.facts;
        const [first,second]=firstRule.materials.map(id=>facts.find(fact=>fact.id===id));
        second.source=first.source;
        assert.throws(()=>catalogSession(duplicateSource),TypeError);
      }
      const {story,...rulesOnly}=pack;
      const {engine}=catalogSession(rulesOnly);
      const completed=row.alternate.reduce((state,step)=>{
        const view=engine.v03View(state);
        const action=view.actions.find(action=>action.id===id(step));
        const result=engine.v03Dispatch(state,buildV03Command(view,action));
        assert(result.ok,step);
        assert.equal(result.scene,undefined);
        return result.state;
      },engine.createV03Run(7));
      assert.deepEqual([completed.elapsed,completed.report.score],row.results[1]);
    });
  });
