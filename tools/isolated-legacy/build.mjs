import assert from 'node:assert/strict';
import {copyFile,mkdir,readdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {readFixedBinding} from '../fixed-case/consumer-core.mjs';
import {buildLegacyManifest} from '../legacy-batch/sources.mjs';
import {json,sha256} from '../story-migration/producer.mjs';
import {catalogSha256,catalogVersion,manifestSha256,outlineSha256,rowCount,sourceIndexSha256} from './pins.mjs';

const repo = fileURLToPath(new URL('../../',import.meta.url));
const modules = [
  'case-data.mjs','field-actions.mjs','field-progression.mjs','game.mjs',
  'hud-gl.mjs','item-presentation.json','reform.mjs','scene-assets.mjs','scene-gl.mjs','seeded-dice.mjs',
  'system-exploration.mjs','ui-logic.mjs','v03-adapter.mjs','v03-campaign.mjs','v03-dice-encounter.mjs',
  'v03-engine.mjs','v03-expedition.json','v03-inventory.mjs','v03-layout.mjs','v03-overlay.mjs','v03-packing.mjs',
  'v03-slot-import-metadata.mjs','v03-stage2.json','v03-stage3.json','v03-stage4.json','v03-storage.mjs','v03-ui.mjs',
  'v04-confrontation.mjs','v04-investigation-ui.mjs','v04-investigation.mjs','v04-route.mjs','v04-ui.mjs',
  'v1-field-data.mjs','v1-save-json.mjs','v1-scene-points.mjs','v1-settlement.mjs','webgl.mjs',
];
const pageFiles = ['browser.mjs','slots.mjs','field.mjs','directory.mjs'];

export async function writeIsolatedShell(out,{mount='legacy',title,pins}={}) {
  const copy = async (from,to=from) => {
    const target = join(out,to);
    await mkdir(dirname(target),{recursive:true});
    await copyFile(join(repo,from),target);
  };
  for (const path of pageFiles) await copy('tools/isolated-legacy/'+path);
  for (const path of ['consumer-core.mjs','source-observation-reader.mjs']) await copy('tools/fixed-case/'+path);
  const pinsPath = 'tools/isolated-legacy/pins.mjs';
  if (pins) await writeFile(join(out,pinsPath),pins,{flag:'wx'});
  else await copy(pinsPath);
  for (const path of modules) await copy('dist/'+path);
  for (const file of await readdir(join(repo,'dist/assets'),{withFileTypes:true})) {
    if (file.isFile() && /^[a-z0-9-]+\.(svg|png|webp)$/.test(file.name)) await copy('dist/assets/'+file.name);
  }
  const html = 'tools/isolated-legacy/index.html';
  if (title) {
    const template = await readFile(join(repo,html),'utf8');
    await writeFile(join(out,mount,'index.html'),template.replaceAll('旧 v0.3 固定对照',title),{flag:'wx'});
  } else await copy(html,join(mount,'index.html'));
}

export async function buildIsolatedLegacy({ledger,outlineBytes,candidateRoot,out}) {
  assert.equal(sha256(outlineBytes),outlineSha256,'original outline SHA-256');
  const {manifest,sourceIndex} = await buildLegacyManifest(ledger,outlineBytes,candidateRoot);
  const manifestBytes = json(manifest), indexBytes = json(sourceIndex);
  assert.equal(sha256(manifestBytes),manifestSha256,'fixed manifest SHA-256');
  assert.equal(sha256(indexBytes),sourceIndexSha256,'fixed source index SHA-256');
  assert.equal(manifest.length,rowCount);

  const rows = [], packs = new Map();
  for (const [i,entry] of manifest.entries()) {
    const source = sourceIndex.rows[i];
    assert.deepEqual([entry.path,entry.caseId,entry.packSha256],[source.path,source.caseId,source.packSha256]);
    const bytes = await readFile(join(candidateRoot,entry.path));
    assert.equal(sha256(bytes),entry.packSha256,`${source.rowId}: candidate bytes changed`);
    const pack = JSON.parse(bytes);
    const displayTitle = pack.publicTitle ?? pack.title;
    assert(typeof displayTitle === 'string' && displayTitle.trim(),source.rowId+': display title');
    rows.push({rowId:source.rowId,cells:source.cells,displayTitle,binding:readFixedBinding(entry)});
    packs.set(entry.path,bytes);
  }
  const catalogBytes = json({version:catalogVersion,rows});
  assert.equal(sha256(catalogBytes),catalogSha256,'fixed catalog SHA-256');
  await mkdir(out);
  const write = (path,bytes) => writeFile(join(out,'legacy',path),bytes,{flag:'wx'});
  await mkdir(join(out,'legacy','candidate-data'),{recursive:true});
  for (const [path,bytes] of packs) await write(path,bytes);
  for (const [path,bytes] of [
    ['catalog.json',catalogBytes],['manifest.json',manifestBytes],['source-index.json',indexBytes],
  ]) await write(path,bytes);

  await writeIsolatedShell(out);
  return {selectableRows:rows.length,manifestSha256,sourceIndexSha256,outlineSha256,catalogSha256};
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [ledgerPath,outlinePath,candidateRoot,out,...extra] = process.argv.slice(2);
  if (!out || extra.length) {
    process.stderr.write('Usage: build.mjs LEDGER OUTLINE STORY_DRAFTS NEW_DIR\n');
    process.exitCode = 1;
  } else {
    const payload = async () => buildIsolatedLegacy({
      ledger:JSON.parse(await readFile(ledgerPath)),outlineBytes:await readFile(outlinePath),candidateRoot,out,
    });
    payload().then(result => process.stdout.write(json(result))).catch(error => {
      process.stderr.write(error.stack+'\n');
      process.exitCode = 1;
    });
  }
}
