import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];

export const passagesR10={
  'pursuit.r10':{
    cells:'DC10:DI10',sha256:'5c65743f365497f9b65feac7cfc070ab371b61a72263d75e861a94b01d2cad30',field:{beats:9},
    passage:{id:'off-peak-passage',fieldChecks:['do-main','do-spare','do-time'],
      blockers:[{id:'exit-blockade',participant:'summoner-faction'}]},
    actions:[...opening,['read','do-main'],['read','do-spare'],['read','do-time'],['clearPassage','do-escape'],...closing],
  },
  'trend.r10':{
    cells:'CU10:DA10',sha256:'03b415579878eb483c9b004ced4a09b06b5f7d86ccb5fdbc72dac6ada75c5372',field:{beats:9},
    materialInputs:{'do-anon':['alley','standby']},
    passage:{id:'side-door-passage',compared:'anon',
      blockers:[{id:'public-identification',participant:'event-organizers'}]},
    actions:[...opening,['read','do-alley'],['read','do-standby'],['present','do-anon'],['clearPassage','do-leave'],...closing],
  },
};

runCandidateComparison(import.meta.url,passagesR10,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
