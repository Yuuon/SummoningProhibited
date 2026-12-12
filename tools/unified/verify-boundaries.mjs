import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {alternateRoutes,primaryRoutes} from './routes.mjs';
import {execute,loadBuild,sha,snapshot} from './verify.mjs';

const [root,output] = process.argv.slice(2);
assert(root && output,'Usage: node tools/unified/verify-boundaries.mjs BUILD_ROOT REPORT.json');
const build = await loadBuild(resolve(root)), {directory,buildV03Command,read,cold} = build;
const {createFixedCaseConsumer} = await import(pathToFileURL(join(resolve(root),'tools/unified/consumer-core.mjs')));
const slots = await import(pathToFileURL(join(resolve(root),'tools/unified/slots.mjs')));
const results = {};
const locks = {request:(_key,_options,task)=>task()};

function command(session,id,args) {
  const view = session.view();
  const action = view.actions.find(action=>action.id===id);
  return buildV03Command(view,action??{id},args);
}
function step(session,id,args) {
  const submitted = session.submit(command(session,id,args));
  assert(submitted.ok,`${id}: ${JSON.stringify(submitted.reason)}`);
  return submitted.session;
}
function reject(session,attempt,expected) {
  const raw = session.raw;
  const result = session.submit(attempt);
  assert.equal(result.ok,false);
  assert.equal(result.session,undefined);
  assert.equal(session.raw,raw);
  if(expected) assert.equal(result.reason.code,expected);
  return result.reason.code;
}
function outcome(session) {
  const view = session.view();
  return [view.revision,view.elapsed,view.report?.score??null];
}
const recordEvent = session => snapshot(session).history.at(-1).event;
function numberOfMoves(session,time,transitions) {
  const difference = time-session.view().elapsed;
  const [pair,triple] = transitions;
  assert(difference>=2);
  return [...(difference%2 ? triple : []),...Array.from({length:Math.floor(difference/2)-(difference%2)},()=>pair).flat()];
}
const rows = key => directory.rows.get(key);
const run = (key,route) => execute(build,rows(key),route);
const trace = (key,until) => primaryRoutes[key].slice(0,primaryRoutes[key].indexOf(until));

const royal = 'royal-mandate.r12', war = 'war.r10', triumph = 'triumph.r10';
const stone = 'use:point-site2-3:stone';
const royalReady = (await run(royal,trace(royal,'do-id-b'))).session;
const pickedStone = royalReady.view().box.items.find(item=>item.instanceId==='stone');
assert.deepEqual([pickedStone.width,pickedStone.height,pickedStone.x,pickedStone.y,pickedStone.rotation,pickedStone.rotatable,
  pickedStone.usesLeft,pickedStone.origin],[1,1,0,0,0,false,null,'bureau']);
const realStone = command(royalReady,stone);
const early = (await run(royal,trace(royal,'go-1-2'))).session;
const wrongPlace = reject(early,{...realStone,revision:early.view().revision});
const wrongTarget = reject(royalReady,{...realStone,args:{...realStone.args,targetId:'subject'}});
const originalRoyal = JSON.parse(await read(rows(royal).binding.path));
const stoneVariant = structuredClone(originalRoyal);
stoneVariant.world.inventory.push({...stoneVariant.world.inventory[0],id:'qa-same-medium',x:1});
const variantBytes = Buffer.from(JSON.stringify(stoneVariant));
const variantBinding = {...rows(royal).binding,packSha256:sha(variantBytes)};
const variantReader = createFixedCaseConsumer({manifest:[variantBinding],readPack:()=>variantBytes,sha256:sha});
const variantDirectory = {...directory,consumer:()=>variantReader};
const {session:variant} = await execute({...build,directory:variantDirectory,cold:s=>variantReader.loadSave(s.raw)},
  {...rows(royal),binding:variantBinding},trace(royal,'do-id-b'));
assert(variant.view().box.items.some(item=>item.instanceId==='qa-same-medium'));
assert(!variant.view().actions.some(action=>action.id==='use:point-site2-3:qa-same-medium'));
const wrongItemId = reject(variant,{...realStone,actionId:'use:point-site2-3:qa-same-medium',
  args:{...realStone.args,instanceId:'qa-same-medium'}});
const wrongItemArgs = reject(variant,{...realStone,args:{...realStone.args,instanceId:'qa-same-medium'}});
const afterStone = step(royalReady,stone);
assert.equal(recordEvent(afterStone).type,'used');
assert.deepEqual(recordEvent(afterStone).facts,['id-b']);
const repeated = reject(await cold(afterStone),{...realStone,revision:afterStone.view().revision});
const fake = (await run(royal,trace(royal,'do-abandon'))).session;
assert.equal(fake.view().evidence.find(item=>item.id==='fake').kind,'claim');
const royalDone = (await run(royal,primaryRoutes[royal])).session;
assert.deepEqual(outcome(royalDone),[14,13,96]);
results.royalInstance = {box:{width:1,height:1,x:0,y:0,rotation:0,rotatable:false,usesLeft:null,origin:'bureau'},
  used:recordEvent(afterStone),wrongPlace,wrongTarget,wrongItemId,wrongItemArgs,repeated,fakeKind:'claim',
  complete:outcome(royalDone),coldSha256:sha(royalDone.raw)};

const transitions = [['go-2-1','go-1-2'],['go-2-1','go-1-0','go-0-2']]
  .map(route=>route.map(id=>'move:'+id));
results.lateChecks = [];
for(const [key,ready,id,fact] of [[royal,royalReady,stone,'id-b'],
  [war,(await run(war,trace(war,'do-cloak'))).session,'use:point-site2-3:verify','cloak']]) {
  for(const time of [30,31]) {
    const moves = numberOfMoves(ready,time,transitions);
    const prepared = await cold(moves.reduce((current,move)=>step(current,move),ready));
    assert.equal(prepared.view().elapsed,time);
    const before = prepared.raw;
    const action = prepared.view().actions.find(action=>action.id===id);
    assert.equal(action.enabled,time===30);
    if(time===30) {
      const completed = await cold(step(prepared,id));
      assert.equal(completed.view().phase,'explore');
      assert.equal(completed.view().elapsed,31);
      assert(recordEvent(completed).facts.includes(fact));
      results.lateChecks.push({row:key,at:time,phase:'explore',elapsed:31,coldSha256:sha(completed.raw)});
    } else {
      let writes = 0;
      const slot = slots.createSlot(rows(key),{storage:{getItem:()=>before,setItem:()=>writes++},
        consumer:directory.consumer,locks});
      const result = await slot.submit(prepared,command(prepared,id));
      assert.equal(result.reason.code,'insufficientTime');
      assert.equal(result.session,undefined);
      assert.equal(writes,0);
      assert.equal(prepared.raw,before);
      assert(!snapshot(prepared).evidence.includes(fact));
      assert.deepEqual(prepared.view().box.items,ready.view().box.items);
      const exhausted = await cold(step(prepared,transitions[0][0]));
      assert.equal(exhausted.view().phase,'failed');
      assert.equal(exhausted.view().elapsed,32);
      assert.equal(exhausted.view().revision,prepared.view().revision+1);
      results.lateChecks.push({row:key,at:time,reason:result.reason.code,writes,unchangedSha256:sha(before),
        ordinaryAction:{phase:'failed',elapsed:32,coldSha256:sha(exhausted.raw)}});
    }
  }
}
const warDone = (await run(war,primaryRoutes[war])).session;
assert.deepEqual(outcome(warDone),[14,13,96]);

const clearedId = 'clearPassage:subject:side-passage', exit = 'return:subject';
const truth = async (route,revisions,expected) => {
  const before = (await run(triumph,route.slice(0,-3))).session;
  const cleared = await cold(step(before,clearedId));
  const event = recordEvent(cleared);
  assert.equal(event.type,'passage-cleared');
  assert.deepEqual(event.clearance.fieldCheckRevisions,revisions);
  assert.equal(cleared.view().consentReceipt,null);
  const earlyReturn = reject(cleared,command(cleared,exit));
  const tampered = JSON.parse(cleared.raw);
  tampered.state.localPassageState.clearance.fieldCheckRevisions[0] = 1;
  tampered.state.history.at(-1).event.clearance.fieldCheckRevisions[0] = 1;
  await assert.rejects(directory.consumer().loadSave(JSON.stringify(tampered)),{code:'invalid-save-state'});
  const agreed = await cold(step(cleared,'offer:subject:agree'));
  assert.equal(agreed.view().consentReceipt.passageRevision,cleared.view().revision);
  assert.equal(agreed.view().report,null);
  const wrong = reject(agreed,command(agreed,exit,{targetId:'wrong-recipient'}));
  const ended = await cold(step(agreed,exit));
  assert.deepEqual(outcome(ended),expected);
  return {checks:revisions,passageRevision:cleared.view().revision,consentRevision:agreed.view().revision,
    prematureReturn:earlyReturn,wrongRecipient:wrong,tamperedCheck:'invalid-save-state',complete:expected,coldSha256:sha(ended.raw)};
};
const main = await truth(primaryRoutes[triumph],[9,7],[12,11,100]);
const alternate = await truth(alternateRoutes[triumph],[8,4],[11,10,102]);
const missing = (await run(triumph,alternateRoutes[triumph].slice(0,-4))).session;
const missingCheck = reject(missing,command(missing,clearedId));
const repaired = await cold(step(step(missing,'read:point-site2-3:side'),clearedId));
assert.deepEqual(recordEvent(repaired).clearance.fieldCheckRevisions,[8,4]);
const refused = (await run(triumph,'do-id-a do-id-b go-0-2 identify open do-refusal0'.split(' '))).session;
assert.equal(refused.view().evidence.find(item=>item.id==='refusal0').kind,'claim');
results.triumphPassage = {main,alternate,missingCheck,repairedRevision:repaired.view().revision,
  refused:reject(refused,command(refused,clearedId)),refusedReturn:reject(refused,command(refused,exit))};

const pursuit = 'pursuit.r07', trend = 'trend.r09';
const originalPursuit = JSON.parse(await read(rows(pursuit).binding.path));
results.handlerAttendance = [];
for(const [handler,place,actionId,fact,prefix] of [
  ['lao-zhou','site0','do-guarantor','guarantor',['do-id-a','go-0-1']],
  ['independent-intermediary','site1','do-filter','filter',['do-record']],
]) {
  const changed = structuredClone(originalPursuit);
  changed.world.entities.find(entity=>entity.id===handler).at = place;
  const bytes = Buffer.from(JSON.stringify(changed)), binding = {...rows(pursuit).binding,packSha256:sha(bytes)};
  const readVariant = () => createFixedCaseConsumer({manifest:[binding],readPack:()=>bytes,sha256:sha});
  const route = primaryRoutes[pursuit].slice(0,primaryRoutes[pursuit].indexOf(actionId));
  const sourceMap = await directory.sourceMap(rows(pursuit));
  const options = Object.entries(sourceMap.actions);
  const [id] = options.find(([,pointer])=>pointer.id===actionId);
  const {session} = await execute({...build,directory:{...directory,consumer:readVariant},
    cold:s=>readVariant().loadSave(s.raw)},{...rows(pursuit),binding},prefix);
  assert(!session.view().actions.some(action=>action.id===id&&action.enabled));
  assert(!snapshot(session).evidence.includes(fact));
  const genuine = (await run(pursuit,route)).session;
  const denied = reject(session,{...command(genuine,id),revision:session.view().revision});
  results.handlerAttendance.push({handler,source:sourceMap.actions[id].path,denied});
}
const beforeCross = (await run(trend,trace(trend,'do-cross'))).session;
const compare = 'compare:subject:cross', agree = 'offer:subject:agree';
const valid = command(beforeCross,compare);
assert.deepEqual(valid.args.materialIds,['id-a','id-b','typo']);
const fakeMaterials = reject(beforeCross,{...valid,args:{...valid.args,materialIds:['typo','typo','typo']}});
const compared = await cold(step(beforeCross,compare));
const beforeWarning = reject(compared,command(compared,agree));
const warned = await cold(step(compared,'ask:subject:warn'));
const accepted = step(warned,agree);
assert.equal(accepted.view().consentReceipt.consent,true);
results.trendIdentityMaterials = {materials:valid.args.materialIds,fakeMaterials,beforeWarning,
  warningEvent:recordEvent(warned).type,agreed:accepted.view().revision};

const bound = rows(royal).binding;
for(const [key,manifest,reader,code] of [
  ['missingRegistration',[],read,'pack-not-registered'],
  ['missingPack',[bound],()=>{throw Object.assign(new Error('missing'),{code:'ENOENT'});},'pack-not-found'],
  ['wrongDigest',[bound],()=>Buffer.from('{}'),'pack-digest-mismatch'],
]) {
  const consumer = createFixedCaseConsumer({manifest,readPack:reader,sha256:sha});
  await assert.rejects(consumer.loadSave(royalDone.raw),{code});
  results[key]=code;
}
let crossWrites = 0;
const wrongSlot = slots.createSlot(rows(war),{storage:{getItem:()=>royalDone.raw,setItem:()=>crossWrites++},
  consumer:directory.consumer,locks});
await assert.rejects(wrongSlot.resume(),{code:'slot-binding-mismatch'});
assert.equal(crossWrites,0);
results.crossSlot = {reason:'slot-binding-mismatch',writes:0};

await writeFile(output,JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify(results,null,2));
