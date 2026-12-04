// All random choices use the run stream. A case receives its own seed and never
// advances that stream while the player is investigating or reading the save.
const unit = 0x100000000;
const validSeed = n => Number.isInteger(n) && n >= 0 && n < unit;
function sample(rng) {
  rng.value = (rng.value + 0x6d2b79f5) >>> 0;
  let n = Math.imul(rng.value ^ rng.value >>> 15, 1 | rng.value);
  n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
  return ((n ^ n >>> 14) >>> 0) / unit;
}
function draw(pool,rng) {
  const total = pool.reduce((sum,row) => sum + row.weight,0);
  let ticket = sample(rng) * total;
  for (const row of pool) {
    ticket -= row.weight;
    if (ticket < 0) return {caseRef:row.caseRef,seed:Math.floor(sample(rng)*unit)};
  }
  throw new TypeError('抽取池为空或权重无效。');
}
export function compileItinerary(config,available) {
  const {chaosChances,regular,chaos,replacements = [],avoidConsecutiveChaos = false} = config;
  if (!Array.isArray(chaosChances) || !chaosChances.length || chaosChances[0] !== 0 ||
      chaosChances.some((p,i) => !Number.isFinite(p) || p < 0 || p >= 1 || (i && p <= chaosChances[i-1])))
    throw new TypeError('关序概率须从零递增且低于一。');
  const checkPool = (pool,allowEmpty) => {
    if (!Array.isArray(pool) || (!allowEmpty && !pool.length) ||
        pool.some(row => !available.has(row.caseRef) || !Number.isSafeInteger(row.weight) || row.weight < 1) ||
        !Number.isSafeInteger(pool.reduce((sum,row) => sum+row.weight,0))) throw new TypeError('无效的关卡抽取池。');
  };
  checkPool(regular,false);
  // The catalog can be developed before its first chaos script is authored.
  checkPool(chaos,true);
  for (const rule of replacements) {
    if ((rule.stage !== undefined && (!Number.isInteger(rule.stage) || rule.stage < 2 || rule.stage > chaosChances.length)) ||
        ![rule.flags,rule.atDeparture??[]].every(list=>Array.isArray(list) && list.every(f=>typeof f==='string' && f)) ||
        !(rule.flags.length || rule.atDeparture?.length))
      throw new TypeError('无效的关间替换条件。');
    checkPool(rule.pool,false);
  }
  return {
    generate(seed) {
      if (!validSeed(seed)) throw new TypeError('无效的轮次种子。');
      const rng = {value:seed};
      let previousChaos = false;
      const stages = chaosChances.map(chance => {
        const roll = sample(rng);
        const isChaos = chaos.length > 0 && roll < chance && !(avoidConsecutiveChaos && previousChaos);
        previousChaos = isChaos;
        return {...draw(isChaos ? chaos : regular,rng),isChaos};
      });
      return {stages,cursor:rng.value};
    },
    enterNext(plan,index,flags,departureFlags=[]) {
      if (!Number.isInteger(index) || index < 1 || index >= plan.stages.length) throw new RangeError('下一关不存在。');
      const rule = replacements.find(r => (r.stage === undefined || r.stage === index+1) && r.flags.every(f=>flags.includes(f)) &&
        (r.atDeparture??[]).every(f=>departureFlags.includes(f)));
      if (!rule) return plan;
      const rng = {value:plan.cursor};
      const stages = plan.stages.slice();
      stages[index] = {...draw(rule.pool,rng),replacement:true};
      return {stages,cursor:rng.value};
    },
  };
}
