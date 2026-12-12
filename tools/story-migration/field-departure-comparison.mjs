import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const fieldDepartureMappings={
  'cult.r07':{
    cells:'BW7:CC7',sha256:'cafae707fb0672ee4c7eb5172c9e6a539c07613db1684b95f8a0d2718b3044cf',field:{beats:9},
    materialInputs:{'do-trust':['message','map']},
    departure:{action:'do-alone',at:'site2',target:'point-site2-4',resultFact:'alone',followup:'do-trust',basisOffer:'agree',
      participants:[{id:'point-site2-4',label:'谈话祭司',source:'/hotspots/site2/2/label'}]},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-message'],['read','do-map'],
      ['relocate','do-alone'],['present','do-trust'],['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
  'fall.r07':{
    cells:'CM7:CS7',sha256:'7e4ba9dc361b95242da8bf21d3918276aae922ed7d6ce0180b1801ab59ecd0ab',field:{beats:9},
    materialInputs:{'do-statement':['notes','piece']},
    departure:{action:'do-clear',at:'site2',target:'point-site2-3',resultFact:'clear',followup:'do-statement',basisOffer:'agree',
      participants:[{id:'followers',label:'追随者',source:'/actions/6/label'},
        {id:'restoration-faction',label:'复国派',source:'/actions/6/label'}]},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-notes'],['read','do-piece'],
      ['relocate','do-clear'],['present','do-statement'],['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
  'desire.r07':{
    cells:'BO7:BU7',sha256:'903a29822bb919af879515dc2962ff4c6483df41a2070d3e15ec003d0ee60211',field:{beats:10},
    departure:{action:'do-quiet',at:'site2',target:'point-site2-3',resultFact:'quiet',followup:'do-meet',basisOffer:'agree',
      participants:[{id:'landlord',label:'房东',source:'/investigation/investigationBeats/open/0/1'},
        {id:'intermediary',label:'中介',source:'/investigation/investigationBeats/open/0/1'}],
      escort:{actor:'point-site1-3',invite:'do-escort',guarantee:'do-letter'}},
    actions:[
      ['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-letter'],['read','do-record'],
      ['read','do-escort'],['relocate','do-quiet'],['ask','do-meet'],['raise','do-refusal0'],['offer','agree'],['return','send'],
    ],
  },
};

runCandidateComparison(import.meta.url,fieldDepartureMappings,{ledgerSha256:'499ecb6f052621d314c815f33862d41a131226449f92e90fd39bf05ad1ff9469'});
