import {cp,mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {compileSource} from './compile-source.mjs';
import {sourceLocation} from './source-location.mjs';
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
  resolvePublishedProviders(source,config);
  const root=resolve(destination);
  await mkdir(root);
  await cp(fileURLToPath(new URL('../../dist/',import.meta.url)),root,{
    recursive:true,filter:path=>!basename(path).startsWith('._'),
  });
  await writeFile(join(root,row.binding.path),bytes,{flag:'wx'});
  for(const [name,data] of [['room-manifest',source],['run-config',config]])
    await writeFile(join(root,name+'.json'),JSON.stringify(data,null,2)+'\n');
}

if(process.argv[1]===fileURLToPath(import.meta.url)) {
  const [input,destination]=process.argv.slice(2);
  if(!input||!destination) throw new Error('用法：node tools/field/build-room.mjs 稿件.json 新目录');
  const text=await readFile(input,'utf8');
  try {
    await buildRoom(JSON.parse(text),destination);
  } catch(error) {
    if(!error.sourcePath) throw error;
    console.error(sourceLocation(input,text,error.sourcePath)+' · '+error.message);
    process.exitCode=1;
  }
}
