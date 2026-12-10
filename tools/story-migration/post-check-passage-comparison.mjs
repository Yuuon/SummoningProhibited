import {runCandidateComparison} from './candidate-world-comparison.mjs';
import {materialCheckWitnesses} from './six-material-checks-comparison.mjs';

function withPassage(row,passage) {
  const {scope,omissions,actions,...source}=materialCheckWitnesses[row];
  return {...source,passage,actions:actions.map(([verb,id])=>[id==='do-escape'?'clearPassage':verb,id])};
}

export const postCheckPassages={
  'royal-mandate.r09':withPassage('royal-mandate.r09',{
    id:'royal-passage',compared:'verify',blockers:[{id:'royal-obstruction',participant:'royal-authority'}],
  }),
};

runCandidateComparison(import.meta.url,postCheckPassages);
