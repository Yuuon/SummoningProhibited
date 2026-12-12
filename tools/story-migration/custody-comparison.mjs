import {runCandidateComparison} from './candidate-world-comparison.mjs';

const opening=[['verify','identify'],['negotiate','open'],['read','do-id-a']];
const closing=[['raise','do-refusal0'],['offer','agree'],['return','send']];
export const witnessedCustodies={
  'reform.r12':{
    cells:'AQ12:AW12',sha256:'406dc1e8cd4092d30fedc88e8ee2e95d591eb4042c760564bea7a34d99367d6d',
    field:{beats:11},witnessedCustody:{id:'edition-custody',mode:'shared-custody',role:'joint-teams',
      object:'restricted-pages',readings:['do-joint','do-manual'],witness:'do-witness',seal:'do-seal',completion:'do-shared'},
    actions:[...opening,['read','do-sketch'],['read','do-id-b'],['read','do-joint'],['read','do-manual'],
      ['witnessCustody','do-witness'],['sealCustody','do-seal'],['shareCustody','do-shared'],...closing],
  },
  'fall.r05':{
    cells:'CM5:CS5',sha256:'350fc459a0d50b71de37d9ed3255bdc97a96b6a23cad58c6e0c1775b43c133e6',
    field:{beats:9},subjectAgreement:{id:'witnessed-agreement'},
    witnessedCustody:{id:'token-custody',mode:'subject-agreement',role:'independent-party',object:'token',
      readings:['do-letter'],witness:'do-witness',seal:'do-seal',completion:'do-sign'},
    actions:[...opening,['read','do-id-b'],['read','do-letter'],['witnessCustody','do-witness'],
      ['sealCustody','do-seal'],['signSubject','do-sign'],...closing],
  },
};

runCandidateComparison(import.meta.url,witnessedCustodies,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
