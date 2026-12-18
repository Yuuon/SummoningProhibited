import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readManuscript} from './manuscript.mjs';
import {sha256} from './producer.mjs';
import {createFixedPackLoader} from '../../dist/fixed-pack.mjs';
import {validateCatalogPack} from '../../dist/v04-shared-runtime-sessions.mjs';
import {createRoomEngine} from '../../dist/run-engine.mjs';
import {compileSource} from './compile-source.mjs';
import manifest from '../../dist/room-manifest.json' with {type:'json'};
import {publishedRoomConfig,resolvePublishedProviders} from '../../dist/run-session.mjs';

// Write an isolated static root. Never replace a distribution or a catalog row.
export async function buildRoom(draft,destination) {
  const {row,bytes,sourceMap}=compileSource(draft);
  const cases=[...manifest.cases];
  if(row.replace) {
    const index=cases.findIndex(c=>c.ref===row.replace && c.builtin && c.scriptId===sourceMap.row);
    if(index<0) throw new TypeError('没有对应的内置登记。');
    const {scriptId,category,weight}=cases[index];
    cases[index]={ref:row.id,scriptId,category,weight,binding:row.binding};
  } else cases.push({ref:row.id,...row.round,binding:row.binding});
  const source={...manifest,cases};
  const config=publishedRoomConfig(source);
  // Preflight the exact bytes and binding through the room consumer before mkdir.
  const {packs,bindings}=resolvePublishedProviders(source,config);
  const load=createFixedPackLoader({manifest:[...bindings.values()],sha256,room:true,
    readPack:path=>path===row.binding.path?bytes:undefined});
  const {pack}=await load(row.binding);
  validateCatalogPack(pack);
  packs.set(row.id,pack);
  createRoomEngine(config,packs,null,{publishedBindings:bindings,manifestHash:sha256(JSON.stringify(source))});
  const root=resolve(destination);
  await mkdir(root);
  await cp(fileURLToPath(new URL('../../dist/',import.meta.url)),root,{
    recursive:true,filter:path=>!basename(path).startsWith('._'),
  });
  await writeFile(join(root,row.binding.path),bytes,{flag:'wx'});
  for(const [name,data] of [['room-manifest',source],['run-config',config]])
    await writeFile(join(root,name+'.json'),JSON.stringify(data,null,2)+'\n');
  return {binding:row.binding,source:sourceMap.source};
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const [input,destination]=process.argv.slice(2);
  let manuscript;
  try {
    if(!input||!destination) throw new Error('用法：node tools/field/build-room.mjs 稿件.json 新目录');
    manuscript=readManuscript(input,await readFile(input,'utf8'));
    const {binding,source}=await buildRoom(manuscript.draft,destination);
    console.log('隔离房间已生成',join(destination,binding.path));
    console.log('稿版',source.version,'源稿摘要',source.sha256,'案包摘要',binding.packSha256);
  } catch(error) {
    console.error(manuscript?manuscript.describe(error):error.message);
    process.exitCode=1;
  }
}
