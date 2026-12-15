import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compileTopicInteractions} from './topic-interactions.mjs';
import {sha256,json,digest} from './producer.mjs';
import {createFixedPackLoader,readerVersionForPack,reviewedHandoffReaderVersion} from '../../dist/fixed-pack.mjs';
import {fieldRoundConfig} from '../../dist/run-field-case.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import defaults from '../../dist/run-config.json' with {type:'json'};
import catalog from '../../dist/cases/catalog.json' with {type:'json'};

// Inputs are the two original producer outputs and maps from 349f641.
// Never write to the distribution or register a standalone case.
const pins=[
  ['r10','a8a081b9be49583aec07b58705452f4b1670d9b8e5eafbabc1cf6e4a7306ec87','4d46a000c1d512fd185c46832b7be954f6b9ea3de13bd3fb28d02db64b84ac13'],
  ['r12','7cbdfd8a5a18947f0bb833252396712606a45d756bb16ec27ca4fc75feefdb46','593da8beac6f8a65f70ddf7d9c7b86122f3518d3e661b6ead20ac51bc9b64053'],
];
const fixture=async file=>JSON.parse(await readFile(new URL('fixtures/'+file+'.json',import.meta.url)));
export function bind(pack,map) {
  const readerVersion=readerVersionForPack(pack);
  if(readerVersion===reviewedHandoffReaderVersion) {
    const {actionId,sourceAction}=pack.world.localHandoff.reviewBasis?.completion??{};
    const action=map?.actions?.[actionId],path=map?.localHandoff?.reviewBasis?.completion;
    if(![actionId,sourceAction,path].every(v=>typeof v==='string'&&v.trim())||
       action?.id!==sourceAction||action.path!==path)
      throw new TypeError('Review completion does not match the source action and path.');
  }
  const packSha256=digest(pack);
  return {contract:'system-exploration',caseId:pack.id,configId:pack.configId,packVersion:pack.version,
    packSha256,readerVersion,bundleSha256:digest({packSha256,sourceMap:map}),
    path:'cases/'+pack.id+'.json'};
}

async function compilePinned(source) {
  const rows=[],data=new Map();
  for(const [file,expected,compiled] of pins) {
    const base=await fixture(file),map=await fixture(file+'.map');
    const parent=bind(base,map);
    assert.equal(parent.bundleSha256,expected);
    const {pack,sourceMap}=compileTopicInteractions({pack:base,map,binding:parent},await readFile(join(source,map.source.file)));
    const binding=bind(pack,sourceMap);
    assert.equal(binding.packSha256,compiled);
    assert.deepEqual(pack.story,base.story);
    data.set('/'+binding.path,Buffer.from(json(pack)));
    rows.push({id:pack.id,localPreview:true,roundOnly:true,binding,
      round:{scriptId:map.row,category:'standard',weight:1}});
  }
  return {rows,data};
}

// A candidate directory and an already bound round share one admission gate.
export async function build(source) {
  assert(source,'Pass the original candidate-data directory or a bound round');
  const {rows,data}=typeof source==='string'?await compilePinned(source):source;
  return register(rows,data);
}

export function register(rows,data) {
  return assemble(rows,data);
}

// Check admission without replacing the caller's in-memory catalog.
export function registerForAdmission(rows,data) {
  return register(rows,new Map(data));
}

export async function registerIsolatedPreview(rows,data) {
  if(!rows.every(row=>row.localPreview===true&&row.roundOnly===true))
    throw new TypeError('隔离预览仅限全部标为本机整轮的登记。');
  return assemble(rows,new Map(data),'isolated-preview');
}

async function assemble(rows,data,mode) {
  const packs=new Map();
  const config=await fieldRoundConfig(rows,defaults);
  const load=createFixedPackLoader({manifest:rows.map(r=>r.binding),sha256,readPack:path=>data.get('/'+path)});
  const active=rows.filter(r=>Object.hasOwn(config.cases,r.id));
  for(const {id,binding} of active) packs.set(id,(await load(binding)).pack);
  const engine=createRoomEngine(config,packs,new Map(active.map(r=>[r.id,r.binding])),{
    requireCapacityProof:mode!=='isolated-preview',
  });
  const configFile=JSON.stringify(config),catalogFile=JSON.stringify([...catalog,...rows]);
  data.set('/run-config.json',configFile);
  data.set('/cases/catalog.json',catalogFile);
  return {config,data,rows:active,packs,engine};
}
