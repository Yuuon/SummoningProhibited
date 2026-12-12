import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['completeHandoff','do-handoff'],['raise','do-refusal0'],['offer','agree'],['return','send']];

export const localHandoffMappings={
  'lost.r07':{
    cells:'BG7:BM7',sha256:'03a3ae2a68840dfa7086e8a319cfd9d899e0b62271c5bbc8618d00db23e2007b',field:{beats:9},
    localHandoff:{id:'escort-handoff',collaborator:'companion',fromSpeaker:true},
    actions:[...opening,['read','do-slips'],['read','do-record'],['readyCollaborator','do-escort'],...closing],
  },
  'cult.r10':{
    cells:'BW10:CC10',sha256:'5ae1764db31d0bb154d0305db36f250f2b74ff644056c4f20f07e6f7fbe96bc2',field:{beats:10},
    localHandoff:{id:'reception-handoff',collaborator:'reception-contact'},
    actions:[...opening,['read','do-false'],['read','do-main'],['read','do-back'],['readyCollaborator','do-ready'],...closing],
  },
};

runCandidateComparison(import.meta.url,localHandoffMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
