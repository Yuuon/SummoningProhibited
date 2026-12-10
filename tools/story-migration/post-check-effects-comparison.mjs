import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeCandidateComparisons} from './candidate-world-comparison.mjs';
import {materialCheckWitnesses} from './six-material-checks-comparison.mjs';
import {sha256} from './producer.mjs';

function complete(row,effect,verbs,sourceReference) {
  const {scope,omissions,actions,...source}=materialCheckWitnesses[row];
  return {...source,...effect,sourceReference,actions:actions.map(([verb,id])=>[verbs[id]??verb,id])};
}

export const postCheckEffects={
  'cult.r05':complete('cult.r05',{
    carriedReturn:{id:'personal-carry',instanceId:'original-world-watch',compared:'expose',refusal:'refusal0'},
  },{'do-watch':'authorizeCarry'},{
    outlineLine:186,outlineRowSha256:'cce4fc52a5beefa7522e98baa1438e5014f1c7395132af29b75e98ebba0f4b71',
    draft:'cult-r4-5-6-draft.md',draftSha256:'934097bd4b2df36d390dca6cc7f05228eb16bdd8320f7987beba92801237f1be',
    draftLines:[9,11],
  }),
};

async function writeEffects(root,out) {
  const outline=await readFile(new URL('../../docs/节点大纲.md',import.meta.url),'utf8');
  const lines=outline.split(/\r?\n/);
  for(const [row,{sourceReference:ref}] of Object.entries(postCheckEffects)) {
    const draft=await readFile(join(root,'..',ref.draft));
    if(sha256(draft)!==ref.draftSha256||sha256(lines[ref.outlineLine-1])!==ref.outlineRowSha256) {
      throw new Error(row+'：原表行或候选说明摘要不符');
    }
  }
  return writeCandidateComparisons(root,out,postCheckEffects);
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out]=process.argv;
  if(!root||!out) throw new Error('Usage: post-check-effects-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR');
  writeEffects(root,out).catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
