// Probe the producer and the runtime separately. Never edit a registered pack.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compileCandidateComparison} from '../story-migration/candidate-world-comparison.mjs';
import {compileTopicInteractions} from '../story-migration/topic-interactions.mjs';
import {reuseThree} from '../story-migration/reuse-three-comparison.mjs';
import {siteReturnMappings} from '../story-migration/site-return-comparison.mjs';
import {digest} from '../story-migration/producer.mjs';
import {readerVersionForPack} from './consumer-core.mjs';
import {createSystemExploration} from '../../dist/system-exploration.mjs';

const [root]=process.argv.slice(2);
assert(root,'Usage: node tools/unified/verify-topic-count.mjs CANDIDATE_DATA');
const {rows}=JSON.parse(await readFile(new URL('../../docs/story-migration/ledger.json',import.meta.url)));
const read=id=>readFile(join(root,rows[id].candidate.file));
function inspect({pack,sourceMap}) {
  const packSha256=digest(pack);
  const binding={caseId:pack.id,configId:pack.configId,contract:'system-exploration',packVersion:pack.version,
    readerVersion:readerVersionForPack(pack),packSha256,bundleSha256:digest({packSha256,sourceMap})};
  const engine=createSystemExploration(pack,{fixedBinding:binding});
  const s=engine.createV03Run(7);
  assert.deepEqual(engine.loadV03Save(JSON.stringify(s)),s);
  return binding;
}

const ordinary='lost.r08',source=await read(ordinary);
for(const count of [1,2,3]) {
  const mapping=structuredClone(reuseThree[ordinary]);
  // Vary only the number of ordinary topics, keeping both identity facts.
  for(const id of ['do-id-a','do-id-b'].slice(0,3-count))
    mapping.actions.find(a=>a[1]===id)[0]='observe';
  const result=compileCandidateComparison(source,ordinary,rows[ordinary],mapping);
  assert.equal(result.pack.world.fieldwork.topics.length,count);
  const binding=inspect(result);
  // No topic in this sample depends on another ordinary topic.
  assert.throws(()=>compileTopicInteractions({pack:result.pack,map:result.sourceMap,binding},source),
    /No eligible topic dependency/);
  console.log('Ordinary',count,'accepted and restored; no eligible edges');
}

const site='desire.r10',bytes=await read(site);
const compile=mapping=>compileCandidateComparison(bytes,site,rows[site],mapping);
const trial=compile(siteReturnMappings[site]);
const {pack,sourceMap}=trial,{world}=pack,{fieldwork}=world;
assert.equal(fieldwork.topics.length,2);
inspect(trial);
for(const count of [1,3]) {
  const mapping=structuredClone(siteReturnMappings[site]);
  if(count===1) mapping.actions.find(a=>a[1]==='do-id-a')[0]='observe';
  else mapping.actions.find(a=>a[1]==='do-track')[0]='read';
  assert.throws(()=>compile(mapping),/环境试转须保留/);
  // Supply the strict reader alone with an in-memory cardinality control.
  const [first]=fieldwork.topics;
  const topics=count===1?[first]:[...fieldwork.topics,{...first,id:'additional'}];
  const input={...pack,world:{...world,fieldwork:{...fieldwork,topics}}};
  assert.throws(()=>inspect({pack:input,sourceMap}),error=>error instanceof TypeError&&
    error.stack.includes('createSiteTrial'));
}
console.log('Site trial only: 1 and 3 rejected by producer and protocol, 2 restored');
