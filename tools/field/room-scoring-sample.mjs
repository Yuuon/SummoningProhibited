import housing from '../../dist/v04-desire-justice-case.mjs';

// Test data only. The published case keeps its original time policy.
export const scoringPolicy={
  id:'room-events-v1',caseRef:'market-housing',configId:'desire-justice-s1',packVersion:'v04-desire-justice-s1',
  timePolicy:structuredClone(housing.scoringPolicy),
  optimalScore:90,combatPenalty:7,adjustments:[],
};
