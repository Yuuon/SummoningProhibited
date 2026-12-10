import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {compileExploration,digest,json,sha256} from './producer.mjs';
import {auditLedger} from './ledger.mjs';

const readJson = async path => JSON.parse(await readFile(path,'utf8'));

async function main([command,...args]) {
  if (command === 'compile' && args.length === 4) {
    const [sourcePath,requestPath,approvalPath,out] = args;
    const [sourceBytes,request,approvals] = await Promise.all([
      readFile(sourcePath),readJson(requestPath),readJson(approvalPath),
    ]);
    const result = compileExploration({sourceBytes,request,approvals});
    const files = {'source-map.json':result.provenance,'diagnostics.json':result.diagnostics};
    if (result.pack) Object.assign(files,{
      'world.json':result.rules,'story.json':result.story,'layout.json':result.layout,
      ['cases/'+result.pack.id+'.json']:result.pack,
    });
    await mkdir(out);
    if (result.pack) await mkdir(join(out,'cases'));
    const hashes = {};
    for (const [name,content] of Object.entries(files)) {
      const bytes = json(content);
      await writeFile(join(out,name),bytes,{flag:'wx'});
      hashes[name] = sha256(bytes);
    }
    const summary = {status:result.pack?'compiled':'blocked',files:hashes,bundleSha256:digest(hashes)};
    await writeFile(join(out,'manifest.json'),json(summary),{flag:'wx'});
    process.stdout.write(json(summary));
    if (!result.pack) process.exitCode = 1;
    return;
  }
  if (command === 'audit-ledger' && (args.length === 2 || args.length === 3)) {
    const [ledgerPath,outlinePath,candidateRoot] = args;
    const [ledger,outlineBytes] = await Promise.all([readJson(ledgerPath),readFile(outlinePath)]);
    const result = await auditLedger({ledger,outlineBytes,candidateRoot});
    process.stdout.write(json(result));
    if (result.diagnostics.length) process.exitCode = 1;
    return;
  }
  throw new Error('Usage: cli.mjs compile SOURCE REQUEST APPROVALS NEW_OUTPUT_DIR\n'+
    '       cli.mjs audit-ledger LEDGER OUTLINE [STORY_DRAFTS_DIR]');
}

main(process.argv.slice(2)).catch(error => {
  process.stderr.write(error.message+'\n');
  process.exitCode = 1;
});
