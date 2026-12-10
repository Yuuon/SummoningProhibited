import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const materialCheckMappings={
  'outsider.r09':{
    cells:'S9:Y9',sha256:'5042391238794e9537c11c59f3291db06b0264882c4cd7cc654dceac81af598f',field:{beats:8},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-receipt'],
      ['read','do-order'],['present','do-chain'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-chain':['receipt','order']},
  },
  'trend.r06':{
    cells:'CU6:DA6',sha256:'2036a281f2b50b23d20e932c192c41f299c6795f28eb19dd2c9fc1d7c4516519',field:{beats:8},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-order'],
      ['read','do-print'],['present','do-private'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-private':['order','print']},
  },
  'uprising.r09':{
    cells:'AY9:BE9',sha256:'3e38ccb6641b210dd10c5cdb69a1b001cf26dd37651eba17c34a22dcbb4e7daa',field:{beats:9},
    actions:[['read','do-bait'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-stub'],['read','do-clean'],['present','do-cross'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-cross':['id-a','id-b']},
  },
  'pursuit.r09':{
    cells:'DC9:DI9',sha256:'4fb3a8b0f5e20c56e963cc52f85a31eaac058bdf8cf15c4169e781f9e4644113',field:{beats:10},
    actions:[['read','do-filtered'],['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],
      ['read','do-missing'],['read','do-tags'],['present','do-past'],['present','do-now'],['raise','do-refusal0'],
      ['offer','agree'],['return','send']],
    materialInputs:{'do-past':['id-a'],'do-now':['id-b']},
  },
};

runCandidateComparison(import.meta.url,materialCheckMappings);
