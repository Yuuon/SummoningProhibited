import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeCandidateComparisons} from './candidate-world-comparison.mjs';
import {ledgerSha256} from './four-regular-comparison.mjs';
import {sha256} from './producer.mjs';

export const row='war.r07';
const notesSha256='5f05b909ef339db3d411e201331e742988cfdb9ed7e0b05df569439c6c461216';

export const mapping={
  scope:'candidate-combination',cells:'K7:Q7',sha256:'bc14b0d47f93b04c6b999205a85c5c0fb83b817473d3ecc21dcdaaa29dbdd3c1',
  field:{beats:12},sourceAudit:true,agreementTiers:{agree:'optimal',accept:'other'},
  itemUse:{action:'do-receipt',pickup:'pickup-receipt',instanceId:'original'},
  handlers:{
    'do-instructor':{id:'instructor',at:'site2',target:'point-site2-3'},
    'do-helper':{id:'helper',at:'site2',target:'point-site2-4'},
  },
  sourceReference:{
    original:{cells:'K7:Q7',record:'SOURCE-NOTES.md',line:23,sha256:notesSha256},
    candidate:{outline:'docs/节点大纲.md',nodes:['Z06B','T08'],
      outlineSha256:'fa10308fb074c27c0a7c84513ab0bdf367568821dfe79c66ac8392753bfa44e8'},
    existingRun:'?expedition=indecisive',ledger:'/rows/war.r07/sourceDifference',
    originalRowCompletion:false,officialEntry:false,
  },
  fixedActions:{
    'open':{target:'subject',at:'site2',afterIdentity:true},
    'do-instructor':{'visibleWhen.excludes':['withdraw']},
    'do-helper':{'visibleWhen.excludes':['withdraw']},
    'do-withdraw':{'visibleWhen.completedAction':'open','visibleWhen.excludes':['doctor'],
      requires:['instructor','helper'],actorMoves:[{actorId:'instructor',to:'site0'},{actorId:'helper',to:'site0'}]},
    'do-reason':{'visibleWhen.completedAction':'open','visibleWhen.excludes':[],requires:['withdraw']},
    'do-doctor':{'visibleWhen.completedAction':'open','visibleWhen.excludes':['withdraw']},
    'do-receipt':{'visibleWhen.completedAction':'open','visibleWhen.excludes':[]},
    'do-refusal0':{'visibleWhen.completedAction':'open','visibleWhen.excludes':['reason','refusal0','doctor','withdraw']},
    agree:{'visibleWhen.excludes':['doctor'],requires:['reason']},
    accept:{'visibleWhen.excludes':['withdraw'],requires:['doctor']},
    send:{target:'subject',at:'site2'},
    'pickup-receipt':{at:'site0',target:'receipt-desk'},
  },
  actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
    ['read','do-instructor'],['read','do-helper'],['relocate','do-withdraw'],['ask','do-reason'],
    ['read','do-doctor'],['use','do-receipt'],['raise','do-refusal0'],['offer','agree'],['offer','accept'],
    ['return','send'],['pickup','pickup-receipt']],
};

export async function writeWarCombination(storyDrafts,out) {
  const notes=await readFile(join(storyDrafts,'SOURCE-NOTES.md'));
  if(sha256(notes)!==notesSha256) throw new Error('来源分歧记录摘要不符：SOURCE-NOTES.md:23');
  return writeCandidateComparisons(join(storyDrafts,'candidate-data'),out,{[row]:mapping},{ledgerSha256});
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const [root,out]=process.argv.slice(2);
  if(!root||!out) {
    process.stderr.write('Usage: war-r07-combination.mjs STORY_DRAFTS NEW_OUTPUT_DIR\n');
    process.exitCode=1;
  } else {
    writeWarCombination(root,out).catch(error=>{
      process.stderr.write(error.message+'\n');
      process.exitCode=1;
    });
  }
}
