import {clockDiceRules,createDiceEncounter} from './v03-dice-encounter.mjs';

export const controlVerbs={
  engage:{label:'尝试制伏',category:'action',cost:0,
    detail:'开始非致命交手。每回合耗时 1，双方掷六面骰，'+clockDiceRules.hit+' 点及以上命中。失利后另耗时 '+clockDiceRules.recoveryCost+' 回到起点。'},
  roll:{category:'action',cost:1},
};

// The player and random stream belong to this field. Each opponent keeps
// their own progress across recovery, including the revision of a victory.
export function createFieldControl(pack,{places,present,assert,only,participants,subject,rule=pack.world.fieldControl,preparation,
  controlledReturn=true}) {
  assert(only(rule,['participants'])&&participants(rule.participants)&&rule.participants?.includes(subject));
  const eligible=new Set(rule.participants);
  if(preparation) {
    const {enemyHealth}=preparation;
    assert(Number.isSafeInteger(enemyHealth)&&enemyHealth>0&&enemyHealth<clockDiceRules.enemyHealth&&
      enemyHealth%clockDiceRules.damage===0);
  }
  const dice=createDiceEncounter({...clockDiceRules,recoveryPlace:pack.start,
    roundNotice({attack,counter,outcome}) {
      const note='你掷出 '+attack+(counter===null?'。':'，对方掷出 '+counter+'。');
      if(outcome==='victory') return note+(controlledReturn?'已制伏此人，可选择现场送还。':'已制伏此人。交手不代表本人同意。');
      if(outcome==='recovered') return note+'交手失利，消耗 '+clockDiceRules.recoveryCost+' 行动时间后在起点恢复。';
      if(outcome==='exhausted') return note+'交手失利，行动时间已耗尽。';
      return note;
    }},places,pack.timeLimit);
  function initial(seed) {
    return {control:{active:null,encounter:dice.initial(seed),remaining:{},receipts:[]}};
  }
  function receipt(s,id) {
    const proof=s.control.receipts.find(r=>r.target===id);
    const event=proof&&s.history[proof.revision-1]?.event;
    return proof&&proof.at===s.position&&present(s,id)&&s.people[id]==='controlled'&&
      event?.type==='rolled'&&event.target===id&&event.at===proof.at&&event.outcome==='victory'?proof:null;
  }
  function preparationRevision(s,id) {
    if(!preparation||id!==preparation.targetId||!s.confirmed||Object.hasOwn(s.control.remaining,id)||
      !s.evidence.includes(preparation.factId)) return 0;
    return s.history.findIndex(entry=>(entry.id??entry)===preparation.actionId)+1;
  }
  function candidates(s,id,add) {
    if(!eligible.has(id)||!present(s,id)) return;
    const {active,encounter}=s.control;
    if(active===id) {
      add('roll',id,{repeatable:true,confirm:true,
        label:'掷骰交手（体力 '+encounter.health+'，对方 '+encounter.enemyHealth+'）'});
      return;
    }
    // A travelling opponent stays defeated even away from the victory site.
    if(controlledReturn ? receipt(s,id) : s.people[id]==='controlled') return;
    add('engage',id,{repeatable:true,confirm:true,preparationRevision:preparationRevision(s,id)});
  }
  function apply(s,next,event,verb,legacyEngage=false) {
    const {target}=event,control=s.control;
    const turn={encounter:control.encounter,elapsed:next.elapsed,position:s.position,phase:'combat'};
    event.at=s.position;
    if(verb==='engage') {
      const prepared=!legacyEngage&&preparationRevision(s,target);
      const enemyHealth=Object.hasOwn(control.remaining,target)?control.remaining[target]:
        prepared?preparation.enemyHealth:clockDiceRules.enemyHealth;
      turn.encounter={...turn.encounter,enemyHealth};
      dice.apply(turn,'enter');
      next.control={...control,active:target,encounter:turn.encounter};
      event.type='engaged';
      return '交手开始。选择此人继续掷骰。';
    }
    dice.apply(turn,'roll');
    const {encounter,phase,elapsed,position}=turn;
    Object.assign(event,{type:'rolled',...encounter.lastRoll});
    // Keep combat inside the ordinary scene and its action history.
    next.elapsed=elapsed;
    next.position=position;
    if(phase==='failed') next.phase='failed';
    next.control={...control,active:phase==='combat'?target:null,encounter,
      remaining:{...control.remaining,[target]:encounter.enemyHealth}};
    if(event.outcome==='victory') {
      next.people={...s.people,[target]:'controlled'};
      next.control.receipts=[...control.receipts,{target,at:s.position,revision:next.revision}];
    }
    return turn.notice;
  }
  return {initial,receipt,candidates,apply,eligible};
}
