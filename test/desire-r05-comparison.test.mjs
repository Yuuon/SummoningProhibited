import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {createV03SlotCoordinator} from '../dist/v03-storage.mjs';
import {validPlacements} from '../dist/v03-packing.mjs';
import {catalogSession,desireRuntimeSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {adaptRuntimeView} from '../dist/v04-route.mjs';
import {choice,reject,state,submit} from './candidate-world-comparison-qa.mjs';

const {DESIRE_R05_OUTPUT:output,WORLD_FIXED_CONSUMER:consumerPath}=process.env;
const read=async file=>JSON.parse(await readFile(join(output,file),'utf8'));
const caseId='desire-r05-comparison';
const a=['market-broker','ask-clerk','broker-market'];
const b=['market-witch','ask-witch','witch-broker','read-ledger','trace-ticket','broker-market'];
const identity=['show-contract','compare-archive','read-wrist','market-clinic','check-clinic','clinic-market','confirm-identity'];
const quote=['invite-parties','hear-offer'];
const verifyPrior=['market-broker','verify-receipt','check-seal','broker-market','invite-parties','agree-price'];
const one=[...a,...identity,...quote,'settle-one','return-hero'];
const two=[...b,...identity,...quote,...verifyPrior,'settle-two','return-hero'];
const investigateFirst=['market-broker','ask-clerk','read-ledger','check-seal','broker-market','show-contract','market-broker',
  'verify-receipt','broker-market',...identity.slice(1),'invite-parties','hear-offer'];
const photos=['equip-camera','market-witch','ask-witch','witch-broker','read-ledger','trace-ticket','check-seal','shoot-ledger',
  'broker-market','show-contract','shoot-contract',...identity.slice(1),...quote,'show-ledger-photo','agree-price','settle-two','return-hero'];
const beats=scene=>scene?.beats.map(({speakerId,speakerLabel,mode,text})=>[speakerId,speakerLabel,mode,text]);

test('desire fixed CLI bytes through the independent consumer and the existing live reader',
  {skip:!output||!consumerPath},async t=>{
    const {createFixedCaseConsumer}=await import(pathToFileURL(consumerPath));
    const manifest=await read('manifest.json'), [binding]=manifest;
    const pack=await read(binding.path), map=await read('source-maps/'+caseId+'.json');
    const consumer=createFixedCaseConsumer({manifest,readPack:path=>readFile(join(output,path))});
    const legacy=desireRuntimeSession.engine;
  const publicTitle=legacy.v03View(legacy.createV03Run(7)).publicTitle;
  const [registration]=await read('comparison-entry.json');
  assert.equal(publicTitle,'欲望');
  assert.equal(pack.publicTitle,publicTitle);
  assert.equal(registration.label,publicTitle);
  const opened=await consumer.createRun(binding,7);
  assert.equal(opened.view().publicTitle,publicTitle);
  assert.equal((await consumer.loadSave(opened.raw)).view().publicTitle,publicTitle);
    const ids=new Map(Object.entries({...map.actions,...map.edges}).map(([id,entry])=>[entry.id,id]));
    const id=name=>ids.get(name);
    const seen=new Set(), variants=new Set(), visited=new Set();
    async function replay(route) {
      let run=await consumer.createRun(binding,7), old=legacy.createV03Run(7);
      for(const name of route) {
        const view=legacy.v03View(old), act=view.actions.find(a=>a.id===name);
        assert(act?.enabled,name+' old '+JSON.stringify(act?.disabledReason));
        const was=legacy.v03Dispatch(old,buildV03Command(view,act)), now=submit(run,id(name));
        assert(was.ok,name+' legacy '+JSON.stringify(was.reason));
        assert(now.ok,name+' candidate '+JSON.stringify(now.reason));
        old=was.state;
        run=now.session;
        const current=state(run), s=run.view();
        assert.deepEqual([s.elapsed,s.revision,s.position,s.phase,current.evidence,current.firstEntrance],
          [old.elapsed,old.revision,old.position,old.phase,was.view.evidence.map(f=>f.id),old.firstEntrance],name);
        assert.equal(current.verified,old.confirmed?pack.world.transfer.recipient:null,name);
        const actors=Object.keys(old.actorPositions);
        assert.deepEqual(Object.fromEntries(actors.map(id=>[id,current.actorPositions[id]])),old.actorPositions,name);
        assert.deepEqual(current.objectHolders,old.objectHolders,name);
        assert.deepEqual(s.hotspots.map(p=>p.id).sort(),was.view.hotspots.map(p=>p.id==='accompanying-hero'?'hero':p.id).sort(),name);
        assert.deepEqual(s.box.items.map(i=>[i.instanceId,i.usesLeft]),was.view.box.items.map(i=>[i.instanceId,i.usesLeft]),name);
        assert.deepEqual(beats(now.scene),beats(was.scene),name);
        if(was.scene?.backdrop) assert.deepEqual(now.scene.backdrop,was.scene.backdrop,name);
        assert.deepEqual(s.investigation,was.view.investigation,name);
        assert.equal(current.transaction?.payment.amount,old.confrontation.exchange?.amount,name);
        assert.equal(Boolean(current.consentReceipt),Boolean(old.confrontation.exchange?.consent),name);
        assert.equal(current.currentQuote,old.confrontation.offerId,name);
        if(current.report) {
          assert.equal(current.report.score,old.report.breakdown.total);
          for(const key of ['outcome','handoverSteps','witness','notes','endingLabel']) assert.deepEqual(current.report[key],old.report[key],key);
          reject(run,id('return-hero'));
        }
        assert.equal((await consumer.loadSave(run.raw)).raw,run.raw);
        assert.deepEqual(run.review(s.revision),now.scene??null);
        assert.deepEqual(legacy.loadV03Save(JSON.stringify(old)),old);
        if(s.phase!=='failed') seen.add(name);
        visited.add(s.position);
        if(['market-broker','broker-market'].includes(name)&&now.scene) variants.add(name);
        if(name==='invite-parties'&&current.currentQuote) variants.add(name);
        if(name==='read-wrist'&&current.evidence.includes('clinic-match')) variants.add(name);
      }
      return run;
    }

    await t.test('four quote orders, both actual prices, evidence and distinct report variants',async()=>{
      const routes=[one,two,[...investigateFirst,'agree-price','settle-two','return-hero'],
        [...two.slice(0,-2),'market-clinic','clinic-market','invite-parties','settle-two','return-hero']];
      for(const [index,route] of routes.entries()) {
        const end=await replay(route);
        assert.deepEqual([end.view().elapsed,end.view().report.score],[[13,74],[22,76],[19,82],[25,70]][index]);
        if(index===0) assert.doesNotMatch(end.view().report.outcome.result,/原先实收|旧账短付/);
      }
      const withCamera=await replay(photos);
      assert.equal(withCamera.view().box.items[0].usesLeft,3);
      assert.match(withCamera.view().report.outcome.result,/账页影像/);
      assert.equal(withCamera.view().report.notes.length,1);
    });

    await t.test('complete source count, clinical order and witnessed escort',async()=>{
      const start=await consumer.createRun(binding,7);
      const equipment=choice(start,id('equip-camera'));
      assert(validPlacements([...start.view().box.items,equipment.item],equipment.pickupPreview.placements));
      await replay(['ask-weigher','market-witch','witch-market','market-broker','broker-witch']);
      await replay([...a,'market-clinic','inspect-clinic-record','clinic-market','read-wrist']);
      assert.deepEqual(seen,new Set([...Object.values(map.actions),...Object.values(map.edges)].map(row=>row.id)));
      assert.deepEqual([Object.keys(map.actions).length,Object.keys(map.edges).length,visited.size,variants.size],[23,8,4,4]);
      assert.equal(Object.values(map.actions).filter(a=>a.beats).length,22);
      const accompanied=await replay([...b,...identity,...quote,'market-broker','verify-receipt']);
      assert.equal(state(accompanied).actorPositions.hero,'broker');
      reject(accompanied,id('broker-witch'));
      assert(!choice(accompanied,id('return-hero')));
    });

    await t.test('photograph follows its declared site even when the original and holder move together',async()=>{
      const variant=structuredClone(pack);
      const shot=variant.world.fieldwork.photos.find(photo=>photo.result==='photo-contract');
      const holder=shot.holding.actor;
      shot.target=holder;
      const {engine}=catalogSession(variant);
      const prefix=['equip-camera','market-broker','ask-clerk','read-ledger','broker-market','show-contract'];
      const advance=(before,name)=>{
        const view=engine.v03View(before);
        const action=view.actions.find(action=>action.id===id(name));
        assert(action?.enabled,name);
        const next=engine.v03Dispatch(before,buildV03Command(view,action));
        assert(next.ok,name);
        return next.state;
      };
      const market=prefix.reduce(advance,engine.createV03Run(7));
      const actionId=['photograph',holder,shot.item].join(':');
      const view=engine.v03View(market);
      const photo=view.actions.find(action=>action.id===actionId);
      assert.equal(market.position,shot.at);
      assert(photo?.enabled);
      const command=buildV03Command(view,photo);
      const good=engine.v03Dispatch(market,command);
      assert(good.ok);
      assert.equal(good.state.elapsed,market.elapsed+1);
      assert.equal(good.state.inventory[shot.item],market.inventory[shot.item]-1);
      assert(good.state.evidence.includes(shot.result));
      assert.deepEqual(engine.loadV03Save(JSON.stringify(good.state)),good.state);

      const broker=advance(market,'market-broker');
      const raw=JSON.stringify(broker);
      const resumed=engine.loadV03Save(raw);
      const away=engine.v03View(resumed);
      assert.equal(resumed.position,'broker');
      assert.equal(resumed.actorPositions[holder],resumed.position);
      assert.equal(resumed.objectHolders[shot.holding.object],holder);
      assert(away.hotspots.some(point=>point.id===holder));
      assert(!away.actions.some(action=>action.id===actionId));
      const rejected=engine.v03Dispatch(resumed,{...command,revision:resumed.revision});
      assert.equal(rejected.ok,false);
      assert.equal(rejected.reason.code,'unavailable');
      assert.equal(JSON.stringify(rejected.state),raw);
    });

    await t.test('wrong price, recipient, place or owner and invented receipts cannot authorize payment',async()=>{
      const first=await replay(investigateFirst.slice(0,-1));
      assert(choice(first,id('hear-offer')).enabled);
      assert(!choice(first,id('agree-price')));
      reject(first,id('settle-two'));
      const agreed=await replay(two.slice(0,-2));
      const before=state(agreed);
      assert.equal(before.transaction,null);
      assert.equal(before.consentReceipt,null);
      reject(agreed,id('settle-one'));
      reject(agreed,id('settle-two'),{amount:1});
      reject(agreed,id('settle-two'),{recipientId:'witch'});
      reject(agreed,id('return-hero'));
      const away=await replay([...two.slice(0,-2),'market-clinic','clinic-market']);
      reject(away,id('settle-two'));
      const engine=catalogSession(pack).engine;
      const action=choice(agreed,id('settle-two'));
      for(const changed of [{...before,objectHolders:{'held-contract':'witch'}},
        {...before,actorPositions:{...before.actorPositions,weigher:'clinic'}}]) {
        assert.equal(engine.loadV03Save(JSON.stringify(changed)),null);
        assert.equal(engine.v03Dispatch(changed,buildV03Command(agreed.view(),action)).ok,false);
      }
      const genuine=await replay(two.slice(0,-1)), forged=JSON.parse(agreed.raw);
      forged.state.transaction=state(genuine).transaction;
      forged.state.consentReceipt=state(genuine).consentReceipt;
      await assert.rejects(consumer.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
      reject(genuine,id('settle-two'));
      assert.equal(state(genuine).transaction.revision,state(genuine).consentReceipt.transferRevision);
      const wrongSource=structuredClone(pack);
      wrongSource.world.facts.find(fact=>fact.id==='photo-ledger').source='independent-photo';
      assert.throws(()=>catalogSession(wrongSource),TypeError);
      const {story,...ruleOnly}=pack;
      const system=catalogSession(ruleOnly).engine;
      const settled=one.reduce((s,name)=>{
        const v=system.v03View(s), action=v.actions.find(a=>a.id===id(name));
        const outcome=system.v03Dispatch(s,buildV03Command(v,action));
        assert(outcome.ok,name);
        return outcome.state;
      },system.createV03Run(7));
      assert.deepEqual([settled.elapsed,settled.report.score],[13,74]);
    });

    await t.test('last safe hour, exhaustion, write error and single retry',async()=>{
      const offer=two.slice(0,-2);
      const visits=Array.from({length:8},()=>['market-clinic','clinic-market']).flat();
      const safe=await replay([...offer,...visits,'invite-parties','settle-two','return-hero']);
      assert.equal(safe.view().elapsed,39);
      const expired=await replay([...offer,...visits,'ask-weigher','invite-parties','settle-two']);
      assert.equal(expired.view().elapsed,40);
      assert.equal(expired.view().phase,'failed');
      assert.equal(state(expired).transaction,null);
      assert.equal(state(expired).consentReceipt,null);
      assert.equal(state(expired).objectHolders['held-contract'],'hero');
      const agreed=await replay(offer);
      const engine=catalogSession(pack).engine;
      const key='isolated-r05-test';
      const raw=JSON.stringify(state(agreed));
      const disk=new Map([[key,raw]]);
      let fail=true, writes=0;
      const slot=createV03SlotCoordinator({engine,profile:pack.profile,saveKey:key,homeKey:key+':home',
        locks:{request:(_key,_options,callback)=>callback()},storage:{
        getItem:id=>disk.get(id)??null,removeItem:id=>disk.delete(id),setItem(id,value) {
          if(fail) throw Error('quota');
          if(id===key) writes++;
          disk.set(id,value);
        },
      }});
      const commit=(actionId,snapshot)=>slot.commitCommand({sourceRevision:snapshot.rawView.revision,sourceRawSave:disk.get(key),
        buildCommand:view=>buildV03Command(view,view.actions.find(a=>a.id===id(actionId)))});
      const started=await slot.boot();
      assert.equal((await commit('settle-two',started)).status,'write-failed');
      assert.equal(disk.get(key),raw);
      const rawView=engine.v03View(engine.loadV03Save(raw));
      assert.deepEqual(adaptRuntimeView(rawView,{lowDifficultyHints:false}).actions,adaptRuntimeView(rawView,{lowDifficultyHints:true}).actions);
      fail=false;
      const saved=await commit('settle-two',started);
      assert.equal(saved.status,'ok',JSON.stringify(saved.error));
      assert.equal(saved.state.transaction.payment.amount,2);
      assert.equal(writes,1);
      assert.equal((await commit('return-hero',saved)).status,'ok');
      assert.equal(writes,2);
    });
  });
