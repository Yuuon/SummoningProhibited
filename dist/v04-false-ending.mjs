import {dice,initialDiceRng} from './game.mjs';

export const recognitionDefinition = {
  stages:{
    encounter:{title:'街廊里的流浪者',choices:{'ending-recognize':'recognized','ending-fight':'summoner'},
      description:'流浪的召唤者在街廊尽头停下。你想起一路见过的线轴、铜梳、照匣和绣带，可以先问她这些旧物的来历。'},
    recognized:{title:'认出女儿',choices:{'ending-cooperate':'cooperation','ending-fight':'summoner'},
      description:'你合上笔记，问她两件旧物上各有什么痕迹。她在掌心比出梳背上一深一浅的修痕，又画出照匣里的短线：“这一道是我刻的。爸，你把妈妈带回管理局以后，我一直在找你们。”你想起那座石像，终于认出了女儿。她等着你的答复。'},
    cooperation:{title:'与女儿同行',restart:true,description:'你放下武器，女儿走到你身边。你们约定一起找回先前交给时空管理局的封印物。'},
  },
  actions:{
    'ending-recognize':{label:'当面核认身份',detail:'问她梳背的修补痕和照匣内的刻线，再与本轮所见核对。'},
    'ending-fight':{label:'选择交战',detail:'与流浪的召唤者交战。',requiresConfirmation:true},
    'ending-cooperate':{label:'选择与她合作',detail:'答应与女儿同行，一起寻找封印物。',requiresConfirmation:true},
  },
};

export function isEndingRouteChoice(stage,actionId) {
  const choices = recognitionDefinition.stages[stage]?.choices;
  if (!choices || !Object.hasOwn(choices,actionId)) return false;
  const destination = choices[actionId];
  return destination === 'cooperation' || destination === 'summoner';
}

// Older callers can still ask for the published action list without a campaign definition.
const publishedChoices = {
  enemies:{summoner:true,seal:true},
  stages:{...recognitionDefinition.stages,commendation:{choices:{'ending-wake':'completed'}},
    exhausted:{choices:{'ending-withdraw':'withdrawn'}}},
};

export function endingActionIds(progress,definition = publishedChoices) {
  if (Object.hasOwn(definition.enemies,progress.stage)) return ['ending-strike','ending-heavy'];
  return Object.keys(definition.stages[progress.stage]?.choices ?? {});
}

export function startFalseEnding(seed,definition,allCollected = false) {
  return {stage:allCollected === true ? 'encounter' : 'summoner',round:0,rng:initialDiceRng(seed),remainingTime:definition.timeLimit,
    health:definition.playerHealth,enemyHealth:definition.enemies.summoner.health,lastRound:null};
}

export function advanceFalseEnding(progress,actionId,definition) {
  const choices = definition.stages[progress.stage]?.choices;
  if (choices && Object.hasOwn(choices,actionId)) return enterStage(progress,choices[actionId],definition);
  if (!Object.hasOwn(definition.enemies,progress.stage) ||
      (actionId !== 'ending-strike' && actionId !== 'ending-heavy')) return null;

  const attack = definition.actions[actionId];
  const counter = definition.actions['ending-strike'];
  const lastRound = {enemy:progress.stage,actionId,attack:null,counter:null,down:false};
  let next = {...progress,round:progress.round+1,remainingTime:progress.remainingTime-1,lastRound};
  if (next.remainingTime === 0) return {...next,stage:'exhausted'};

  [next,lastRound.attack] = dice(next);
  if (lastRound.attack >= attack.hit) next.enemyHealth = Math.max(0,next.enemyHealth-attack.damage);
  if (next.enemyHealth === 0) {
    return enterStage(next,definition.enemies[progress.stage].nextStage,definition);
  }

  [next,lastRound.counter] = dice(next);
  if (lastRound.counter >= counter.hit) next.health = Math.max(0,next.health-counter.damage);
  if (next.health === 0) {
    lastRound.down = true;
    next.remainingTime = Math.max(0,next.remainingTime-definition.downCost);
    if (next.remainingTime === 0) return {...next,stage:'exhausted'};
    next.health = definition.recoverHealth;
  }
  return next;
}

function enterStage(progress,stage,definition) {
  const enemy = definition.enemies[stage];
  return {...progress,stage,...(enemy ? {enemyHealth:enemy.health} : {})};
}

function roundText(progress,definition) {
  const roll = progress.lastRound;
  if (!roll) return '';
  if (roll.attack === null) return '本回合行动时间耗尽。';
  const attack = definition.actions[roll.actionId];
  const enemy = definition.enemies[roll.enemy];
  const hit = roll.attack >= attack.hit ? '命中' : '落空';
  const playerText = attack.label+'掷出 '+roll.attack+' 点，'+hit+'。';
  if (roll.counter === null) return playerText+(enemy.victoryText ?? enemy.title+'已被击败。');
  const counterHit = roll.counter >= definition.actions['ending-strike'].hit ? '命中' : '落空';
  const exchange = playerText+enemy.title+'反击掷出 '+roll.counter+' 点，'+counterHit+'。';
  if (!roll.down) return exchange;
  if (progress.remainingTime === 0) return exchange+'你倒地，行动时间耗尽。';
  return exchange+'你倒地，耗去 '+definition.downCost+' 时恢复行动。';
}

function healthLabel(health,maximum) {
  if (health === 0) return '倒地';
  if (health === maximum) return '无碍';
  return health > maximum/2 ? '受伤' : '重伤';
}

export function falseEndingView(progress,definition) {
  const enemy = definition.enemies[progress.stage];
  const location = enemy ?? definition.stages[progress.stage];
  const {presentation,credits} = location;
  return {stage:progress.stage,title:location.title,description:location.description,
    ...(presentation ? {presentation} : {}),...(presentation === 'credits' ? {credits:[...credits]} : {}),
    round:progress.round,remainingTime:progress.remainingTime,lastRoundText:presentation ? '' : roundText(progress,definition),
    healthLabel:enemy ? healthLabel(progress.health,definition.playerHealth) : null,
    enemyHealthLabel:enemy ? healthLabel(progress.enemyHealth,enemy.health) : null,
    rulesText:enemy ? definition.rulesText : null};
}
