export function initialDiceRng(seed) {
  return (seed^0x9e3779b9)>>>0 || 1;
}

export function dice(s) {
  let rng=s.rng;
  rng^=rng<<13; rng^=rng>>>17; rng^=rng<<5; rng>>>=0;
  return [{...s,rng},1+rng%6];
}
