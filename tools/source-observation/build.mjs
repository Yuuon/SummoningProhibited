import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFixedBinding} from '../fixed-case/consumer-core.mjs';
import {writeIsolatedShell} from '../isolated-legacy/build.mjs';
import {json,sha256} from '../story-migration/producer.mjs';
import {compileSourceObservation,observationRows,outlineSha256,readPinnedObservationSource} from './produce.mjs';

export async function buildSourceObservation(out) {
  const source = readPinnedObservationSource();
  const compiled = observationRows.map(rowId=>compileSourceObservation({rowId},source));
  const mount = 'source-observation';
  const readerSha256 = sha256(await readFile(new URL('../fixed-case/source-observation-reader.mjs',import.meta.url)));
  const manifest = compiled.map(row=>row.binding);
  const manifestBytes = json(manifest), manifestSha256 = sha256(manifestBytes);
  const catalogVersion = 'source-observation-1';
  const rows = compiled.map(({sourceMap:{rowId,cells},displayTitle,binding})=>
    ({rowId,cells,displayTitle,binding:readFixedBinding(binding)}));
  const indexRows = compiled.map(({binding,sourceMap:{rowId,cells,source:original},sourceMapSha256})=>
    ({rowId,cells,source:original,path:binding.path,caseId:binding.caseId,packSha256:binding.packSha256,
      readerSha256,sourceMapPath:'source-maps/'+binding.caseId+'.json',sourceMapSha256}));
  const catalogBytes = json({version:catalogVersion,rows});
  const indexBytes = json({manifestSha256,readerSha256,outlineSha256,rows:indexRows});
  const pins = {catalogVersion,manifestSha256,catalogSha256:sha256(catalogBytes),sourceIndexSha256:sha256(indexBytes),
    rowCount:rows.length,outlineSha256,readerSha256,contract:mount,basePath:'/'+mount+'/'};

  await mkdir(out);
  for (const dir of ['cases','source-maps']) await mkdir(join(out,mount,dir),{recursive:true});
  const write = (path,bytes)=>writeFile(join(out,mount,path),bytes,{flag:'wx'});
  for (const [i,row] of compiled.entries()) {
    await write(row.binding.path,row.packBytes);
    await write(indexRows[i].sourceMapPath,row.mapBytes);
  }
  await write('catalog.json',catalogBytes);
  await write('manifest.json',manifestBytes);
  await write('source-index.json',indexBytes);
  const pinModule = Object.entries(pins).map(([name,value])=>'export const '+name+' = '+JSON.stringify(value)+';').join('\n')+'\n';
  await writeIsolatedShell(out,{mount,title:'原表现场观察',pins:pinModule});
  return {pins,rows:indexRows.map(({rowId,cells,sourceMapSha256},i)=>({rowId,cells,sourceMapSha256,binding:manifest[i]}))};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [out,...extra] = process.argv.slice(2);
  if (!out || extra.length) throw new Error('Usage: build.mjs NEW_DIR');
  process.stdout.write(json(await buildSourceObservation(out)));
}
