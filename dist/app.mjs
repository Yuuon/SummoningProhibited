import { STORAGE_KEY, createRun, loadSave, view, dispatch } from './game.mjs';

const $ = id => document.getElementById(id);
const put = (id, value) => { if ($(id)) $(id).textContent = value ?? ''; };
const create = (tag, name, text) => {
  const el = document.createElement(tag);
  if (name) el.className = name;
  if (text != null) el.textContent = text;
  return el;
};
const sceneFile = { plaza:'plaza', square:'plaza', records:'records', archive:'records', belfry:'belfry', tower:'belfry', ferry:'ferry', dock:'ferry', warehouse:'warehouse' };
let selectedItem = null;
let log = [];
let restored = null, readableSave = true;
try { restored = loadSave(localStorage.getItem(STORAGE_KEY)); } catch { readableSave = false; }
let state = restored ?? createRun(0,0);
let shown = null;
let toastTimer = null;
const once = (parent, tag, name, text) => {
  const el = create(tag,name,text); parent.append(el); return el;
};

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { readableSave = false; }
}
function note(s) {
  if (s && s !== log.at(-1)) log.push(s);
  if (log.length > 5) log.splice(0, log.length - 5);
}
function run(action) {
  state = dispatch(state,action);
  persist();
  shown = view(state);
  note(shown.notice);
  render();
}
function act(id) {
  const a = shown.actions.find(a=>a.id === id);
  if (!a || a.disabled) return;
  if (a.group==='resupply') {
    show('确认关间安排',body=>{
      once(body,'p','',a.detail);
      body.append(button('确认'+a.label,()=>{dismiss();run({type:'act',id});}),button('返回比较',dismiss,'panel-choice secondary'));
    },'resupply');
    return;
  }
  selectedItem = null;
  run({type:'act',id});
  if (a.group==='navigate') $('scene-title')?.focus();
}
function reboot(seed) {
  const wallet = view(state).wallet ?? 0;
  state = createRun(seed,wallet); selectedItem = null; log = [];
  persist(); dismiss(); render();
  $('scene-title')?.focus();
}

function button(label, handler, css='panel-choice') {
  const b=create('button',css,label); b.type='button'; b.addEventListener('click',handler); return b;
}
function show(title, build, mode) {
  put('dialog-title',title);
  const body = $('dialog-content'); body.replaceChildren();
  build(body);
  const d = $('dialog');
  if (!d.open) d.showModal();
}
function dismiss() {
  const d = $('dialog'); if (d.open) d.close();
}

function showBrief() {
  show('外勤任务简报', body => {
    once(body,'p','modal-kicker','时空管理局 · 外勤科');
    once(body,'p','', '再做完两起工单就能请到假。现在有个修钟的地方发出召唤信号。先找出谁被召来，再决定怎么收尾。');
    once(body,'p','muted','建议先交谈或调查。选中回声夹可筛出可用目标。案卷里可以用已经记录的证据确认身份。');
    body.append(button('进入钟楼广场',()=>reboot(0)),button('证物换位版',()=>reboot(1),'panel-choice secondary'));
  },'brief');
}
function showHelp() {
  show('外勤手册', body => {
    for (const s of ['操作：鼠标／触屏点选，或按 Tab 在操作间切换、Enter 确定。点手提箱里的回声夹，再点中央可用目标。Esc 取消当前道具或关闭案卷。','时间：只有实质动作才扣行动时间；打开案卷、看地图和想事情不扣时。倒地损失大量时间，行动时间耗尽才算出征失败。','结案：在案卷里提交被召唤者和相关证据。确认后，在指定位置决定如何收尾。','记录：每次行动后保存在当前浏览器。新出征保留已发放的局外货币。'])
      once(body,'p','',s);
    body.append(button('返回调查',dismiss));
    if (shown.phase!=='complete' && shown.phase!=='failed') body.append(button('放弃当前出征…',showRestart,'panel-choice secondary'));
  },'help');
}
function showRestart() {
  show('放弃当前出征？',body=>{
    once(body,'p','', '当前出征进度和本轮未发放的奖励将丢失；已存入的局外货币保留。');
    body.append(button('继续这轮',dismiss),button('重新出征',()=>reboot(shown.seed ?? 0),'panel-choice secondary'));
  },'help');
}
function showJournal() {
  if (shown.phase!=='explore') return;
  show('案件档案', body => {
    if (shown.identity) once(body,'p','report-badge','已确认：'+(shown.suspects.find(x=>x.id===shown.identity)?.name ?? shown.identity));
    const evidence = shown.evidence ?? [];
    once(body,'h3','modal-kicker','已收录');
    if (!evidence.length) once(body,'p','muted','还没有记录。先在场景中交谈、调查或使用道具。');
    for (const x of evidence) {
      const row=once(body,'article','evidence-card');
      const type = x.kind === 'fact' ? '确定事实' : ['statement','claim','talk'].includes(x.kind) ? '人物说法' : '案卷记录';
      once(row,'span','muted',type);
      once(row,'strong','',x.title); once(row,'p','',x.text);
    }
    if (shown.identity) return;
    const form=once(body,'form','identify-form');
    const person=once(form,'label','','被召唤者');
    const suspect=once(person,'select'); suspect.name='suspect'; suspect.required=true;
    const eLabel=once(form,'label','','引用证据');
    const proof=once(eLabel,'select'); proof.name='evidence'; proof.required=true;
    function options(select, initial, rows, key) {
      const none=once(select,'option','',initial); none.value=''; none.disabled=true; none.selected=true;
      for (const row of rows) { const opt=once(select,'option','',row[key]); opt.value=row.id; }
    }
    options(suspect,'选择名字',shown.suspects ?? [],'name');
    options(proof,'选择已有证据',evidence,'title');
    const submit=once(form,'button','panel-choice','提交身份'); submit.type='submit'; submit.disabled=!evidence.length;
    form.addEventListener('submit',ev=>{
      ev.preventDefault(); if (!suspect.value || !proof.value) return;
      const input={type:'identify',suspectId:suspect.value,evidenceId:proof.value};
      dismiss(); run(input);
    });
  },'journal');
}

function inventoryItem(x) {
  const active = selectedItem === x.id;
  const el = button('',()=>{
    selectedItem = active ? null : x.id;
    render();
    requestAnimationFrame(()=>[...$('inventory').querySelectorAll('button')].find(b=>b.dataset.item===x.id)?.focus());
  },'item-tile'+(active?' selected':''));
  el.dataset.item=x.id;
  el.style.gridColumn='span '+(x.width ?? 1);
  el.style.gridRow='span '+(x.height ?? 1);
  el.setAttribute('aria-pressed',String(active));
  el.title=x.detail ?? x.name;
  once(el,'span','item-icon',x.id.includes('key')?'◇':x.id.includes('pick')?'⌁':'◈');
  once(el,'span','item-name',x.name);
  return el;
}
function actionButton(a) {
  const el = button('',()=>act(a.id),'action-btn'+(['fight','forced'].includes(a.id)?' danger':''));
  el.disabled = !!a.disabled;
  el.dataset.action = a.id;
  const row=once(el,'span','action-line');
  once(row,'span','action-label',a.label);
  if (a.cost != null && a.cost>0) once(row,'span','action-cost',String(a.cost)+' 时');
  if (a.detail) once(el,'small','action-detail',a.detail);
  return el;
}
function reportCards(parent, reports) {
  for (const r of reports) {
    const article = once(parent,'article','case-report');
    const line = once(article,'div','report-heading');
    once(line,'strong','',r.title);
    once(line,'span','report-badge',r.grade ?? '');
    if (r.summary) once(article,'p','',r.summary);
    if (r.reasons?.length) {
      const list = once(article,'ul','report-reasons');
      for (const reason of r.reasons) once(list,'li','',reason);
    }
  }
}
function nonExplore(v) {
  const grid=$('actions'); grid.classList.remove('action-grid');
  const scene=v.phase==='resupply' ? '交接与补给' : v.phase==='combat' ? '战斗中' : v.phase==='complete' ? '两案已结' : '出征中止';
  put('scene-kicker',v.phase==='combat'?'警戒 · 敌对接触':'外勤办公室 · 工单处理');
  put('scene-title',scene);
  if (v.phase==='combat') {
    put('scene-description','守卫已拦住你。轮流掷骰，每回合耗费行动时间；倒地后会退回广场。');
    grid.classList.add('action-grid');
    for (const a of v.actions) grid.append(actionButton(a));
    return;
  }
  put('scene-description',v.phase==='resupply'?'回局能恢复健康、换取制式装备；直行则继续携带当地物品。':v.phase==='failed'?'剩余行动时间耗尽，未结案件不计入本轮奖励。':'这轮外勤告一段落，局外货币已发放。');
  if (v.phase!=='resupply') once(grid,'p','reward-total','本轮入账：'+String(v.award ?? 0)+' 局外货币');
  reportCards(grid,v.phase==='resupply' ? v.reports.slice(-1) : v.reports);
  if (v.phase==='resupply') {
    if (v.budget != null) once(grid,'p','muted','可用补给：'+v.budget+' 点（评价及当地物品折算）');
    const choices=once(grid,'div','action-grid');
    for (const a of v.actions) choices.append(actionButton(a));
  } else {
    const choices=once(grid,'div','action-grid');
    choices.append(button('再出征',()=>reboot(0)),button('去证物换位版',()=>reboot(1),'panel-choice secondary'));
  }
}

function render() {
  const v=shown=view(state);
  $('journal-button').disabled=v.phase!=='explore';
  put('case-number','案件 '+String(v.caseIndex+1).padStart(2,'0')+' / 02');
  put('case-title',v.title);
  put('case-subtitle',v.identity?'已确认被召唤者':'时空管理局 · 外勤记录');
  put('health',v.healthLabel);
  put('status-copy',v.health>=5?'还撑得住。先把手头的案子办完。':v.health>=3?'受了点伤，接下来得省着点力气。':'伤得不轻，别把行动时间耗光。');
  $('portrait').hidden=false;
  $('portrait').src='./assets/portrait.svg';
  $('portrait').dataset.health = v.health>=5?'ok':v.health>=4?'wounded':'critical';
  put('day-phase',v.moment);
  put('time',v.time);
  const clk=$('clock'); if (clk) { clk.max=30; clk.value=v.time; clk.setAttribute('aria-label','剩余行动时间'); }
  put('balance',v.wallet);
  clearTimeout(toastTimer);
  put('toast',v.notice ?? '');
  toastTimer=setTimeout(()=>put('toast',''),4500);
  const a=v.area ?? {};
  const tags=$('scene-tags'); if (tags) tags.replaceChildren();
  if (tags && v.phase==='explore') {
    once(tags,'span','scene-tag',v.moment);
    once(tags,'span','scene-tag',v.identity?'待收尾':'调查中');
  }
  let scene = sceneFile[a.id] ?? ({
    '钟楼广场':'plaza','文书房':'records','钟楼内侧':'belfry','渡口':'ferry','仓房':'warehouse',
  })[a.name] ?? (v.caseIndex===0?'plaza':'ferry');
  const stage=$('scene');
  stage.style.backgroundImage='linear-gradient(180deg, transparent 26%, rgb(14 23 34 / 0.3) 57%, rgb(12 18 26 / 0.97) 100%), url("./assets/'+scene+'.svg")';
  stage.dataset.phase=v.moment;
  stage.dataset.scene=scene;
  const map=$('map'); map.replaceChildren();
  for (const zone of v.areas ?? []) {
    const linked=(v.actions ?? []).find(x=>x.group==='navigate'&&(x.target===zone.id||x.target===zone.name||x.label.includes(zone.name)));
    const mapButton = button(zone.name,()=>linked&&act(linked.id),'map-button'+(zone.current?' current':''));
    if (zone.current) mapButton.setAttribute('aria-current','location');
    mapButton.disabled=!linked || !!linked.disabled || v.phase!=='explore';
    map.append(mapButton);
  }
  const inv=$('inventory'); inv.classList.add('inventory-grid'); inv.replaceChildren();
  const possessions=v.items ?? [];
  if (selectedItem && (!possessions.some(x=>x.id===selectedItem)||v.phase!=='explore')) selectedItem=null;
  let free=9;
  for (const x of possessions) { inv.append(inventoryItem(x)); free-=(x.width ?? 1)*(x.height ?? 1); }
  for (let i=0;i<Math.max(0,free);i++) { const e=once(inv,'span','empty-slot'); e.setAttribute('aria-hidden','true'); }
  const item=possessions.find(x=>x.id===selectedItem);
  $('selection').hidden=!item;
  put('selection',item?item.name+'已选中，查看场景中的目标。':'');
  const ls=$('log'); ls.replaceChildren();
  if (log.length) for (const s of [...log].reverse()) once(ls,'p','',s);
  else if (v.notice) once(ls,'p','',v.notice);
  else once(ls,'p','muted','外勤记录会显示最近的行动结果。');
  if (!readableSave) once(ls,'p','muted','此浏览器当前不能保存进度。');
  const grid=$('actions'); grid.replaceChildren();
  if (v.phase!=='explore') { nonExplore(v); return; }
  put('scene-kicker',v.caseIndex===0?'工单 · 钟楼召唤事件':'工单 · 渡口召唤事件');
  put('scene-title',a.name);
  put('scene-description',a.description);
  grid.classList.add('action-grid');
  const all=v.actions ?? [];
  const actions=item ? all.filter(x=>x.group==='item'&&x.itemId===item.id) : all;
  if (item) {
    if (!actions.length) once(grid,'p','muted','这里没有适合的使用目标。');
    grid.append(button('取消选中',()=>{selectedItem=null;render();},'panel-choice secondary'));
  }
  for (const x of actions) grid.append(actionButton(x));
}

$('journal-button').addEventListener('click',showJournal);
$('help-button').addEventListener('click',showHelp);
$('dialog-close').addEventListener('click',dismiss);
document.addEventListener('keydown',e=>{
  if (e.key==='Escape' && !$("dialog").open && selectedItem) { selectedItem=null; render(); }
});
render();
if (!restored) showBrief();
