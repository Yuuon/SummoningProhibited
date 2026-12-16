import assert from 'node:assert/strict';
import {bind,build} from './build.mjs';
import {json} from './producer.mjs';
import {sample,carried,full,arrival,receipt} from './shared-bag.mjs';

const base=await sample(process.argv[2]);
const {first,second,camera,pickup,photos,routes}=base;
const read='read:point-site1-3:front';
for(const guarded of [false,true]) {
  const rows=structuredClone(base.rows),data=new Map(base.data);
  const row=rows.find(r=>r.id===second),pack=structuredClone(base.packs.get(second));
  const topic=pack.world.fieldwork.topics.find(t=>[t.kind,t.target,t.id].join(':')===read);
  assert.equal(topic.requiresIdentity,undefined);
  if(guarded) topic.requiresIdentity=true;
  row.binding=bind(pack,{parent:row.binding.bundleSha256});
  data.set('/'+row.binding.path,Buffer.from(json(pack)));
  const ctx={...base,...await build({rows,data})};
  const {engine}=ctx,{engine:cold}=await build({rows,data:new Map(data)});
  const actions=s=>engine.v03View(s).actions;
  function step(s,actionId) {
    const a=s.phase==='field'?actions(s).find(a=>a.id===actionId):{type:'run',args:{},enabled:true};
    assert(a?.enabled,actionId);
    const r=engine.v03Dispatch(s,{actionId,type:a.type,args:a.args,revision:s.revision});
    assert(r.ok,JSON.stringify([actionId,r.reason]));
    const restored=cold.loadV03Save(JSON.stringify(r.state));
    assert.deepEqual(restored,r.state,actionId);
    assert.deepEqual(cold.v03View(restored),r.view,actionId);
    return r.state;
  }
  function uses(s,n) {
    assert.equal(carried(s,camera).usesLeft,n);
    assert.equal(s.field.inventory[camera],n);
  }
  function returned(s) {
    assert.equal(s.field.phase,'complete');
    assert.equal(s.field.history.at(-1).event.type,'returned');
    assert.equal(s.field.report.returnAuthorization.consent,true);
  }
  let start;
  try {
    crypto.getRandomValues=a=>a.fill(7);
    start=step(engine.createV03Run(),'launch');
  } finally {delete crypto.getRandomValues}
  assert.equal(start.field.caseId,first);
  uses(start,full);
  const between=[pickup,photos[0],...routes[0]].reduce(step,start);
  returned(between);
  uses(between,full-1);
  const saved=JSON.stringify(between);
  for(const direct of [false,true]) {
    let s=engine.loadV03Save(saved);
    if(!direct) {
      s=step(s,'resupply');
      receipt(ctx,s,true,false,full-1);
    }
    s=step(s,'advance');
    arrival(ctx,s,direct);
    const n=direct?full-1:full;
    console.log(guarded?'requiresIdentity':'control',direct?'direct':'resupply',
      'entry',n,'enabled',actions(s).filter(a=>a.enabled).length);
    s=routes[1].slice(0,5).reduce(step,s);
    assert(!s.field.verified);
    assert.equal(actions(s).some(a=>a.id===read&&a.enabled),!guarded);
    assert.equal(actions(s).some(a=>a.id===ctx.check),direct);
    s=step(s,photos[1]);
    uses(s,n-1);
    for(const id of routes[1].slice(5)) {
      if(id===read) assert(s.field.verified);
      s=step(s,id);
      if(id===read) assert.deepEqual(s.field.history.at(-1).event.facts,topic.records);
    }
    returned(s);
    uses(s,n-1);
    receipt(ctx,step(s,'home'),false,direct,n-1);
    console.log('Returned and replayed',n,'->',n-1,'->',full);
  }
}
