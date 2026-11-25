import { SP, drawSteamPlume, drawRivet } from './steampunk-ui.mjs';

/** Intrinsic world-scene hit geometry; positions are normalized within the rendered scene. */
const sceneFiles = {
  square: 'plaza', office: 'records', tower: 'belfry', pier: 'ferry', store: 'warehouse',
};
const imageURLs = Object.fromEntries(Object.entries(sceneFiles).map(([area, file]) => [
  area, new URL('./assets/' + file + '.svg', import.meta.url).href,
]));
const object = (id, label, description, kind, u, v, actions, mode = 'visible') =>
  ({id, label, description, kind, u, v, actions, mode});
const scenes = {
  square: [
    object('office-door', '文书房', '半掩的房门通往文书房。', 'door', .13, .44, ['go-office']),
    object('tower-door', '钟楼内侧', '一道石阶通向铜钟下面。', 'door', .86, .43, ['go-tower']),
    object('magistrate', '执政官', '灰金刺绣罩衣。他正在向围观者解释召唤的来由。', 'official', .24, .73, ['talk-official', 'press']),
    object('miya', '弥娅', '临时钟匠，袖口还沾着修钟用的铜粉。', 'worker', .48, .76, ['talk-miya', 'compare-miya']),
    object('ino', '伊诺', '城中抄写员，佩着写有「异客」的胸牌。', 'clerk', .74, .73, ['talk-ino', 'compare-ino']),
    object('register-board', '公示架', '一册登记簿摊开在公示架上。', 'notice', .64, .43, ['inspect-register']),
    object('case-table', '结案文书', '身份已确认。在这里决定召唤事件的收尾方式。', 'folder', .91, .80, ['ideal', 'compromise', 'forced', 'fight']),
  ],
  office: [
    object('square-door', '返回广场', '顺原路回到钟楼广场。', 'door', .12, .51, ['go-square']),
    object('register-desk', '登记簿', '文书房里的卷册记录着当班和召唤。', 'book', .48, .68, ['inspect-register']),
    object('transfer-note', '交接便条', '桌上摊着一张交接用的纸条。', 'book', .48, .68, ['inspect-note']),
    object('copper-key', '铜纹钥', '翻过案边，发现了落在阴影里的铜纹钥。', null, .76, .67, ['take-key'], 'hidden'),
  ],
  tower: [
    object('square-door', '返回广场', '顺石阶返回钟楼广场。', 'door', .14, .53, ['go-square']),
    object('tower-echo', '召唤残响', '回声夹使召唤余响显形；可以采集现场痕迹。', 'plinth', .53, .67, ['scan-echo'], 'tool'),
  ],
  pier: [
    object('warehouse-door', '前往仓房', '从栈桥渡口通往仓房；有工具可走近门。', 'door', .86, .43, ['go-store']),
    object('ferry-sign', '渡口告示', '一张新贴的告示向来往行人说明召唤的事。', 'notice', .19, .53, ['inspect-sign']),
    object('shipwright', '修船人', '手边是一袋受潮的工具，没带货运凭据。', 'worker', .37, .76, ['talk-shipwright', 'compare-shipwright']),
    object('merchant', '货主', '正在清点船货，在本地的收货名册上有姓名。', 'clerk', .65, .74, ['compare-merchant']),
    object('case-table', '结案文书', '确认身份之后，可以安排落脚或送返。', 'folder', .89, .80, ['ideal', 'compromise']),
  ],
  store: [
    object('pier-door', '返回渡口', '回到渡口，找在场的人比对线索。', 'door', .13, .52, ['go-pier']),
    object('warehouse-echo', '召唤残响', '回声夹使手推车附近的召唤残响显形。', 'crate', .60, .65, ['scan-echo'], 'tool'),
  ],
};
const guard = object('guard', '钟楼守卫', '盾牌拦在路中央。行动前确认要掷骰交手。', 'guard', .53, .73, ['roll']);

function sceneObjects(view) {
  if (view.phase === 'combat') return [guard];
  if (view.phase !== 'explore') return [];
  return [...(scenes[view.area?.id] ?? []), ...(view.authoredHotspots ?? [])];
}
function boundsOf(bounds, obj) {
  const {x, y, w, h} = bounds;
  return {cx: x + obj.u * w, cy: y + obj.v * h, unit: Math.min(w / 800, h / 500) || 1};
}
function getActions(obj, view, selectedItem) {
  return (view.actions ?? []).filter(a =>
    obj.actions.includes(a.id) &&
    (a.group !== 'item' || selectedItem === a.itemId)
  );
}
function hittable(obj, actions) {
  return actions.some(a => !a.disabled);
}
function markerMode(obj, actions) {
  if (obj.mode !== 'visible') return obj.mode;
  return actions.some(a => a.group === 'item' && !a.disabled) ? 'tool' : 'visible';
}

function tagBounds(bounds, cx, cy, unit, obj, isTool, over = false) {
  const character = ['official', 'worker', 'clerk', 'guard'].includes(obj.kind);
  const top = character ? cy - 102 * unit : cy - 60 * unit;
  const padX = isTool ? 20 : 14;
  const chipW = Math.min(148, Math.max(62, [...obj.label].length * 14.5 + padX * 2)) * unit;
  const chipH = 25 * unit;
  const lift = 3 * unit;
  const minX = bounds.x + 2;
  const maxX = Math.max(minX, bounds.x + bounds.w - chipW - 2);
  const bx = Math.min(maxX, Math.max(minX, cx - chipW / 2));
  const minTop = bounds.y + lift + 2;
  const restY = Math.max(minTop, top);
  const by = restY - (over ? lift : 0);
  return {
    x: bx, y: by, w: chipW, h: chipH, cx: bx + chipW / 2,
    hit: {x: bx, y: restY - lift, w: chipW, h: chipH + lift + 5 * unit},
  };
}

export function hotspots(bounds, view, selectedItem) {
  const found = [];
  for (const obj of sceneObjects(view)) {
    const actions = getActions(obj, view, selectedItem);
    if (!hittable(obj, actions)) continue;
    const {cx, cy, unit} = boundsOf(bounds, obj);
    const character = ['official', 'worker', 'clerk', 'guard'].includes(obj.kind);
    const ww = (character ? 78 : obj.mode === 'hidden' ? 40 : 74) * unit;
    const hh = (character ? 116 : obj.mode === 'hidden' ? 36 : 82) * unit;
    const mode = markerMode(obj, actions);
    const body = {
      x: cx - ww / 2,
      y: cy - (character ? 96 : obj.mode === 'hidden' ? 24 : 56) * unit,
      w: ww, h: hh,
    };
    const tag = obj.mode === 'hidden' ? null : tagBounds(bounds, cx, cy, unit, obj, mode === 'tool', false);
    found.push({
      id: obj.id,
      ...body,
      ...(tag ? {tagRect: tag.hit, hitRects: [body, tag.hit]} : {}),
      label: obj.label,
      description: obj.description,
      actions,
      mode,
      dialogue: character && obj.kind !== 'guard',
      portraitKind: character ? obj.kind : null,
    });
  }
  return found;
}

const people = {
  official: {shadow: '#272432', coat: '#524956', trim: '#d5a85e', accent: '#8e3633', skin: '#e8bf9c', hair: '#6c6870', hat: '#1e2030'},
  worker:   {shadow: '#1e303b', coat: '#3c616a', trim: '#c89a5b', accent: '#7ec6ba', skin: '#dca782', hair: '#30242c', hat: '#3d474d'},
  clerk:    {shadow: '#2e222e', coat: '#5e3d49', trim: '#d4b386', accent: '#c98d78', skin: '#cca084', hair: '#2c222a', hat: '#43303a'},
  guard:    {shadow: '#283240', coat: '#4c5766', trim: '#d8ab62', accent: '#8798a3', skin: '#bd8a73', hair: '#5c666d', hat: '#7d8a96'},
};

function drawCharacterSprite(r, kind, x, y, s) {
  const p = people[kind];
  const P = (pts, col, a = 1) => r.poly(pts.map(([dx, dy]) => [x + dx * s, y + dy * s]), col, a);
  const R = (dx, dy, w, h, col, a = 1) => r.rect(x + dx * s, y + dy * s, w * s, h * s, col, a);
  const C = (dx, dy, rad, col, a = 1) => r.circle(x + dx * s, y + dy * s, rad * s, col, a);

  // Soft ground shadow
  r.ellipse(x, y + 1 * s, 26 * s, 7 * s, '#07090d', 0.72);

  // Boots & trousers
  R(-13, -24, 10, 22, p.shadow);
  R(4, -24, 10, 22, p.shadow);
  P([[-16, -4], [-2, -4], [-2, 1], [-17, 1]], '#1a1516');
  P([[3, -4], [17, -4], [18, 1], [3, 1]], '#1a1516');

  // Layered Victorian long coat / mantle silhouette
  P([[-18, -56], [18, -56], [24, -14], [-24, -14]], p.shadow);
  P([[-15, -55], [15, -55], [19, -18], [-19, -18]], p.coat);
  // Vest & center lapel
  P([[-7, -55], [7, -55], [8, -28], [-8, -28]], '#241e26');
  R(-2.5, -53, 5, 22, p.accent, 0.9);
  // Belt & brass buckle
  R(-17, -30, 34, 5, '#3a251b');
  R(-4, -31, 8, 7, p.trim);
  R(-2, -29, 4, 3, '#221712');
  // Brass coat buttons
  C(-8, -46, 1.8, p.trim); C(8, -46, 1.8, p.trim);
  C(-8, -38, 1.8, p.trim); C(8, -38, 1.8, p.trim);

  // Shoulder capelet / collar
  P([[-22, -52], [-12, -59], [12, -59], [22, -52], [18, -42], [-18, -42]], p.coat);
  r.line(x - 19 * s, y - 43 * s, x + 19 * s, y - 43 * s, p.trim, 1.6 * s, 0.85);

  // Hands
  C(-20, -34, 4.2, p.skin);
  C(20, -34, 4.2, p.skin);

  // Neck & Head
  R(-5, -62, 10, 7, p.skin);
  C(0, -70, 12, p.hair);
  r.ellipse(x, y - 68 * s, 9.5 * s, 11 * s, p.skin);
  // Hair framing
  P([[-11, -74], [-4, -81], [6, -81], [12, -73], [11, -66], [8, -72], [-7, -72], [-10, -65]], p.hair);
  // Facial features
  R(-5, -69, 2.5, 2, '#1f1720');
  R(3, -69, 2.5, 2, '#1f1720');
  R(-2, -62, 5, 1.6, '#874f4c');

  // Role-specific Steampunk Props & Headgear
  if (kind === 'official') {
    // Tall Victorian top hat with brass band + brass-headed cane
    R(-17, -79, 34, 3.5, p.hat);
    P([[-11, -79], [-12, -93], [12, -93], [11, -79]], p.hat);
    R(-11, -82, 22, 3, p.trim);
    r.line(x + 23 * s, y - 34 * s, x + 26 * s, y + 1 * s, '#3d281c', 3 * s);
    C(23, -35, 3.8, p.trim);
  } else if (kind === 'worker') {
    // Steampunk engineer cap with brass goggles + leather tool satchel
    P([[-14, -77], [14, -77], [11, -84], [-11, -84]], p.hat);
    R(-16, -77, 32, 3, p.trim);
    C(-4.5, -79, 3.4, p.trim); C(-4.5, -79, 2, '#62b2a4');
    C(4.5, -79, 3.4, p.trim); C(4.5, -79, 2, '#62b2a4');
    // Tool satchel
    R(16, -34, 15, 13, '#6b422e');
    r.outline(x + 16 * s, y - 34 * s, 15 * s, 13 * s, p.trim, 1.2 * s);
    R(21, -30, 5, 4, p.trim);
  } else if (kind === 'clerk') {
    // Hair side-locks + brass nameplate / folio
    R(-11, -72, 4, 16, p.hair);
    R(8, -72, 4, 16, p.hair);
    // Brass chest badge & ledger folio
    R(4, -46, 12, 7, '#e5cba0');
    r.outline(x + 4 * s, y - 46 * s, 12 * s, 7 * s, '#6d5039', 1.1 * s);
    R(6, -43, 8, 1.8, '#5b4232');
    P([[-26, -37], [-14, -39], [-12, -23], [-24, -21]], '#5a3626');
    r.line(x - 24 * s, y - 35 * s, x - 14 * s, y - 37 * s, p.trim, 1.4 * s);
  } else {
    // Guard: brass-crested steel helm + riveted tower shield
    P([[-14, -76], [-12, -87], [0, -91], [12, -87], [14, -76]], p.hat);
    R(-2, -93, 4, 12, p.trim);
    R(-14, -78, 28, 3, p.trim);
    // Tower shield
    P([[12, -48], [36, -48], [36, -24], [24, -14], [12, -24]], '#4d372b');
    r.polyline([[x + 12 * s, y - 48 * s], [x + 36 * s, y - 48 * s], [x + 36 * s, y - 24 * s], [x + 24 * s, y - 14 * s], [x + 12 * s, y - 24 * s]], p.trim, 2.2 * s, 1, true);
    r.line(x + 24 * s, y - 46 * s, x + 24 * s, y - 18 * s, p.trim, 2.5 * s);
    C(24, -34, 4.5, '#fae2b0');
  }
}

function sprite(r, kind, x, y, s, isTool = false) {
  if (people[kind]) {
    drawCharacterSprite(r, kind, x, y, s);
    return;
  }
  const R = (dx, dy, w, h, col, a = 1) => r.rect(x + dx * s, y + dy * s, w * s, h * s, col, a);
  const P = (pts, col, a = 1) => r.poly(pts.map(([dx, dy]) => [x + dx * s, y + dy * s]), col, a);
  const C = (dx, dy, rad, col, a = 1) => r.circle(x + dx * s, y + dy * s, rad * s, col, a);

  if (kind === 'door') {
    // Riveted iron-and-oak arched portal with brass porthole
    r.ellipse(x, y + 6 * s, 26 * s, 6 * s, '#080a0e', 0.65);
    R(-23, -44, 46, 54, '#241e22');
    r.outline(x - 23 * s, y - 44 * s, 46 * s, 54 * s, '#8a6b48', 2 * s);
    r.gradRect(x - 18 * s, y - 39 * s, 36 * s, 47 * s, '#543a2a', '#2d1e17');
    // Vertical oak planks
    r.line(x - 6 * s, y - 39 * s, x - 6 * s, y + 8 * s, '#1f1512', 1.4 * s);
    r.line(x + 6 * s, y - 39 * s, x + 6 * s, y + 8 * s, '#1f1512', 1.4 * s);
    // Brass porthole window & warm light
    C(0, -24, 8, '#c89a5b');
    C(0, -24, 5.5, '#f0c678');
    // Iron hinge bands & brass handle
    R(-18, -32, 12, 3, '#2d333d');
    R(-18, -8, 12, 3, '#2d333d');
    C(11, -13, 3.2, '#ebca8b');
    R(-25, 8, 50, 5, '#685950');
  } else if (kind === 'notice') {
    // Wrought-iron & mahogany bulletin stand with wax-sealed parchment
    r.ellipse(x, y + 2 * s, 24 * s, 5 * s, '#080a0e', 0.65);
    R(-18, -28, 5, 30, '#362722');
    R(13, -28, 5, 30, '#362722');
    R(-24, -44, 48, 25, '#4c3224');
    r.outline(x - 24 * s, y - 44 * s, 48 * s, 25 * s, '#c89a5b', 1.8 * s);
    // Pinned parchment
    R(-18, -40, 36, 17, '#e8d7b6');
    R(-13, -36, 22, 2, '#5c4636');
    R(-13, -31, 26, 2, '#7b6350');
    R(-13, -27, 16, 2, '#7b6350');
    // Wax seal & brass cornice
    C(12, -27, 3.6, '#9c312b');
    R(-26, -46, 52, 4, '#8f6b43');
  } else if (kind === 'book' || kind === 'folder') {
    // Angled archival lectern or Bureau wax-sealed dossier table
    r.ellipse(x, y + 3 * s, 27 * s, 6 * s, '#080a0e', 0.65);
    R(-21, -10, 5, 14, '#473024');
    R(16, -10, 5, 14, '#473024');
    R(-25, -18, 50, 12, '#3d281f');
    r.gradRect(x - 27 * s, y - 22 * s, 54 * s, 8 * s, '#7a543c', '#533827');
    r.outline(x - 27 * s, y - 22 * s, 54 * s, 8 * s, '#b88b52', 1.2 * s);
    if (kind === 'folder') {
      // Leather Bureau closure dossier with red wax seal
      R(-16, -34, 32, 16, '#5e3429');
      r.outline(x - 16 * s, y - 34 * s, 32 * s, 16 * s, '#d8aa63', 1.5 * s);
      R(-12, -31, 24, 10, '#efe1c2');
      R(-8, -28, 12, 2, '#69503d');
      R(-8, -24, 16, 2, '#69503d');
      C(9, -24, 4.2, '#a8342d');
      C(9, -24, 2, '#e3a878');
    } else {
      // Brass-bound open ledger
      R(-17, -33, 34, 14, '#3d2c36');
      R(-14, -31, 13, 10, '#f0e2c4');
      R(1, -31, 13, 10, '#e3d1ae');
      R(-1, -32, 2, 12, '#9a7144');
      R(-11, -28, 8, 1.5, '#6d5745');
      R(-11, -24, 9, 1.5, '#6d5745');
      R(4, -28, 8, 1.5, '#6d5745');
      R(4, -24, 7, 1.5, '#6d5745');
    }
  } else if (kind === 'plinth') {
    // Octagonal steampunk diagnostic console / hoist / invocation pedestal
    r.ellipse(x, y + 3 * s, 31 * s, 7 * s, '#080a0e', 0.68);
    P([[-26, 2], [-22, -20], [22, -20], [26, 2]], '#353d49');
    r.gradRect(x - 28 * s, y - 24 * s, 56 * s, 7 * s, '#768291', '#48515e');
    r.outline(x - 28 * s, y - 24 * s, 56 * s, 7 * s, '#c89a5b', 1.4 * s);
    // Embedded brass gauge / resonance crystal
    C(0, -10, 7.5, '#b88b4e');
    C(0, -10, 5.2, isTool ? '#6ee0cc' : '#e6d8bd');
    if (!isTool) r.line(x, y - 10 * s, x + 3.5 * s, y - 13 * s, '#9c2d27', 1.5 * s);
    r.line(x - 18 * s, y - 15 * s, x - 18 * s, y - 2 * s, '#c89a5b', 2 * s);
    r.line(x + 18 * s, y - 15 * s, x + 18 * s, y - 2 * s, '#c89a5b', 2 * s);
  } else if (kind === 'crate') {
    // Iron-banded freight crate / resonance node
    r.ellipse(x, y + 2 * s, 27 * s, 6 * s, '#080a0e', 0.65);
    R(-23, -26, 46, 28, '#594032');
    r.outline(x - 23 * s, y - 26 * s, 46 * s, 28 * s, '#221713', 2 * s);
    r.line(x - 19 * s, y - 22 * s, x + 19 * s, y - 2 * s, '#7a5943', 3 * s);
    r.outline(x - 19 * s, y - 22 * s, 38 * s, 20 * s, '#8e6b4a', 2 * s);
    // Brass corner brackets
    R(-23, -26, 7, 7, '#a87d4a'); R(16, -26, 7, 7, '#a87d4a');
    R(-23, -5, 7, 7, '#a87d4a'); R(16, -5, 7, 7, '#a87d4a');
    if (isTool) {
      C(0, -12, 7, '#8ce3d4', 0.85);
      r.ring(x, y - 12 * s, 10 * s, '#c8fff3', 1.6 * s, 0.9);
    }
  }
}

/** Draw a distinct steampunk cameo bust portrait inside the NPC dialogue frame. */
export function drawWorldPortrait(r, bounds, kind) {
  if (!people[kind]) return false;
  const {x, y, w, h} = bounds;
  const p = people[kind];
  const cx = x + w / 2, cy = y + h * 0.45;

  // Warm daguerreotype steampunk backdrop
  r.gradRect(x, y, w, h, '#282328', '#15141a');
  r.glow(cx, cy, w * 0.56, h * 0.46, SP.amber, 0.2);
  r.ring(cx, cy, Math.min(w, h) * 0.43, SP.brassDim, 1.5, 0.45);
  r.ring(cx, cy, Math.min(w, h) * 0.37, SP.brass, 1, 0.25);

  // Waist-up bust scaled cleanly to fill the cameo frame
  const u = Math.min(w / 70, h / 84);
  const by = y + h * 1.15;
  drawCharacterSprite(r, kind, cx, by, u * 1.12);

  // Bottom vignette blend into nameplate
  r.gradRect(x, y + h - 30, w, 30, '#121015', '#121015', 0, 0.88);
  return true;
}

const GOLD = '#efc073';
const TOOL = '#86e8d6';

function drawHotspotReticle(r, cx, cy, unit, col, isTool, over, pulse, t, reducedMotion) {
  const rad = (over ? 32 : 28) * unit;
  const ry = rad * 0.52;
  // Soft ground bloom
  r.glow(cx, cy - 2 * unit, rad * 1.45, ry * 1.65, col, over ? 0.34 : 0.17 * pulse, 24);
  // Outer astrolabe ellipse / ring
  r.ring(cx, cy - 6 * unit, rad, col, (over ? 2.2 : 1.3) * unit, over ? 0.92 : 0.52 * pulse);
  // Cardinal reticle ticks
  const rot = reducedMotion ? 0 : t * (isTool ? 0.8 : 0.35);
  const ticks = isTool ? 6 : 4;
  for (let i = 0; i < ticks; i++) {
    const a = rot + (i / ticks) * Math.PI * 2;
    const r0 = (rad - 5 * unit), r1 = (rad + (over ? 6 : 3.5) * unit);
    r.line(cx + Math.cos(a) * r0, cy - 6 * unit + Math.sin(a) * r0,
      cx + Math.cos(a) * r1, cy - 6 * unit + Math.sin(a) * r1, col, (over ? 2.2 : 1.5) * unit, over ? 0.96 : 0.65 * pulse);
  }
  if (isTool) {
    // Extra harmonic resonance arcs for tool-revealed clues
    r.arc(cx, cy - 6 * unit, rad * 0.72, rot, rot + Math.PI * 0.65, '#c6fff3', 1.8 * unit, 0.82);
    r.arc(cx, cy - 6 * unit, rad * 0.72, rot + Math.PI, rot + Math.PI * 1.65, '#c6fff3', 1.8 * unit, 0.82);
  }
}

function drawHotspotTag(r, cx, tag, unit, label, col, isTool, over) {
  const {x: bx, y: by, w: chipW, h: chipH, cx: tx} = tag;

  // Drop shadow
  r.chamferRect(bx + 2 * unit, by + 3 * unit, chipW, chipH, 4 * unit, SP.void, 0.65);
  // Engraved brass/iron nameplate
  r.chamferRect(bx, by, chipW, chipH, 4 * unit, over ? '#3a2b20' : '#181c24', 0.94);
  r.gradRect(bx + 3 * unit, by + 1 * unit, chipW - 6 * unit, chipH - 2 * unit,
    over ? '#4c3828' : isTool ? '#1b3536' : '#262128',
    over ? '#2d2018' : isTool ? '#122426' : '#171920', 0.95, 0.95);
  r.chamferOutline(bx, by, chipW, chipH, 4 * unit, col, (over ? 1.8 : 1.2) * unit, over ? 1 : 0.82);

  // Pointer caret underneath tag (clamped within nameplate width)
  const caretX = Math.min(bx + chipW - 8 * unit, Math.max(bx + 8 * unit, cx));
  r.poly([
    [caretX - 5 * unit, by + chipH],
    [caretX + 5 * unit, by + chipH],
    [caretX, by + chipH + 5 * unit],
  ], col, over ? 0.95 : 0.78);

  // Side rivet / tool diamond pip
  if (isTool) {
    const px = bx + 10 * unit, py = by + chipH / 2;
    r.poly([[px, py - 4 * unit], [px + 4 * unit, py], [px, py + 4 * unit], [px - 4 * unit, py]], TOOL, 0.95);
  } else {
    r.circle(bx + 8 * unit, by + chipH / 2, 2.2 * unit, col, 0.85);
    r.circle(bx + chipW - 8 * unit, by + chipH / 2, 2.2 * unit, col, 0.85);
  }

  r.text(label, tx + (isTool ? 4 * unit : 0), by + 3 * unit, {
    size: 14 * unit,
    weight: 720,
    color: over ? '#fff6e2' : col,
    align: 'center',
    shadow: true,
  });
}

function drawAtmosphere(r, bounds, playBounds, area, moment, t, settings) {
  const {x, y, w, h} = bounds;
  const reduced = !!settings.reducedMotion;

  // Dusk atmospheric lighting transform
  if (moment === '黄昏') {
    r.gradRect(x, y, w, h * 0.58, '#4a243d', '#9e5432', 0.28, 0.16);
    r.gradRect(x, y + h * 0.58, w, h * 0.42, '#2d1c2e', '#140f1c', 0.14, 0.26);
  }

  // Subtle scene-specific steampunk steam plumes strictly inside safe play zone
  if (area === 'works') {
    drawSteamPlume(r, playBounds.x + playBounds.w * 0.28, playBounds.y + playBounds.h * 0.55, 0.9, t, 1.3, 0.08, reduced);
    drawSteamPlume(r, playBounds.x + playBounds.w * 0.76, playBounds.y + playBounds.h * 0.48, 0.8, t, 4.1, 0.07, reduced);
  } else if (area === 'control') {
    drawSteamPlume(r, playBounds.x + playBounds.w * 0.18, playBounds.y + playBounds.h * 0.66, 0.85, t, 2.7, 0.07, reduced);
    const pulse = reduced ? 0.16 : 0.13 + 0.05 * Math.sin(t * 2.2);
    r.glow(playBounds.x + playBounds.w * 0.55, playBounds.y + playBounds.h * 0.42, 165, 165, SP.verdigrisHi, pulse, 24);
  } else if (area === 'pier') {
    drawSteamPlume(r, playBounds.x + playBounds.w * 0.48, playBounds.y + playBounds.h * 0.52, 1.0, t, 0.9, 0.06, reduced);
  }

  // Theatrical edge vignette framing left/right HUD zones and top/bottom depth
  r.hGradRect(x, y, 240, h, '#090b10', '#090b10', 0.58, 0);
  r.hGradRect(x + w - 260, y, 260, h, '#090b10', '#090b10', 0, 0.62);
  r.gradRect(x, y, w, 92, '#090b10', '#090b10', 0.46, 0);
  r.gradRect(x, y + h - 84, w, 84, '#090b10', '#090b10', 0, 0.52);
}

// Screen coverage and authored interactive placements are independent.
export function drawScene(r, bounds, view, selectedItem, t = 0, hover = null, playBounds = bounds, settings = {}) {
  const {x, y, w, h} = bounds, area = view.area?.id;
  r.rect(x, y, w, h, '#19212c');
  const image = view.area?.image ? new URL('./assets/' + view.area.image, import.meta.url).href : imageURLs[area];
  if (image) r.image(image, x, y, w, h, {fit: 'cover', sourceWidth: 960, sourceHeight: 540});

  drawAtmosphere(r, bounds, playBounds, area, view.moment, t, settings);

  const active = hotspots(playBounds, view, selectedItem);
  const hoverId = typeof hover === 'string' ? hover : hover?.id;

  for (const obj of sceneObjects(view)) {
    const {cx, cy, unit} = boundsOf(playBounds, obj);
    const target = active.find(a => a.id === obj.id);
    if (obj.mode === 'hidden' || (obj.mode === 'tool' && !target)) continue;
    // Seed-specific desk/board and post-identification document don't exist in the other state.
    if ((obj.liveOnly || ['case-table', 'register-board', 'register-desk', 'transfer-note'].includes(obj.id)) &&
      !(view.actions ?? []).some(a => obj.actions.includes(a.id))) continue;

    const isTool = target?.mode === 'tool';
    const col = isTool ? TOOL : GOLD;
    const over = target?.id === hoverId;
    const pulse = settings.reducedMotion ? 0.82 : 0.72 + 0.24 * Math.sin(t * 3.6 + obj.u * 10);

    if (target) {
      drawHotspotReticle(r, cx, cy, unit, col, isTool, over, pulse, t, !!settings.reducedMotion);
    }
    sprite(r, obj.kind, cx, cy, unit, isTool);
    if (target) {
      const tag = tagBounds(playBounds, cx, cy, unit, obj, isTool, over);
      drawHotspotTag(r, cx, tag, unit, obj.label, col, isTool, over);
    }
  }
  return active;
}
