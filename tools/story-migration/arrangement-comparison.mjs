import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];
export const arrangements={
  'lost.r12':{
    cells:'BG12:BM12',sha256:'359dbd8695b4fb8ace86b0f6680afdd14c91c1daf7c212597bdc988fc1c134cb',
    field:{beats:8},materialInputs:{'do-choice':['waiver','stop']},
    obligation:{scope:'arrangement',relationId:'lost-r12-dispute',action:'do-waiver',
      arrangement:{mode:'independent',signedByHotspot:'point-site1-3',evidence:'do-stop',
        confirmation:'do-choice',effect:'personal-timing'}},
    actions:[...opening,['releaseObligation','do-waiver'],['read','do-stop'],['present','do-choice'],...closing],
  },
  'trend.r12':{
    cells:'CU12:DA12',sha256:'532ecdcae6f8701e4d5e627f72699e7dd41b3701bb18487bb1ec2199f13ef9c1',
    field:{beats:8},materialInputs:{'do-leave':['pass']},
    obligation:{scope:'arrangement',relationId:'trend-r12-dispute',action:'do-cancel',
      arrangement:{mode:'issued-after-release',evidence:'do-pass',confirmation:'do-leave',effect:'anonymous-exit'}},
    actions:[...opening,['releaseObligation','do-cancel'],['issueCredential','do-pass'],['present','do-leave'],...closing],
  },
};

runCandidateComparison(import.meta.url,arrangements,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
