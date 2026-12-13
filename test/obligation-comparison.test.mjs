import assert from 'node:assert/strict';
import ledger from '../docs/story-migration/ledger.json' with {type:'json'};
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildV03Command} from '../dist/v03-adapter.mjs';
import {catalogSession} from '../dist/v04-shared-runtime-sessions.mjs';
import {compileCandidateComparison} from '../tools/story-migration/candidate-world-comparison.mjs';
import {obligationMappings} from '../tools/story-migration/obligation-comparison.mjs';
import {sha256} from '../tools/story-migration/producer.mjs';
import {choice,comparison,comparisonAvailable,fieldRows,reject,state,submit} from './candidate-world-comparison-qa.mjs';

const {OBLIGATION_OUTPUT:output,OBLIGATION_PARTIAL:partial,OBLIGATION_B1:b1,WORLD_COMPARISON_SOURCE:source}=process.env;
const finish=['agree','send'];
const day=['identify','open'];
const tour=['go-2-0','go-0-1','go-1-0','go-0-2','go-2-1','go-1-2'];
const cases={
  'desire-r06':{
    history:['do-id-a','go-0-2','do-id-b',...day,'go-2-1','do-terms','go-1-2','do-empty','go-2-1','do-witness',
      'go-1-2','do-breach','do-cancel',...finish],
    alternate:['do-id-a','go-0-1','do-witness','do-terms','go-1-2','do-empty','do-id-b',...day,'do-breach','do-cancel',...finish],
    material:'do-breach',release:'do-cancel',visit:'go-0-2',effect:[14,11],score:[[15,92],[12,98]],
    tour,counts:[4,6,12,1,13,10,8,5],
  },
  'desire-r09':{
    history:['do-id-a','go-0-1','do-id-b','go-1-2',...day,'go-2-0','do-delivery','go-0-2','do-guest','do-match','do-break',...finish],
    alternate:['do-delivery','do-id-a','go-0-1','do-id-b','go-1-2','do-guest',...day,'do-match','do-break',...finish],
    material:'do-match',release:'do-break',visit:'go-0-2',effect:[12,10],score:[[13,96],[11,100]],
    tour,counts:[4,6,11,1,12,9,7,4],
  },
  'desire-r12':{
    history:['do-id-a','go-0-1','do-id-b',...day,'go-1-0','do-notice','go-0-1','do-name','do-proof','do-cancel',...finish],
    alternate:['do-notice','do-id-a','go-0-1','do-proof','do-id-b',...day,'do-name','do-cancel',...finish],
    material:'do-name',release:'do-cancel',visit:'go-0-1',effect:[11,9],score:[[12,98],[10,102]],
    tour:['go-1-0','go-0-1'],counts:[3,2,11,1,7,9,7,4],
  },
};

const before=(route,name)=>route.slice(0,route.indexOf(name));
const through=(route,name)=>route.slice(0,route.indexOf(name)+1);
const pointer=(doc,ref)=>ref.split('/').slice(1).reduce((row,key)=>row[key],doc);
const loadB1=file=>import(pathToFileURL(join(b1,file)));
const sourceTokens=(route,qa)=>route.filter(name=>qa.map.actions[qa.id(name)]).map(name=>{
  const original=pointer(qa.reference,qa.map.actions[qa.id(name)].path);
  return original.grant??original.id;
});

async function cold(reader,session) {
  const loaded=await reader.loadSave(session.raw);
  assert.equal(loaded.raw,session.raw);
  assert.deepEqual(loaded.view(),session.view());
  assert.deepEqual(loaded.reviewField(),session.reviewField());
  return loaded;
}

for(const [name,row] of Object.entries(cases)) test(name+' fixed obligation comparison',
  {skip:!comparisonAvailable(output)||!b1},async t=>{
    const [{enumerate},{readHistoricalRoutes},{makeObservations}]=await Promise.all([
      loadB1('sources.mjs'),loadB1('discover.mjs'),loadB1('observations.mjs'),
    ]);
    const qa=await comparison(output,name+'-comparison');
    const {candidate,prior,reference,pack,map,id,replay,checkCoverage}=qa;
    const [rule]=pack.world.obligations;
    assert.equal(rule.scope,row.release==='do-break'?'mistaken-association':'agreement');
    const refusal=[...through(row.history,'open'),'do-refusal0'];

    await t.test('covers each source pointer, both routes and the original refusal',async()=>{
      const historical=readHistoricalRoutes(await readFile(join(source,'README.md'),'utf8'),{
        path:'candidate-data/'+map.source.file,packSha256:map.source.sha256,
      });
      assert.deepEqual(historical.routes.map(route=>[route.tokens,route.expectedBrowserElapsed]),
        [[sourceTokens(row.history,qa),row.score[0][0]]]);
      const entries=enumerate(map.row,reference);
      assert.deepEqual(Object.values(entries).map(items=>items.length),row.counts);
      const counted=new Set(), hotspots=new Set(), cards=new Set(), relations=new Set();
      const observed=makeObservations({pack:reference,entries},(_kind,key)=>counted.add(key));
      const collect=view=>{
        for(const point of view.hotspots) {
          const ref=map.projections[view.position+':'+point.id];
          const original=pointer(reference,map.layouts[ref]);
          for(const key of ['u','v','kind','label']) assert.equal(point[key],original[key]);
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
        if(oldBefore.revision===0) observed.start(oldBefore);
        const view=run.view(), legacy=old.view();
        const sourceAction=pointer(reference,(map.actions[id(name)]??map.edges[id(name)]).path);
        const original=sourceAction.from?{...sourceAction,type:'travel',at:sourceAction.from}:sourceAction;
        observed.success(original,buildV03Command(oldBefore,oldBefore.actions.find(action=>action.id===name)),oldBefore,legacy,was,old);
        if(name==='agree') observed.agreement(state(old).confrontation.receipt,view.revision);
        collect(before);
        collect(view);
        const evidence=view=>view.evidence.map(({id,source,sourceLabel,kind})=>[id,source,sourceLabel,kind]);
        assert.deepEqual(evidence(view),evidence(legacy));
        if(view.identity.confirmed) assert.deepEqual(view.identity,legacy.identity);
        await cold(prior,old);
        const read=await cold(candidate,run);
        assert.equal(state(read).obligations[rule.relationId],view.evidence.some(e=>e.id===rule.resultFact)?'released':'active');
        if(name==='identify'||name==='send') assert.equal(now.scene,undefined);
        if(name===row.release) {
          assert.equal(from.obligations[rule.relationId],'active');
          assert.equal(view.elapsed,from.elapsed+rule.cost);
          assert.equal(view.position,rule.at);
          assert.deepEqual(state(read).history.at(-1),{
            id:id(name),args:{targetId:rule.target,relationId:rule.relationId},
            event:{type:'obligation-released',target:rule.target,relationId:rule.relationId,scope:rule.scope,at:rule.at,
              materials:rule.requires,revision:view.revision,facts:[rule.resultFact]},
          });
          assert.deepEqual([view.consentReceipt,view.report],[null,null]);
          assert.equal(submit(read,id(name)).reason.code,'alreadyDone');
          reject(read,id('send'),{targetId:'subject'});
          const option=fieldRows(read,rule.target).find(row=>row.id===id(name));
          assert.equal(option.status,'review');
          assert.deepEqual(read.reviewField().evidence.get(rule.resultFact).scene.beats,now.scene.beats);
          assert.equal(read.raw,run.raw);
        }
        if(name==='agree') {
          assert.equal(view.consentReceipt.recipientId,'subject');
          reject(read,id('send'),{targetId:'another-person'});
        }
      };
      for(const [i,route] of [row.history,row.alternate].entries()) {
        const done=await replay(route,{inspect});
        assert.deepEqual([done.view().elapsed,done.view().report.score],row.score[i]);
        assert.equal(state(done).history.findIndex(step=>step.event.type==='obligation-released')+1,row.effect[i]);
        assert.deepEqual(done.view().report.returnAuthorization,{target:'subject',kind:'voluntary',consent:true});
      }
      const declined=await replay(refusal,{inspect});
      const read=await cold(candidate,declined);
      assert.equal(state(read).obligations[rule.relationId],'active');
      assert(read.view().evidence.some(fact=>fact.id==='refusal0'&&fact.kind==='claim'));
      reject(read,id('agree'),{targetId:'subject',offerId:'agree'});
      reject(read,id('send'),{targetId:'subject'});
      await replay([...refusal,...row.tour],{inspect});
      checkCoverage();
      assert.deepEqual(counted,new Set(Object.values(entries).flat().map(item=>item.key)));
      assert.deepEqual(hotspots,new Set(entries.hotspots.map(item=>item.at+':'+item.id)));
      assert.deepEqual(cards,new Set(entries.cards.map(item=>item.id)));
      assert.deepEqual(relations,new Set(entries.links.map(item=>item.id)));
    });

    await t.test('checks stage, scope, materials, target, revision and authenticated release',async()=>{
      const actionId=id(row.release);
      const early=await replay(['do-id-a',row.visit]);
      reject(early,id('identify'));
      reject(early,actionId,{targetId:rule.target,relationId:rule.relationId});
      const verified=await replay(before(row.alternate,'open'));
      assert(!choice(verified,id('do-refusal0')));
      assert(!choice(verified,id(row.material)));
      if(rule.target==='subject') assert(!choice(verified,actionId));
      const missing=await replay(before(row.alternate,row.material));
      assert.equal(submit(missing,actionId).reason.code,'worldConditionRequired');

      const ready=await replay(before(row.history,row.release));
      const command=buildV03Command(ready.view(),choice(ready,actionId));
      assert.deepEqual(command.args,{targetId:rule.target,relationId:rule.relationId});
      const raw=ready.raw;
      for(const args of [{targetId:'another-target'},{relationId:'another-contract'},{scope:'mistaken-association'},
        {materials:[]},{cost:0},{oldName:'former-name'}]) {
        const result=ready.submit({...command,args:{...command.args,...args}});
        assert.equal(result.reason.code,'unavailable');
        assert.deepEqual(result.view,ready.view());
      }
      assert.equal(ready.submit({...command,revision:command.revision-1}).reason.code,'staleRevision');
      assert.equal(ready.raw,raw);
      const away=submit(ready,id(row.tour[0])).session;
      reject(away,actionId,command.args);
      const refused=await replay(refusal);
      reject(refused,actionId,command.args);

      const {engine}=catalogSession(pack);
      const forged=JSON.parse(ready.raw);
      forged.state.evidence.push(rule.resultFact);
      forged.state.obligations[rule.relationId]='released';
      await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
      const forgedView=engine.v03View(forged.state);
      const offer=forgedView.actions.find(action=>action.id===id('agree'));
      assert.equal(offer.enabled,false);
      assert.equal(engine.v03Dispatch(forged.state,buildV03Command(forgedView,offer)).ok,false);
      const genuine=ready.submit(command).session;
      const edited=JSON.parse(genuine.raw);
      edited.state.history.at(-1).event.scope='invented-scope';
      await assert.rejects(candidate.loadSave(JSON.stringify(edited)),{code:'invalid-save-state'});
      const coldRelease=await cold(candidate,genuine);
      assert.equal(coldRelease.view().consentReceipt,null);
      assert(choice(coldRelease,id('agree')).enabled);
    });

    await t.test('deadline is applied before release and its clock outcome cold reads',async()=>{
      const prefix=before(row.history,row.release);
      const last=rule.target==='subject'?30:31;
      const loops=Array.from({length:(last-prefix.length)/2},()=>[row.tour[0],row.visit]).flat();
      const route=[...prefix,...loops];
      const ready=await replay(route);
      assert.equal(ready.view().elapsed,last);
      assert(choice(ready,id(row.release)).enabled);
      const next=await replay([...route,row.release],{inspect:async({name,old})=>{
        if(name===row.release) await cold(prior,old);
      }});
      if(last===31) {
        assert.deepEqual([next.view().phase,next.view().elapsed,next.view().report,next.view().consentReceipt],['failed',32,null,null]);
        assert.deepEqual(state(next).evidence,state(ready).evidence);
        assert.equal(state(next).obligations[rule.relationId],'active');
        assert.equal(state(next).history.at(-1).event.type,'exhausted');
      } else {
        assert.equal(next.view().elapsed,31);
        assert.equal(state(next).obligations[rule.relationId],'released');
        const expired=await replay([...route,row.release,'agree']);
        assert.deepEqual([expired.view().phase,expired.view().elapsed,expired.view().consentReceipt],['failed',32,null]);
        await cold(candidate,expired);
      }
      await cold(candidate,next);
    });

    await t.test('scope and source conditions fail closed; renamed case still changes only its bound relation',async()=>{
      const mapping=obligationMappings[map.row], actionPointer=map.actions[id(row.release)].path;
      const source=structuredClone(reference);
      const action=pointer(source,actionPointer);
      action.visibleWhen.unmapped=true;
      const bytes=Buffer.from(JSON.stringify(source)), sha=sha256(bytes);
      const approved={status:'isolated-candidate',candidate:{...ledger.rows[map.row].candidate,sha256:sha}};
      assert.throws(()=>compileCandidateComparison(bytes,map.row,approved,{...mapping,sha256:sha}),
        error=>error.message.startsWith(map.row+actionPointer+'/visibleWhen/unmapped：'));
      const invalid=structuredClone(pack);
      invalid.world.obligations[0].scope='all-people';
      assert.throws(()=>catalogSession(invalid),TypeError);
      const conflicting=structuredClone(pack);
      conflicting.world.fieldwork.topics[0].records.push(rule.resultFact);
      assert.throws(()=>catalogSession(conflicting),TypeError);

      const renamed=structuredClone(pack), relationId='renamed-relation', otherId='other-agreement';
      Object.assign(renamed,{id:'renamed-case',configId:'renamed-config',version:'renamed-v1',title:'独立对照'});
      const {world}=renamed, person=world.entities.find(e=>e.summoned), originalId=person.id, newId='renamed-person';
      Object.assign(person,{id:newId,label:'另一位称谓'});
      for(const fact of world.facts) {
        if(fact.source===originalId) fact.source=newId;
        if(fact.identifies===originalId) fact.identifies=newId;
      }
      for(const row of [...world.fieldwork.topics,...world.refusals,...(world.negotiation.materialChecks??[]),...world.obligations]) {
        if(row.target===originalId) row.target=newId;
      }
      const [renamedRule]=world.obligations;
      renamedRule.relationId=relationId;
      world.negotiation.offers[0].obligation=relationId;
      world.facts.push({id:'other-release',source:renamedRule.target,kind:'fact',label:'另约结论',text:'独立关系记录'});
      world.obligations.push({...renamedRule,relationId:otherId,resultFact:'other-release',scope:'agreement'});
      delete renamed.story;
      const {engine}=catalogSession(renamed);
      const completed=row.alternate.reduce((state,name)=>{
        const view=engine.v03View(state);
        const runtimeId=name===row.release?'releaseObligation:'+renamedRule.target+':'+relationId:
          id(name).split(':').map(segment=>segment===originalId?newId:segment).join(':');
        const action=view.actions.find(candidate=>candidate.id===runtimeId);
        const result=engine.v03Dispatch(state,buildV03Command(view,action));
        assert(result.ok,name);
        assert.equal(result.scene,undefined);
        return result.state;
      },engine.createV03Run(7));
      assert.deepEqual(completed.obligations,{[relationId]:'released',[otherId]:'active'});
      assert.equal(completed.history.find(row=>row.event.type==='obligation-released').event.scope,rule.scope);
      assert(!completed.evidence.includes('other-release'));
      assert.deepEqual([completed.elapsed,completed.report.score],row.score[1]);
      assert.equal(completed.report.returnAuthorization.target,newId);
      assert.deepEqual(engine.loadV03Save(JSON.stringify(completed)),completed);
      const original=await replay(through(row.alternate,row.release));
      const forged={...state(original),caseId:renamed.id,version:renamed.version,configId:renamed.configId};
      assert.equal(engine.loadV03Save(JSON.stringify(forged)),null);
    });
  });

test('R11 is an unregistered partial witness; audit stays a separately unfulfilled condition',
  {skip:!comparisonAvailable(partial)||!b1},async()=>{
    const {readHistoricalRoutes}=await loadB1('discover.mjs');
    const qa=await comparison(partial,'desire-r11-obligation-partial');
    const {candidate,prior,original,pack,map,id,replay}=qa;
    const route=['do-id-a','go-0-1','do-id-b',...day,'do-original','go-1-0','do-chain','go-0-1','do-compare','do-cancel'];
    const history=readHistoricalRoutes(await readFile(join(source,'README.md'),'utf8'),{
      path:'candidate-data/'+map.source.file,packSha256:map.source.sha256,
    });
    assert.deepEqual(history.routes[0].tokens,[...sourceTokens(route,qa),'audit','agree','send']);
    assert.deepEqual(JSON.parse(await readFile(join(partial,'comparison-entry.json'),'utf8')),[]);
    assert.equal(map.kind,'partial-obligation-witness');
    assert.equal(map.target.selector,undefined);
    assert.equal(map.omitted[0].path,'/actions/8');
    assert.equal(id('do-audit'),undefined);
    assert(!pack.world.fieldwork.topics.some(topic=>topic.records.includes('audit')));
    assert.deepEqual(pack.world.negotiation.offers[0].requires,['audit']);
    assert.equal(pack.world.negotiation.offers[0].obligation,'issuer-original-contract');
    const {engine}=catalogSession(pack);
    const preRelease=state(await replay(before(route,'do-cancel')));
    const falseAudit={...preRelease,evidence:[...preRelease.evidence,'audit']};
    const view=engine.v03View(falseAudit);
    const offer=view.actions.find(action=>action.id===id('agree'));
    assert.equal(offer.enabled,false);
    assert.equal(engine.v03Dispatch(falseAudit,buildV03Command(view,offer)).ok,false);
    const achieved=await replay(route);
    const after=await cold(candidate,achieved);
    assert.deepEqual(state(after).obligations,{'issuer-original-contract':'released'});
    assert.deepEqual([after.view().revision,after.view().elapsed,after.view().consentReceipt,after.view().report],[11,11,null,null]);
    assert.equal(state(after).history.at(-1).event.type,'obligation-released');
    assert.equal(submit(after,id('agree')).reason.code,'worldConditionRequired');
    reject(after,id('send'),{targetId:'subject'});
    reject(after,'read:point-site1-3:audit',{targetId:'point-site1-3'});
    assert(choice(after,id('do-refusal0')).enabled);
    const refused=await cold(candidate,await replay([...route,'do-refusal0']));
    assert.equal(refused.view().elapsed,12);
    assert(refused.view().evidence.some(fact=>fact.id==='refusal0'&&fact.kind==='claim'));
    assert.deepEqual(state(refused).obligations,state(after).obligations);
    assert.equal(refused.view().consentReceipt,null);
    reject(refused,id('agree'));
    reject(refused,id('send'));
    const forged=JSON.parse(after.raw);
    forged.state.evidence.push('audit');
    await assert.rejects(candidate.loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});

    let old=await prior.createRun(original,7);
    for(const step of route) old=submit(old,step).session;
    old=await cold(prior,old);
    assert.equal(submit(old,'agree').reason.code,'evidenceRequired');
    reject(old,'send');
    const oldWrong=submit(old,'do-refusal0');
    assert(oldWrong.ok);
    await cold(prior,oldWrong.session);
    for(const step of ['do-audit',...finish]) old=submit(old,step).session;
    assert.deepEqual([old.view().elapsed,old.view().report.breakdown.total],[13,96]);
    await cold(prior,old);
  });
