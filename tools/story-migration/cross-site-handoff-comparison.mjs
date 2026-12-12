import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const crossSiteHandoff={
  'despair.r09':{
    cells:'AI9:AO9',sha256:'a2ff40b2b05814b26e8d9da44caed8dd386dc6e55cc76d13e8b36bbab14e8ec1',field:{beats:10},
    localHandoff:{id:'engineer-handoff',collaborator:'engineer',
      dispatch:{action:'do-engineer',destination:'site2',arrivalFact:'engineer'},evidenceInputs:['check','capacity']},
    actions:[['read','do-brief'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-check'],['read','do-capacity'],['readyCollaborator','do-engineer'],['completeHandoff','do-transfer'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,crossSiteHandoff,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
