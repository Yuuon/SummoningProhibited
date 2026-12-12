import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const siteTrialMappings={
  'desire.r10':{
    cells:'BO10:BU10',sha256:'70e2339dc1127edf462859dc090ca80b7961031f69f9bc30047678975756c612',
    scope:'site-trial-only',field:{beats:9},sourceAudit:true,
    fieldTrial:{
      id:'site-preview',operation:'site-return-preview',refusal:'do-refusal0',
      release:['do-track','site1','point-site1-3','track'],
      rangeCheck:['do-limit','site1','point-site1-3','limit'],
      siteCheck:['do-neutral','site2','point-site2-3','neutral'],
      action:['do-trial','site2','subject','trial'],
    },
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['releaseTracking','do-track'],['checkContractRange','do-limit'],['checkReturnSite','do-neutral'],
      ['runTrial','do-trial'],['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,siteTrialMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
