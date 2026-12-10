import test from 'node:test';
import assert from 'node:assert/strict';
import {createSystemExploration} from '../dist/system-exploration.mjs';
import {loadRegisteredEntry, resolveEntry} from '../dist/runtime-entries.mjs';
import {adaptRuntimeView} from '../dist/v04-route.mjs';
import royal from '../dist/cases/royal-mandate-r05-exploration.json' with {type:'json'};
import ferry from '../dist/cases/timed-evacuation-exploration.json' with {type:'json'};

const resident='hs_lodge_resident';
const route=(host,id)=>resolveEntry(new URL('http://'+host+'/?case='+id)).entry;
const find=(engine,state,id)=>engine.v03View(state).actions.find(a=>a.id===id);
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
  assert.deepEqual(withoutStory.v03View(withoutStory.createV03Run()).actions,
    withStory.v03View(withStory.createV03Run()).actions);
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
