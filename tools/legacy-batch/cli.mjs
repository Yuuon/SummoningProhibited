import {createWriteStream} from 'node:fs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {json,sha256} from '../story-migration/producer.mjs';
import {buildLegacyManifest,openBatch} from './sources.mjs';
import {replayBatch,witnessHeader} from './replay.mjs';

const readJson = async path => JSON.parse(await readFile(path,'utf8'));

async function build(ledgerPath,outlinePath,root,out) {
  const [ledger,outline] = await Promise.all([readJson(ledgerPath),readFile(outlinePath)]);
  const {manifest,sourceIndex} = await buildLegacyManifest(ledger,outline,root);
  await mkdir(out);
  const files = {};
  for (const [name,content] of [['manifest.json',manifest],['source-index.json',sourceIndex]]) {
    const bytes = json(content);
    await writeFile(join(out,name),bytes,{flag:'wx'});
    files[name] = sha256(bytes);
  }
  process.stdout.write(json({rows:manifest.length,files,denominators:sourceIndex.denominators}));
}

async function main([mode,...args]) {
  if (mode === 'build' && args.length === 4) return build(...args);
  if (mode === 'discover' && args.length === 4) {
    const [root,directory,stage,out] = args;
    const [manifest,sourceIndex] = await Promise.all([
      readJson(join(directory,'manifest.json')),readJson(join(directory,'source-index.json')),
    ]);
    const batch = await openBatch(manifest,sourceIndex,root);
    // The independent replay process does not load or invoke this module.
    const {discoverBatch} = await import('./discover.mjs');
    const line = value => JSON.stringify(value)+'\n';
    async function* witnesses() {
      yield line(witnessHeader(batch,stage));
      for await (const {rowId,issues,witnesses} of discoverBatch(batch,root,stage)) {
        yield line({type:'case',rowId,issues});
        for (const witness of witnesses) yield line({type:'witness',...witness});
      }
    }
    return pipeline(Readable.from(witnesses()),createWriteStream(out,{flags:'wx'}));
  }
  if (mode === 'replay' && args.length === 4) {
    const [root,manifestPath,witnessPath,out] = args;
    const [manifest,raw] = await Promise.all([readJson(manifestPath),readFile(witnessPath,'utf8')]);
    const lines = raw.trimEnd().split('\n').map((line,i) => {
      try { return JSON.parse(line); }
      catch (error) { throw new Error(`Witness line ${i+1}: ${error.message}`,{cause:error}); }
    });
    const batch = await openBatch(manifest,lines[0].sources,root);
    const coverage = await replayBatch(batch,lines);
    await writeFile(out,json(coverage),{flag:'wx'});
    const integrityFailures = coverage.rows.flatMap(row => row.integrityFailures.map(failure => ({rowId:row.rowId,...failure})));
    process.stdout.write(json({stage:coverage.stage,invokedRows:coverage.invokedRows,totals:coverage.totals,integrityFailures}));
    if (integrityFailures.length) process.exitCode = 1;
    return;
  }
  throw new Error('Usage: cli.mjs build LEDGER OUTLINE STORY_DRAFTS NEW_DIR\n'+
    '       cli.mjs discover STORY_DRAFTS DIR calibration|representatives|all NEW_WITNESSES\n'+
    '       cli.mjs replay STORY_DRAFTS MANIFEST WITNESSES NEW_COVERAGE');
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(error.stack+'\n');
  process.exitCode = 1;
});
