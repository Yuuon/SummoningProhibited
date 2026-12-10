import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const relocationMappings={
  'royal-mandate.r07':{
    cells:'C7:I7',sha256:'73fbf13780296fd840e533fd07eef490caf6922375891b358c09fa15b6fe1ff8',
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['ask','do-id-b'],
      ['read','do-guard'],['read','do-patrol'],['read','do-exit'],['relocate','do-safe'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    field:{beats:9,aliases:{'point-site1-2':'subject'}},
  },
  'uprising.r07':{
    cells:'AY7:BE7',sha256:'64ff25966b1fa3fb855208cb1ff0aebd14d5baad203790c904eaebecbd0b7296',
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-proof'],['read','do-trap'],['relocate','do-partner'],['read','do-neutral'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    field:{beats:9,groups:{'point-site0-4':['subject','partner']}},
  },
};

runCandidateComparison(import.meta.url,relocationMappings);
