// Read-only admission audit. Build with --field-five, then run
// node tools/unified/audit-field-admission.mjs BUILD > admission.json
// The synthetic pool exists only in memory. No menu, pins or packs are rewritten.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {loadBuild,execute,sha,snapshot} from './verify.mjs';
import {primaryRoutes} from './routes.mjs';
import {inputPins,rowToCase} from './rows.mjs';
import {partialReferences} from './partial-references.mjs';

const [root]=process.argv.slice(2);
assert(root,'Usage: node tools/unified/audit-field-admission.mjs FIVE_BUILD');
const runtime=path=>import(pathToFileURL(resolve(root,path)));
const bytes=path=>readFile(resolve(root,path));
const ledgerBytes=await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url));
assert.equal(sha(ledgerBytes),inputPins.ledger);
const ledger=JSON.parse(ledgerBytes);
const domains=new Map(ledger.templates.filter(t=>t.domain!=='group').map(t=>[t.id,t.domain]));
const expected=Object.keys(ledger.rows).filter(id=>domains.has(id.split('.')[0]));
assert.equal(expected.length,130);
const domain=id=>domains.get(id.split('.')[0]);

const build=await loadBuild(resolve(root));
const {directory,read}=build;
for(const [file,hash] of Object.entries(directory.fingerprints.runtime))
  assert.equal(sha(await bytes(file)),hash,file);
const {openInteractionDirectory,openPartialDirectory}=await runtime('tools/unified/directory.mjs');
const {readerVersion}=await runtime('tools/unified/consumer-core.mjs');
const {validateCatalogPack}=await runtime('dist/v04-shared-runtime-sessions.mjs');
const {fieldRoundConfig,fieldInventory}=await runtime('dist/run-field-case.mjs');
const {createRoomEngine}=await runtime('dist/run-engine.mjs');
const {compileItinerary}=await runtime('dist/run-itinerary.mjs');
const local=await openInteractionDirectory(read),partial=await openPartialDirectory(read);
const catalogBytes=await bytes('dist/cases/catalog.json');
assert.equal(sha(catalogBytes),local.catalogSha256);
const trial=JSON.parse(catalogBytes),defaults=JSON.parse(await bytes('dist/run-config.json'));
const policy=await fieldRoundConfig(trial,defaults);
assert(policy.swapTool&&policy.itinerary.chaosChances.length===5);
const registrations=new Map(trial.map(r=>[r.round.scriptId,r]));
assert.equal(registrations.size,trial.length);
assert.equal(trial.length,6);
assert.deepEqual(trial.filter(r=>!r.roundOnly).map(r=>r.round.scriptId).sort(),[...local.rows.keys()].sort());
assert.deepEqual([...directory.rows.keys()].sort(),Object.keys(primaryRoutes).sort());
assert.equal(directory.rows.size,108);
assert.equal(new Set([...directory.rows.values()].map(r=>r.binding.caseId)).size,directory.rows.size);
assert.equal(new Set([...directory.rows.values()].map(r=>r.binding.packSha256)).size,directory.rows.size);
assert.equal(partial.cases.size,2);
const routes=new Map();
const rows=[],packs=new Map(),bindings=new Map(),ordinary=[],gaps=[];
const aggregate=list=>Object.fromEntries([...new Set(list)].sort().map(k=>[k,list.filter(x=>x===k).length]));

// Record secondary inventory blockers even for partial rows. Keep the actual
// admission decision with the shared inventory code, including for collisions.
const byInstance=new Map();
function inventoryCheck(row,pack,binding) {
  const issues=[];
  for(const item of pack.world.inventory) {
    const origin=item.origin??(item.story?'world':undefined);
    if(!origin) issues.push({instance:item.id,issue:'missing-origin'});
    else if(origin==='world'&&(!item.itemId||!Object.hasOwn(policy.exchangePoints,item.itemId)))
      issues.push({instance:item.id,issue:'unregistered-exchange',itemId:item.itemId??null});
    if(!byInstance.has(item.id)) byInstance.set(item.id,[]);
    const supply=binding.supplies?.find(s=>s.instanceId===item.id);
    byInstance.get(item.id).push({id:row.id,item,...(supply?{supply}:{})});
  }
  try {
    fieldInventory(new Map([[pack.id,pack]]),policy.exchangePoints,policy.swapTool,new Map([[pack.id,binding]]));
  } catch(error) {
    if(!issues.length||!(error instanceof TypeError)) throw error;
    row.inventoryIssues=issues;
    row.inventoryError=error.message;
    return false;
  }
  return true;
}

// Actual registrations include two separately pinned interaction variants.
// Check them independently, never substitute them for the original 108 rows.
const registeredPacks=new Map();
for(const r of trial) {
  const src=r.roundOnly?directory:local;
  const record=src.rows.get(r.round.scriptId);
  assert.equal(r.id,record.binding.caseId);
  assert.deepEqual(record.binding,r.binding);
  await src.sourceMap(record);
  await src.consumer().createRun(r.binding,record.seed??7);
  const pack=JSON.parse(await read(r.binding.path));
  validateCatalogPack(pack);
  registeredPacks.set(r.id,pack);
}
createRoomEngine(policy,registeredPacks,new Map(trial.map(r=>[r.id,r.binding])));

for(const record of directory.rows.values()) {
  const {rowId:id,binding,producer,source,cells}=record;
  assert.equal(rowToCase.get(id),binding.caseId);
  const candidate=ledger.rows[id].candidate;
  const pinned=!!candidate&&candidate.file===source.file&&candidate.sha256===source.sha256;
  const registration=registrations.get(id);
  const row={id,cells,domain:domain(id),caseId:binding.caseId,packSha256:binding.packSha256,
    producer,source:source.file??source.selector??source.path,sourceMatchesCandidate:pinned,
    reader:binding.readerVersion,standalone:false,round:false,
    trial:registration?{id:registration.id,packSha256:registration.binding.packSha256,category:registration.round.category,
      interactionVariant:!registration.roundOnly,domainMismatch:registration.round.category!==domain(id)}:null};
  rows.push(row);
  try {
    const {session,steps}=await execute(build,record,primaryRoutes[id]);
    const state=snapshot(session),view=session.view();
    assert(view.phase==='complete'&&view.report&&steps.at(-2).phase==='explore');
    assert(state.consentReceipt||view.report.returnAuthorization?.consent===true);
    row.standalone=true;
    row.commands=steps.length;
    routes.set(id,steps.map(s=>s.command.actionId));
    const pack=JSON.parse(await read(binding.path));
    validateCatalogPack(pack);
    if(!inventoryCheck(row,pack,binding)) {
      row.exclusion='inventory';
      continue;
    }
    // Use ledger domains and the same five-slot trial policy. Equal weights
    // are only for reproducible coverage of every possible opening case.
    const {routing,exchangePoints}=trial[0].round;
    ordinary.push({id:pack.id,binding,round:{scriptId:id,category:row.domain,weight:1,routing,exchangePoints}});
    packs.set(pack.id,pack);
    bindings.set(pack.id,binding);
  } catch(error) { gaps.push({id,error:error.message}); }
}
for(const [key,record] of partial.cases) {
  assert.equal(record.rowId,partialReferences[key].rowId);
  await partial.sourceMap(record);
  await partial.consumer().createRun(record.binding,record.seed);
  const row={id:record.rowId,cells:record.cells,caseId:key,packSha256:record.binding.packSha256,
    producer:partialReferences[key].producer,reader:record.binding.readerVersion,
    standalone:null,round:false,exclusion:record.compiledScope};
  inventoryCheck(row,JSON.parse(await read(record.binding.path)),record.binding);
  rows.push(row);
}
const outside=expected.filter(id=>!rows.some(row=>row.id===id)).map(id=>({id,status:ledger.rows[id].status}));
assert.deepEqual([...rows,...outside].map(r=>r.id).sort(),expected.sort());
assert.equal(outside.length,20);

const config=await fieldRoundConfig(ordinary,defaults);
const engine=createRoomEngine(config,packs,bindings);
const planner=compileItinerary(config.itinerary,new Set(packs.keys()),config.cases);
// Each admitted original must actually open and replay as the first stage.
// This does not demonstrate arbitrary carry-in states or all five-stage orders.
const seeds=new Map();
for(let seed=0;seed<65536&&seeds.size<ordinary.length;seed++) {
  const first=planner.generate(seed).stages[0].caseRef;
  if(!seeds.has(first)) seeds.set(first,seed);
}
function launch(seed) {
  const initial=engine.createV03Run();
  try {
    crypto.getRandomValues=a=>a.fill(seed);
    return engine.v03Dispatch(initial,{type:'run',actionId:'launch',args:{},revision:initial.revision});
  } finally {delete crypto.getRandomValues}
}
for(const {id,round} of ordinary) {
  const row=rows.find(r=>r.id===round.scriptId);
  try {
    assert(seeds.has(id),'no opening seed');
    const {ok,state}=launch(seeds.get(id));
    assert(ok&&state.phase==='field'&&state.field.caseId===id,'launch failed');
    assert.deepEqual(engine.loadV03Save(JSON.stringify(state)),state);
    row.openingSeed=seeds.get(id);
    row.round=true;
    let current=state;
    for(const actionId of routes.get(row.id)) {
      const v=engine.v03View(current);
      const action=v.actions.find(a=>a.id===actionId&&a.enabled);
      assert(action,'action unavailable: '+actionId);
      const next=engine.v03Dispatch(current,build.buildV03Command(v,action));
      assert(next.ok,actionId+' '+JSON.stringify(next.reason));
      current=next.state;
    }
    assert(current.phase==='between'&&current.reports.length===1&&current.field.phase==='complete');
    assert.deepEqual(engine.loadV03Save(JSON.stringify(current)),current);
    row.firstStageComplete=true;
  } catch(error) {gaps.push({id:row.id,error:error.message});}
}
const full=rows.filter(r=>r.standalone!==null);
const unregistered=full.filter(r=>r.firstStageComplete&&r.sourceMatchesCandidate&&!r.trial);
const sharedInstances=Object.fromEntries([...byInstance].filter(([,uses])=>uses.length>1));
const counts={ledger:expected.length,full:full.length,partial:partial.cases.size,
  excludedOutsideDirectory:outside.length,standalone:full.filter(r=>r.standalone).length,
  round:full.filter(r=>r.round).length,firstStageComplete:full.filter(r=>r.firstStageComplete).length,
  roundDomains:aggregate(full.filter(r=>r.round).map(r=>r.domain)),
  trial:trial.length,trialSingle:trial.filter(r=>!r.roundOnly).length,
  candidateSource:full.filter(r=>r.sourceMatchesCandidate).length,
  otherReader:full.filter(r=>r.reader!==readerVersion).length,readers:aggregate(full.map(r=>r.reader)),
  inventoryFull:aggregate(full.flatMap(r=>(r.inventoryIssues??[]).map(x=>x.issue))),
  inventoryPartial:aggregate(rows.filter(r=>r.standalone===null).flatMap(r=>(r.inventoryIssues??[]).map(x=>x.issue)))};
console.log(JSON.stringify({runtime:directory.catalog.runtimeSha256,counts,
  policy:{exchangePoints:policy.exchangePoints,chaos:policy.itinerary.chaos,replacements:policy.itinerary.replacements,
    defaultExchange:defaults.exchangePoints,defaultChaos:defaults.itinerary.chaos,defaultReplacements:defaults.itinerary.replacements},
  unregisteredCandidateSources:unregistered.map(r=>r.id),
  sharedInstances,rows,outside,gaps},null,2));
if(gaps.length) process.exitCode=1;
