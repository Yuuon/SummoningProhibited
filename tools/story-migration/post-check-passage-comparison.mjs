import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {materialCheckWitnesses} from './six-material-checks-comparison.mjs';

function withPassage(row,passage) {
  const {scope,omissions,actions,...source}=materialCheckWitnesses[row];
  const converted={'do-escape':'clearPassage',...(passage.interference?{'do-divert':'divertPassage'}:{})};
  return {...source,passage,actions:actions.map(([verb,id])=>[converted[id]??verb,id])};
}

export const postCheckPassages={
  'royal-mandate.r09':withPassage('royal-mandate.r09',{
    id:'royal-passage',compared:'verify',blockers:[{id:'royal-obstruction',participant:'royal-authority'}],
  }),
  'war.r09':withPassage('war.r09',{
    id:'dual-blockade-passage',compared:'match',interference:'lookouts',
    blockers:[{id:'royal-blockade',participant:'royal-forces'},{id:'mage-blockade',participant:'chief-mage'}],
  }),
};

runCandidateComparison(import.meta.url,postCheckPassages);
