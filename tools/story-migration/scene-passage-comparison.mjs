import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const scenePassages={
  'cult.r08':{
    cells:'BW8:CC8',sha256:'0614c1f9467f46a5288b7602d410107633dc7fbf9abbc8bf1721682be0f09ad5',field:{beats:10},
    materialInputs:{'do-verify':['watch','sign']},
    passage:{id:'concealed-passage',compared:'verify',completionTarget:'point-site2-3',
      blockers:[{id:'false-exit',participant:'cult'}]},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-patrol'],
      ['read','do-sign'],['read','do-watch'],['present','do-verify'],['clearPassage','do-avoid'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
  'war.r04':{
    cells:'K4:Q4',sha256:'2cca9cc1416b2f65c2bd0a7d7ac1f93aa3074a95f0192b5cce6437b69956e4d9',field:{beats:9},
    passage:{id:'tower-passage',fieldChecks:['do-guard'],completionTarget:'point-site2-5',
      departure:{action:'do-leave',resultFact:'leave'},blockers:[{id:'royal-pursuit',participant:'royal-authority'}]},
    actions:[['read','do-archive'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-guard'],['beginPassage','do-leave'],['clearPassage','do-escape'],['raise','do-refusal0'],
      ['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,scenePassages,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
