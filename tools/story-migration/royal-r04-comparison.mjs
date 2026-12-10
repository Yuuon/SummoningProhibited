import {runCandidateComparison} from './candidate-world-comparison.mjs';

runCandidateComparison(import.meta.url,{
  'royal-mandate.r04':{
    cells:'C4:I4',sha256:'72a8e7d809541af21020bdc86eb94fa44fa8ca25383e1a73446642f0ca089deb',
    actions:[['talk','act_hear_rumor'],['observe','act_check_buckle'],['talk','act_ask_caravan'],
      ['observe','act_read_ledger'],['observe','act_inspect_survey'],['talk','act_meet_guard'],
      ['verify','act_identify_hero'],['negotiate','act_talk_hero'],['offer','act_persuade_hero'],['return','act_repatriate_hero']],
    draftDifferences:{reference:'docs/story-drafts/01-royal-mandate-r04.md',
      fields:[{path:'/actions/7/afterIdentity',draft:false,comparison:true},
        {path:'/actions/9/cost',draft:1,comparison:0}]},
  },
});
