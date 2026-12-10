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
  'trend.r11':complete('trend.r11',{
    localPublication:{id:'publication-stop',pathId:'verified-publication-route',materialId:'intrusive-material',compared:'source',
      conflict:{id:'publication-dispute',counterpart:'impersonator'},
      arrival:{edgeId:'go-2-0',materialId:'intrusive-material'}},
  },{'do-stop':'haltPublication','do-release':'resolvePublicationConflict'},{
    outlineLine:235,outlineRowSha256:'6eb9dfb8b4f4ac84bce1b36652392843336a3e6b8cfc4720b87054fc2740925c',
    draft:'trend-r10-11-12-draft.md',draftSha256:'1912367fb669cf0618413a21af412e1aba10ba675bea5d480902bd96e3aa50b0',
    draftLines:[9,11],
  }),
};

async function writeEffects(root,out,priorPublication) {
  const mappings=structuredClone(postCheckEffects);
  if(priorPublication) delete mappings['trend.r11'].localPublication.arrival;
  const outline=await readFile(new URL('../../docs/节点大纲.md',import.meta.url),'utf8');
  const lines=outline.split(/\r?\n/);
  for(const [row,{sourceReference:ref}] of Object.entries(mappings)) {
    const draft=await readFile(join(root,'..',ref.draft));
    if(sha256(draft)!==ref.draftSha256||sha256(lines[ref.outlineLine-1])!==ref.outlineRowSha256) {
      throw new Error(row+'：原表行或候选说明摘要不符');
    }
  }
  return writeCandidateComparisons(root,out,mappings);
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [,,root,out,flag]=process.argv;
  if(!root||!out||flag!==undefined&&flag!=='--prior-publication-binding') {
    throw new Error('Usage: post-check-effects-comparison.mjs CANDIDATE_DATA NEW_OUTPUT_DIR [--prior-publication-binding]');
  }
  writeEffects(root,out,flag==='--prior-publication-binding').catch(error=>{
    process.stderr.write(error.message+'\n');
    process.exitCode=1;
  });
}
