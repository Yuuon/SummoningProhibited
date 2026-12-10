import {runCandidateComparison} from './candidate-world-comparison.mjs';

export const pursuitComparison={
  'pursuit.r08':{
    cells:'DC8:DI8',sha256:'395d9ad51917cef4d45c4cc565a0cc9dc5b0dfe642dfaaa132b21e6a1d58850e',field:{beats:8},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-invite'],
      ['read','do-silent'],['present','do-verify'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-verify':['invite','id-b']},
  },
};

const scope='material-check-witness';
export const materialCheckWitnesses={
  'royal-mandate.r09':{
    scope,cells:'C9:I9',sha256:'8fe04ef4d376b8631dd6c507b10ca26435d3cefdb2acfd40694c1dfa5c990386',field:{beats:10},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-truth'],
      ['read','do-movement'],['read','do-supply'],['present','do-verify'],['omit','do-escape'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-verify':['truth','movement','supply']},
    omissions:{'do-escape':'尚缺实际解除王室阻碍的裁决及凭据'},
  },
  'war.r09':{
    scope,cells:'K9:Q9',sha256:'c117d86994514ed2328493bd0ddfd7b6d29a7faf946bb24a523b9de6eb86a1e4',field:{beats:10},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-war'],
      ['read','do-mage'],['present','do-match'],['omit','do-divert'],['omit','do-escape'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-match':['war','mage']},
    omissions:{'do-divert':'尚缺引开眼线的现场裁决','do-escape':'尚缺摆脱围堵的现场裁决及凭据'},
  },
  'cult.r05':{
    scope,cells:'BW5:CC5',sha256:'623fe95f558370129afbf179d09f0a28e24843de7220c3815ee26ebdc9896043',field:{beats:9},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-list'],
      ['read','do-release'],['present','do-expose'],['omit','do-watch'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-expose':['list','release']},
    omissions:{'do-watch':'尚缺本人持有合法旧物及获准携带的现场裁决'},
  },
  'trend.r11':{
    scope,cells:'CU11:DA11',sha256:'32c02c95a7e2177f356dbdfcc377952d1f261732f0696fb80c9014b4e7fa79d1',field:{beats:10},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['read','do-bill'],
      ['read','do-original'],['present','do-source'],['omit','do-stop'],['omit','do-release'],
      ['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-source':['bill','original']},
    omissions:{'do-stop':'尚缺实际停印停发的裁决及凭据','do-release':'尚缺告知实际停印结果并解除冲突的裁决'},
  },
  'lost.r09':{
    scope,cells:'BG9:BM9',sha256:'708573e515a9c589df58f167aea0c00a0be752b1110aebe1b169768682f300db',field:{beats:9},
    actions:[['verify','identify'],['negotiate','open'],['read','do-id-a'],['read','do-id-b'],['present','do-cross'],
      ['read','do-piece'],['omit','do-trial'],['omit','do-recover'],['raise','do-refusal0'],['offer','agree'],['return','send']],
    materialInputs:{'do-cross':['id-a','id-b']},
    omissions:{'do-trial':'尚缺可撤销试验的实际执行','do-recover':'尚缺试验对象原样收回的裁决及凭据'},
  },
};

runCandidateComparison(import.meta.url,process.argv[4]==='--partial'?materialCheckWitnesses:pursuitComparison);
