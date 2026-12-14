import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {json,digest,sha256} from '../story-migration/producer.mjs';
import {compileTopicInteractions} from '../story-migration/topic-interactions.mjs';
import {rowToCase} from './rows.mjs';
import {createFixedCaseConsumer,readerVersionForPack} from './consumer-core.mjs';

// Each registration pins the original bundle. Optional {from,to} pairs of
// source action IDs narrow existing prerequisites in the interaction build.
const registrations=[
  ['royal-mandate.r10','a8a081b9be49583aec07b58705452f4b1670d9b8e5eafbabc1cf6e4a7306ec87'],
  ['royal-mandate.r12','7cbdfd8a5a18947f0bb833252396712606a45d756bb16ec27ca4fc75feefdb46'],
];

// These are existing pinned rows, not new single-case or published entries.
// Category and the single-use supply are isolated test data only.
const reserve=[
  ['outsider.r11','abnormal','05e023b25b6bda28678840186da7894a2ff4218d7507604864d73083da2043f9'],
  ['desire.r11','abnormal','af85789141e1b1ed4523e4df9e8817f5b4609f2493f106127789f96dd32e9d3d'],
];
const extendedReserve=[...reserve,
  ['war.r10','standard','48c04846b33d7e2114b842993d4792960968227465f21625e024fea07cd21303'],
  ['despair.r05','abnormal','d01f7d94907c042ff74361128367be442391d053d949189b55d73bba2f1e3509'],
];
const routing={tool:{id:'trial-pass',label:'换关券（试用）',uses:1,visual:'pass'},
  challenge:false,avoidConsecutiveChaos:true,chaosChances:[0,0],replacements:[]};

// build.mjs pins the ledger, outline and source bytes. Both interaction
// variants and round-only packs must resolve through their original row.
export function ledgerCategory(ledger,{rowId,cells,source,binding}) {
  const match=/^([a-z][a-z0-9-]*)\.r(\d{2})$/.exec(rowId);
  const templates=ledger.templates.filter(t=>t.id===match?.[1]);
  const record=ledger.rows[rowId],candidate=record?.candidate;
  assert(match&&templates.length===1&&rowToCase.has(rowId)&&rowToCase.get(rowId)===binding?.caseId,
    rowId+' 原表行或绑定不明');
  const [{domain,columns}]=templates;
  assert(['standard','abnormal'].includes(domain),rowId+' 缺少有效的普通关卡类别');
  assert(/^[A-Z]+:[A-Z]+$/.test(columns)&&cells===columns.split(':').map(col=>col+Number(match[2])).join(':'),
    rowId+' 原表单元格不符');
  assert(record?.status==='isolated-candidate'&&candidate&&/^[a-f0-9]{64}$/.test(candidate.sha256)&&
    ['file','sha256','id','version'].every(k=>typeof candidate[k]==='string'&&candidate[k].trim()&&candidate[k]===source?.[k]),
    rowId+' 案包来源与固定候选不符');
  return domain;
}

export async function buildInteractions({cases,rows,source,page,output,distribution,runtimeSha256,round,inventory,swap,five,ledger,ledgerCategories}) {
  const dir=join(page,'interactions'), single=join(output,'dist/cases');
  await mkdir(join(dir,'cases'),{recursive:true});
  await mkdir(join(dir,'source-maps'));
  await mkdir(single);
  await copyFile(join(page,'index.html'),join(dir,'index.html'));
  await copyFile(join(distribution,'index.html'),join(output,'dist/index.html'));
  // New single-case registrations require an explicit review before entering this trial.
  if(round) assert.equal(registrations.length,2,'整轮试点仅限已核对的两个登记项');
  const policy=inventory?{exchangePoints:(await import('../../dist/v04-campaign-data.mjs')).campaignDefinition.exchangePoints}:{};
  if(five) {
    // Reuse the existing five-slot timing policy, never its case references.
    const {previewConfig}=await import('../../dist/run-pool-preview.mjs');
    const {chaosChances,avoidConsecutiveChaos}=previewConfig.itinerary;
    assert.equal(chaosChances.length,5);
    policy.routing={...routing,chaosChances,avoidConsecutiveChaos};
  } else if(swap) policy.routing=routing;
  const roundFor=(parent,trialCategory)=>({scriptId:parent.rowId,weight:1,...policy,
    ...(ledgerCategories?{category:ledgerCategory(ledger,parent),categorySource:'ledger'}:{category:trialCategory})});
  const manifest=[], catalog=[];
  for(const [rowId,expected,sourceRequirements] of registrations) {
    const parent=rows.find(r=>r.rowId===rowId);
    assert.equal(parent.binding.bundleSha256,expected);
    const {pack,sourceMap}=compileTopicInteractions({...cases.get(rowId),binding:parent.binding},
      await readFile(join(source,parent.source.file)),sourceRequirements);
    const bytes=Buffer.from(json(pack)), packSha256=sha256(bytes);
    const binding={...parent.binding,caseId:pack.id,configId:pack.configId,packVersion:pack.version,
      path:'interactions/cases/'+pack.id+'.json',packSha256,bundleSha256:digest({packSha256,sourceMap})};
    assert.equal(readerVersionForPack(pack),binding.readerVersion);
    const consumer=createFixedCaseConsumer({manifest:[binding],sha256,readPack:()=>bytes});
    await consumer.createRun(binding,parent.seed??7);
    const path='interactions/source-maps/'+pack.id+'.json';
    await writeFile(join(page,binding.path),bytes);
    await writeFile(join(page,path),json(sourceMap));
    manifest.push({...parent,binding,sourceMap:path,sourceMapSha256:digest(sourceMap),producer:'topic-interactions',
      parentProducer:parent.producer,parent:parent.binding});
    catalog.push({id:pack.id,label:parent.displayTitle,localPreview:true,binding,
      ...(round?{round:roundFor(parent,'standard')}:{})});
  }
  if(swap) for(const [scriptId,category,expected] of five?extendedReserve:reserve) {
    const parent=rows.find(r=>r.rowId===scriptId),{displayTitle:label,binding}=parent;
    assert.equal(binding.bundleSha256,expected);
    catalog.push({id:binding.caseId,label,binding,localPreview:true,roundOnly:true,
      round:roundFor(parent,category)});
  }
  if(five) {
    const ids=new Set(catalog.map(r=>r.round.scriptId));
    assert(ids.size===catalog.length&&ids.size>policy.routing.chaosChances.length,'需为主动换关保留独立剧本');
  }
  const data={version:1,runtimeSha256,rows:manifest,catalogSha256:digest(catalog)};
  await writeFile(join(dir,'manifest.json'),json(data));
  await writeFile(join(single,'catalog.json'),json(catalog));
  return digest(data);
}
