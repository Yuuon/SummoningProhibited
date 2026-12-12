import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const returnTransactions={
  'uprising.r06':{
    cells:'AY6:BE6',sha256:'d75d9a5e8e750399580e8499b218559ebcd5da2530aa4b7beddc045ec4754aec',field:{beats:10},
    localHandoff:{id:'debt-handoff',collaborator:'witness-contact'},
    actions:[...opening,['read','do-terms'],['read','do-paid'],['read','do-cut'],
      ['readyCollaborator','do-witness'],['completeHandoff','do-handover'],...closing],
  },
  'fall.r09':{
    cells:'CM9:CS9',sha256:'509c89e13c434262ec90a453fb440d4b13a3985718f988f5c71837248e071ce9',field:{beats:10},
    subjectAgreement:{id:'responsibility-signoff'},materialInputs:{'do-reason':['cross']},
    actions:[...opening,['read','do-log'],['read','do-burn'],['read','do-cross'],
      ['present','do-reason'],['signSubject','do-sign'],...closing],
  },
};

runCandidateComparison(import.meta.url,returnTransactions,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
