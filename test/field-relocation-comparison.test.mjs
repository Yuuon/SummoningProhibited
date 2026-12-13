import assert from 'node:assert/strict';
import ledger from '../docs/story-migration/ledger.json' with {type:'json'};
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {relocationMappings} from '../tools/story-migration/field-relocation-comparison.mjs';
import {sha256} from '../tools/story-migration/producer.mjs';
import {choice,comparison,comparisonAvailable,reject,state,submit} from './candidate-world-comparison-qa.mjs';

const {FIELD_RELOCATION_OUTPUT:output,FIELD_RELOCATION_B1:b1,WORLD_COMPARISON_SOURCE:source}=process.env;
const royalPrep=['go-0-1','do-id-b','do-guard','do-patrol','do-exit'];
const risingPrep=['do-id-a','do-id-b','go-0-1','do-proof','go-1-0','do-trap'];
const finish=['identify','open','agree','send'];
const royalRoute=[...royalPrep,'do-safe','go-1-2',...finish];
const risingRoute=[...risingPrep,'do-partner','go-0-1','do-neutral',...finish];

const cases=[{
  key:'royal-mandate-r07',first:royalRoute,second:['do-id-a',...royalRoute],results:[[10,102],[11,100]],
  move:'do-safe',fact:'safe',prep:royalPrep,inspect:'do-id-b',originAnchor:'subject',afterTravel:'go-1-2',
  refusal:['go-0-2','go-2-0','go-0-1','go-1-0','go-0-2','go-2-1','do-id-b','do-refusal0'],
  last:royalPrep,backAndForth:['go-1-0','go-0-1'],
},{
  key:'uprising-r07',first:risingRoute,
  second:['do-trap','go-0-1','do-proof','go-1-0','do-partner','go-0-1','do-neutral',
    'go-1-0','do-id-a','do-id-b','go-0-1',...finish],results:[[12,98],[14,94]],
  move:'do-partner',fact:'partner',prep:risingPrep,inspect:'do-trap',originAnchor:'point-site0-4',afterTravel:'go-0-1',
  refusal:['do-refusal0'],last:risingPrep.slice(1),backAndForth:['go-0-1','go-1-0'],
}];

const pointer=(value,ref)=>ref.split('/').slice(1).reduce((row,key)=>row[key],value);
const siteActors=view=>view.sceneActors.map(actor=>actor.id).sort();
const append=(route,count,steps)=>[...route,...Array.from({length:count},()=>steps).flat()];

for(const row of cases) test(row.key+' CLI, legacy observations and real actor relocation',
  {skip:!comparisonAvailable(output)||!b1},async t=>{
    const load=file=>import(pathToFileURL(join(b1,file)));
    const [{enumerate},{readHistoricalRoutes},{makeObservations}]=await Promise.all([
      load('sources.mjs'),load('discover.mjs'),load('observations.mjs'),
    ]);
    const qa=await comparison(output,row.key+'-comparison');
    const {candidate,prior,map,pack,reference,id,replay,checkCoverage}=qa;
    const [rule]=pack.world.fieldwork.relocations;
    const history=readHistoricalRoutes(await readFile(join(source,'README.md'),'utf8'),{
      path:'candidate-data/'+map.source.file,packSha256:map.source.sha256,
    });
    const historic=row.first.filter(name=>Object.hasOwn(map.actions,id(name))).map(name=>{
      const action=pointer(reference,map.actions[id(name)].path);
      return action.grant??action.id;
    });
    assert.deepEqual(history.routes.map(route=>[route.tokens,route.expectedBrowserElapsed]),[[historic,row.results[0][0]]]);

    await t.test('both orders, short beats, coverage and save replay on each side',async()=>{
      const entries=enumerate(map.row,reference);
      const verified=new Set(), worldHotspots=new Set(), worldCards=new Set(), worldLinks=new Set();
      const observation=makeObservations({pack:reference,entries},(_kind,key)=>verified.add(key));
      function collect(view) {
        for(const shown of view.hotspots) {
          const sourceId=map.projections[view.position+':'+shown.id];
          const original=pointer(reference,map.layouts[sourceId]);
          assert.equal(shown.label,original.label);
          for(const key of ['u','v','kind']) assert.equal(shown[key],original[key]);
          worldHotspots.add(view.position+':'+sourceId);
        }
        for(const card of view.investigation.board.cards) worldCards.add(card.id);
        for(const link of view.investigation.board.links) worldLinks.add(link.id);
      }
      const inspect=async({name,from,before,oldBefore,run,old,now,was})=>{
        if(oldBefore.revision===0) observation.start(oldBefore);
        const legacyView=old.view(), view=run.view();
        const entry=map.actions[id(name)]??map.edges[id(name)];
        const original=pointer(reference,entry.path);
        const originalRule=original.from?{...original,type:'travel',at:original.from}:original;
        const command=buildV03Command(oldBefore,oldBefore.actions.find(action=>action.id===name));
        observation.success(originalRule,command,oldBefore,legacyView,was,old);
        if(name==='agree') observation.agreement(state(old).confrontation.receipt,view.revision);
        collect(before);
        collect(view);
        assert.deepEqual(siteActors(view),siteActors(legacyView));
        assert.deepEqual(state(run).actorPositions,state(old).actorPositions);
        const loaded=await prior.loadSave(old.raw);
        assert.equal(loaded.raw,old.raw);
        assert.deepEqual(loaded.view(),legacyView);
        assert.deepEqual(loaded.reviewField(),old.reviewField());
        if(name==='identify'||name==='send') assert.equal(now.scene,undefined);
        if(name===row.move) {
          assert.equal(view.revision,before.revision+1);
          assert.equal(view.position,before.position);
          assert.deepEqual(siteActors(before),[...rule.actors].sort());
          assert.deepEqual(siteActors(view),[]);
          assert(!view.hotspots.some(point=>point.id===row.originAnchor));
          assert.equal(state(run).consentReceipt,null);
          assert.equal(state(run).verified,null);
          assert.equal(view.report,null);
          assert.deepEqual(state(run).history.at(-1).event,{type:'relocated',target:rule.target,variant:rule.id,
            from:rule.at,to:rule.to,actors:rule.actors,facts:[row.fact]});
          assert.deepEqual(state(run).evidence,[...from.evidence,row.fact]);
          const raw=run.raw;
          const cold=await candidate.loadSave(raw);
          const heard=cold.reviewField().evidence.get(row.fact);
          assert.deepEqual(heard?.scene.beats,now.scene.beats);
          assert.deepEqual(cold.review(view.revision),now.scene);
          assert.equal(cold.raw,raw);
          assert.equal(submit(cold,id(row.move),{targetId:rule.target,relocationId:rule.id}).reason.code,'alreadyDone');
          assert.equal(submit(loaded,row.move).reason.code,'alreadyDone');
          reject(cold,id('send'));
          const next=submit(cold,id(row.afterTravel));
          assert(next.ok);
          assert.deepEqual(siteActors(next.view),[...rule.actors].sort());
        }
      };
      for(const [i,route] of [row.first,row.second].entries()) {
        const done=await replay(route,{inspect});
        assert.deepEqual([done.view().elapsed,done.view().report.score],row.results[i]);
        assert.deepEqual(done.view().report.returnAuthorization,{target:'subject',kind:'voluntary',consent:true});
      }
      const refusal=await replay(row.refusal,{inspect});
      assert(!choice(refusal,id(row.move)));
      reject(await candidate.loadSave(refusal.raw),id(row.move));
      reject(refusal,id('send'));
      checkCoverage();
      assert.deepEqual(verified,new Set(Object.values(entries).flat().map(item=>item.key)));
      assert.deepEqual(worldHotspots,new Set(entries.hotspots.map(item=>item.at+':'+item.id)));
      assert.deepEqual(worldCards,new Set(entries.cards.map(item=>item.id)));
      assert.deepEqual(worldLinks,new Set(entries.links.map(item=>item.id)));
    });

    await t.test('atomic guards, identity gates, forged state and deadline',async()=>{
      const short=await replay(row.prep.slice(0,-1));
      const blocked=submit(short,id(row.move));
      assert.equal(blocked.reason.code,'worldConditionRequired');
      const oldShort=row.key.startsWith('royal')?['go-0-1']:[];
      let old=await prior.createRun(qa.original,7);
      for(const step of oldShort) old=submit(old,step).session;
      assert.equal(submit(old,row.move).reason.code,'evidenceRequired');

      const ready=await replay(row.prep);
      const action=choice(ready,id(row.move));
      const command=buildV03Command(ready.view(),action);
      const {sceneActors}=ready.view();
      const before=state(ready);
      for(const args of [{targetId:'subject'},{actors:[]},{to:rule.at},{relocationId:'other'}]) {
        reject(ready,id(row.move),{...command.args,...args});
      }
      for(const change of [{revision:before.revision-1},{args:{...command.args,cost:0}}]) {
        const failed=ready.submit({...command,...change});
        assert.equal(failed.ok,false);
        assert.deepEqual(failed.view.sceneActors,sceneActors);
      }
      const {engine}=catalogSession(pack);
      for(const id of rule.actors) {
        const missing={...before,actorPositions:{...before.actorPositions,[id]:rule.to}};
        assert.equal(engine.loadV03Save(JSON.stringify(missing)),null);
        const declined=engine.v03Dispatch(missing,command);
        assert.equal(declined.ok,false);
        assert.deepEqual(declined.state,missing);
      }
      const away=submit(ready,id(row.backAndForth[0])).session;
      reject(away,id(row.move),command.args);
      reject(ready,id('identify'));
      if(rule.actors.length===2) {
        const early=await replay(['go-0-1','do-proof']);
        assert.deepEqual(siteActors(early.view()),[]);
        reject(early,id('do-neutral'));
        const one=await replay([...row.second.slice(0,-7),'do-id-a','go-0-1']);
        assert.equal(choice(one,id('identify')).enabled,false);
        reject(one,id('identify'),{targetId:'subject',evidenceIds:['id-a','id-a']});
        for(const [route,name] of [[row.first.slice(0,8),'do-neutral'],[row.first.slice(0,-2),'agree']]) {
          const present=await replay(route);
          const draft=state(present);
          const missing={...draft,actorPositions:{...draft.actorPositions,partner:rule.at}};
          assert.equal(engine.v03Dispatch(missing,buildV03Command(present.view(),choice(present,id(name)))).ok,false);
          assert.equal(engine.loadV03Save(JSON.stringify(missing)),null);
        }
        const consented=await replay(row.first.slice(0,-1));
        reject(consented,id('send'),{targetId:'partner'});
      }
      const paid=submit(ready,id(row.move)).session;
      const forged=JSON.parse(ready.raw);
      forged.state.evidence=state(paid).evidence;
      await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});

      const last=append(row.last,13,row.backAndForth);
      assert.equal((await replay(last)).view().elapsed,31);
      const expired=await replay([...last,row.move],{inspect:async({name,old})=>{
        if(name!==row.move) return;
        assert.deepEqual(old.view().sceneActors,sceneActors);
        assert.equal((await prior.loadSave(old.raw)).raw,old.raw);
      }});
      assert.deepEqual([expired.view().elapsed,expired.view().phase,expired.view().report],[32,'failed',null]);
      assert.deepEqual(state(expired).actorPositions,before.actorPositions);
      assert(!state(expired).evidence.includes(row.fact));
      assert.equal(expired.view().consentReceipt,null);
      assert.equal((await candidate.loadSave(expired.raw)).raw,expired.raw);
      reject(expired,id(row.move),command.args);
    });

    await t.test('source schema and dialogue independence',async()=>{
      const mapping=relocationMappings[map.row];
      const index=reference.actions.findIndex(action=>action.id===row.move);
      for(const [field,mutate] of [
        ['actorMoves/0/when',a=>{a.actorMoves[0].when={requires:['safe']};}],
        ['visibleWhen/holding',a=>{a.visibleWhen.holding={actorId:'subject'};}],
        ['visibleWhen',a=>{a.visibleWhen=null;}],
        ['actorMoves/0/to',a=>{a.actorMoves[0].to=a.at;}],
      ]) {
        const other=structuredClone(reference);
        mutate(other.actions[index]);
        const bytes=Buffer.from(JSON.stringify(other));
        const sha=sha256(bytes);
        assert.throws(()=>compileCandidateComparison(bytes,map.row,{status:'isolated-candidate',candidate:{...ledger.rows[map.row].candidate,sha256:sha}},
          {...mapping,sha256:sha}),error=>error.message.startsWith(map.row+'/actions/'+index+'/'+field+'：'));
      }
      if(rule.actors.length===2) {
        const other=structuredClone(reference);
        const handoff=other.actions.findIndex(action=>action.id==='do-neutral');
        other.actions[handoff].visibleWhen.actorPresent='proof';
        const bytes=Buffer.from(JSON.stringify(other));
        const sha=sha256(bytes);
        assert.throws(()=>compileCandidateComparison(bytes,map.row,{status:'isolated-candidate',candidate:{...ledger.rows[map.row].candidate,sha256:sha}},
          {...mapping,sha256:sha}),error=>error.message.startsWith(map.row+'/actions/'+handoff+'/visibleWhen/actorPresent：'));
      }
      const {story,...rules}=pack;
      const {engine}=catalogSession(rules);
      let current=engine.createV03Run(7);
      for(const name of row.first) {
        const view=engine.v03View(current);
        const action=view.actions.find(action=>action.id===id(name));
        const result=engine.v03Dispatch(current,buildV03Command(view,action));
        assert(result.ok,name);
        assert.equal(result.scene,undefined);
        current=result.state;
      }
      assert.deepEqual([current.elapsed,current.report.score],row.results[0]);
    });
  });
