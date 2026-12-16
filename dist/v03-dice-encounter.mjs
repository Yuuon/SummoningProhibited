import {dice,initialDiceRng} from './seeded-dice.mjs';

export const clockDiceRules=Object.freeze({health:6,enemyHealth:4,hit:3,damage:2,counterHit:3,counterDamage:2,
  recoveryCost:8,recoveryHealth:3});

export function createDiceEncounter(spec,places,timeLimit) {
  const positive = n => Number.isSafeInteger(n) && n > 0;
  if (![spec.health,spec.enemyHealth,spec.hit,spec.damage,spec.counterHit,spec.counterDamage,
    spec.recoveryCost,spec.recoveryHealth].every(positive) || spec.hit > 6 || spec.counterHit > 6 ||
    spec.recoveryHealth > spec.health || !places.has(spec.recoveryPlace) || typeof spec.roundNotice !== 'function') {
    throw new TypeError('Invalid dice encounter');
  }
  function initial(seed) {
    return {rng:initialDiceRng(seed),health:spec.health,enemyHealth:spec.enemyHealth,starts:0,lastRoll:null};
  }
  function apply(state,operation) {
    if (operation === 'enter') {
      state.phase = 'combat';
      state.encounter = {...state.encounter,starts:state.encounter.starts+1,lastRoll:null};
      return;
    }
    const [attackState,attack] = dice(state.encounter);
    const enemyHealth = Math.max(0,attackState.enemyHealth-(attack >= spec.hit ? spec.damage : 0));
    let encounter = {...attackState,enemyHealth};
    let counter = null;
    let outcome = 'exchange';
    if (enemyHealth === 0) {
      outcome = 'victory';
      state.phase = 'explore';
    } else {
      [encounter,counter] = dice(encounter);
      if (counter >= spec.counterHit) encounter.health = Math.max(0,encounter.health-spec.counterDamage);
      if (encounter.health === 0) {
        state.elapsed = Math.min(timeLimit,state.elapsed+spec.recoveryCost);
        if (state.elapsed === timeLimit) {
          outcome = 'exhausted';
          state.phase = 'failed';
        } else {
          outcome = 'recovered';
          encounter.health = spec.recoveryHealth;
          state.phase = 'explore';
          state.position = spec.recoveryPlace;
        }
      }
    }
    encounter.lastRoll = {attack,counter,outcome};
    state.encounter = encounter;
    state.notice = spec.roundNotice(encounter.lastRoll);
  }
  return {initial,apply};
}
