import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const witnessedChecks={
  'lost.r11':{
    cells:'BG11:BM11',sha256:'6944f60ea8de669a97de84fc90840dec78e382d91be5494d9b4a758ac7d461ce',
    field:{beats:9},materialInputs:{'do-repair':['order']},
    witnessedCheck:{action:'do-repair',role:'向导',conclusion:'do-order',inputs:['time','entry']},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-time'],['read','do-entry'],['read','do-order'],['present','do-repair'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
  'fall.r06':{
    cells:'CM6:CS6',sha256:'2822a93252d9b0c5f116a31f704ddb0be47109556505d9bd2ebf908475446851',
    field:{beats:11},materialInputs:{'do-witness':['timeline']},
    witnessedCheck:{action:'do-witness',role:'独立证人',conclusion:'do-timeline',inputs:['order','clock','civil']},
    actions:[
      ['read','do-list'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-order'],['read','do-clock'],['read','do-civil'],['read','do-timeline'],['present','do-witness'],
      ['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,witnessedChecks,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
