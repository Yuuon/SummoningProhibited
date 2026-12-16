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
function replaceStage(plan,index,stage,rng) {
  const stages = plan.stages.slice();
  stages[index] = stage;
  return {stages,cursor:rng.value};
}
function checkNext(plan,index) {
  if (!Number.isInteger(index) || index < 1 || index >= plan.stages.length) throw new RangeError('下一关不存在。');
}

export const ordinaryCategories = Object.freeze(['standard','abnormal']);
function compileScriptPool({regular,chaos,chaosChances,replacements = [],avoidConsecutiveChaos},available,cases,storyRule) {
  const ids = new Map();
  const sourceIds = {catalog:new Map(),builtin:new Map()};
  for (const ref of available) {
    const row = cases[ref];
    // Use the same catalog precedence as the room pack loader.
    const kind = row?.catalog ? 'catalog' : 'builtin';
    const source = row?.[kind];
    const id = row?.scriptId ?? source ?? ref;
    if (typeof id !== 'string' || !id.trim() || id !== id.trim())
      throw new TypeError('无效的剧本标识：'+ref);
    if (source) {
      const knownId = sourceIds[kind].get(source);
      if (knownId !== undefined && knownId !== id)
        throw new TypeError(`同一案包来源只能对应一个剧本标识：${kind} ${source}。`);
      sourceIds[kind].set(source,id);
    }
    ids.set(ref,id);
  }
  const scriptId = ref => ids.get(ref);
  const ordinaryIds = new Set(regular.map(row=>scriptId(row.caseRef)));
  if (ordinaryIds.size < chaosChances.length)
    throw new TypeError(`普通剧本池不足：需要 ${chaosChances.length} 个不同剧本，只有 ${ordinaryIds.size} 个。`);
  const ordinary = regular.map(row=>{
    const category = cases[row.caseRef]?.category;
    if (!ordinaryCategories.includes(category)) throw new TypeError('无效的普通剧本类别：'+row.caseRef);
    return {...row,category,scriptId:scriptId(row.caseRef)};
  });
  // A forced script has its own slot and must be available whenever its rule matches.
  const storySlots = new Map();
  for (const {stage,pool} of replacements) {
    if (stage === undefined && chaosChances.length > 2)
      throw new TypeError('剧本池模式的剧情替换须指定关次。');
    for (const row of pool) {
      const id = scriptId(row.caseRef);
      const slot = stage ?? 2;
      if (ordinaryIds.has(id) || (storySlots.has(id) && storySlots.get(id) !== slot))
        throw new TypeError('剧情剧本与普通池或其他剧情关次共用标识：'+id);
      storySlots.set(id,slot);
    }
  }
  for (const {caseRef} of chaos) {
    const id = scriptId(caseRef);
    if (ordinaryIds.has(id) || storySlots.has(id))
      throw new TypeError('混沌剧本与普通池或剧情关次共用标识：'+id);
  }

  // Public availability uses category, script reservations and arrival capacity.
  // The unentered suffix reserves each pending script until its slot is replaced.
  function replacement(plan,category,eligible) {
    const refuse = (code,text) => ({ok:false,plan,reason:{code,text}});
    if (!ordinaryCategories.includes(category)) return refuse('invalidCategory','无法指定此关卡类别。');
    const occupied = new Set(plan.stages.filter(stage=>!stage.isChaos).map(stage=>scriptId(stage.caseRef)));
    const pool = ordinary.filter(row=>row.category === category && !occupied.has(row.scriptId) && (!eligible||eligible(row.caseRef)));
    if (!pool.length) return refuse('noEligibleScript','本轮没有可替换的该类别剧本。');
    return {ok:true,pool};
  }

  return {
    generate(seed,departureFlags=[]) {
      if (!validSeed(seed)) throw new TypeError('无效的轮次种子。');
      const rng = {value:seed};
      let remaining = ordinary;
      const stages = chaosChances.map(()=>{
        const stage = draw(remaining,rng);
        const id = scriptId(stage.caseRef);
        remaining = remaining.filter(row=>row.scriptId !== id);
        return {...stage,isChaos:false};
      });
      const opening=storyRule(0,departureFlags,departureFlags);
      if(opening) stages[0]={...draw(opening.pool,rng),replacement:true};
      return {stages,cursor:rng.value};
    },
    enterNext(plan,index,flags,departureFlags=[]) {
      checkNext(plan,index);
      const rule = storyRule(index,flags,departureFlags);
      const rng = {value:plan.cursor};
      if (rule) return replaceStage(plan,index,{...draw(rule.pool,rng),replacement:true},rng);
      const chance = chaosChances[index];
      if (plan.stages[index].replacement || !chaos.length || !chance ||
          (avoidConsecutiveChaos && plan.stages[index-1].isChaos)) return plan;
      // Commit the roll only with arrival, including a miss that keeps the reservation.
      if (sample(rng) >= chance) return {...plan,cursor:rng.value};
      return replaceStage(plan,index,{...draw(chaos,rng),isChaos:true},rng);
    },
    replacementReason(plan,index,category,eligible) {
      checkNext(plan,index);
      return replacement(plan,category,eligible).reason??null;
    },
    // index is the next unentered slot. The caller owns item use and arrival as one transaction.
    // The old reservation stays occupied until a different script is selected.
    replaceNext(plan,index,category,flags,departureFlags=[],eligible) {
      checkNext(plan,index);
      // Evaluate hidden rules only on submission, before sampling or spending.
      if (storyRule(index,flags,departureFlags))
        return {ok:false,plan,reason:{code:'storyRequired',text:'本次无法换关，道具未消耗。'}};
      const choice=replacement(plan,category,eligible);
      if(!choice.ok) return choice;
      const {pool}=choice;
      const rng = {value:plan.cursor};
      return {ok:true,plan:replaceStage(plan,index,{...draw(pool,rng),replacement:true},rng)};
    },
  };
}

export function compileItinerary(config,available,cases={}) {
  const {mode,chaosChances,regular,chaos,replacements = [],avoidConsecutiveChaos = false} = config;
  if (mode !== undefined && mode !== 'script-pool') throw new TypeError('无效的关序模式。');
  const scriptPool = mode === 'script-pool';
  if (scriptPool && typeof (config.challenge??false)!=='boolean') throw new TypeError('无效的挑战模式。');
  // Original rooms also accept historical positive chances for stage two.
  const risingFrom = scriptPool ? 3 : 2;
  if (!Array.isArray(chaosChances) || chaosChances[0] !== 0 ||
      (scriptPool && chaosChances.length > 1 && chaosChances[1] !== 0) ||
      chaosChances.some((p,i) => !Number.isFinite(p) || p < 0 || p >= 1 || (i >= risingFrom && p <= chaosChances[i-1])))
    throw new TypeError(scriptPool ? '前两关混沌概率须为零，第三关起须递增且低于一。' : '首关混沌概率须为零，第三关起须严格递增，所有概率须在 [0, 1) 内。');
  const checkPool = (pool,allowEmpty) => {
    if (!Array.isArray(pool) || (!allowEmpty && !pool.length) ||
        pool.some(row => !available.has(row.caseRef) || !Number.isSafeInteger(row.weight) || row.weight < 1) ||
        !Number.isSafeInteger(pool.reduce((sum,row) => sum+row.weight,0))) throw new TypeError('无效的关卡抽取池。');
  };
  checkPool(regular,scriptPool);
  // The catalog can be developed before its first chaos script is authored.
  checkPool(chaos,true);
  for (const rule of replacements) {
    if ((rule.stage !== undefined && (!Number.isInteger(rule.stage) || rule.stage < (scriptPool?1:2) || rule.stage > chaosChances.length)) ||
        ![rule.flags,rule.atDeparture??[]].every(list=>Array.isArray(list) && list.every(f=>typeof f==='string' && f)) ||
        !(rule.flags.length || rule.atDeparture?.length || (scriptPool && rule.stage!==undefined)))
      throw new TypeError('无效的关间替换条件。');
    checkPool(rule.pool,false);
  }
  const storyRule = (index,flags,departureFlags) =>
    scriptPool && config.challenge ? undefined :
    replacements.find(r => (r.stage === undefined ? index>0 : r.stage === index+1) && r.flags.every(f=>flags.includes(f)) &&
      (r.atDeparture??[]).every(f=>departureFlags.includes(f)));
  // Saves in the original mode depend on the exact draw order and snapshot shape.
  if (scriptPool) return compileScriptPool(config,available,cases,storyRule);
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
      checkNext(plan,index);
      const rule = storyRule(index,flags,departureFlags);
      if (!rule) return plan;
      const rng = {value:plan.cursor};
      return replaceStage(plan,index,{...draw(rule.pool,rng),replacement:true},rng);
    },
  };
}
