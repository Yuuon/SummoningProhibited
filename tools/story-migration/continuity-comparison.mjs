import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];
export const continuityChecks={
  'despair.r11':{
    cells:'AI11:AO11',sha256:'2ba06c623f7ce3e2fd0658a6f04c66a970ec984a2ed61f8c22e0b1e30b48a244',
    field:{beats:9},continuityCheck:{id:'beacon-check',prerequisite:'do-plan',trial:'do-trial',
      isolation:'do-core',verification:'do-beacon'},
    actions:[...opening,['read','do-plan'],['testContinuity','do-trial'],['isolateFunction','do-core'],
      ['verifyContinuity','do-beacon'],...closing],
  },
  'reform.r10':{
    cells:'AQ10:AW10',sha256:'51186d1c6eb95f8f01f636544a98a0e036500b9329540efbaa488396778a0feb',
    field:{beats:9},continuityCheck:{id:'backup-check',prerequisite:'do-stop',isolation:'do-separate',
      independentEvidence:'do-backup',verification:'do-drill'},
    actions:[...opening,['read','do-stop'],['isolateFunction','do-separate'],['read','do-backup'],
      ['verifyContinuity','do-drill'],...closing],
  },
};

runCandidateComparison(import.meta.url,continuityChecks,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
