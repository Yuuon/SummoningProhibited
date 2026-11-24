import test from 'node:test';
import assert from 'node:assert/strict';
import {createRun,dispatch,loadSave,view} from '../dist/game.mjs';
const act=(s,id)=>dispatch(s,{type:'act',id});
const step=(s,ids)=>ids.reduce(act,s);
const identify=(s,suspectId,evidenceId)=>dispatch(s,{type:'identify',suspectId,evidenceId});
function investigate(seed=0, clue='match'){
  if (clue==='register') {
    const n=seed%2?act(createRun(seed),'inspect-register'):step(createRun(seed),['go-office','inspect-register','go-square']);
    return identify(n,'miya','register');
  }
  return identify(step(createRun(seed),['go-tower','scan-echo','go-square','compare-miya']),'miya','match');
}
const shortInvestigate=s=>identify(step(s,['go-store','scan-echo','go-pier','compare-shipwright']),'shipwright','match');

test('deduction uses obtained proof; wrong person costs time but does not unlock closure',()=>{
  let s=createRun();
  assert.equal(view(s).actions.find(a=>a.id==='compare-miya').disabled,true);
  s=identify(s,'miya','match'); assert.equal(s.identity,null); assert.equal(s.time,30);
  s=step(s,['talk-ino','go-tower','scan-echo','go-square','compare-miya','compare-ino']);
  const before=s.time;
  s=identify(s,'ino','match'); assert.equal(s.time,before-1);
  assert.equal(s.identity,null); assert.equal(view(s).actions.some(a=>a.group==='close'),false);
  s=identify(s,'miya','badge'); assert.equal(s.identity,null);
  s=identify(s,'miya','match'); assert.equal(s.identity,'miya');
  assert.equal(s.time,before-1);
});
test('different seeds relocate the register, both proofs remain after dusk and reload',()=>{
  for (const seed of [0,1]) {
    let s=createRun(seed);
    for(let i=0;i<12;i++) s=act(s,'wait');
    s=loadSave(JSON.stringify(s)); assert.equal(view(s).moment,'黄昏');
    assert.equal(view(s).actions.some(a=>a.id==='inspect-register'),!!seed);
    s=step(s,seed?['go-office','inspect-note','go-square','inspect-register']:['go-office','inspect-register','go-square']);
    assert.equal(identify(s,'miya','register').identity,'miya');
    assert.equal(identify(step(s,['go-tower','scan-echo','go-square','compare-miya']),'miya','match').identity,'miya');
  }
});
test('A and S use separate scoring, filing phase cannot be repeated',()=>{
  const a=act(investigate(),'compromise');
  assert.equal(a.phase,'resupply'); assert.equal(a.reports[0].grade,'A'); assert.equal(a.reports[0].elapsed,8);
  assert.equal(act(a,'compromise'),a);
  let s=investigate(0,'register');
  assert.equal(view(s).actions.find(a=>a.id==='ideal').disabled,true);
  s=step(s,['talk-miya','ideal']);
  assert.equal(s.reports[0].grade,'S'); assert.ok(s.relation<0); assert.equal(s.reports[0].score,null);
});
test('carry, hand-in and bypass are all viable and change time, health, inventory',()=>{
  const r=step(investigate(),['go-office','take-key','go-square','compromise']);
  assert.equal(view(r).budget,3);
  const carry=act({...r,health:3},'continue');
  assert.deepEqual(carry.items,['clamp','key']); assert.equal(carry.health,3);
  const exchange=act({...r,health:3},'exchange');
  assert.deepEqual(exchange.items,['clamp','lockpick']); assert.equal(exchange.health,6);
  const refill=act({...r,health:3},'refill');
  assert.deepEqual(refill.items,['clamp']); assert.equal(refill.health,6);
  for(const [s,t] of [[carry,8],[exchange,8],[refill,14]]) {
    assert.equal(s.time,30);
    const done=act(shortInvestigate(s),'compromise');
    assert.equal(done.phase,'complete'); assert.equal(done.reports[1].elapsed,t);
    assert.equal(done.reports[1].grade,'A');
  }
});
test('combat deterministic, defeat consumes time rather than taking an immediate loss',()=>{
  let victory,loss;
  for(let seed=0;seed<200 && !(victory&&loss);seed++) {
    let s=act(investigate(seed),'fight');
    assert.equal(s.fights,1);
    for(let i=0;i<12&&s.phase==='combat';i++) {
      const expected=act(s,'roll');
      const reloaded=act(loadSave(JSON.stringify(s)),'roll');
      assert.deepEqual(expected,reloaded);
      s=expected;
    }
    if(s.phase==='explore'&&s.guard===0) victory=s;
    if(s.phase==='explore'&&s.guard>0&&s.health===3) loss=s;
  }
  assert.ok(victory); assert.ok(loss); assert.equal(loss.area,'square'); assert.ok(loss.time<18);
  const forced=act(victory,'forced');
  assert.equal(forced.phase,'resupply'); assert.equal(forced.reports[0].grade,'C');
});
test('final time is terminal even on closing action, pays prior report once',()=>{
  let s=act(shortInvestigate(act(act(investigate(),'compromise'),'continue')),'talk-shipwright');
  while(s.time>3) s=act(s,'wait');
  s=act(s,'compromise');
  assert.equal(s.phase,'failed'); assert.equal(s.reports.length,1);
  assert.equal(s.award,3); assert.equal(s.wallet,3);
  s=loadSave(JSON.stringify(s));
  assert.equal(act(s,'compromise'),s); assert.equal(s.wallet,3);
});
test('full completion accumulates only valid settled reports and format checks',()=>{
  let s=act(shortInvestigate(act(act(investigate(),'compromise'),'continue')),'talk-shipwright');
  s=act(s,'ideal');
  assert.equal(s.phase,'complete'); assert.equal(s.award,7); assert.equal(s.wallet,7);
  s=loadSave(JSON.stringify(s));
  assert.equal(s.award,7); assert.equal(act(s,'ideal').wallet,7);
  assert.equal(createRun(1,s.wallet).wallet,7);
  assert.equal(loadSave('{broken'),null);
  assert.equal(loadSave({...s,phase:'explore'}),null);
});

const reformStart=profile=>createRun(0,0,profile);
const fastReform=profile=>identify(step(reformStart(profile),['reform-copy','reform-witness']),'eve','witness');

test('Reform ignores rumor and copied facts as independent sources, promises evidence without a bought tool',()=>{
  for(const profile of ['justice','wary']){
    let s=step(reformStart(profile),['reform-poster','reform-repeat','reform-copy','go-control','reform-arrival','go-works']);
    const v=view(s);
    assert.deepEqual(v.evidence.map(({kind,source})=>[kind,source]),
      [['claim','works-board'],['claim','works-board'],['fact','intake'],['fact','intake']]);
    assert.equal(identify(s,'eda','poster').identity,null);
    assert.equal(identify(s,'eve','arrival-copy').identity,null);
    s=act(s,'reform-witness');
    assert.notEqual(view(s).evidence.at(-1).source,'intake');
    s=identify(s,'eda','witness');assert.equal(s.identity,null);
    const time=s.time;
    s=identify(s,'eve','repetition');assert.equal(s.identity,null);assert.equal(s.time,time);
    assert.equal(identify(s,'eve','witness').identity,'eve');
    const fallback=step(reformStart(profile),['reform-copy','go-control','scan-echo','go-works','compare-eve']);
    assert.deepEqual(fallback.items,['clamp']);
    assert.equal(identify(fallback,'eve','match').identity,'eve','the starting clamp provides a midcase alternative to witness testimony');
  }
});

test('Reform changes required remedy evidence and consequences without changing the case identity',()=>{
  const justice=fastReform('justice'), wary=fastReform('wary');
  for(const key of ['title','areas','suspects','identity'])assert.deepEqual(view(justice)[key],view(wary)[key]);
  let outcomes=[];
  for(const s of [justice,wary]){
    assert.ok(view(s).actions.find(a=>a.id==='ideal').disabled);
    assert.equal(act(s,'ideal'),s);
    const requested=step(s,['reform-wish','go-control','reform-condition','go-works']);
    const old=loadSave(JSON.stringify(requested));
    assert.deepEqual(old,requested);
    assert.ok(!view(old).actions.find(a=>a.id==='ideal').disabled);
    const done=act(old,'ideal');
    assert.equal(done.phase,'resupply');assert.equal(done.reports[0].grade,'S');assert.equal(done.reports[0].score,null);
    assert.equal(done.relation,-2);
    outcomes.push({condition:view(old).evidence.find(e=>e.id==='condition'),report:done.reports[0],exposure:done.exposure});
  }
  assert.notEqual(outcomes[0].condition.source,outcomes[1].condition.source);
  assert.notEqual(outcomes[0].report.summary,outcomes[1].report.summary);
  assert.deepEqual(outcomes.map(x=>x.exposure),[3,0]);
});

test('A non-ideal commission grants a tool and only carrying it enables the calibrated route in the next case',()=>{
  const prior=act(fastReform('wary'),'assist-repair');
  assert.notEqual(prior.reports[0].grade,'S');
  assert.ok(prior.items.includes('gauge'));
  assert.equal(view(prior).budget,3);
  const carried=loadSave(JSON.stringify(act(prior,'continue')));
  assert.equal(view(carried).title,'渡口的误召');
  assert.equal(act(carried,'ride-lift'),carried);
  assert.equal(view(carried).actions.find(a=>a.id==='diagnose-lift').itemId,'gauge');
  let s=step(carried,['diagnose-lift','ride-lift','scan-echo','ride-lift','compare-shipwright']);
  s=act(identify(s,'shipwright','match'),'compromise');
  assert.equal(s.phase,'complete');assert.equal(s.reports[1].elapsed,10);
  assert.equal(loadSave(JSON.stringify(s)).wallet,s.wallet);
  for(const handoff of ['refill','exchange']){
    const resupplied=act(prior,handoff);
    assert.ok(!resupplied.items.includes('gauge'));
    assert.ok(!view(resupplied).actions.some(a=>a.id==='diagnose-lift'));
    const done=act(shortInvestigate(resupplied),'compromise');
    assert.equal(done.phase,'complete','no extra tool is required to still finish');
  }
});

test('The optional Reform selector does not reinterpret v0.1 start or active save',()=>{
  const legacy=step(createRun(1,9),['go-office','take-key']);
  assert.ok(!Object.prototype.hasOwnProperty.call(legacy,'reform'));
  assert.deepEqual(loadSave(JSON.stringify(legacy)),legacy);
  assert.equal(view(legacy).title,'钟楼借来的客人');
  assert.equal(loadSave({...legacy,reform:'wary'}),null,'a v0.1 area cannot be relabelled as a Reform district');
  assert.equal(loadSave({...reformStart('wary'),reform:{id:'wary'}}),null);
});
