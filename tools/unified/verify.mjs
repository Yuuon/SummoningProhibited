import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,realpath,writeFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {join,relative,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {alternateRoutes,primaryRoutes} from './routes.mjs';

export const sha = bytes => createHash('sha256').update(bytes).digest('hex');
export const snapshot = session => JSON.parse(session.raw).state;
export function pointers(map) {
  return new Map([map.actions,map.edges].flatMap(section => Array.isArray(section)
    ? section.map(pointer => [pointer.worldId,pointer])
    : Object.entries(section ?? {})));
}
export function choose(view,source,id) {
  const options = view.actions.filter(action => action.id === id || [source.get(action.id)?.id,
    source.get(action.id)?.oldId,source.get(action.id)?.sourceId].includes(id));
  const visible = options.filter(action => action.enabled && view.hotspots.some(point => point.actions.includes(action.id)));
  assert.equal(visible.length,1,`${id} at ${view.position}/${view.revision}: ${JSON.stringify(options.map(x=>[x.id,x.disabledReason?.code]))}`);
  return visible[0];
}

export async function loadBuild(root) {
  const module = path => import(pathToFileURL(join(root,path)));
  const {openDirectory} = await module('tools/unified/directory.mjs');
  const {buildV03Command} = await module('dist/v03-adapter.mjs');
  const read = path => readFile(join(root,'unified',path));
  const directory = await openDirectory(read);
  const cold = async session => {
    const restored = await directory.consumer().loadSave(session.raw);
    assert.equal(restored.raw,session.raw);
    assert.deepEqual(restored.view(),session.view());
    return restored;
  };
  return {directory,buildV03Command,read,cold};
}

export async function execute(build,row,route) {
  const {directory,buildV03Command,cold} = build;
  const source = pointers(await directory.sourceMap(row));
  let session = await directory.consumer().createRun(row.binding,row.seed??7);
  const steps = [];
  for (const id of route) {
    const before = session.view(), action = choose(before,source,id);
    const command = buildV03Command(before,action);
    const submitted = session.submit(command);
    assert(submitted.ok,`${row.rowId} ${id}: ${JSON.stringify(submitted.reason)}`);
    session = submitted.session;
    const after = session.view();
    assert.equal(after.revision,before.revision+1);
    if (after.phase === 'complete') assert.equal(action.id.split(':')[0],'return');
    const pointer = source.get(action.id);
    const hotspot = before.hotspots.find(point => point.actions.includes(action.id))?.id;
    steps.push({command,hotspot,source:pointer?.path??pointer?.sourcePointer,
      position:after.position,elapsed:after.elapsed,phase:after.phase});
  }
  return {session:await cold(session),steps,source};
}

async function verify(root,output,selectedRows) {
  const resolved = await realpath(root);
  const base = pathToFileURL(resolved+'/').href, loaded = new Set();
  const hooks = registerHooks({load(url,context,nextLoad) {
    const result = nextLoad(url,context);
    if(url.startsWith(base)) loaded.add(url);
    return result;
  }});
  let build;
  try { build = await loadBuild(resolved); } finally { hooks.deregister(); }
  const {directory,read} = build;
  assert.deepEqual(Object.keys(primaryRoutes).sort(),[...directory.rows.keys()].sort());
  for (const row of selectedRows) assert(directory.rows.has(row),'Unknown row: '+row);
  const included = row => selectedRows.length === 0 || selectedRows.includes(row);
  for(const [path,digest] of Object.entries(directory.fingerprints.runtime)) {
    assert.equal(sha(await readFile(join(root,path))),digest,path);
  }
  const first = [], complete = [], gaps = [];
  for(const row of directory.rows.values()) {
    if (!included(row.rowId)) continue;
    const route = primaryRoutes[row.rowId];
    try {
      const {session,steps} = await execute(build,row,route.slice(0,1));
      const [step] = steps;
      const before = (await directory.consumer().createRun(row.binding,row.seed??7)).view();
      const evidence = session.view().evidence.map(({id})=>id);
      assert(step.source,'missing first-step source');
      assert(step.position !== before.position || evidence.some(id=>!before.evidence.some(previous=>previous.id===id)));
      first.push({row:row.rowId,title:row.displayTitle,binding:row.binding,runtimeSha256:row.runtimeSha256,
        ...step,evidence,coldSha256:sha(session.raw)});
    } catch(error) {
      gaps.push({row:row.rowId,stage:'first',error:error.message});
    }
    try {
      const {session,steps} = await execute(build,row,route);
      const {phase,revision,elapsed,report} = session.view();
      assert.equal(phase,'complete');
      assert(report);
      const state = snapshot(session);
      const authorization = state.consentReceipt ?? report.returnAuthorization;
      assert(authorization && (state.consentReceipt || authorization.consent === true));
      assert(steps.at(-2).phase === 'explore');
      complete.push({row:row.rowId,revision,elapsed,score:report.score,coldSha256:sha(session.raw),
        proof:authorization,steps:steps.map(({command})=>command.actionId),
        events:state.history.map(({event})=>event.type)});
    } catch(error) {
      gaps.push({row:row.rowId,stage:'complete',error:error.message});
    }
  }
  const alternatives = [];
  for(const [key,route] of Object.entries(alternateRoutes)) {
    if (!included(key)) continue;
    const {session,steps} = await execute(build,directory.rows.get(key),route);
    const {revision,elapsed,report} = session.view();
    alternatives.push({row:key,revision,elapsed,score:report.score,coldSha256:sha(session.raw),
      steps:steps.map(({command})=>command.actionId)});
  }
  const report = {manifestSha256:sha(await read('manifest.json')),runtimeSha256:directory.catalog.runtimeSha256,
    moduleLoads:Object.fromEntries(await Promise.all([...loaded].sort().map(async url=>{
      const path = relative(resolved,fileURLToPath(url));
      const digest = sha(await readFile(fileURLToPath(url)));
      if(Object.hasOwn(directory.fingerprints.runtime,path)) assert.equal(digest,directory.fingerprints.runtime[path],path);
      return [path,digest];
    }))),first,complete,alternatives,gaps};
  await writeFile(output,JSON.stringify(report,null,2)+'\n');
  if(gaps.length) process.exitCode=1;
  console.log(JSON.stringify({first:first.length,complete:complete.length,alternatives,gaps},null,2));
}

if(process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [root,output,...selectedRows] = process.argv.slice(2);
  assert(root && output,'Usage: node tools/unified/verify.mjs BUILD_ROOT REPORT.json [ROW ...]');
  await verify(resolve(root),resolve(output),selectedRows);
}
