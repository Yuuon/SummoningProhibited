import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';
import {adaptV03View,buildV03Command} from '../../dist/v03-adapter.mjs';
import {fieldOptions} from '../../dist/field-actions.mjs';

const [source,reference]=process.argv.slice(2);
const load=file=>import(pathToFileURL(resolve(reference,'tools',file+'.mjs')));
const producer=name=>load('story-migration/'+name+'-comparison');
const {compileCandidateComparison}=await producer('candidate-world');
const {reuseThree}=await producer('reuse-three');
const {materialCheckMappings}=await producer('material-check');
const {instanceAndRecovery}=await producer('instance-and-recovery');
const {witnessedChecks}=await producer('witnessed-check');
const {preventionChecks}=await producer('prevention');
const {primaryRoutes}=await load('unified/routes');
const bytes=await readFile(join(reference,'docs/story-migration/ledger.json'));
assert.equal(sha256(bytes),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469');
const {rows}=JSON.parse(bytes);

async function original(row,mapping) {
  const record=rows[row];
  const raw=await readFile(join(source,record.candidate.file));
  const {pack,sourceMap}=compileCandidateComparison(raw,row,record,mapping[row]);
  const binding=bind(pack,sourceMap);
  const read=createFixedPackLoader({manifest:[binding],sha256,readPack:()=>Buffer.from(json(pack))});
  return {...await read(binding),binding,sourceMap};
}

for(const [row,mapping,pin] of [
  ['lost.r08',reuseThree,'5558e9503057d13c105babc82eed2e35913eca2d2ae13e3cb10f835dbd6f473f'],
  ['desire.r08',reuseThree,'86bb4de9ee55beb163974b21e540de00c4b3250087c2e3d48e36187a3429c90a'],
  ['pursuit.r09',materialCheckMappings,'726e9df6a095014660b96355350024a6a26bbc73177188531351bac7ec8f326c'],
  ['royal-mandate.r08',instanceAndRecovery,'399365c487485aecc0e696adb15973ec34f48ca2c993f39a7cf8dce0d84d781e'],
]) {
  const {pack,binding,sourceMap}=await original(row,mapping);
  assert.equal(binding.bundleSha256,pin);
  const {materialChecks:checks}=pack.world.negotiation;
  const engine=createSystemExploration(pack,{fixedBinding:binding});
  const ids=new Map(Object.entries({...sourceMap.actions,...sourceMap.edges}).map(([key,{id}])=>[id,key]));
  const view=s=>engine.v03View(s);
  const find=(s,id)=>view(s).actions.find(a=>a.id===id);
  const cold=s=>engine.loadV03Save(JSON.stringify(s));
  function reject(s,id,args) {
    const before=JSON.stringify(s);
    const r=engine.v03Dispatch(s,{type:'interact',revision:s.revision,actionId:id,args});
    assert(!r.ok&&r.state===s,id);
    assert.equal(JSON.stringify(s),before);
  }
  function step(s,id) {
    const v=view(s),action=adaptV03View(v).actions.find(a=>a.id===id);
    assert(action?.enabled,id);
    const cmd=buildV03Command(v,action);
    const r=engine.v03Dispatch(s,cmd,{recordField:true});
    assert(r.ok,id);
    assert(!engine.v03Dispatch(r.state,cmd).ok);
    const restored=cold(r.state);
    assert.deepEqual(restored,r.state);
    assert.deepEqual(view(restored),r.view);
    return restored;
  }
  const compare=rule=>'compare:'+rule.target+':'+rule.resultFact;
  const args=rule=>({targetId:rule.target,materialIds:rule.materials});
  const offer=ids.get('agree'),send=ids.get('send');
  const [first]=checks;
  // Malformed declarations are rejected before a session can start. Keep
  // them separate from the pinned bytes used for all successful actions.
  for(const invalid of [{cost:0},{requiresOpened:false},{at:pack.start},{target:first.materials[0]},
    {materials:[]},{materials:[first.materials[0],first.materials[0]]},{resultFact:first.materials[0]},
    {requires:[first.resultFact]},{witness:{}},{prevention:{}}]) {
    const negotiation={...pack.world.negotiation,materialChecks:[{...first,...invalid},...checks.slice(1)]};
    assert.throws(()=>createSystemExploration({...pack,world:{...pack.world,negotiation}}),TypeError);
  }
  let s=engine.createV03Run(7);
  for(const name of primaryRoutes[row]) {
    const id=ids.get(name),rule=checks.find(check=>compare(check)===id);
    for(const check of checks) if(!s.evidence.includes(check.resultFact)) {
      const fact=pack.world.facts.find(f=>f.id===check.resultFact);
      assert(!JSON.stringify(view(s)).includes(fact.text));
      const a=find(s,compare(check));
      if(!s.verified||s.position!==check.at||!s.history.some(h=>h.event.type==='opened')) assert(!a);
      else if([...check.materials,...check.requires].some(ref=>!s.evidence.includes(ref))) {
        assert(a&&!a.enabled);
        const fake={...s,evidence:[...new Set([...s.evidence,...check.materials,...check.requires])]};
        reject(fake,compare(check),args(check));
        assert.equal(cold(fake),null);
      }
      if(!a?.enabled) {
        reject(s,compare(check),args(check));
        if(a) {
          assert(!a.args.materialIds);
          const ui=adaptV03View(view(s)).actions.find(choice=>choice.id===a.id);
          assert(fieldOptions({mode:'visible',id:check.target},[ui],[])[0].redacted);
        }
      }
    }
    if(name==='open') {
      const opened=step(s,id);
      if(find(opened,ids.get('do-refusal0'))?.enabled) {
        const refused=step(opened,ids.get('do-refusal0'));
        assert(!find(refused,offer)&&!find(refused,compare(first)));
        reject(refused,compare(first),args(first));
        assert(!refused.consentReceipt&&find(refused,'closeInquiry:case').requiresConfirmation);
      }
    }
    if(name==='do-origin') {
      const use=find(s,id);
      assert.equal(use.type,'use');
      assert(!find({...s,inventory:{}},id));
      assert(!engine.v03Dispatch(s,{type:use.type,revision:s.revision,actionId:id,
        args:{...use.args,instanceId:'other'}}).ok);
    }
    if(!rule) {
      if(name==='send') {
        assert(s.consentReceipt?.consent&&find(s,id).requiresConfirmation);
        const bad=structuredClone(s);
        bad.history.find(h=>h.event.type==='compared').args.materialIds=[];
        reject(bad,id,find(s,id).args);
        assert.equal(cold(bad),null);
      }
      s=step(s,id);
      continue;
    }
    const action=find(s,id);
    assert.equal(action.cost,rule.cost);
    assert.equal(action.fieldChoice.category,'talk');
    assert.deepEqual(action.args,args(rule));
    if(row==='desire.r08') {
      let late=s;
      while(late.elapsed+rule.cost<pack.timeLimit)
        late=step(step(late,'move:go-2-1'),'move:go-1-2');
      assert.equal(late.elapsed+rule.cost,pack.timeLimit);
      const failed=step(late,id);
      assert.equal(failed.phase,'failed');
      assert.equal(failed.history.at(-1).event.type,'exhausted');
      assert.deepEqual(failed.evidence,late.evidence);
      assert(!failed.consentReceipt);
    }
    assert(!find(s,offer).enabled&&!find(s,send));
    reject(s,offer,find(s,offer).args);
    for(const wrong of [{targetId:rule.target},{...action.args,targetId:'other'},
      {...action.args,materialIds:['other']},{...action.args,materialIds:rule.materials.slice(1)},
      {...action.args,consent:true}]) reject(s,id,wrong);
    if(rule.materials.length>1) reject(s,id,{...action.args,materialIds:rule.materials.toReversed()});

    // Substituting a source, a tool or a preceding receipt must fail even
    // with the same evidence list, before and after serialization.
    for(const ref of [...rule.materials,...rule.requires]) {
      const bad=structuredClone(s),entry=bad.history.find(h=>h.event.facts?.includes(ref));
      if(entry.event.type==='used') entry.args.instanceId='other';
      else if(entry.event.type==='compared') entry.event.at=pack.start;
      else entry.event.target=rule.target;
      assert.equal(cold(bad),null);
      reject(bad,id,args(rule));
    }
    const fake={...s,evidence:[...s.evidence,rule.resultFact]};
    assert.equal(cold(fake),null);
    assert(!find(fake,offer).enabled);
    for(const next of checks) if(next.requires.includes(rule.resultFact)) reject(fake,compare(next),args(next));

    const before=s;
    s=step(s,id);
    assert.equal(s.elapsed,before.elapsed+rule.cost);
    assert.deepEqual(s.evidence,[...before.evidence,rule.resultFact]);
    assert.deepEqual(s.inventory,before.inventory);
    assert.deepEqual(s.history.at(-1),{id,args:args(rule),event:{type:'compared',target:rule.target,
      at:rule.at,variant:rule.resultFact,facts:[rule.resultFact]}});
    assert(!s.consentReceipt&&!find(s,send));
    reject(s,id,args(rule));
    const forged=structuredClone(s);
    forged.consentReceipt={recipientId:rule.target,offerId:'agree',consent:true,
      elapsed:forged.elapsed,revision:++forged.revision};
    forged.history.push({id:offer,args:find(s,offer).args,event:{type:'agreed',target:rule.target,offer:'agree'}});
    reject(forged,send,{targetId:rule.target});
    assert.equal(cold(forged),null);
    if(rule!==first) {
      const reversed=structuredClone(s);
      reversed.history.splice(-2,2,...reversed.history.slice(-2).reverse());
      assert(!find(reversed,offer).enabled);
      assert.equal(cold(reversed),null);
    }
    const review=engine.reviewField(s);
    assert.equal(review.evidence.get(rule.resultFact).scene.actionId,id);
    assert.deepEqual(review.records.at(-1).acquired,[rule.resultFact]);
    for(const change of [h=>h.args.materialIds.pop(),h=>h.event.at=pack.start,
      h=>h.event.variant='other',h=>h.event.facts=[],h=>h.event.type='agreed']) {
      const bad=structuredClone(s);
      change(bad.history.at(-1));
      assert.equal(cold(bad),null);
      assert(!find(bad,offer).enabled);
    }
  }
  assert.equal(s.phase,'complete');
  assert.deepEqual(s.history.filter(h=>h.event.type==='compared').map(h=>h.id),checks.map(compare));
  assert.deepEqual(s.history.slice(-2).map(h=>h.event.type),['agreed','returned']);
  assert.equal(s.report.returnAuthorization.consent,true);
  assert.equal(cold({...s,consentReceipt:null}),null);
  console.log(row,checks.map(compare),s.elapsed,s.phase);
}

for(const [row,mapping] of [['lost.r11',witnessedChecks],['pursuit.r11',preventionChecks]]) {
  const {pack,binding}=await original(row,mapping);
  assert.throws(()=>createSystemExploration(pack,{fixedBinding:binding}),TypeError);
}

{
  const {pack,binding,sourceMap}=await original('war.r10',instanceAndRecovery);
  assert.equal(binding.bundleSha256,'48c04846b33d7e2114b842993d4792960968227465f21625e024fea07cd21303');
  assert.doesNotThrow(()=>createSystemExploration(pack,{fixedBinding:binding}));

  // A comparison input cannot stand in for the comparison receipt.
  const bad=structuredClone(pack);
  const {localPassage,negotiation}=bad.world;
  const [check]=negotiation.materialChecks;
  assert.equal(localPassage.compared,check.resultFact);
  localPassage.compared=check.materials[0];
  const fixedBinding=bind(bad,sourceMap);
  assert.throws(()=>createSystemExploration(bad,{fixedBinding}),TypeError);
}

{
  const {pack,binding,sourceMap}=await original('royal-mandate.r11',instanceAndRecovery);
  assert.equal(binding.bundleSha256,'00114b9ee59e0b12ef9c873662a752edc5e26c0a9f66399b227823b0d035c9de');
  assert.doesNotThrow(()=>createSystemExploration(pack,{fixedBinding:binding}));

  // Consent still requires the subject's reply, but the reply no longer requires comparison.
  const bad=structuredClone(pack);
  const reply=bad.world.fieldwork.topics.find(t=>t.id==='release');
  assert.deepEqual(reply.requires,['reason']);
  reply.requires=[];
  const fixedBinding=bind(bad,sourceMap);
  assert.throws(()=>createSystemExploration(bad,{fixedBinding}),TypeError);
}
console.log('Comparison receipts, replay and unsupported extensions checked');
