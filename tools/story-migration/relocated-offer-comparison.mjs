import {runCandidateComparison} from './candidate-world-comparison.mjs';

const start=[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b']];
const end=[['raise','do-refusal0'],['offer','agree'],['return','send']];
export const relocatedOffers={
  'trend.r07':{
    cells:'CU7:DA7',sha256:'e1167d2bb9ea4c7193bdef1d229224a01f9ac82964ef6fadd3ae06d1cf75b939',
    field:{beats:9},departure:{action:'do-leave',at:'site0',target:'point-site0-3',resultFact:'leave',
      actors:['subject'],to:'site2',actorSource:'/hotspots/site2/0/label',handlerSource:'/hotspots/site0/1/label',
      followup:'do-show',refusal:'do-refusal0',basisOffer:'agree'},
    identityMaterials:{'do-show':['id-a','id-b']},materialInputs:{'do-show':['id-a','id-b','schedule']},
    actions:[...start,['read','do-letter'],['relocate','do-leave'],['read','do-schedule'],['present','do-show'],...end],
  },
  'despair.r07':{
    cells:'AI7:AO7',sha256:'3263837c6020e7dff1a3d13c5f345876c820d647ed5aeeacbdb509f0cc14aaf5',
    field:{beats:8},sourceAudit:true,departure:{action:'do-quiet',at:'site2',target:'point-site2-4',resultFact:'quiet',
      actors:['point-site2-4'],to:'offscene',actorSource:'/hotspots/site2/2/label',handlerSource:'/hotspots/site2/3/label',
      followup:'do-joint',refusal:'do-refusal0',basisOffer:'agree'},
    undertaking:{id:'joint-signature',subjectOfTransfer:'seal'},
    actions:[...start,['read','do-seal'],['relocate','do-quiet'],['sign','do-joint'],...end],
  },
};

runCandidateComparison(import.meta.url,relocatedOffers,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
