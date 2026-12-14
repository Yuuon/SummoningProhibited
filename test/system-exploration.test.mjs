import test from 'node:test';
import assert from 'node:assert/strict';
import {createSystemExploration} from '../dist/system-exploration.mjs';
import {loadRegisteredEntry, resolveEntry} from '../dist/runtime-entries.mjs';
import {adaptRuntimeView} from '../dist/v04-route.mjs';
import {fieldOptions,needsFieldConfirmation} from '../dist/field-actions.mjs';
import royal from '../dist/cases/royal-mandate-r05-exploration.json' with {type:'json'};
import ferry from '../dist/cases/timed-evacuation-exploration.json' with {type:'json'};

const resident='hs_lodge_resident';
const route=(host,id)=>resolveEntry(new URL('http://'+host+'/?case='+id)).entry;
const find=(engine,state,id)=>engine.v03View(state).actions.find(a=>a.id===id);
test('ordinary field actions ignore legacy confirmation bits',async()=>{
  const {session:{engine}}=await loadRegisteredEntry(route('127.0.0.1','timed-evacuation'));
  const action=find(engine,engine.createV03Run(),'read-arrival-stub');
  assert.equal(action.requiresConfirmation,true);
  assert.equal(needsFieldConfirmation(action),false);
  for(const key of ['fieldReturn','fieldConfirmation'])
    assert.equal(needsFieldConfirmation({...action,requiresConfirmation:false,[key]:true}),true);
});

function run(engine,state,...ids) {
  for(const id of ids) {
    const choice=find(engine,state,id);
    assert(choice?.enabled,id+': '+JSON.stringify(choice?.disabledReason));
    const result=engine.v03Dispatch(state,{actionId:id,args:choice.args,type:choice.type,revision:state.revision});
    assert(result.ok);
    state=result.state;
  }
  return state;
}
function record(engine,state) {
  const raw=JSON.stringify(state);
  assert.deepEqual(engine.loadV03Save(raw),state);
}
const action=(verb,target)=>verb+':'+target;
function talkOptions(engine,state,npc) {
  const view=adaptRuntimeView(engine.v03View(state));
  const target=view.authoredHotspots.find(h=>h.id===npc);
  return fieldOptions(target,view.actions.filter(a=>a.id===action('talk',npc)),engine.reviewField(state).records);
}

test('Royal can act first and retry with facts, while the authored voluntary outcome remains the best',async()=>{
  const {session:{engine:e}}=await loadRegisteredEntry(route('127.0.0.1',royal.id));
  assert.equal(route('example.com',royal.id),null);
  const opening=run(e,e.createV03Run(7),'move:e-lower-lodge',action('focus',resident),action('persuade',resident));
  assert.equal(opening.history.at(-1).event.outcome,'refused');
  assert.equal(opening.phase,'explore');
  assert(!find(e,opening,action('return',resident)).enabled);
  const visitor=run(e,opening,'focus:hs_lodge_visitor','verify:hs_lodge_visitor');
  assert(!visitor.verified);
  assert(!find(e,visitor,'return:hs_lodge_visitor').enabled);

  const acquired=run(e,visitor,'move:e-lodge-lower','observe:hs_supply_desk','use:hs_exchange_shop:echo-clip',
    'move:e-lower-court','talk:hs_treasury_office','observe:hs_protocol_window','move:e-court-lower',
    'move:e-lower-lodge',action('focus',resident),action('verify',resident),action('persuade',resident));
  assert.equal(acquired.people[resident],'consented');
  assert.deepEqual(acquired.evidence,['rec_levy_list','item_foreign_note','doc_compromise_letter','doc_protocol_record']);
  assert.equal(acquired.inventory['echo-clip'],1);
  assert.match(find(e,acquired,action('return',resident)).disabledReason.text,/不安全/);
  const best=run(e,acquired,'observe:hs_return_opening',action('return',resident));
  assert.equal(best.report.score,90);
  assert.equal(best.report.returnAuthorization.consent,true);
  assert.match(best.report.outcome.result,/跨界资产死结/);
  assert.equal(adaptRuntimeView(e.v03View(best)).settlement.scoreColumns.length,1);
  record(e,best);

  const lesser=run(e,e.createV03Run(7),'observe:hs_exchange_shop','move:e-lower-court',
    'observe:hs_protocol_window','move:e-court-lower','move:e-lower-lodge',action('focus',resident),
    action('confront',resident),action('secure',resident),action('verify',resident),
    'observe:hs_return_opening',action('return',resident));
  assert(lesser.elapsed<best.elapsed);
  assert(lesser.report.score<best.report.score);
  assert.deepEqual(lesser.report.returnAuthorization,{target:resident,kind:'controlled',consent:false});
  record(e,lesser);
});

test('Night Ferry shares actions, requires independent sources and timed safe passage, and uses voluntary authority',()=>{
  const e=createSystemExploration(ferry);
  const failure=run(e,e.createV03Run(4),'focus:lin-lan','confront:lin-lan','secure:lin-lan');
  assert.equal(failure.history.at(-1).event.outcome,'resisted');
  assert.equal(failure.people['lin-lan'],'neutral');
  const sameSource=run(e,e.createV03Run(4),'move:landing-to-office','observe:watch-board',
    'move:office-to-landing','talk:sluice-keeper','focus:lin-lan','verify:lin-lan');
  assert.equal(sameSource.history.at(-1).event.outcome,'unverified');
  assert(!e.v03View(sameSource).identity.confirmed);
  const ready=run(e,sameSource,'use:arrival-ring:echo-clip','verify:lin-lan','persuade:lin-lan');
  assert(ready.verified&&ready.people['lin-lan']==='consented');
  assert(!find(e,ready,'return:lin-lan').enabled);
  const view=adaptRuntimeView(e.v03View(ready));
  const show=(targetId,id,item)=>fieldOptions(view.authoredHotspots.find(point=>point.id===targetId),
    view.actions.filter(action=>action.id===id),[],item)[0];
  const returnOption=show('lin-lan','return:lin-lan');
  assert.equal(returnOption.id,'return:lin-lan');
  assert.equal(returnOption.status,'locked');
  assert.match(returnOption.disabledReason,/不安全/);
  const toolOption=show('arrival-ring','use:arrival-ring:echo-clip','echo-clip');
  assert.equal(toolOption.status,'execute');
  assert.equal(toolOption.v03Args.instanceId,'echo-clip');
  const opened=run(e,ready,'operate:sluice');
  assert(find(e,opened,'return:lin-lan').enabled);
  const expired=run(e,opened,'wait:sluice','wait:sluice');
  assert(!find(e,expired,'return:lin-lan').enabled);
  const finished=run(e,expired,'operate:sluice','return:lin-lan');
  assert.equal(finished.report.returnAuthorization.kind,'voluntary');
  assert.match(finished.report.outcome.result,/侧闸步道开放/);
  record(e,finished);

  // The same engine can physically control a more tractable traveller without
  // granting any authority beyond the ferry's actual voluntary rule.
  const variant=structuredClone(ferry);
  variant.world.entities.find(e=>e.id==='lin-lan').resistance=2;
  const v=createSystemExploration(variant);
  const controlled=run(v,v.createV03Run(0),'observe:arrival-ring','talk:sluice-keeper','focus:lin-lan',
    'verify:lin-lan','confront:lin-lan','secure:lin-lan','operate:sluice');
  assert.equal(controlled.people['lin-lan'],'controlled');
  assert.match(find(v,controlled,'return:lin-lan').disabledReason.text,/送还依据/);
  assert.equal(run(v,controlled,'withdraw:lin-lan','persuade:lin-lan').people['lin-lan'],'consented');
});

test('candidate changes follow topology, presence, objects, inventory and facts without story nodes',()=>{
  const withoutStory=createSystemExploration({...ferry,story:{}});
  const withStory=createSystemExploration(ferry);
  const worldActions=e=>e.v03View(e.createV03Run()).actions.map(({fieldChoice,...action})=>
    ({...action,fieldChoice:{...fieldChoice,node:null}}));
  assert.deepEqual(worldActions(withoutStory),worldActions(withStory));
  const variant=structuredClone(ferry);
  variant.story={};
  const keeper=variant.world.entities.find(e=>e.id==='sluice-keeper');
  keeper.at='gate-office';
  const lantern=variant.world.entities.find(e=>e.id==='sluice');
  lantern.at='gate-office';
  variant.world.returnSites[0].at='gate-office';
  variant.world.inventory=[];
  variant.world.links=variant.world.links.filter(link=>link.id!=='office-to-landing');
  const engine=createSystemExploration(variant);
  const start=engine.createV03Run();
  assert(!find(engine,start,'talk:sluice-keeper'));
  assert(!find(engine,start,'use:arrival-ring:echo-clip'));
  assert.equal(run(engine,run(engine,start,'focus:lin-lan'),'persuade:lin-lan').history.at(-1).event.outcome,'refused');
  const office=run(engine,start,'move:landing-to-office');
  assert(!find(engine,office,'move:office-to-landing'));
  assert(find(engine,office,'talk:sluice-keeper').enabled);
  assert(find(engine,office,'operate:sluice').enabled);
  assert(!find(engine,office,'focus:lin-lan'));
  assert.equal(run(engine,office,'observe:watch-board').evidence[0],'watch-log');
  const altered=structuredClone(ferry);
  altered.world.facts.find(f=>f.id==='watch-statement').bearing.weight=1;
  const low=createSystemExploration(altered);
  assert.equal(run(low,low.createV03Run(),'talk:sluice-keeper','focus:lin-lan','persuade:lin-lan')
    .history.at(-1).event.outcome,'refused');
});

test('story cannot declare operations; save replay validates events, identity, safety, and time',()=>{
  const bad=structuredClone(ferry);
  bad.story.nodes[0].unlock=['focus:lin-lan'];
  assert.throws(()=>createSystemExploration(bad),TypeError);
  const engine=createSystemExploration(ferry);
  const start=engine.createV03Run(10);
  const action=find(engine,start,'focus:lin-lan');
  const invalid=engine.v03Dispatch(start,{...action,actionId:action.id,revision:0,args:{targetId:'sluice-keeper'}});
  assert.equal(invalid.ok,false);
  assert.strictEqual(invalid.state,start);
  const s=run(engine,start,'observe:arrival-ring','focus:lin-lan','operate:sluice','verify:lin-lan');
  assert(!find(engine,s,'return:lin-lan').enabled);
  const forged=structuredClone(s);
  forged.verified='lin-lan';
  forged.history.at(-1).event.outcome='confirmed';
  assert.equal(engine.loadV03Save(JSON.stringify(forged)),null);
  assert.equal(engine.loadV03Save(JSON.stringify(s).replace('"seed":10','"seed":10,"seed":10')),null);
  const variant=structuredClone(ferry);
  variant.timeLimit=1;
  const deadline=createSystemExploration(variant);
  const failed=run(deadline,deadline.createV03Run(3),'observe:arrival-ring');
  assert.equal(failed.phase,'failed');
  assert.deepEqual(failed.evidence,[]);
  assert.equal(failed.report,null);
  record(deadline,failed);
});

test('catalogue leaves the original entries on their existing exact save readers',async()=>{
  const {session:{engine:f}}=await loadRegisteredEntry(route('example.com','timed-evacuation'));
  const existing=run(f,f.createV03Run(5),'read-arrival-stub','landing-to-office','read-watch-log');
  record(f,existing);
  const {session:{engine:p}}=await loadRegisteredEntry(route('localhost','royal-mandate-r05-field-pilot'));
  const current=run(p,p.createV03Run(2),'e-lower-lodge','field-select-guest','check-local-return-opening','field-negotiate-guest');
  assert.equal(current.progression.stage,'idle');
  record(p,current);
  const forged=structuredClone(current);
  forged.revision++;
  forged.elapsed++;
  forged.history.push('field-negotiate-guest');
  forged.progression={...forged.progression,stage:'submitted',verified:resident,
    feedback:'对方停止抵抗。请先确认现场已受控。'};
  assert.equal(p.loadV03Save(JSON.stringify(forged)),null);
});

test('editing, removing or reordering narrative endings leaves evaluation unchanged',()=>{
  const path=['observe:hs_exchange_shop','observe:hs_supply_desk','move:e-lower-court','talk:hs_treasury_office',
    'observe:hs_protocol_window','move:e-court-lower','move:e-lower-lodge',action('focus',resident),
    action('verify',resident),action('persuade',resident),'observe:hs_return_opening',action('return',resident)];
  const changed=structuredClone(royal.story);
  changed.endings[0].result='文案替换。';
  const reordered={...changed,endings:[{when:{event:'returned'},result:'先匹配这段文字。'},...changed.endings]};
  const absent={};
  const results=[royal.story,changed,reordered,absent].map(story=>{
    const e=createSystemExploration({...royal,story});
    const outcome=run(e,e.createV03Run(),...path);
    record(e,outcome);
    assert.equal(outcome.report.score,90);
    return outcome.report.outcome.result;
  });
  assert.equal(new Set(results).size,4);
});

test('questioning is a free review until world facts change the available reply',()=>{
  const npc='hs_treasury_office';
  const variant=structuredClone(royal);
  const node=variant.story.nodes.find(n=>n.when.event==='talked'&&n.when.target===npc);
  delete node.when.facts;
  const e=createSystemExploration(variant);
  const id=action('talk',npc);
  const opening=run(e,e.createV03Run(),'move:e-lower-court',id);
  const options=s=>talkOptions(e,s,npc);
  const first=find(e,opening,id);
  assert.equal(first.cost,0);
  assert.deepEqual(options(opening).map(o=>o.status),['review']);
  const raw=JSON.stringify(opening);
  const repeat=e.v03Dispatch(opening,{type:first.type,actionId:id,revision:opening.revision,args:first.args});
  assert.equal(repeat.ok,false);
  assert.strictEqual(repeat.state,opening);
  assert.equal(JSON.stringify(opening),raw);

  const unrelated=run(e,opening,'observe:hs_protocol_window');
  assert.deepEqual(options(unrelated).map(o=>o.status),['review']);
  const informed=run(e,unrelated,'move:e-court-lower','observe:hs_supply_desk','move:e-lower-court');
  assert.deepEqual(options(informed).map(o=>o.status),['execute','review']);
  const after=run(e,informed,id);
  assert.equal(after.elapsed,informed.elapsed+1);
  assert.equal(after.revision,informed.revision+1);
  assert.deepEqual(after.history.at(-1).event.facts,['doc_compromise_letter']);
  const replies=options(after);
  assert.deepEqual(replies.map(o=>o.status),['review','review']);
  assert.equal(replies[0].record.scene.beats[0].text,replies[1].record.scene.beats[0].text);
  record(e,after);

  variant.world.entities.find(entity=>entity.id==='hs_supply_desk').records.push('doc_compromise_letter');
  const both=createSystemExploration(variant);
  const alreadyInFile=run(both,both.createV03Run(),'move:e-lower-court',id,
    'move:e-court-lower','observe:hs_supply_desk','move:e-lower-court');
  const loaded=both.loadV03Save(JSON.stringify(alreadyInFile));
  assert.deepEqual(talkOptions(both,loaded,npc).map(o=>o.status),['review']);
  const choice=find(both,loaded,id);
  const blocked=both.v03Dispatch(loaded,{type:choice.type,actionId:id,revision:loaded.revision,args:choice.args});
  assert.equal(blocked.reason.code,'alreadyDone');
  assert.strictEqual(blocked.state,loaded);
});

test('a fact can change a spoken reply without changing the evidence it grants',()=>{
  const npc='hs_peddler', ask=action('talk',npc), inspect='observe:hs_supply_desk';
  const variant=structuredClone(royal);
  variant.story.nodes.unshift(
    {when:{event:'talked',target:npc,facts:['rec_levy_list']},lines:[{speaker:npc,text:'这份清单我见过。'}]},
    {when:{event:'talked',target:npc},lines:[{speaker:npc,text:'我听过这件事。'}]}
  );
  const e=createSystemExploration(variant);
  const load=s=>e.loadV03Save(JSON.stringify(s));
  const options=s=>talkOptions(e,s,npc);
  const first=run(e,e.createV03Run(),ask);
  assert.equal(options(first)[0].status,'review');
  const informed=load(run(e,first,inspect));
  assert.deepEqual(options(informed).map(o=>o.status),['execute','review']);
  const finished=load(run(e,informed,ask));
  assert.equal(finished.elapsed,informed.elapsed+1);
  assert.deepEqual(finished.history.at(-1).event.facts,[]);
  assert.deepEqual(options(finished).map(o=>[o.status,o.record.scene.beats[0].text]),
    [['review','这份清单我见过。'],['review','我听过这件事。']]);
  const reverse=load(run(e,e.createV03Run(),inspect,ask));
  assert.deepEqual(options(reverse).map(o=>[o.status,o.record.scene.beats[0].text]),
    [['review','这份清单我见过。']]);

  const priorKey=find(e,finished,ask).fieldChoice.node;
  variant.story.nodes[0].lines[0].text='润色后的说法。';
  const adjusted=createSystemExploration(variant);
  const restored=adjusted.loadV03Save(JSON.stringify(finished));
  assert.equal(find(adjusted,restored,ask).fieldChoice.node,priorKey);
  assert.equal(find(adjusted,restored,ask).disabledReason.code,'alreadyDone');
});

test('a new notice can be heard once, with spoken scenes taking priority over notices',()=>{
  const npc='hs_peddler', ask=action('talk',npc), inspect='observe:hs_supply_desk';
  const variant=structuredClone(royal);
  const when={event:'talked',target:npc,facts:['rec_levy_list']};
  variant.story.notices=[{when,text:'这份清单我见过。'},
    {when:{event:'talked',target:npc},text:'我听过这件事。'}];
  const mixed=structuredClone(variant);
  mixed.story.nodes.unshift({when,lines:[{speaker:npc,text:'对白优先：这份清单我见过。'}]});

  for(const [pack,expected] of [[variant,'这份清单我见过。'],[mixed,'对白优先：这份清单我见过。']]) {
    const e=createSystemExploration(pack);
    const load=s=>e.loadV03Save(JSON.stringify(s));
    const contents=s=>talkOptions(e,s,npc).map(o=>
      [o.status,o.record?.scene?.beats[0].text??o.record?.feedback[0]]);
    const informed=load(run(e,e.createV03Run(),ask,inspect));
    assert.deepEqual(contents(informed),[['execute',undefined],['review','我听过这件事。']]);
    const heard=load(run(e,informed,ask));
    assert.equal(heard.elapsed,informed.elapsed+1);
    assert.deepEqual(heard.history.at(-1).event.facts,[]);
    assert.deepEqual(contents(load(heard)),[['review',expected],['review','我听过这件事。']]);
    assert.deepEqual(contents(load(run(e,e.createV03Run(),inspect,ask))),[['review',expected]]);
    assert.equal(find(e,heard,ask).disabledReason.code,'alreadyDone');
  }

  const original=createSystemExploration(variant);
  const heard=run(original,original.createV03Run(),inspect,ask);
  variant.story.notices[0].text='润色后的现场反馈。';
  const revised=createSystemExploration(variant);
  const restored=revised.loadV03Save(JSON.stringify(heard));
  assert.equal(find(revised,restored,ask).fieldChoice.node,find(original,heard,ask).fieldChoice.node);
  assert.equal(find(revised,restored,ask).disabledReason.code,'alreadyDone');
});

test('passage feedback follows generic events without ferry wording in another world',()=>{
  const bridge=structuredClone(ferry);
  bridge.story={};
  bridge.world.entities.find(e=>e.id==='sluice').label='升降吊桥';
  const e=createSystemExploration(bridge);
  const closed=run(e,e.createV03Run(),'observe:sluice');
  assert.equal(closed.history.at(-1).event.outcome,'closed');
  assert.equal(e.v03View(closed).notice,'通道当前关闭。');
  const operated=run(e,closed,'operate:sluice');
  assert.equal(e.v03View(operated).notice,'通道已开放。');
  const open=run(e,operated,'observe:sluice');
  assert.equal(open.history.at(-1).event.outcome,'open');
  assert.equal(e.v03View(open).notice,'通道当前开放。');
  record(e,open);
  const original=createSystemExploration(ferry);
  const landing=run(original,original.createV03Run(),'observe:sluice');
  assert.equal(landing.notice,'通道当前关闭。');
  assert.equal(original.v03View(landing).notice,'侧闸当前封闭。');
});
