import assert from 'node:assert/strict';
import {bind,build,registerForAdmission} from './build.mjs';
import {json} from './producer.mjs';
import {controlSample} from './control-sample.mjs';
import {prepareFieldCase} from '../../dist/run-field-case.mjs';
import {fieldControlReaderVersion} from '../../dist/fixed-pack.mjs';
import {adaptV03View} from '../../dist/v03-adapter.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';
import {clockCasePack} from '../../dist/v1-clock-case.mjs';
import {createDiceEncounter} from '../../dist/v03-dice-encounter.mjs';

const [source]=process.argv.slice(2);
assert(source,'Usage: node tools/field/verify-control.mjs CANDIDATE_DATA');
const original=await build(source),room=await controlSample(source),swap=await controlSample(source,{swap:true});
const cold=await registerForAdmission(room.rows,room.data);
assert.notEqual(original.config.version,room.config.version);
assert.equal(cold.config.version,room.config.version);
const field=(sample,id)=>prepareFieldCase(sample.packs.get(id),sample.rows.find(r=>r.id===id).binding);
const action=(engine,s,id)=>engine.v03View(s).actions.find(a=>a.id===id);
const command=(s,a)=>({revision:s.revision,type:a.type,args:a.args,actionId:a.id});
function step(engine,s,id,reader=engine) {
  const a=action(engine,s,id);
  assert(a?.enabled,id);
  const cmd=command(s,a),res=engine.v03Dispatch(s,cmd);
  assert(res.ok,id);
  assert(!engine.v03Dispatch(res.state,cmd).ok);
  const restored=reader.loadV03Save(JSON.stringify(res.state));
  assert.deepEqual(restored,res.state,id);
  assert.deepEqual(reader.v03View(restored),res.view,id);
  return restored;
}
function reject(engine,s,id,target,code) {
  const res=engine.v03Dispatch(s,{type:'interact',revision:s.revision,actionId:id,args:{targetId:target}});
  assert(!res.ok&&res.state===s,id);
  if(code) assert.equal(res.reason.code,code);
}
function options(engine,s,id) {
  const v=adaptV03View(engine.v03View(s)),p=v.authoredHotspots.find(p=>p.id===id);
  return fieldOptions(p,v.actions.filter(a=>p.actions.includes(a.id)),engine.reviewField(s).records,null);
}
async function variant(edit) {
  const rows=structuredClone(room.rows),data=new Map(room.data),[row]=rows;
  const pack=structuredClone(room.packs.get(row.id));
  edit(pack);
  row.binding=bind(pack,{parent:row.binding.bundleSha256});
  data.set('/'+row.binding.path,Buffer.from(json(pack)));
  return registerForAdmission(rows,data);
}
for(const edit of [
  w=>w.fieldControl=null,w=>w.fieldControl.participants=[],w=>w.fieldControl.hit=1,
  w=>w.fieldControl.participants.push(w.fieldControl.participants[0]),
  w=>w.fieldControl.participants.push(w.entities.find(e=>e.kind==='object').id),
  w=>w.fieldControl.participants=w.fieldControl.participants.filter(id=>id!==w.entities.find(e=>e.summoned).id),
  w=>w.returnSites[0].policy='voluntary',w=>w.returnSites[0].requires=w.identityProof,
  w=>w.localPassage={},w=>w.negotiation.materialChecks=[],
]) await assert.rejects(variant(p=>edit(p.world)));
const [first]=room.rows;
const wrongReader=structuredClone(room.rows);
wrongReader[0].binding.readerVersion=original.rows[0].binding.readerVersion;
await assert.rejects(registerForAdmission(wrongReader,room.data),{code:'pack-reader-mismatch'});
const changed=new Map(room.data),path='/'+first.binding.path;
changed.set(path,Buffer.from(changed.get(path)+' '));
await assert.rejects(registerForAdmission(room.rows,changed),{code:'pack-digest-mismatch'});

for(const {id,binding} of room.rows) {
  const p=room.packs.get(id),{real,other,move,voluntary}=room.routes.get(id);
  const e=field(room,id),reader=field(cold,id),old=field(original,id),mirror=field(swap,id);
  assert.equal(binding.readerVersion,fieldControlReaderVersion);
  assert.throws(()=>prepareFieldCase(structuredClone(p),binding));
  const previous=step(old,old.createV03Run(),move);
  assert(!previous.control&&!old.v03View(previous).actions.some(a=>/^(engage|roll|return):/.test(a.id)));
  const events=[{flag:'finished'},{flag:'identified',evidence:p.world.identityProof}];
  assert(old.completionFlags(events,[]).every(o=>o.known.has('identified')));
  const possibilities=e.completionFlags(events,[]);
  assert(possibilities.every(o=>o.known.has('finished')));
  assert(possibilities.some(o=>!o.unknown.size&&!o.known.has('identified')));
  assert(possibilities.some(o=>o.known.has('identified')));
  const take=(s,id)=>step(e,s,id,reader);
  const start=e.createV03Run(),arrive=take(start,move),send='return:'+real;
  reject(e,arrive,send,real,'returnBlocked');
  const onlyFocus=take(arrive,'focus:'+other);
  reject(e,onlyFocus,'return:'+other,other,'returnBlocked');
  const consent=voluntary.slice(0,-1).reduce(take,start);
  assert(consent.verified===real&&consent.consentReceipt.consent);
  const agreed=take(consent,send);
  assert.equal(agreed.report.returnAuthorization.kind,'voluntary');
  assert.deepEqual(agreed.evidence,consent.evidence);
  const opening=voluntary.slice(0,voluntary.indexOf('negotiate:'+real)+1);
  // Some offers are protected by mutually exclusive readings. Reach refusal
  // before acquiring any of the excluded records.
  const prefix=opening.filter(id=>!p.world.refusals[0].excludes.some(f=>id.endsWith(':'+f)));
  const denied=take(prefix.reduce(take,start),'raise:'+real+':'+p.world.refusals[0].id);
  const forced=['engage:'+real,'roll:'+real,'roll:'+real,send].reduce(take,denied);
  assert.equal(forced.report.returnAuthorization.kind,'controlled');
  assert.deepEqual(forced.evidence,denied.evidence);
  assert.equal(forced.consentReceipt,null);

  let s=onlyFocus,t=step(mirror,step(mirror,mirror.createV03Run(),move),'focus:'+other);
  for(const a of ['engage:'+other,'roll:'+other,'roll:'+other]) {
    assert.deepEqual(e.v03View(s),mirror.v03View(t));
    s=take(s,a);
    t=step(mirror,t,a);
    assert.deepEqual(options(e,s,other),options(mirror,t,other));
    if(s.control.active) {
      assert.deepEqual(e.v03View(s).actions.map(a=>a.id),['roll:'+other]);
      reject(e,s,'roll:'+real,real);
      reject(e,s,'engage:'+real,real);
      reject(e,s,'return:'+other,other);
      assert(options(e,s,other).some(o=>o.id==='roll:'+other&&o.status==='execute'));
    }
  }
  assert.deepEqual(e.v03View(s),mirror.v03View(t));
  assert.equal(s.selected,other);
  assert.equal(s.people[other],'controlled');
  reject(e,s,send,real,'returnBlocked');
  reject(e,s,'return:'+other,other,'wrongRecipient');
  assert.equal(step(mirror,t,'return:'+other).phase,'complete');
  const begin=take(s,'engage:'+real);
  assert.equal(begin.control.encounter.enemyHealth,clockCasePack(0).diceEncounter.enemyHealth);
  assert.equal(begin.control.encounter.rng,s.control.encounter.rng);
  s=begin;
  while(s.control.active) s=take(s,'roll:'+real);
  assert.equal(s.control.receipts.length,2);
  assert.deepEqual(s.evidence,[]);
  assert(!s.verified&&!s.consentReceipt&&!s.report&&!s.flags);
  const away=take(s,e.v03View(s).actions.find(a=>a.type==='travel').id);
  reject(e,away,send,real);
  for(const change of [
    x=>x.control.receipts[1].revision=x.control.receipts[0].revision,
    x=>x.history.at(-1).event.attack++,x=>x.actorPositions[real]=p.start,
    x=>x.people[real]='consented',x=>x.control.encounter.rng++,x=>x.elapsed=p.timeLimit,
    x=>x.consentReceipt=consent.consentReceipt,
  ]) {
    const fake=structuredClone(s);
    change(fake);
    assert.equal(reader.loadV03Save(fake),null);
    reject(e,fake,send,real);
  }
  const end=take(s,send);
  assert.deepEqual(end.report.returnAuthorization,{target:real,kind:'controlled',consent:false,basisRevision:s.revision});
  assert(!end.report.handoverSteps&&!end.history.at(-1).event.offer);
  reject(e,end,send,real);

  const spec=clockCasePack(0).diceEncounter;
  const dice=createDiceEncounter(spec,new Set([spec.recoveryPlace]),p.timeLimit);
  let ref={encounter:dice.initial(4),elapsed:1};
  s=take(take(e.createV03Run(4),move),'engage:'+real);
  dice.apply(ref,'enter');
  while(s.control.active) {
    ref.elapsed++;
    dice.apply(ref,'roll');
    s=take(s,'roll:'+real);
    assert.deepEqual(s.control.encounter,ref.encounter);
    assert.equal(s.elapsed,ref.elapsed);
  }
  assert.equal(s.position,p.start);
  assert(!s.control.receipts.length&&!s.report&&s.phase==='explore');
  assert.equal([move,'engage:'+real,'roll:'+real,send].reduce(take,s).phase,'complete');
  const back=e.v03View(arrive).actions.find(a=>a.type==='travel'&&p.world.links.some(l=>l.id===a.target&&l.to===p.start));
  s=e.createV03Run(4);
  while(s.elapsed<22) s=take(take(s,move),back.id);
  s=[move,'engage:'+real,'roll:'+real,'roll:'+real,'roll:'+real].reduce(take,s);
  assert(s.phase==='failed'&&s.elapsed===p.timeLimit&&!s.report&&!s.control.receipts.length);
  console.log(id,'binding, admission, both routes, swapped views, refusal, replay, recovery and expiry OK');
}

// Local site constraints apply even to a genuine victory. Read the required
// object at the site, then use the same receipt without another encounter.
const restricted=await variant(p=>{
  const site=p.world.returnSites[0];
  site.requires=p.world.fieldwork.topics.find(t=>t.kind==='read'&&t.at===site.at).records;
});
{
  const e=field(restricted,first.id),{move,real}=room.routes.get(first.id);
  const take=(s,id)=>step(e,s,id);
  const s=[move,'engage:'+real,'roll:'+real,'roll:'+real].reduce(take,e.createV03Run());
  reject(e,s,'return:'+real,real,'returnBlocked');
  const read=e.v03View(s).actions.find(a=>a.id.startsWith('read:'));
  assert.equal(take(take(s,read.id),'return:'+real).phase,'complete');
}

// The browser uses the same single fresh entropy draw. Both rooms issue
// every command normally and re-open the actual ledger in a separate reader.
for(const route of ['voluntary','direct','retry']) {
  const engine=room.engine;
  let s=engine.createV03Run();
  const run=id=>{
    const r=engine.v03Dispatch(s,{type:'run',actionId:id,revision:s.revision,args:{}});
    assert(r.ok,id);
    s=r.state;
    assert.deepEqual(cold.engine.loadV03Save(JSON.stringify(s)),s);
  };
  const act=id=>{s=step(engine,s,id,cold.engine)};
  try {
    crypto.getRandomValues=a=>a.fill(route==='retry'?16:2);
    run('launch');
  } finally {delete crypto.getRandomValues}
  for(let i=0;i<room.rows.length;i++) {
    if(i) run('advance');
    const arrival=s;
    const {real,other,move,voluntary}=room.routes.get(s.field.caseId);
    assert.deepEqual(s.field.control.receipts,[]);
    if(route==='voluntary') voluntary.slice(0,-1).forEach(act);
    else {
      act(move);
      for(const target of route==='retry'?[other,real]:[real]) {
        let recovered=false;
        do {
          act('engage:'+target);
          while(s.field.control.active) act('roll:'+target);
          if(s.field.people[target]==='controlled') break;
          assert.equal(s.field.control.encounter.lastRoll.outcome,'recovered');
          recovered=true;
          act(move);
        } while(true);
        if(target===other) {
          assert(recovered);
          reject(engine,s,'return:'+other,other,'wrongRecipient');
        }
      }
      assert(!s.field.evidence.length&&!s.field.verified&&!s.field.consentReceipt&&!s.flags.length);
      assert(engine.reviewField(s).records.filter(r=>r.action.id==='roll:'+real).length>=2);
    }
    assert.equal(s.reports.length,i);
    const transplanted={...arrival,field:s.field};
    assert.equal(cold.engine.loadV03Save(transplanted),null);
    reject(engine,transplanted,'return:'+real,real);
    act('return:'+real);
    reject(engine,s,'return:'+real,real);
    const report=s.reports[i],auth=report.returnAuthorization;
    assert.deepEqual(auth,s.field.report.returnAuthorization);
    assert.equal(auth.kind,route==='voluntary'?'voluntary':'controlled');
    assert.equal(report.breakdown.total,s.field.report.score);
    assert.equal(report.breakdown.solution,s.field.report.endingLabel);
    const fake=structuredClone(s);
    fake.reports[i].returnAuthorization.target=other;
    assert.equal(cold.engine.loadV03Save(fake),null);
  }
  assert.equal(s.phase,'settlement');
  run('home');
  assert(s.lastSettlement.finished&&s.lastSettlement.reports.length===2);
  console.log('Room',route,'cold saves and reports OK');
}
