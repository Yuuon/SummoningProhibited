import assert from 'node:assert/strict';
import {buildV03Command} from '../../dist/v03-adapter.mjs';
import {sample} from './five-sample.mjs';
import {pass} from './swap-sample.mjs';

const {engine,config,packs,routes}=await sample(...process.argv.slice(2));
const count=5;
assert.equal(config.itinerary.chaosChances.length,count);
assert.deepEqual(config.itinerary.chaos,[]);
assert.deepEqual(config.itinerary.replacements,[]);
assert.deepEqual(config.swapTool,pass);
assert.equal(packs.size,count+1);
const view=s=>engine.v03View(s);
const uses=s=>s.bag.find(item=>item.instanceId===pass.id).usesLeft;
const plan=s=>s.plan.stages.map(t=>t.caseRef);
const spare=s=>{
  const free=[...packs.keys()].filter(id=>!plan(s).includes(id));
  assert.equal(free.length,1);
  return free[0];
};
function send(s,command) {
  const r=engine.v03Dispatch(s,command);
  assert(r.ok,JSON.stringify([s.field?.caseId,command,r.reason]));
  const restored=engine.loadV03Save(JSON.stringify(r.state));
  assert.deepEqual(restored,r.state,command.actionId);
  return restored;
}
const run=(s,actionId,args={})=>send(s,{type:'run',revision:s.revision,actionId,args});

function finish(s) {
  const id=s.field.caseId,{world,story,interactions}=packs.get(id);
  assert.equal(s.phase,'field');
  assert.equal(s.field.revision,0);
  assert.deepEqual(s.field.evidence,[]);
  assert(!s.field.verified&&!s.field.consentReceipt&&!s.field.flags?.length);
  const topics=new Map(world.fieldwork.topics.map(t=>[[t.kind,t.target,t.id].join(':'),t]));
  for(const actionId of routes.get(id)) {
    const v=view(s),a=v.actions.find(a=>a.id===actionId);
    assert(a?.enabled&&v.hotspots.some(h=>h.actions.includes(actionId)),id+' '+actionId);
    const before=s.field;
    for(const gate of interactions?.topics??[]) {
      const choice=v.actions.find(a=>topics.get(a.id)?.id===gate.id);
      if(gate.requires?.flags?.some(f=>!before.flags?.includes(f))) assert(!choice?.enabled,gate.id);
      if(gate.visibleWhen?.without?.some(f=>before.flags?.includes(f))) assert(!choice,gate.id);
    }
    s=send(s,buildV03Command(v,a));
    const {event,args}=s.field.history.at(-1);
    const topic=topics.get(actionId);
    if(topic) {
      const gate=interactions?.topics.find(g=>g.id===topic.id);
      for(const fact of topic.requires??[]) assert(before.evidence.includes(fact),actionId);
      for(const flag of gate?.requires?.flags??[]) assert(before.flags.includes(flag),actionId);
      for(const flag of gate?.set??[]) assert(s.field.flags.includes(flag),actionId);
      assert.deepEqual(event.facts,topic.records);
    }
    if(a.type==='use') {
      assert(Object.hasOwn(before.inventory,args.instanceId));
      const {reading}=world.entities.find(e=>e.id===args.targetId);
      assert.deepEqual([event.type,args.instanceId,event.facts],['used',reading.instanceId,reading.records]);
    }
    if(actionId.startsWith('compare:')) {
      const rule=world.negotiation.materialChecks.find(r=>actionId==='compare:'+r.target+':'+r.resultFact);
      assert.deepEqual(args.materialIds,rule.materials);
      for(const fact of rule.materials) assert(before.history.some(h=>h.event.facts?.includes(fact)),fact);
      assert.deepEqual([event.type,event.at,event.target,event.variant,event.facts],
        ['compared',rule.at,rule.target,rule.resultFact,[rule.resultFact]]);
    }
    if(event.type==='opened') {
      assert(before.verified);
      assert(!view(s).actions.some(a=>a.enabled&&a.id.startsWith('offer:')));
    }
    if(event.type==='agreed') {
      const offer=world.negotiation.offers.find(o=>o.id===event.offer);
      assert(offer.requires.every(f=>before.evidence.includes(f)));
      assert(s.field.consentReceipt.consent);
      for(const basis of offer.requiredActions??[]) {
        const receipt=s.field.consentReceipt.actionBasis.find(b=>b.actionId===basis.actionId);
        assert.equal(before.history[receipt.revision-1].id,basis.actionId);
      }
    }
  }
  const {report,history}=s.field;
  assert.equal(s.field.phase,'complete');
  assert.equal(history.at(-1).event.type,'returned');
  assert.equal(report.returnAuthorization.consent,true);
  assert.equal(report.endingId,'agree');
  assert.equal(s.reports.length,s.index+1);
  assert.equal(s.reports.at(-1).outcome.result,story.endings.find(e=>e.when.offer===report.endingId).result);
  console.log(s.index+1,config.cases[id].scriptId,config.cases[id].category,report.endingId,report.score,s.field.flags??[]);
  return s;
}

// Both branches replay the same real launch. Only resupply restores the pass.
const start=run(engine.createV03Run(),'launch');
function play(s,swap) {
  console.log(swap?'主动换关与补给换回':'按预抽直行');
  const visited=[];
  for(let i=0;i<count;i++) {
    assert.equal(s.index,i);
    assert.equal(new Set(plan(s).map(ref=>config.cases[ref].scriptId)).size,count);
    assert.equal(s.field.caseId,plan(s)[i]);
    visited.push(s.field.caseId);
    s=finish(s);
    if(i===count-1) break;
    assert.equal(s.phase,'between');
    if(!swap||i>=2) {
      const reserved=s.plan;
      s=run(s,'advance');
      assert.deepEqual(s.plan,reserved);
      continue;
    }
    if(i===1) {
      assert.equal(spare(s),plan(start)[1]);
      assert(view(s).run.swap.choices.every(c=>c.reason?.code==='spent'));
      s=run(s,'resupply');
      assert.equal(s.phase,'supply');
    }
    const target=spare(s),category=config.cases[target].category;
    assert.equal(uses(s),1);
    assert.deepEqual(view(s).run.swap.choices.filter(c=>!c.reason).map(c=>c.category),[category]);
    const expected=plan(s);
    expected[i+1]=target;
    s=run(s,'swap',{id:pass.id,category});
    assert.deepEqual(plan(s),expected);
    assert.equal(s.field.caseId,i===1?plan(start)[1]:spare(start));
    assert.equal(uses(s),0);
  }
  assert.deepEqual(visited,plan(s));
  assert.equal(s.phase,'settlement');
  const home=run(s,'home');
  assert.equal(home.phase,'room');
  assert(home.lastSettlement.finished);
  assert.deepEqual(home.lastSettlement.reports,s.reports);
  assert.equal(home.wallet,s.reports.reduce((sum,r)=>sum+Math.floor(r.breakdown.total/config.scorePerCurrency),0));
  return visited;
}
assert.deepEqual(new Set([...play(start,false),...play(start,true)]),new Set(packs.keys()));
console.log('六案直行、换关、补给换回与五关归局通过');
