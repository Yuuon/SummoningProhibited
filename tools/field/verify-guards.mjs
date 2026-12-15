import assert from 'node:assert/strict';
import {samples} from './capacity-guards.mjs';
import {paths} from './paths.mjs';
import {bind,build,register,registerForAdmission,registerIsolatedPreview} from './build.mjs';
import {json} from './producer.mjs';
import {afterDraws,pass} from './swap-sample.mjs';
import {campaignDefinition} from '../../dist/v04-campaign-data.mjs';
import {catalogEntriesFor} from '../../dist/runtime-entries.mjs';
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

// Real five-stage follow-up (outside capacity): check each fresh opener
// against a next case whose only identity action needs a never-issued item.
// The optional outcome in this fixture deliberately leaves that action free.
const [source,reference]=process.argv.slice(2);
const make=await samples(source,reference,{isolatedPreview:true});
const incompatible={name:'TypeError',message:'现场调度配置不兼容，必要支给无法装入手提箱。'};
const review={name:'TypeError',message:'现场调度容量安全性尚未证实，入池前须复核。'};
const admit=({rows,data})=>registerForAdmission(rows,data);
const light='local-check-2',heavy='local-check-3';
const transfers=[[],['prior'],['stone'],['stone','prior']];
function opener({engine,routes},seed,path) {
  const view=s=>engine.v03View(s);
  function send(s,actionId,args={}) {
    const before=JSON.stringify(s);
    const action=view(s).actions?.find(a=>a.id===actionId);
    if(action) assert(action.enabled,actionId);
    const command={actionId,type:action?.type??'run',args:action?.args??args,revision:s.revision};
    const result=engine.v03Dispatch(s,command);
    assert(result.ok,JSON.stringify([command,result.reason]));
    assert.equal(JSON.stringify(s),before);
    return result.state;
  }
  function finish(s,route=routes.get(s.field.caseId)) {
    for(const id of route) s=send(s,id);
    assert.equal(s.field.phase,'complete');
    const raw=JSON.stringify(s);
    assert.equal(JSON.stringify(engine.loadV03Save(raw)),raw);
    return s;
  }
  let start;
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    start=send(engine.createV03Run(),'launch');
  } finally {delete crypto.getRandomValues}
  const closed=finish(start,path);
  assert.equal(closed.phase,'between');
  const before=JSON.stringify(closed),projection=view(closed);
  const choice=projection.run.swap.choices.find(c=>!c.reason);
  const blocked=engine.v03Dispatch(closed,{type:'run',actionId:'swap',revision:closed.revision,
    args:{id:pass.id,category:choice.category}});
  assert.equal(blocked.reason.code,'storyRequired');
  assert.equal(JSON.stringify(blocked.state),before);
  return {closed,projection,before,send,finish};
}
function play(room,seed,destination,path,transfer=[]) {
  const {config}=room;
  const {closed,projection,before,send,finish}=opener(room,seed,path);
  for(const departure of ['advance','resupply']) {
    const committed=send(closed,departure,transfer.length?{transfer}:{});
    const next=departure==='advance'?committed:send(committed,'advance');
    assert.deepEqual((next.bureauHold??[]).map(i=>i.instanceId).sort(),transfer.slice().sort());
    assert.equal(next.plan.cursor,afterDraws(closed,2));
    assert.equal(next.field.caseId,destination);
    assert.equal(config.cases[destination].category,'story');
    const held=next.bag.map(i=>i.instanceId);
    assert.equal(held.includes('starter'),destination===heavy);
    assert(!held.includes('prior')||!held.includes('starter'));
    assert.equal(finish(next).phase,'settlement');
  }
  assert.equal(JSON.stringify(closed),before);
  return {closed,projection};
}

function editPack(row,files,edit) {
  if(!edit) return;
  const pack=JSON.parse(files.get('/'+row.binding.path));
  edit(pack);
  row.binding=bind(pack,{parent:row.binding.bundleSha256});
  files.set('/'+row.binding.path,Buffer.from(json(pack)));
}
function priorityCase(priority,{edit,configure}={}) {
  return make({priority,mutate(rows,files) {
    const row=rows[1];
    configure?.(row.round.events,row.round.routing.replacements,rows);
    editPack(row,files,edit);
  }});
}
const priorityLight=await make({priority:'light'});
for(const route of paths['royal-mandate.r12']) for(const transfer of transfers) {
  const {closed,projection}=play(priorityLight,0,light,route.split(' '),transfer);
  assert.equal(closed.field.caseId,priorityLight.rows[1].id);
  assert.deepEqual(projection.run.capacity.map(i=>i.instanceId).sort(),['prior','stone']);
  assert.deepEqual(closed.flags,['heavy','lower']);
}
let heavyData;
await assert.rejects(make({priority:'heavy',onData:data=>{heavyData=data}}),incompatible);
const heavyConfig=JSON.parse(heavyData.get('/run-config.json'));
assert.deepEqual(heavyConfig.itinerary.replacements,priorityLight.config.itinerary.replacements.slice().reverse());
assert.deepEqual(heavyConfig.cases,priorityLight.config.cases);
await assert.rejects(priorityCase('heavy',{configure(events){events[1].evidence=['id-b']}}),incompatible);
console.log('R12 both routes and flags, ordered heavy refusal, light settlement with all four transfers per departure passed');

// The second proof requires walking back through the start on the first visit.
function detour(pack) {
  const link=pack.world.links.find(l=>l.id==='go-1-2');
  link.requiresVisit=link.to;
}
const around=paths['royal-mandate.r12'][0].replace('move:go-1-2','move:go-1-0 move:go-0-2').split(' ');
const uncertain=await priorityCase('light',{edit:detour});
for(const transfer of transfers) {
  const {closed}=play(uncertain,0,light,around,transfer);
  assert.deepEqual(closed.flags,['heavy','lower']);
  assert(closed.field.evidence.includes('id-b')&&closed.field.evidence.includes('front'));
}
await assert.rejects(priorityCase('heavy',{edit:detour}),incompatible);
await assert.rejects(priorityCase('heavy',{edit:detour,configure(events) {
  events[0].evidence=['id-b'];
}}),incompatible);
await assert.rejects(priorityCase('light',{edit:detour,configure(events,rules,rows) {
  rows[0].round.events.push({flag:'elsewhere'});
  rules[0].flags.push('elsewhere');
}}),incompatible);
await assert.rejects(priorityCase('light',{edit(pack) {
  detour(pack);
  pack.world.negotiation.offers[0].excludes.push('refusal0');
},configure(events) {
  events[1].evidence.push('refusal0');
}}),incompatible);
console.log('R12 detour with stone and front, both departures, priority and false conjunct passed');

// Neither rule is statically proved here. Only a full return using
// the issued instrument and the gated topics can establish the conflict.
const conditional=events=>{events[0].evidence=['front']};
await assert.rejects(priorityCase('heavy',{edit:detour,configure:conditional}),incompatible);
function frontOnly(events,rules) {
  events.splice(0,events.length,{flag:rules[0].flags[0],evidence:['front']});
  rules[1].flags=[];
}
await assert.rejects(priorityCase('heavy',{edit:detour,configure:frontOnly}),incompatible);
const lightOnly=await priorityCase('light',{edit:detour,configure:frontOnly});
const paired=play(lightOnly,0,light,around);
assert.deepEqual(paired.closed.flags,['lower']);
assert.deepEqual(paired.projection,play(uncertain,0,light,around).projection);
await assert.rejects(priorityCase('heavy',{configure:conditional}),incompatible);

const edge=(pack,id)=>pack.world.links.find(l=>l.id===id);
const withoutPreview=rows=>rows.map(({localPreview,roundOnly,...row})=>row);

async function rejectOrdinary({rows,data},error) {
  const before=new Map(data),options={requireCapacityProof:false};
  for(const call of [
    ()=>build({rows,data}),()=>register(rows,data),()=>registerForAdmission(rows,data),
    ()=>build({rows,data,...options},options),()=>register(rows,data,options),
  ]) {
    await assert.rejects(call(),error);
    assert.deepEqual(data,before);
  }
}

// Only the isolated fixture may play this unproved route. The same bound
// bytes must stop both ordinary entry points, with or without preview tags.
function frontGate(rows,data) {
  conditional(rows[1].round.events);
  editPack(rows[1],data,pack=>{
    detour(pack);
    edge(pack,'go-0-2').requiresAny=['front'];
  });
}
const ordinary=await samples(source,reference);
const noExport=()=>assert.fail('Unexpected fixture export');
let restricted,exported;
const preview=await make({priority:'heavy',onData:files=>{exported=files},mutate(rows,data) {
  frontGate(rows,data);
  restricted={rows,data};
}});
const {rows,data}=restricted;
const expected={...review,cause:{stage:2,caseRef:heavy,completed:[rows[1].id]}};
await assert.rejects(ordinary({priority:'heavy',mutate:frontGate,onData:noExport}),expected);
assert.deepEqual(exported,preview.data);
const unmarked=withoutPreview(rows);
assert.deepEqual([...data.keys()],rows.map(r=>'/'+r.binding.path));
assert.notEqual(preview.data,data);
assert.deepEqual(catalogEntriesFor(JSON.parse(preview.data.get('/cases/catalog.json'))),catalogEntriesFor(catalog));
await rejectOrdinary(restricted,expected);
await rejectOrdinary({rows:unmarked,data},expected);
const invalidPreview=/隔离预览/;
for(const key of ['localPreview','roundOnly']) {
  await assert.rejects(make({priority:'heavy',onData:noExport,mutate(rows,data) {
    frontGate(rows,data);
    delete rows[1][key];
  }}),invalidPreview);
}
await assert.rejects(registerIsolatedPreview(unmarked,data),invalidPreview);
for(const key of ['localPreview','roundOnly']) for(const value of [undefined,false,'true',1]) {
  const mixed=structuredClone(rows);
  if(value===undefined) delete mixed[1][key];
  else mixed[1][key]=value;
  await assert.rejects(registerIsolatedPreview(mixed,data),invalidPreview);
}
const frontFirst=paths['royal-mandate.r12'][1].replace('move:go-1-2','move:go-1-0 move:go-0-2').split(' ');
const trapped=opener(preview,0,frontFirst);
assert.deepEqual(trapped.closed.flags,['heavy','lower']);
for(const actionId of ['advance','resupply']) for(const transfer of transfers) {
  const result=preview.engine.v03Dispatch(trapped.closed,{type:'run',actionId,revision:trapped.closed.revision,
    args:transfer.length?{transfer}:{}});
  assert(!result.ok);
  assert.equal(result.reason.code,'arrivalBoxFull');
  assert.equal(JSON.stringify(result.state),trapped.before);
}
console.log('R12 front-gated detour: ordinary build and register refuse, isolated preview alone reaches eight blocked departures');

// An enabled direct edge can leave too little time for the reading.
await assert.rejects(priorityCase('heavy',{configure:conditional,edit(pack) {
  edge(pack,'go-1-2').cost=pack.timeLimit-3;
}}),incompatible);
// Revisit the start with a new access right before collecting id-a.
await assert.rejects(priorityCase('heavy',{configure:conditional,edit(pack) {
  edge(pack,'go-0-1').requiresVisit='site2';
  edge(pack,'go-2-1').requiresAny=['id-b'];
}}),incompatible);
// The first three actions consume three units. Arriving on the limit
// fails, and arriving one unit earlier cannot pay for the stone reading.
for(const block of [
  link=>{link.requiresAny=['id-b']},
  (link,limit)=>{link.cost=limit-3},
  (link,limit)=>{link.cost=limit-4},
]) {
  const unreachable=await priorityCase('heavy',{configure:conditional,edit(pack) {
    detour(pack);
    block(edge(pack,'go-0-2'),pack.timeLimit);
  }});
  await assert.rejects(admit(unreachable),review);
}
// Either order of the two ordinary cases must preserve an established
// flag when another case has only an unresolved source of the same flag.
await assert.rejects(priorityCase('heavy',{edit:detour,configure(events,rules,rows) {
  conditional(events);
  rows[0].round.events.push({flag:'heavy'});
  rows[0].round.routing.chaosChances.push(0);
  for(const rule of rules) rule.stage=3;
}}),incompatible);
console.log('Conditional conflict requires a completed item reading and topic chain');

// A light completion does not prove that every completion takes the
// upper row. Compare identical pack bytes before and after formal review.
await assert.rejects(admit(lightOnly),{...review,cause:{stage:2,caseRef:heavy,completed:[lightOnly.rows[1].id]}});
assert.deepEqual(play(lightOnly,0,light,around),paired);
const masked=await priorityCase('light',{edit:detour,configure(events) {
  events[1].evidence=['id-b'];
  events[0].evidence=['front'];
}});
const approved=await admit(masked);
assert.deepEqual(approved.config,masked.config);
assert.deepEqual(play({...approved,routes:masked.routes},0,light,around).projection,paired.projection);
// Same uncertain predicates. A 2x1 starter fits. For 2x2, the completed
// witness must take precedence over the initial request for review.
for(const height of [1,2]) {
  let input;
  const local=make({priority:'heavy',mutate(rows,data) {
    conditional(rows[1].round.events);
    editPack(rows[1],data,detour);
    editPack(rows.find(r=>r.id===heavy),data,pack=>{pack.world.inventory[0].height=height});
    input={rows,data};
  }});
  if(height===1) {
    const safe=await admit(await local);
    assert.deepEqual((await build(input)).config,safe.config);
  } else {
    await assert.rejects(local,incompatible);
    await rejectOrdinary(input,incompatible);
  }
}

// An unproved stage-two match can issue a flag for a later forced kit.
// Conversely, a miss can leave a regular case to issue that same flag.
for(const fallback of [false,true]) {
  const later=await priorityCase('light',{edit:detour,configure(events,rules,rows) {
    const source=rows[1];
    source.round.category='story';
    source.round.routing.chaosChances.push(0);
    rules.push({stage:1,flags:[],pool:[{caseRef:source.id,weight:1}]});
    if(!fallback) events[1].evidence=['refusal0'];
    const via=fallback?rows[0]:rows.find(r=>r.id===light);
    via.round.events.push({flag:'via'});
    rules[1].stage=3;
    rules[1].flags=['via'];
  }});
  const completed=[later.rows[1].id,fallback?later.rows[0].id:light].sort();
  await assert.rejects(admit(later),{...review,cause:{stage:3,caseRef:heavy,completed}});
}
console.log('Admission review for unknown match and fallback across stages, masking and packable kits passed');

// An optional chain of readings uses the same registered finite tool.
// The final record beyond its charge limit cannot trigger a replacement.
const camera=campaignDefinition.stages.expedition.items.find(i=>i.maxUses>0);
const scan=i=>'scan-'+i;
function scans(pack) {
  const {world,story}=pack,{instanceId,origin,itemId,label,width,height,rotatable,maxUses}=camera;
  const medium='photo';
  world.inventory.push({id:instanceId,source:'expedition',origin,itemId,label,width,height,rotatable,
    medium,visual:itemId,uses:maxUses});
  const cards=story.investigation.investigationCards;
  const target=world.entities.find(e=>e.reading);
  for(let i=1;i<=maxUses+1;i++) {
    const id=scan(i);
    world.entities.push({...target,id,reading:{instanceId,medium,once:true,cost:1,
      records:[id],requires:[i===1?'abandon':scan(i-1)],excludes:[]}});
    world.facts.push({id,kind:'fact',source:id,label:id,text:id});
    cards[id]=cards.front;
  }
}
const scanCase=count=>priorityCase('heavy',{edit:scans,configure(events){events[0].evidence=[scan(count)]}});
await assert.rejects(scanCase(camera.maxUses),incompatible);
const exhausted=await scanCase(camera.maxUses+1);
await assert.rejects(admit(exhausted),review);
const sequence=paths['royal-mandate.r12'][0].split(' ');
sequence.splice(-2,0,...Array.from({length:camera.maxUses},(_,i)=>'use:'+scan(i+1)+':'+camera.instanceId));
const scanned=play(exhausted,0,light,sequence).closed;
assert.equal(scanned.field.inventory[camera.instanceId],0);
assert(scanned.field.evidence.includes(scan(camera.maxUses)));
assert.deepEqual(scanned.flags,['lower']);
console.log('Optional item evidence at the last charge, exhausted tool and actual light fallback passed');

const sample=await make(),openers=new Set();
await admit(sample);
const production=await build({rows:withoutPreview(sample.rows),data:new Map(sample.data)});
assert.deepEqual(production.config,sample.config);
assert.deepEqual(play({...production,routes:sample.routes},7,light),play(sample,7,light));
const alternate=paths['royal-mandate.r10'][1].split(' ');
for(const seed of [0,1,4,7]) {
  const {closed}=play(sample,seed,seed===7?light:heavy);
  openers.add(closed.field.caseId);
  assert.equal(closed.bag.some(i=>i.instanceId==='prior'),seed===7);
  assert.deepEqual(closed.flags,seed===7?['light']:[]);
}
assert.equal(openers.size,4);
assert.equal(play(sample,7,light,alternate).closed.field.report.endingId,'accept');
let failed;
await assert.rejects(make({conflict:true,onData:data=>{failed=data}}),incompatible);
assert.equal(JSON.parse(failed.get('/run-config.json')).itinerary.replacements.length,2);
assert(JSON.parse(failed.get('/cases/catalog.json')).some(row=>row.id===heavy));
console.log('Four new starts, both offers, direct/resupply, cold settlement, atomic swap refusal and real conflict Map passed');

const event=(...evidence)=>({flag:'light',evidence});
function variant(events,{reverse=false,edit,flags=['light']}={}) {
  return make({mutate(rows,files) {
    const first=rows[0],rules=first.round.routing.replacements;
    first.round.events=events;
    rules[0].flags=flags;
    if(reverse) [rules[0].pool,rules[1].pool]=[rules[1].pool,rules[0].pool];
    editPack(first,files,edit);
  }});
}
const both=await variant([event('truth','safe'),event('fake','safe')]);
for(const path of [undefined,alternate]) {
  const a=play(both,7,light,path),b=play(sample,7,light,path);
  assert.deepEqual(a.projection,b.projection);
}
for(const proof of ['truth','fake']) {
  await assert.rejects(variant([event(proof)]),incompatible);
  await assert.rejects(variant([event(proof)],{reverse:true}),incompatible);
}
const split=await variant([event('truth','fake'),event('refusal0')],{reverse:true});
assert.deepEqual(play(split,7,light).projection,play(sample,7,light).projection);
const joint=[event('id-a'),{flag:'other',evidence:['safe','id-b']}];
await variant(joint,{flags:['light','other']});
await assert.rejects(variant(joint,{flags:['light','other'],reverse:true}),incompatible);
console.log('Per-offer action records, AND, same-flag OR, mutually hidden facts, excluded claims and private projection passed');

// Add a second record from the same source as id-a. Either can substitute
// for the other, but both together still cannot replace id-b.
function extraTopic(pack,{hidden=false,proof=true}={}) {
  const {world,story}=pack,id='extra';
  const fact={...world.facts.find(f=>f.id==='id-a'),id};
  if(proof) world.identityProof.push(id);
  else delete fact.identifies;
  world.facts.push(fact);
  const cards=story.investigation.investigationCards;
  cards[id]=cards['id-a'];
  world.fieldwork.topics.push({...world.fieldwork.topics.find(t=>t.id==='id-a'),id,records:[id]});
  if(hidden) {
    pack.interactions.flags.push('locked');
    pack.interactions.topics.push({id,visibleWhen:{flags:['locked']}});
  }
}
const alternative=await variant([event('id-a','id-b'),event('extra','id-b')],{edit:extraTopic});
const replaced=alternative.routes.get(alternative.rows[0].id).map(id=>id.replace(':id-a',':extra'));
const proof=play(alternative,7,light,replaced).closed.field.evidence;
assert(proof.includes('extra')&&!proof.includes('id-a'));
await variant([event('id-b')],{edit:extraTopic});
await assert.rejects(variant([event('id-a','id-b')],{edit:extraTopic}),incompatible);
// With three independent sources the last two alone can miss id-a.
function thirdSource(pack) {
  extraTopic(pack);
  const {facts,fieldwork}=pack.world;
  facts.at(-1).source=fieldwork.topics.at(-1).target=facts.find(f=>f.id==='truth').source;
}
await assert.rejects(variant([event('id-a')],{edit:thirdSource}),incompatible);
const optional=pack=>extraTopic(pack,{proof:false});
for(const reverse of [false,true])
  await assert.rejects(variant([event('extra')],{edit:optional,reverse}),incompatible);
const hidden=await variant([event('extra')],{edit:p=>extraTopic(p,{hidden:true,proof:false}),reverse:true});
assert(!play(hidden,7,light).closed.field.evidence.includes('extra'));
console.log('Independent sources, alternative records, collectible optional evidence and a locked topic passed');

// A visible topic can still be blocked or exhaust the run on dispatch.
function gated(pack) {
  optional(pack);
  pack.interactions.topics.push({id:'extra',visibleWhen:{verified:true},requires:{facts:['safe']}});
}
await assert.rejects(variant([event('extra')],{edit:gated,reverse:true}),incompatible);
for(const block of [
  p=>{p.interactions.topics.at(-1).requires.excludes=['id-b']},
  p=>{p.world.fieldwork.topics.at(-1).cost=p.timeLimit-1},
]) {
  const data=await variant([event('extra')],{edit(p){gated(p);block(p)},reverse:true});
  assert(!play(data,7,light).closed.field.evidence.includes('extra'));
}
console.log('Verified topic with a fact prerequisite, blocked reading and time exhaustion passed');

// Visibility is checked before agreement. Consent itself can add a record
// which was excluded until then. None of these records are identity proof.
for(const stage of ['identity','visibleWith','opening','consent']) {
  function edit(pack) {
    optional(pack);
    const {negotiation}=pack.world;
    if(stage==='identity') negotiation.identity.visibleWith=['extra'];
    else if(stage==='opening') negotiation.opening='extra';
    else for(const offer of negotiation.offers) {
      if(stage==='visibleWith') offer.visibleWith=['extra'];
      else {offer.consent='extra';offer.excludes.push('extra')}
    }
  }
  const data=await variant([event('extra')],{edit});
  const route=data.routes.get(data.rows[0].id).slice();
  if(stage==='identity'||stage==='visibleWith') route.splice(3,0,'read:point-site1-2:extra');
  assert(play(data,7,light,route).closed.field.evidence.includes('extra'));
  await assert.rejects(variant([event('extra')],{edit,reverse:true}),incompatible);
}
console.log('Identity visibility, offer visibility, opening and consent after exclusion passed');
