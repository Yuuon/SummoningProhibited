import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {bind,build} from './build.mjs';
import {json,sha256} from './producer.mjs';
import {compileTopicInteractions} from './topic-interactions.mjs';
import {pass} from './swap-sample.mjs';
import {previewConfig} from '../../dist/run-pool-preview.mjs';

// Original bundle (pack + source map), then the field bundle where applicable.
// The last three need the static materialChecks protocol, including compare receipts.
const pins=[
  ['royal-mandate.r10','royal-r10','royalR10Mappings',
    'a8a081b9be49583aec07b58705452f4b1670d9b8e5eafbabc1cf6e4a7306ec87','ecd06b8db650af7954d262545d0f130f0165cade4876897d15bbcc5757711da4'],
  ['royal-mandate.r12','four-regular','fourRegularComparisons',
    '7cbdfd8a5a18947f0bb833252396712606a45d756bb16ec27ca4fc75feefdb46','c9d1840dab34a5aab9b101cfa8a8f56c38af8ca2c3fb82a6e0d2c0c9a9e1001a'],
  ['lost.r10','reuse-three','reuseThree','a853212e328634a612cff6209ee14e5a3da658a888acdc6b1e674b16385f2fa1'],
  ['outsider.r09','material-check','materialCheckMappings','ddfb17be4bae3d3ab5df551d9b5b2f81e833ccf0412be6293154cb8020fd4ce6'],
  ['trend.r06','material-check','materialCheckMappings','61295cdb995c662a0fe01244d9dd9d50edc6bfe0245856647e15a0ea49a71eee'],
  ['fall.r10','return-material-checks','returnMaterialChecks','31cb24f3bac8b25de8b551a4dbf19e616b77446b1d7d11a42de861c12e0f2f25'],
];

// Resolve the witness through the producer's action and edge pointers only.
function routeFor(map,route) {
  const pointers=Object.entries({...map.actions,...map.edges});
  assert(route?.length,map.row);
  return route.map(id=>{
    const matches=pointers.filter(([,pointer])=>pointer.id===id);
    assert.equal(matches.length,1,map.row+' '+id);
    return matches[0][0];
  });
}

export async function sample(source,reference) {
  assert(source&&reference,'Pass CANDIDATE_DATA and REFERENCE_TREE');
  assert.equal(execFileSync('git',['-C',reference,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    '349f64174051bdd04a3b2cc57083fa6608c671bf');
  const raw=await readFile(join(reference,'docs/story-migration/ledger.json'));
  assert.equal(sha256(raw),'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469');
  const ledger=JSON.parse(raw);
  const load=file=>import(pathToFileURL(resolve(reference,'tools',file+'.mjs')));
  const {ledgerCategory}=await load('unified/build-interactions');
  const {primaryRoutes}=await load('unified/routes');
  const {compileCandidateComparison}=await load('story-migration/candidate-world-comparison');
  const {chaosChances,avoidConsecutiveChaos}=previewConfig.itinerary;
  assert.equal(chaosChances.length,5);
  const routing={tool:{...pass},challenge:false,avoidConsecutiveChaos,chaosChances:[...chaosChances],replacements:[]};
  const rows=[],data=new Map(),routes=new Map();
  for(const [scriptId,producer,key,expected,field] of pins) {
    const mapping=(await load('story-migration/'+producer+'-comparison'))[key][scriptId];
    const record=ledger.rows[scriptId],bytes=await readFile(join(source,record.candidate.file));
    const {pack:base,sourceMap:map}=compileCandidateComparison(bytes,scriptId,record,mapping);
    const parent=bind(base,map);
    assert.equal(parent.bundleSha256,expected,scriptId);
    assert.equal(map.row,scriptId);
    assert.equal(map.kind,'isolated-comparison');
    assert.equal(map.target.caseId,parent.caseId);
    const category=ledgerCategory(ledger,{rowId:map.row,cells:map.cells,source:map.source,binding:parent});
    const {pack,sourceMap}=field?compileTopicInteractions({pack:base,map,binding:parent},bytes):{pack:base,sourceMap:map};
    const binding=bind(pack,sourceMap);
    assert.equal(binding.bundleSha256,field??expected,scriptId);
    assert.deepEqual(pack.story,base.story);
    rows.push({id:pack.id,binding,localPreview:true,roundOnly:true,
      round:{scriptId,category,weight:1,inventoryMode:'shared-field',routing}});
    data.set('/'+binding.path,Buffer.from(json(pack)));
    routes.set(pack.id,routeFor(sourceMap,primaryRoutes[scriptId]));
  }
  assert.equal(new Set(rows.map(r=>r.round.scriptId)).size,6);
  assert.equal(routes.size,6);
  return {...await build({rows,data}),routes};
}
