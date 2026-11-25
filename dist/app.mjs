import { STORAGE_KEY, saveKeyForProfile, knownProfile, createRun, loadSave, view, dispatch } from './game.mjs';
import { createRenderer } from './webgl.mjs';
import { SCENE, SAFE_SCENE, drawHud, drawDialoguePortrait, drawMainMenu } from './hud-gl.mjs';
import { drawScene } from './scene-gl.mjs';
import { overlayBounds, mainMenuButton } from './ui-logic.mjs';
import {
  SP, drawRivet, drawBrassCorner, drawPlate,
  drawSteampunkButton, drawWaxSeal, drawBureauCrest, drawGearPair
} from './steampunk-ui.mjs';

const canvas = document.getElementById('game');
const W = 1440, H = 810;
const profileParam = new URL(location.href).searchParams.get('reform');
const routeProfile = knownProfile(profileParam) ? profileParam : undefined;
const SAVE_KEY = saveKeyForProfile(routeProfile), HOME_KEY = SAVE_KEY + ':home', SETTINGS_KEY = STORAGE_KEY + ':settings';

let initial, homeMode = null, settings = {reducedMotion: false}, saveAvailable = true;
try {
  const stored = loadSave(localStorage.getItem(SAVE_KEY));
  if (stored?.reform === routeProfile) initial = stored;
  homeMode = localStorage.getItem(HOME_KEY);
  const savedSettings = JSON.parse(localStorage.getItem(SETTINGS_KEY));
  if (savedSettings?.reducedMotion === true) settings.reducedMotion = true;
} catch { saveAvailable = false; }

let state = initial ?? createRun(0, 0, routeProfile), last = view(state), item = null, hits = [], hover = null, keyboard = null,
  dialog = homeMode || (!initial && !routeProfile) ? {kind: 'home'} : phaseDialog(),
  lastPaint = 0, scheduled = false, hudHidden = false, inputReady = false;
if (!initial && routeProfile && !homeMode) persist();

const ui = {selectedItem: null, hover: null, notice: null, inDialogue: false};
const RECT = (x, y, w, h) => ({x, y, w, h});
const inRect = (p, b) => p.x >= b.x && p.y >= b.y && p.x < b.x + b.w && p.y < b.y + b.h;
const pick = (p, list = hits) => p && list.findLast(h => h.hitRects ? h.hitRects.some(b => inRect(p, b)) : inRect(p, h));
const hit = (h) => hits.push(h);
const currentAction = (id) => last.actions.find(a => a.id === id && !a.disabled);
const clearFocus = () => { keyboard = null; hover = null; };
const which = (id) => hover === id || keyboard === id;

let r;
try { r = createRenderer(canvas, {width: W, height: H, onInvalidate: queue}); }
catch (err) {
  canvas.setAttribute('aria-label', '此浏览器未能初始化 WebGL。请检查硬件加速或换用支持 WebGL 的浏览器。');
  canvas.title = canvas.getAttribute('aria-label');
  console.error('WebGL initialization failed', err);
}

const aLabels = {
  help: '外勤手册',
  journal: '调查案卷',
  combat: '现场交手',
  resupply: '关间交接与补给',
  complete: '本轮外勤已结',
  failed: '本轮外勤中止',
};

function change(next) { dialog = next; hits = []; clearFocus(); canvas.style.cursor = 'default'; queue(); }
function phaseDialog() { return last.phase === 'explore' ? null : {kind: last.phase}; }

function visitProfile(profile) {
  if (profile === routeProfile) {
    if (homeMode === 'saved') continueRun(dialog);
    else reset(0);
    return;
  }
  const next = new URL(location.href);
  if (profile) next.searchParams.set('reform', profile); else next.searchParams.delete('reform');
  location.assign(next.href);
}
function reset(seed) {
  state = createRun(seed, last.wallet, routeProfile); last = view(state); item = null; hudHidden = false;
  persist();
  setHome(null);
  change(null);
}
function persist(value = state) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(value)); saveAvailable = true; return true; }
  catch { saveAvailable = false; return false; }
}
function setHome(mode) {
  try {
    if (mode) localStorage.setItem(HOME_KEY, mode);
    else localStorage.removeItem(HOME_KEY);
    homeMode = mode;
    return true;
  } catch { saveAvailable = false; return false; }
}
function pauseToHome(back) {
  if (!persist() || !setHome('saved')) { change({kind: 'menu', back, error: '没能写入存档，尚未离开现场。'}); return; }
  item = null; hudHidden = false; change({kind: 'home'});
}
function continueRun(home) {
  if (!setHome(null)) { change({...home, error: '没能更新本地存档。请检查浏览器设置。'}); return; }
  change(phaseDialog());
}
function abandonRun(back) {
  const cleared = createRun(0, last.wallet, routeProfile);
  if (!persist(cleared) || !setHome('idle')) { change({kind: 'menu', back, error: '没能保存更改。'}); return; }
  state = cleared; last = view(state); item = null; hudHidden = false;
  change({kind: 'home'});
}
function toggleMotion(screen) {
  const next = {reducedMotion: !settings.reducedMotion};
  settings = next;
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    change({...screen, error: null});
  } catch { change({...screen, error: '设置仅在当前页面生效。'}); }
}
function openMenu() {
  if (dialog?.kind === 'home') return;
  if (dialog?.kind === 'menu') { change(dialog.back); return; }
  if (dialog?.kind === 'settings' || dialog?.kind === 'abandon') { change(dialog.returnTo); return; }
  change({kind: 'menu', back: dialog ?? phaseDialog()});
}
function dismiss() {
  if (dialog?.kind === 'menu') change(dialog.back);
  else if (dialog?.kind === 'settings' || dialog?.kind === 'abandon') change(dialog.returnTo);
  else if (dialog?.kind === 'handoff') change({kind: 'resupply'});
  else if (dialog && !['home', 'resupply', 'complete', 'failed', 'combat'].includes(dialog.kind)) change(null);
  else if (item) { item = null; clearFocus(); queue(); }
}
function inputAllowed() { return inputReady && !r?.lost && !r?.gl?.isContextLost(); }

function commit(what, obj = null) {
  const prior = last;
  state = dispatch(state, what); last = view(state); persist();
  if (last.phase === 'combat') { item = null; change({kind: 'combat'}); }
  else if (['complete', 'failed', 'resupply'].includes(last.phase)) { item = null; change({kind: last.phase}); }
  else if (what.type === 'identify') change({kind: 'result', title: '案卷更新', text: last.notice});
  else if (what.id === 'roll') { change({kind: 'result', title: '交锋记录', text: last.notice}); }
  else if (last.area.id !== prior.area.id || prior.phase === 'resupply') { item = null; change(null); }
  else if (what.id === 'wait') change(null);
  else {
    item = null;
    change({
      kind: 'result',
      title: obj?.label ?? '现场记录',
      text: last.notice,
      eye: obj?.dialogue && obj.label,
      portrait: obj?.portrait,
      portraitKind: obj?.portraitKind,
    });
  }
}
function bind(h) { if (h?.id) hit(h); }

function para(s, x, y, w, size = 19, color = SP.parchment, extra = {}) {
  return r.text(s, x, y, {size, color, weight: 500, maxWidth: w, lineHeight: size * 1.5, shadow: true, ...extra});
}

function button(a, label, id, run, {quiet = false, disabled = false, chosen = false, danger = false, compact = false, baseLabel = null, costText = null} = {}) {
  const active = !disabled && which(id);
  drawSteampunkButton(r, a, label, {active, chosen, disabled, quiet, danger, compact, baseLabel, costText});
  if (!disabled) bind({...a, id, label, run});
}

function sectionRule(x, y, w, label) {
  r.line(x, y + 8, x + 22, y + 8, SP.brassDim, 1.2);
  r.text(label, x + 30, y - 1, {size: 13, color: SP.brass, weight: 700, shadow: true});
  const lw = (r.measure(label, {size: 13, weight: 700}) || 80);
  r.line(x + 38 + lw, y + 8, x + w, y + 8, SP.brassLo, 1.2);
}

/** 4-tier Steampunk modal frame: dispatch | context | dossier | utility */
function panel(a, title, kicker = '时空管理局／外勤档案', closable = true, tier = 'dossier', now = 0) {
  const configs = {
    dispatch: {
      cut: 12, top: '#221d1c', bottom: '#15141a', border: SP.brass, accent: SP.brassHi,
      headerHeight: 82, headerTop: '#36251c', headerBottom: '#231915',
    },
    context: {
      cut: 9, top: '#21222a', bottom: '#16181f', border: SP.brassDim, accent: SP.brass,
      headerHeight: 78, headerTop: '#2c2421', headerBottom: '#1f1b1c',
    },
    dossier: {
      cut: 10, top: '#251f1d', bottom: '#17151a', border: SP.brass, accent: SP.brassHi,
      headerHeight: 80, headerTop: '#38271e', headerBottom: '#251a15',
    },
    caution: {
      cut: 10, top: '#271c1d', bottom: '#171316', border: SP.waxHi, accent: SP.danger,
      headerHeight: 80, headerTop: '#4a1f1e', headerBottom: '#2d1516',
    },
    utility: {
      cut: 9, top: '#1f232b', bottom: '#14171e', border: SP.brassDim, accent: SP.verdigrisMid,
      headerHeight: 78, headerTop: '#292e38', headerBottom: '#1d212a',
    },
  };
  const cfg = configs[tier] ?? configs.dossier;
  drawPlate(r, a, cfg);
  drawBrassCorner(r, a.x + 2, a.y + 2, 1, 1, 16, cfg.border);
  drawBrassCorner(r, a.x + a.w - 2, a.y + 2, -1, 1, 16, cfg.border);
  drawBrassCorner(r, a.x + 2, a.y + a.h - 2, 1, -1, 16, cfg.border);
  drawBrassCorner(r, a.x + a.w - 2, a.y + a.h - 2, -1, -1, 16, cfg.border);

  // Subtle mechanical accent in top-right header area
  if (tier === 'dispatch') {
    drawBureauCrest(r, a.x + a.w - 54, a.y + 42, 23, now, settings.reducedMotion);
  } else if (tier === 'dossier' && !closable) {
    drawGearPair(r, a.x + a.w - 64, a.y + 42, 18, 12, now, settings.reducedMotion, 0.25);
  }

  // Engraved header kicker & serif title
  r.rect(a.x + 24, a.y + 18, 3, 46, tier === 'caution' ? SP.danger : SP.brassHi);
  r.text(kicker, a.x + 36, a.y + 14, {size: 13, color: tier === 'caution' ? SP.danger : SP.brassHi, weight: 700, shadow: true});
  r.text(title, a.x + 36, a.y + 36, {
    size: 27,
    color: SP.parchment,
    weight: 760,
    maxWidth: a.w - 132,
    serif: true,
    shadow: true,
  });

  if (closable) {
    button(RECT(a.x + a.w - 78, a.y + 22, 54, 36), '关闭', 'modal-close', dismiss, {quiet: true, compact: true});
  }
}

function actionButtons(actions, a, y, idPrefix, run) {
  const cols = actions.length > 1 ? 2 : 1, ww = (a.w - 52 - 12 * (cols - 1)) / cols;
  actions.forEach((s, i) => button(
    RECT(a.x + 26 + (ww + 12) * (i % cols), y + 47 * Math.floor(i / cols), ww, 40),
    s.label + (s.cost ? ' · ' + s.cost + ' 时' : ''),
    idPrefix + s.id,
    () => run(s),
    {disabled: s.disabled, baseLabel: s.label, costText: s.cost ? '· ' + s.cost + ' 时' : null}
  ));
}

function hotspot(target) {
  if (!target.actions?.length) return;
  change({kind: 'inspect', target});
}
function showJournal() { change({kind: 'journal', index: Math.max(0, last.evidence.length - 1), suspect: null}); }

function doHud(h) {
  if (h.id === 'journal') { if (last.phase === 'explore') showJournal(); return; }
  if (h.id === 'menu') { openMenu(); return; }
  if (h.id === 'weapon') { change({kind: 'weapon'}); return; }
  if (h.id === 'help') { change({kind: 'help'}); return; }
  if (h.id.startsWith('item:')) {
    item = item === h.itemId ? null : h.itemId ?? h.id.slice(5);
    clearFocus(); queue(); return;
  }
  const id = h.actionId ?? (h.id.startsWith('action:') ? h.id.slice(7) : '');
  if (!id) return;
  const a = currentAction(id); if (!a) return;
  if (id === 'wait') change({kind: 'inspect', target: {label: '行动钟', description: '暂留原处，时间会继续向前走。', actions: [a]}});
  else if (a.group === 'navigate') change({kind: 'inspect', target: {label: a.label, description: a.detail, actions: [a]}});
}

function reportText(reports) { return reports.map(o => o.title + '：' + o.grade).join('　'); }

function drawJournal(a, d) {
  const x = a.x + 26, w = a.w - 52;
  const proof = last.evidence[d.index];

  // Top guidance & rule status
  para(
    last.identity
      ? '身份已确认，可回到主要区域选择收尾。'
      : last.identitySourcesRequired > 1
        ? '选择人选和一条身份事实，案卷须能从 ' + last.identitySourcesRequired + ' 处独立来源佐证。'
        : '选择一条已收录的证据，再选择被召唤者。',
    x, a.y + 92, w, 17, SP.parchmentSoft
  );

  // Recessed parchment-ledger evidence card
  const card = RECT(x, a.y + 130, w, 162);
  r.chamferRect(card.x, card.y, card.w, card.h, 6, '#1a1719', 0.96);
  r.gradRect(card.x + 4, card.y + 2, card.w - 8, card.h - 4, '#241e1c', '#181518', 0.96, 0.96);
  r.chamferOutline(card.x, card.y, card.w, card.h, 6, SP.brassDim, 1.4);
  // Subtle ledger lines
  for (let ly = card.y + 72; ly < card.y + card.h - 10; ly += 26) {
    r.line(card.x + 16, ly, card.x + card.w - 16, ly, '#332924', 1, 0.7);
  }

  if (proof) {
    const isFact = proof.kind === 'fact';
    const badge = isFact ? '确定事实' : '人物说法';
    const source = proof.sourceLabel;

    // Color-coded stamp pill
    const pill = RECT(x + 16, a.y + 141, 78, 22);
    r.chamferRect(pill.x, pill.y, pill.w, pill.h, 4, isFact ? SP.verdigrisDark : '#452b22', 0.96);
    r.chamferOutline(pill.x, pill.y, pill.w, pill.h, 4, isFact ? SP.verdigrisHi : SP.amber, 1.2);
    r.text(badge, pill.x + pill.w / 2, pill.y + 2, {
      size: 13,
      color: isFact ? SP.verdigrisHi : SP.amberHi,
      weight: 720,
      align: 'center',
    });

    if (source) {
      r.text('来源：' + source, x + 106, a.y + 143, {size: 14, color: SP.brassHi, weight: 650, shadow: true});
    }
    r.text((d.index + 1) + '／' + last.evidence.length, x + w - 16, a.y + 143, {
      size: 14,
      color: SP.parchmentMuted,
      weight: 650,
      align: 'right',
      mono: true,
    });
    r.text(proof.title, x + 16, a.y + 170, {
      size: 20,
      color: SP.parchment,
      weight: 720,
      maxWidth: w - 32,
      serif: true,
      shadow: true,
    });
    para(proof.text, x + 16, a.y + 202, w - 32, 16.5, SP.parchmentSoft);
  } else {
    para('还没有材料。你可以调查场景中的物件、与人物交谈，或对需要比对的目标使用回声夹。', x + 16, a.y + 158, w - 32, 17.5, SP.parchmentMuted);
  }

  // Folio pager controls
  button(RECT(x, a.y + 302, 120, 38), '上一条', 'proof-prev', () => change({...d, index: d.index - 1}), {quiet: true, disabled: d.index <= 0, compact: true});
  button(RECT(x + 130, a.y + 302, 120, 38), '下一条', 'proof-next', () => change({...d, index: d.index + 1}), {quiet: true, disabled: d.index >= last.evidence.length - 1, compact: true});

  if (last.identity) {
    drawWaxSeal(r, a.x + a.w - 64, a.y + 422, 26, '核');
    return;
  }

  sectionRule(x, a.y + 356, w, '确认对象');
  // Preserve exact suspect & confirm hit geometry verified by smoke tests!
  for (let i = 0; i < last.suspects.length; i++) {
    const c = last.suspects[i];
    button(RECT(x + i * 164, a.y + 383, 153, 39), c.name, 'suspect:' + c.id, () => change({...d, suspect: c.id}), {chosen: d.suspect === c.id});
  }
  button(
    RECT(x + w - 221, a.y + 447, 221, 44),
    '提交身份与当前证据',
    'identify-confirm',
    () => commit({type: 'identify', suspectId: d.suspect, evidenceId: proof.id}),
    {disabled: !(proof && d.suspect)}
  );
}

function drawHomeBackdrop(now) {
  r.gradRect(0, 0, W, H, '#0c0e14', '#161419', 0.72, 0.8);
  // Subtle blueprint brass framing around outer viewport
  r.outline(28, 28, W - 56, H - 56, SP.brassDim, 1, 0.28);
  r.outline(36, 36, W - 72, H - 72, SP.brassLo, 1, 0.18);
  drawGearPair(r, 118, 128, 48, 30, now, settings.reducedMotion, 0.14);
  drawGearPair(r, W - 156, H - 140, 56, 34, now, settings.reducedMotion, 0.14);
}

function popup(current, now) {
  if (!current) return;
  const k = current.kind;
  const phase = ['resupply', 'complete', 'failed', 'combat'].includes(k);
  const context = k === 'inspect' || k === 'result';
  const a = overlayBounds(k, current);

  // Tier-specific atmospheric backdrop veil
  if (k === 'home') {
    drawHomeBackdrop(now);
  } else {
    r.rect(0, 0, W, H, '#0d0e14', context ? 0.36 : 0.66);
  }

  if (current.eye || current.target?.dialogue) {
    drawDialoguePortrait(r, {
      inDialogue: true,
      dialogueLabel: current.eye ?? current.target.label,
      dialoguePortrait: current.portrait ?? current.target?.portrait,
      portraitKind: current.portraitKind ?? current.target?.portraitKind,
    });
  }

  hits = [];
  const title = k === 'inspect' ? current.target.label
    : k === 'result' ? current.title
      : k === 'handoff' ? '确认关间安排'
        : ({home: '异世界召唤？禁止！', menu: '主菜单', settings: '设置', abandon: '放弃本轮？', weapon: '万用雨伞'})[k] ?? aLabels[k] ?? '外勤记录';
  const canClose = !phase && k !== 'home';
  const tier = k === 'home' ? 'dispatch'
    : context ? 'context'
      : k === 'abandon' || k === 'failed' ? 'caution'
        : ['menu', 'settings', 'weapon', 'help'].includes(k) ? 'utility'
          : 'dossier';
  const kicker = context ? '现场交互'
    : k === 'home' ? '时空管理局 · 外勤调度台'
      : k === 'weapon' ? '外勤装具 · 分类一览'
        : k === 'menu' || k === 'settings' || k === 'abandon' ? '外勤终端 · 系统控制'
          : '时空管理局／外勤档案';

  panel(a, title, kicker, canClose, tier, now);

  const x = a.x + 26, w = a.w - 52, y = a.y + 96;

  if (k === 'home') {
    para(
      routeProfile ? '《改革》试玩：每个版本各自保存，不会替换原型 0.1 的调查。' : '外勤工单等着你。查清谁被召来，再决定怎么处理。',
      x, y + 6, w - 36, 21, SP.parchment
    );
    para(
      current.error ?? '点发光的目标展开行动；有些线索只在选中回声夹后显形。',
      x, y + 58, w, 16, current.error ? SP.danger : SP.parchmentMuted
    );

    sectionRule(x, a.y + 188, w, 'v0.2 试办改革');
    for (const [p, name] of [['justice', '正义感'], ['wary', '多疑']]) {
      const own = routeProfile === p;
      const label = own ? (homeMode === 'saved' ? '继续试玩 · ' : '重新试玩 · ') : '试办改革 · ';
      button(mainMenuButton(k, 'reform-' + p), label + name, 'home-reform-' + p, () => visitProfile(p), {chosen: own});
    }

    sectionRule(x, a.y + 278, w, '原型 0.1');
    if (routeProfile) {
      button(mainMenuButton(k, 'new'), '返回原型 0.1', 'home-legacy', () => visitProfile(), {quiet: true});
    } else if (homeMode === 'saved') {
      button(mainMenuButton(k, 'continue'), '继续调查', 'home-continue', () => continueRun(current));
    } else {
      button(mainMenuButton(k, 'new'), '原型 0.1 · 开始调查', 'home-new', () => reset(0));
      button(mainMenuButton(k, 'alternate'), '证物换位版', 'home-alternate', () => reset(1), {quiet: true});
    }
    button(mainMenuButton(k, 'settings'), '设置', 'home-settings', () => change({kind: 'settings', returnTo: current}), {quiet: true});
    drawWaxSeal(r, a.x + a.w - 56, a.y + a.h - 54, 24, '局');
  } else if (k === 'menu') {
    para(current.error ?? '现场已暂停。返回调查不会消耗行动时间。', x, y + 10, w, 19, current.error ? SP.danger : SP.parchmentSoft);
    button(mainMenuButton(k, 'resume'), '返回调查', 'menu-resume', () => change(current.back), {quiet: true});
    button(mainMenuButton(k, 'save-home'), '保存并返回主菜单', 'menu-save-home', () => pauseToHome(current.back));
    button(mainMenuButton(k, 'settings'), '设置', 'menu-settings', () => change({kind: 'settings', returnTo: current}), {quiet: true});
    button(mainMenuButton(k, 'abandon'), '放弃本轮', 'menu-abandon', () => change({kind: 'abandon', returnTo: current}), {quiet: true, danger: true, disabled: last.phase === 'complete' || last.phase === 'failed'});

    const tipBox = RECT(x, a.y + 294, w, 46);
    r.chamferRect(tipBox.x, tipBox.y, tipBox.w, tipBox.h, 5, '#161920', 0.88);
    r.chamferOutline(tipBox.x, tipBox.y, tipBox.w, tipBox.h, 5, SP.brassLo, 1);
    para('H 显示／隐藏现场界面　·　Esc 关闭当前浮窗', tipBox.x + 16, tipBox.y + 11, tipBox.w - 32, 16, SP.parchmentMuted);

    if (routeProfile) {
      button(mainMenuButton(k, 'legacy'), '返回原型 0.1', 'menu-legacy', () => {
        if (!persist()) { change({...current, error: '没能保存试玩进度，尚未离开。'}); return; }
        visitProfile();
      }, {quiet: true});
    }
  } else if (k === 'settings') {
    para(current.error ?? '关闭脉动后，互动目标仍保留光环与标签。', x, y + 14, w, 19, current.error ? SP.danger : SP.parchmentSoft);
    const mb = mainMenuButton(k, 'reduced-motion');
    button(mb, '减少光效动画：' + (settings.reducedMotion ? '开' : '关'), 'settings-reduced-motion', () => toggleMotion(current), {chosen: settings.reducedMotion});
    // Indicator lamp beside toggle
    r.circle(mb.x + mb.w + 26, mb.y + mb.h / 2, 7, SP.void, 0.8);
    r.circle(mb.x + mb.w + 26, mb.y + mb.h / 2, 4.8, settings.reducedMotion ? SP.verdigrisHi : SP.brassLo);
    button(mainMenuButton(k, 'back'), '返回', 'settings-back', dismiss, {quiet: true});
  } else if (k === 'abandon') {
    para('本轮的行动和案卷将结束，已经取得的局外货币会保留。', x, y + 16, w, 21, SP.parchment);
    button(mainMenuButton(k, 'confirm'), '确认放弃本轮', 'abandon-confirm', () => abandonRun(current.returnTo.back), {danger: true});
    button(mainMenuButton(k, 'cancel'), '取消', 'abandon-cancel', dismiss, {quiet: true});
  } else if (k === 'weapon') {
    // Blueprint grid box behind armament categories
    const sch = RECT(x, y + 48, w, 174);
    r.rect(sch.x, sch.y, sch.w, sch.h, '#142026', 0.92);
    for (let yy = sch.y + 22; yy < sch.y + sch.h; yy += 22) r.line(sch.x, yy, sch.x + sch.w, yy, '#223840', 1, 0.6);
    for (let xx = sch.x + 28; xx < sch.x + sch.w; xx += 28) r.line(xx, sch.y, xx, sch.y + sch.h, '#223840', 1, 0.6);
    r.outline(sch.x, sch.y, sch.w, sch.h, SP.verdigris, 1.4);

    para('角色武器与能力', x, y + 8, w, 21, SP.brassHi, {serif: true});
    const entries = ['致命武器攻击', '非致命武器攻击', '技能', '魔法'];
    entries.forEach((label, i) => {
      button(
        RECT(x + 14 + (i % 2) * 334, y + 72 + Math.floor(i / 2) * 62, 318, 46),
        label + ' · 待定',
        'weapon-category-' + i,
        () => {},
        {disabled: true}
      );
    });
    para('仅显示分类。具体动作与规则待定。', x, y + 240, w, 18, SP.parchmentMuted);
  } else if (k === 'inspect') {
    const obj = current.target, filtered = obj.actions.map(act => currentAction(act.id) ?? {...act, disabled: true});
    const descBox = RECT(x, y + 2, w, 114);
    r.chamferRect(descBox.x, descBox.y, descBox.w, descBox.h, 5, '#171920', 0.82);
    r.chamferOutline(descBox.x, descBox.y, descBox.w, descBox.h, 5, SP.brassLo, 1);
    para(obj.description || '确认后执行互动；离开不消耗时间。', descBox.x + 14, descBox.y + 12, descBox.w - 28, 19.5, SP.parchment);
    // Exact test-verified action confirmation button offset: y + 136 = a.y + 232
    actionButtons(filtered, a, y + 136, 'confirm:', s => commit({type: 'act', id: s.id}, obj));
  } else if (k === 'result') {
    const resBox = RECT(x, y + 4, w, 144);
    r.chamferRect(resBox.x, resBox.y, resBox.w, resBox.h, 5, '#171920', 0.85);
    r.chamferOutline(resBox.x, resBox.y, resBox.w, resBox.h, 5, SP.brassDim, 1.2);
    para(current.text ?? '', resBox.x + 14, resBox.y + 12, resBox.w - 28, 19.5, SP.parchment);
    button(RECT(x, y + 166, 180, 42), '返回现场', 'result-back', () => change(null));
  } else if (k === 'journal') {
    drawJournal(a, current);
  } else if (k === 'help') {
    const tips = [
      '点场景里泛金光的人物、物件或出口，确认后才会行动。地图也可以用来前往相邻区域。',
      '有些线索不会发光，也没有悬停提示。选中手提箱里的回声夹，可以看到特定可调查位置。',
      'Tab 切换可见目标，Enter 确认，Esc 关闭窗口或取消选中的道具。看案卷不会耗时。',
    ];
    tips.forEach((txt, i) => {
      const ty = y + 6 + i * 74;
      drawRivet(r, x + 8, ty + 14, 4.5, true);
      para(txt, x + 24, ty, w - 24, 18.5, SP.parchment);
    });
    para(saveAvailable ? '当前浏览器自动保存进度。' : '当前浏览器无法保存进度。', x, y + 242, w, 17, SP.parchmentMuted);
    button(RECT(x, y + 312, 220, 44), '回到现场', 'help-return', () => change(null));
  } else if (k === 'combat') {
    const cBox = RECT(x, y + 4, w, 128);
    r.chamferRect(cBox.x, cBox.y, cBox.w, cBox.h, 6, '#1a1518', 0.9);
    r.chamferOutline(cBox.x, cBox.y, cBox.w, cBox.h, 6, SP.waxHi, 1.4);
    para(last.notice, cBox.x + 16, cBox.y + 14, cBox.w - 32, 20, SP.parchment);

    // Visual status bar: Guard stance blocks
    const guardLeft = Math.max(0, last.guard ?? 0);
    r.text('守卫状态', x, y + 152, {size: 14, color: SP.brassHi, weight: 700});
    for (let i = 0; i < 4; i++) {
      const gx = x + 78 + i * 28, gy = y + 153;
      r.rect(gx, gy, 22, 14, i < guardLeft ? SP.waxHi : '#292226');
      r.outline(gx, gy, 22, 14, SP.brassDim, 1);
    }
    para('你与守卫依次掷骰，倒地会损失行动时间，不会直接失败。', x, y + 186, w, 17.5, SP.parchmentMuted);
    actionButtons(last.actions, a, y + 256, 'combat:', s => commit({type: 'act', id: s.id}));
  } else if (k === 'resupply') {
    const o = last.reports.at(-1);
    para(reportText(last.reports), x, y + 4, w - 90, 22, SP.brassHi, {serif: true});
    if (o?.grade) drawWaxSeal(r, a.x + a.w - 58, y + 32, 26, o.grade);

    const sumBox = RECT(x, y + 46, w - 92, 114);
    r.chamferRect(sumBox.x, sumBox.y, sumBox.w, sumBox.h, 6, '#1a1719', 0.9);
    r.chamferOutline(sumBox.x, sumBox.y, sumBox.w, sumBox.h, 6, SP.brassLo, 1.2);
    para(o?.summary ?? '', sumBox.x + 14, sumBox.y + 12, sumBox.w - 28, 18.5, SP.parchment);

    const budBox = RECT(x, y + 174, w, 46);
    r.chamferRect(budBox.x, budBox.y, budBox.w, budBox.h, 5, '#251e18', 0.95);
    r.chamferOutline(budBox.x, budBox.y, budBox.w, budBox.h, 5, SP.brassDim, 1.2);
    para('补给点数 ' + last.budget + '。回局须交回当地物品，直行则保留。', budBox.x + 14, budBox.y + 10, budBox.w - 28, 17.5, SP.brassHi);

    // Exact test-verified resupply button row: y + 244 = a.y + 340
    actionButtons(last.actions, a, y + 244, 'resupply:', s => change({kind: 'handoff', selected: s}));
  } else if (k === 'handoff') {
    const dBox = RECT(x, y + 8, w, 184);
    r.chamferRect(dBox.x, dBox.y, dBox.w, dBox.h, 6, '#1a1719', 0.92);
    r.chamferOutline(dBox.x, dBox.y, dBox.w, dBox.h, 6, SP.brass, 1.4);
    r.text(current.selected.label, dBox.x + 18, dBox.y + 16, {size: 20, color: SP.brassHi, weight: 740, serif: true, shadow: true});
    r.line(dBox.x + 16, dBox.y + 48, dBox.x + dBox.w - 16, dBox.y + 48, SP.brassLo, 1);
    para(current.selected.detail, dBox.x + 18, dBox.y + 62, dBox.w - 36, 20, SP.parchment);

    // Exact test-verified handoff confirm button: y + 254 = a.y + 350
    button(RECT(x, y + 254, 280, 44), '确认' + current.selected.label, 'handoff-confirm', () => commit({type: 'act', id: current.selected.id}));
    button(RECT(x + 292, y + 254, 200, 44), '返回比较', 'handoff-back', () => change({kind: 'resupply'}), {quiet: true});
  } else if (k === 'complete' || k === 'failed') {
    para(reportText(last.reports) || '本轮没有结案。', x, y + 10, w - 90, 21, SP.brassHi, {serif: true});
    const lastGrade = last.reports.at(-1)?.grade;
    drawWaxSeal(r, a.x + a.w - 58, y + 36, 26, k === 'failed' ? '止' : lastGrade || '结');

    para(k === 'failed' ? '行动时间耗尽，未结案件不计奖励。' : '两起召唤事件已处理。', x, y + 60, w - 90, 19.5, SP.parchment);

    const ledger = RECT(x, y + 114, w, 72);
    r.chamferRect(ledger.x, ledger.y, ledger.w, ledger.h, 6, '#1c1818', 0.95);
    r.chamferOutline(ledger.x, ledger.y, ledger.w, ledger.h, 6, SP.brass, 1.4);
    para('本轮入账：' + (last.award ?? 0) + '　局外货币余额：' + last.wallet, ledger.x + 18, ledger.y + 21, ledger.w - 36, 20.5, SP.brassGleam);

    button(RECT(x, y + 258, 207, 50), '再次出征', 'restart', () => reset(last.seed));
    if (!last.reform) button(RECT(x + 222, y + 258, 207, 50), '试试证物换位版', 'alt-restart', () => reset(1), {quiet: true});
    button(RECT(x + 444, y + 258, 207, 50), '返回主菜单', 'finish-home', () => { setHome('idle'); change({kind: 'home'}); }, {quiet: true});
  }
}

function paint(now) {
  if (!r || r.lost || r.gl?.isContextLost()) { hits = []; inputReady = false; return; }
  inputReady = false; hits = [];
  if (!r.begin('#111319')) return;
  const viewHover = dialog ? null : (hover ?? keyboard);
  Object.assign(ui, {
    selectedItem: item,
    hover: viewHover,
    notice: last.notice,
    inDialogue: !!(dialog?.target?.dialogue || dialog?.eye),
    reducedMotion: settings.reducedMotion,
  });
  const world = drawScene(r, SCENE, last, item, now, viewHover?.startsWith('scene:') ? viewHover.slice(6) : viewHover, SAFE_SCENE, settings) ?? [];
  if (last.phase === 'explore') {
    for (const obj of world) {
      bind({...obj, id: 'scene:' + obj.id, label: obj.label, hidden: obj.mode === 'hidden', run: () => hotspot(obj)});
    }
  }
  if (!hudHidden && dialog?.kind !== 'home') drawHud(r, last, ui, bind, now);
  if (!dialog && last.phase !== 'explore') dialog = phaseDialog();
  if (dialog) {
    popup(dialog, now);
    if (!hudHidden && !['home', 'settings', 'abandon'].includes(dialog.kind)) {
      drawMainMenu(r, {...ui, hover: hover ?? keyboard}, bind);
    }
  }
  const focus = keyboard && hits.find(h => h.id === keyboard);
  if (focus && !focus.hidden) r.outline(focus.x, focus.y, focus.w, focus.h, SP.brassGleam, 2);
  r.end();
  inputReady = !r.lost && !r.gl?.isContextLost();
}

function queue() {
  if (!scheduled) { scheduled = true; requestAnimationFrame(frame); }
}
function frame(ms) {
  scheduled = false;
  if (!lastPaint || ms - lastPaint >= 25) { lastPaint = ms; paint(ms / 1000); }
  queue();
}
function keyStep(dir) {
  const visible = hits.filter(h => !h.hidden);
  if (!visible.length) return;
  const n = visible.findIndex(h => h.id === keyboard);
  keyboard = visible[(n < 0 ? (dir === 1 ? 0 : visible.length - 1) : (n + dir + visible.length) % visible.length)].id;
  hover = null;
}
function fire(h) {
  if (h && inputAllowed()) {
    keyboard = null; hover = null;
    if (h.run) h.run(); else doHud(h);
    queue();
  }
}

canvas.addEventListener('pointermove', e => {
  if (!inputAllowed()) return;
  const h = pick(r.toLogical(e));
  hover = h?.hidden ? null : h?.id ?? null;
  canvas.style.cursor = hover ? 'pointer' : 'default';
});
canvas.addEventListener('pointerleave', () => { hover = null; canvas.style.cursor = 'default'; });
canvas.addEventListener('pointerup', e => {
  if (inputAllowed() && e.button === 0) {
    canvas.focus({preventScroll: true});
    fire(pick(r.toLogical(e)));
  }
});
window.addEventListener('keydown', e => {
  if (!inputAllowed()) return;
  if (e.key.toLowerCase() === 'h' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    hudHidden = !hudHidden; hits = []; clearFocus(); canvas.style.cursor = 'default'; queue();
  } else if (e.key.toLowerCase() === 'm' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    openMenu();
  } else if (e.key === 'Tab') {
    e.preventDefault(); keyStep(e.shiftKey ? -1 : 1);
  } else if (e.key === 'Enter' || e.key === ' ') {
    const h = hits.find(k => k.id === keyboard);
    if (h) { e.preventDefault(); fire(h); }
  } else if (e.key === 'Escape') {
    dismiss();
  }
});
canvas.addEventListener('webglcontextlost', () => {
  inputReady = false; hits = []; clearFocus(); canvas.style.cursor = 'default';
});

if (r) { canvas.focus({preventScroll: true}); queue(); }
