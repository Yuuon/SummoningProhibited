import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {escortedReviews} from '../story-migration/escorted-review-comparison.mjs';
import {digest,json} from '../story-migration/producer.mjs';
import {primaryRoutes,alternateRoutes,escortedReviewCases,escortedReviewVisit,escortedReviewEdges} from './routes.mjs';
import {choose,execute,loadBuild,pointers,sha,snapshot} from './verify.mjs';

const [root,baseline,legacy,candidates]=process.argv.slice(2);
assert(root&&baseline&&legacy&&candidates,'Usage: verify-escorted-review.mjs BUILD BUILD_97 LEGACY_READER CANDIDATE_DATA');
const from=(dir,file)=>import(pathToFileURL(resolve(dir,file)));
const build=await loadBuild(root), prior=await loadBuild(baseline);
const {directory,read}=build, fresh=directory.consumer;
const world=await from(root,'tools/unified/consumer-core.mjs');
const {createSystemExploration}=await from(root,'dist/system-exploration.mjs');
const old=await from(legacy,'tools/fixed-case/consumer.mjs');
const adapters=[build.buildV03Command,(await from(legacy,'dist/v03-adapter.mjs')).buildV03Command];
async function cold(make,session) {
  const restored=await make().loadSave(session.raw);
  assert.equal(restored.raw,session.raw);
  assert.deepEqual(restored.view(),session.view());
  assert.deepEqual(restored.reviewField(),session.reviewField());
  return restored;
}
const score=s=>[s.view().revision,s.view().elapsed,s.view().report?.score??s.view().report?.breakdown.total,s.view().report?.endingId];
const comparable=({revision,position,phase,elapsed,evidence})=>[revision,position,phase,elapsed,evidence.map(e=>[e.id,e.kind])];

const id='despair.r08', route=primaryRoutes[id];
async function verify() {
  const row=directory.rows.get(id), mapping=escortedReviews[id];
  const map=await directory.sourceMap(row), origins=[pointers(map),new Map()];
  const pack=JSON.parse(await read(row.binding.path));
  const original=await readFile(join(candidates,map.source.file)), source=JSON.parse(original);
  const ledger=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url))).rows[id];
  const oldBinding={contract:'legacy-v03',readerVersion:'1',caseId:source.id,configId:source.configId,
    packVersion:source.version,packSha256:sha(original),bundleSha256:null,path:map.source.file};
  const readers=[fresh,()=>old.createFixedCaseConsumer({manifest:[oldBinding],readPack:()=>original})];
  const start=await Promise.all(readers.map((make,i)=>make().createRun([row.binding,oldBinding][i],7)));

  const rule=pack.world.localHandoff, basis=rule.reviewBasis;
  const pointer=path=>path.slice(1).split('/').reduce((o,k)=>o[k],source);
  const bySource=new Map([...origins[0]].map(([actionId,entry])=>[entry.id,{actionId,...entry}]));
  assert.deepEqual([row.cells,row.binding.readerVersion,sha(original),digest(pack),row.binding.bundleSha256],
    [mapping.cells,'unified-27',mapping.sha256,row.binding.packSha256,digest({packSha256:digest(pack),sourceMap:map})]);
  assert.deepEqual([Object.keys(map.actions).length,pack.story.nodes.length,Object.keys(map.edges).length],[source.actions.length,mapping.field.beats,source.edges.length]);
  assert.deepEqual(map.target,{caseId:pack.id});
  for(const [i,a] of source.actions.entries()) assert.equal(bySource.get(a.id).path,'/actions/'+i);
  for(const [i,a] of source.edges.entries()) assert.equal(bySource.get(a.id).path,'/edges/'+i);
  const {inputs,conclusion,completion}=basis, {reviewBasis:links}=map.localHandoff;
  assert.equal(pointer(links.completion).id,completion.sourceAction);
  const review=pointer(links.conclusion.action).id, finish=completion.sourceAction;
  for(const [i,link] of [...links.inputs,links.conclusion].entries()) {
    const record=[...inputs,conclusion][i];
    assert.deepEqual([pointer(link.at),pointer(link.target),pointer(link.grant),pointer(link.source),pointer(link.requires)],
      [record.at,record.source,record.fact,record.source,record.fact]);
    assert.equal(bySource.get(pointer(link.action).id).actionId,record.actionId);
  }
  const actor='point-site0-3',invite='do-guide',refusal='do-refusal0';
  assert.deepEqual([links.escort.actor,links.escort.invite,links.escort.source,links.escort.requires],
    ['/hotspots/site0/2','/actions/6','/evidence/3/source','/actions/7/requires/0']);
  assert.equal(pointer(links.escort.completion)[1],source.evidence[5].text);
  assert.equal(pointer(links.escort.actor).id,actor);
  assert.equal(pointer(links.escort.requiredAt).id,review);
  const {routes}=pack.world.fieldwork;
  assert.equal(routes.length,6);
  for(const edge of source.edges) {
    const ref=map.edges['move:'+edge.id].escort;
    assert.deepEqual([pointer(ref.from),pointer(ref.to),pointer(ref.actor).id,pointer(ref.invite).id],
      [edge.from,edge.to,actor,invite]);
    assert.deepEqual(routes.find(r=>r.id===edge.id).moves,
      [{actor,from:edge.from,to:edge.to,requires:['guide'],excludes:['verify','refusal0'],escort:true}]);
  }
  const commands=new Map();
  async function walk(steps,pair=start) {
    const stages=[pair];
    for(const step of steps) {
      const requests=pair.map((s,i)=>adapters[i](s.view(),choose(s.view(),origins[i],step)));
      if(!commands.has(step)) commands.set(step,requests);
      pair=await Promise.all(pair.map((s,i)=>{
        const result=s.submit(requests[i]);
        assert(result.ok,step+' '+JSON.stringify(result.reason));
        return cold(readers[i],result.session);
      }));
      assert.deepEqual(...pair.map(s=>comparable(s.view())),step);
      stages.push(pair);
    }
    return stages;
  }
  function deny(pair,step,missing=false) {
    for(const [i,s] of pair.entries()) {
      const raw=s.raw, result=s.submit({...commands.get(step)[i],revision:s.view().revision});
      assert(!result.ok&&!result.session,step);
      if(missing) assert.equal(result.reason.code,['worldConditionRequired','evidenceRequired'][i],step);
      assert.equal(s.raw,raw);
    }
  }
  const state=pair=>snapshot(pair[0]);
  const last=async path=>(await walk(path)).at(-1);
  const {branches,loop,deadlines,success}=escortedReviewCases();
  const main=await walk(route);
  for(const [path,elapsed,points] of [[route,11,100],[alternateRoutes[id],13,96],
    [escortedReviewVisit,14,94],[escortedReviewEdges,17,88]]) {
    const stages=path===route?main:await walk(path);
    const at=name=>path.indexOf(name)+1, checked=at(review),done=at(finish),accepted=at('agree');
    const moves=[],visited=new Set();
    for(const [index,name] of path.entries()) {
      const n=index+1, s=state(stages[n]),view=stages[n][0].view(),event=s.history.at(-1).event;
      assert.deepEqual(view.box.items,[]);
      if(n<done) assert.equal(view.groupEvacuation,null);
      else assert.deepEqual(view.groupEvacuation,{completed:true,revision:done,reviewRevision:checked});
      if(event.type!=='moved') continue;
      if(n>at(invite)&&n<checked) {
        assert.deepEqual([event.outcome,event.escort,s.actorPositions[actor]],
          ['escorted',{actor,inviteRevision:at(invite)},s.position]);
        assert(view.sceneActors.some(x=>x.id===actor));
        moves.push(n);
        visited.add(name);
      } else {
        assert.equal(event.escort,undefined);
        assert.equal(s.actorPositions[actor],n>checked?'site2':'site0');
      }
    }
    if(path===escortedReviewEdges) assert.deepEqual(visited,new Set(source.edges.map(e=>e.id)));
    const before=state(stages[checked-1]),checkedState=state(stages[checked]);
    const result={ruleId:rule.id,...conclusion,revision:checked,
      inputs:inputs.map((r,i)=>({...r,revision:at(pointer(links.inputs[i].action).id)})),
      escort:{actor,inviteRevision:at(invite),moveRevisions:moves,at:'site2'}};
    assert.deepEqual(before.localHandoffState,{review:null,complete:null});
    assert.deepEqual(checkedState.localHandoffState,{review:result,complete:null});
    assert.deepEqual(checkedState.history.at(-1).event.review,result);
    assert.equal(checkedState.verified,at('identify')<checked?'subject':null);
    for(const r of [...result.inputs,result]) {
      const entry=checkedState.history[r.revision-1];
      assert.deepEqual([entry.id,entry.event.type,entry.event.at,entry.event.target,entry.event.facts],
        [r.actionId,'researched',r.at,r.source,[r.fact]]);
    }
    const handed=state(stages[done]), record=handed.localHandoffState.complete;
    const {event,args}=handed.history.at(-1);
    assert.deepEqual([event.type,event.at,event.target,event.handoff,handed.consentReceipt],
      ['local-handoff-completed',rule.at,rule.hotspot,record,null]);
    assert.deepEqual([args.materialIds,record.sourceAction,record.sourceFact,record.kind,record.reviewRevision,record.revision],
      [[conclusion.fact],finish,completion.resultFact,rule.kind,checked,done]);
    assert.deepEqual([record.identityRevision,record.openedRevision],[at('identify'),at('open')]);
    const agreed=state(stages[accepted]), receipt=agreed.consentReceipt;
    assert.deepEqual([receipt.recipientId,receipt.consent,receipt.revision,receipt.reviewRevision,receipt.handoffRevision,agreed.report],
      ['subject',true,accepted,checked,done,null]);
    assert.deepEqual(stages.at(-1).map(score),Array(2).fill([accepted+1,accepted,points,'agree']));
    assert.equal(state(stages.at(-1)).history.at(-1).event.type,'returned');
    deny(stages[checked],review);
    deny(stages[done],finish);
    deny(stages[accepted-1],'send');
    deny(stages.at(-1),'send');
  }

  for(const path of [branches[0].slice(0,-1),route.slice(0,5).filter(x=>x!==invite),
    route.slice(0,5).filter(x=>x!=='do-mark')]) {
    const pair=await last(path);
    for(const [i,s] of pair.entries()) {
      const view=s.view(),choice=view.actions.find(a=>a.id===commands.get(review)[i].actionId);
      assert.equal(choice?.enabled,false);
      assert(view.hotspots.some(point=>point.actions.includes(choice.id)));
    }
    assert.equal(pair[0].view().actions.find(a=>a.id===conclusion.actionId).disabledReason.text,
      source.actions[7].publicHints.evidenceRequired.text);
    deny(pair,review,true);
  }
  // A missing prerequisite leaves the same run playable. Actual refusal survives a round trip.
  for(const [i,path] of branches.entries()) {
    const stages=await walk([...path,...loop]), refused=state(stages[path.length]),back=stages.at(-1);
    assert.deepEqual([refused.elapsed,refused.history.at(-1).event.type],[[7,10][i],'refused']);
    assert.equal(state(back).actorPositions[actor],i?'site2':'site0');
    assert(!state(back).history.slice(path.length).some(x=>x.event.escort));
    for(const name of [review,finish,refusal,'agree','send']) deny(back,name);
    assert.equal(back[0].view().groupEvacuation,null);
  }
  const late=await last(branches[1].slice(0,-1));
  deny(late,finish,true);
  const recovered=await walk([review,finish,'agree','send'],late);
  deny(recovered[1],refusal);
  deny(recovered[1],'agree',true);
  deny(main[6],finish);
  deny(main[8],finish);
  deny(main[9],'agree',true);
  for(const path of deadlines) {
    const stages=await walk(path),prior=state(stages.at(-2)),failed=state(stages.at(-1));
    for(const s of stages.at(-1)) assert.deepEqual([s.view().phase,s.view().elapsed],['failed',32]);
    assert.equal(failed.history.at(-1).event.type,'exhausted');
    for(const key of ['actorPositions','evidence','localHandoffState','consentReceipt','position'])
      assert.deepEqual(failed[key],prior[key]);
  }
  for(const s of await last(success)) assert.deepEqual(score(s),[32,31,60,'agree']);

  const done=10,accepted=11;
  const runtime=createSystemExploration(pack,{fixedBinding:row.binding});
  function reject(pair,step,mutate,args) {
    const state=snapshot(pair[0]), req=commands.get(step)[0];
    mutate(state);
    const result=runtime.v03Dispatch(state,{...req,revision:state.revision,args:{...req.args,...args}});
    assert(!result.ok&&result.state===state,step);
  }
  reject(main[done-1],finish,()=>{},{materialIds:[inputs[0].fact]});
  reject(main[done-1],finish,()=>{},{targetId:conclusion.source});
  reject(main[accepted],'send',()=>{},{targetId:conclusion.source});
  const invalidJourney=[
    s=>{s.actorPositions[actor]='site1';s.actorPositions.other='site2';},
    s=>{s.history[1].event.target=inputs[1].source;},
    s=>{delete s.history[2].event.outcome;},
    s=>{s.history[2].event.escort.actor='subject';},
    s=>{s.history[4].event.escort.inviteRevision=4;},
    s=>{s.history[4].args.edgeId='go-0-2';},
  ];
  for(const edit of invalidJourney) reject(main[5],review,edit);
  reject(main[1],review,s=>s.evidence.push('mark','guide'));
  reject(main[9],finish,s=>{s.localHandoffState.review=null;});
  const invalidReview=[...invalidJourney,
    s=>{s.localHandoffState.review.inputs[1].revision--;},
    s=>{s.localHandoffState.review.escort.moveRevisions.pop();},
    s=>{delete s.history[5].event.review;},
  ];
  for(const edit of invalidReview) reject(main[9],finish,edit);
  for(const edit of [...invalidReview,
    s=>{s.localHandoffState.complete.reviewRevision--;},
    s=>{s.history[9].event.type='researched';},
    s=>{s.history[9].event.target=conclusion.source;},
    s=>{s.localHandoffState.complete=null;},
  ]) {
    reject(main[done],'agree',edit);
    const altered=state(main[done]);
    edit(altered);
    assert.equal(runtime.v03View(altered).groupEvacuation,null);
    reject(main[accepted],'send',edit);
    const forged=JSON.parse(main[accepted][0].raw);
    edit(forged.state);
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const key of ['handoffRevision','reviewRevision']) {
    reject(main[accepted],'send',s=>{s.consentReceipt[key]--;});
    const forged=JSON.parse(main[accepted][0].raw);
    forged.state.consentReceipt[key]--;
    await assert.rejects(fresh().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  for(const [i,s] of main[accepted].entries()) for(const edit of [
    x=>x.history.splice(2,1),x=>x.evidence.push('refusal0')]) {
    const forged=JSON.parse(s.raw);
    edit(forged.state);
    await assert.rejects(readers[i]().loadSave(JSON.stringify(forged)),{code:'invalid-save-state'});
  }
  function fixture(pack,map,readerVersion=world.readerVersionForPack(pack)) {
    const bytes=Buffer.from(json(pack)), packSha256=sha(bytes);
    const binding={...row.binding,readerVersion,packSha256,bundleSha256:digest({packSha256,sourceMap:map})};
    return {binding,make:()=>world.createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha})};
  }
  for(const version of ['unified-19','unified-26']) {
    const wrong=fixture(pack,map,version);
    await assert.rejects(wrong.make().createRun(wrong.binding,7),{code:'pack-reader-mismatch'});
  }
  await assert.rejects(fresh().loadSave(main[6][1].raw),{code:'unsupported-reader'});
  await assert.rejects(readers[1]().loadSave(main[6][0].raw),{code:'unsupported-reader'});
  await assert.rejects(prior.directory.consumer().loadSave(main[6][0].raw),{code:'unsupported-reader'});
  for(const edit of [x=>{x.actor='subject';},x=>{x.invite='do-mark';},x=>{x.requiredAt=finish;},
    x=>{x.completion='unsupported';}]) {
    const bad=structuredClone(mapping);
    edit(bad.localHandoff.reviewBasis.escort);
    assert.throws(()=>compileCandidateComparison(original,id,ledger,bad),/actions\/7/);
  }
  for(const i of [2,3,4]) {
    const claim=structuredClone(source);
    claim.evidence[i].kind='claim';
    const bytes=Buffer.from(json(claim)), sha256=sha(bytes);
    assert.throws(()=>compileCandidateComparison(bytes,id,{...ledger,candidate:{...ledger.candidate,sha256}},
      {...mapping,sha256}),/\/actions\//);
  }
  async function replay(control,path) {
    const replay=fixture(control.pack,control.sourceMap);
    let s=await replay.make().createRun(replay.binding,7);
    for(const name of path) {
      const view=s.view(),choice=choose(view,pointers(control.sourceMap),name);
      const result=s.submit(adapters[0](view,choice));
      assert(result.ok,name);
      s=await cold(replay.make,result.session);
    }
    return s;
  }

  // Missing travel support on one edge leaves the actor behind, not the player.
  const broken=structuredClone(pack);
  broken.world.fieldwork.routes=routes.filter(link=>link.id!=='go-1-2');
  const left=await replay({pack:broken,sourceMap:map},route.slice(0,9).filter(x=>x!==review));
  const stranded=snapshot(left);
  assert.deepEqual([stranded.position,stranded.actorPositions[actor]],['site2','site1']);
  assert(inputs.every(x=>stranded.evidence.includes(x.fact)));
  assert.equal(left.view().actions.find(x=>x.id===conclusion.actionId)?.enabled,false);
  for(const name of [review,finish,'agree','send']) deny([left],name);

  // The older review can score identically without a single actual escort movement.
  const weak=structuredClone(mapping);
  delete weak.localHandoff.reviewBasis.escort;
  const control=compileCandidateComparison(original,id,ledger,weak);
  assert.equal(digest(control.pack),'a9f58e131dfa38d5bd6292dffda0d73cc471f7d15df425be64d8eed0519c4167');
  const session=await replay(control,route);
  assert.deepEqual(score(session),score(main.at(-1)[0]));
  assert.equal(session.view().groupEvacuation,undefined);
  assert(!snapshot(session).history.some(x=>x.event.outcome==='escorted'));
  await assert.rejects(fresh().loadSave(JSON.stringify({...JSON.parse(session.raw),
    binding:row.binding})),{code:'invalid-save-state'});
  console.log(id,row.binding.packSha256,row.binding.bundleSha256,'4 routes, 2 refusals, 6 cutoffs and 31h return passed');
}
await verify();

async function catalogs(build,root) {
  const {openPartialDirectory}=await from(root,'tools/unified/directory.mjs');
  const {slotKey,partialSlotKey}=await from(root,'tools/unified/slots.mjs');
  return [[build.directory.rows,slotKey],[(await openPartialDirectory(build.read)).cases,partialSlotKey]];
}
const before=await catalogs(prior,baseline), after=await catalogs(build,root);
assert.deepEqual(before.map(([rows])=>rows.size),[97,2]);
assert.deepEqual(after.map(([rows])=>rows.size),[98,2]);
assert(!prior.directory.rows.has(id));
for(const [index,[rows,key]] of before.entries()) for(const [id,old] of rows) {
  const [next,keyFor]=after[index], current=next.get(id);
  assert.deepEqual({...current,runtimeSha256:null},{...old,runtimeSha256:null},id);
  assert.equal(keyFor(current),key(old));
  for(const path of [old.binding.path,old.sourceMap]) assert.deepEqual(await read(path),await prior.read(path));
}
const older=['despair.r10','reform.r09','desire.r07','lost.r11','outsider.r11','desire.r11'];
for(const key of older) {
  const record=prior.directory.rows.get(key), route=primaryRoutes[key];
  const {session:archive,source:oldMap}=await execute(prior,record,route);
  for(const length of [route.length-4,route.length-3,route.length-2,route.length-1,route.length]) {
    const {session}=await execute(prior,record,route.slice(0,length));
    let restored=await cold(fresh,session);
    for(const step of route.slice(length)) {
      const view=restored.view();
      restored=restored.submit(build.buildV03Command(view,choose(view,oldMap,step))).session;
    }
    assert.equal(restored.raw,archive.raw,key);
  }
}
console.log('97+2 bindings, slots, original bytes and representative cold saves passed',older);
