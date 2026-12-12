import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const releaseHandoffs={
  'pursuit.r04':{
    cells:'DC4:DI4',sha256:'bf3d4df2757fcbf8891d8bd1fdae93accbe3337d038903a6343aa1478f6dd2b7',field:{beats:9},
    obligation:{action:'do-clear',relationId:'pursuit-r04-dispute',scope:'mistaken-association'},
    localHandoff:{kind:'hotspot',id:'patient-handoff',hotspot:'point-site2-5',
      evidenceInputs:['clear','rescue'],releaseInput:'clear'},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-local'],['releaseObligation','do-clear'],['read','do-rescue'],['completeHandoff','do-safe'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
  },
};

runCandidateComparison(import.meta.url,releaseHandoffs,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
