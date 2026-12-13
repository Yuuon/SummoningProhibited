import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
import {join} from 'node:path';
import {json,digest,sha256} from '../story-migration/producer.mjs';
import {compileTopicInteractions} from '../story-migration/topic-interactions.mjs';
import {createFixedCaseConsumer,readerVersionForPack} from './consumer-core.mjs';

// Selection only. Both slots go through exactly the same compiler and reader.
const registrations=[
  ['royal-mandate.r10','a8a081b9be49583aec07b58705452f4b1670d9b8e5eafbabc1cf6e4a7306ec87'],
  ['royal-mandate.r12','7cbdfd8a5a18947f0bb833252396712606a45d756bb16ec27ca4fc75feefdb46'],
];

export async function buildInteractions({cases,rows,source,page,output,distribution,runtimeSha256,round,inventory}) {
  const dir=join(page,'interactions'), single=join(output,'dist/cases');
  await mkdir(join(dir,'cases'),{recursive:true});
  await mkdir(join(dir,'source-maps'));
  await mkdir(single);
  await copyFile(join(page,'index.html'),join(dir,'index.html'));
  await copyFile(join(distribution,'index.html'),join(output,'dist/index.html'));
  // New single-case registrations require an explicit review before entering this trial.
  if(round) assert.equal(registrations.length,2,'整轮试点仅限已核对的两个登记项');
  const policy=inventory?{exchangePoints:(await import('../../dist/v04-campaign-data.mjs')).campaignDefinition.exchangePoints}:{};
  const manifest=[], catalog=[];
  for(const [rowId,expected] of registrations) {
    const parent=rows.find(r=>r.rowId===rowId);
    assert.equal(parent.binding.bundleSha256,expected);
    const {pack,sourceMap}=compileTopicInteractions({...cases.get(rowId),binding:parent.binding},
      await readFile(join(source,parent.source.file)));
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
      ...(round?{round:{scriptId:rowId,category:'standard',weight:1,...policy}}:{})});
  }
  const data={version:1,runtimeSha256,rows:manifest,catalogSha256:digest(catalog)};
  await writeFile(join(dir,'manifest.json'),json(data));
  await writeFile(join(single,'catalog.json'),json(catalog));
  return digest(data);
}
