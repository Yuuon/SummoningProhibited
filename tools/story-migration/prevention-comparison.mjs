import {runCandidateComparison} from './candidate-world-comparison.mjs';

const start=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const finish=[['present','do-stop'],['raise','do-refusal0'],['offer','agree'],['return','send']];

export const preventionChecks={
  'pursuit.r11':{
    cells:'DC11:DI11',sha256:'58a798b69a6305f76ea5fd6ebe2723d221639325cebccd1c8fbfd8ba69d22736',
    field:{beats:10},materialInputs:{'do-stop':['chain','audit']},
    prevention:{action:'do-stop',conclusion:'do-chain',inputs:['stamp','order'],independent:'do-audit'},
    actions:[...start,['read','do-stamp'],['read','do-order'],['read','do-chain'],['read','do-audit'],...finish],
  },
  'fall.r11':{
    cells:'CM11:CS11',sha256:'60e2d1fe27860b4a8dc2ce25b00d28c4e776f8e2abb4ceffc995c415ef570610',
    field:{beats:10},materialInputs:{'do-stop':['check','appeal']},
    prevention:{action:'do-stop',conclusion:'do-check',inputs:['origin','ink'],independent:'do-appeal',
      preserveOriginal:'origin'},
    actions:[...start,['read','do-origin'],['read','do-ink'],['read','do-check'],['read','do-appeal'],...finish],
  },
};

runCandidateComparison(import.meta.url,preventionChecks,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
