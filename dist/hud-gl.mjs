import { drawWorldPortrait } from './scene-gl.mjs';
import {
  SP, drawRivet, drawBrassCorner, drawPlate,
  drawSteampunkButton, drawCompassRose, drawBureauCrest
} from './steampunk-ui.mjs';

const W = 1440, H = 810;

export const SCENE = Object.freeze({x: 0, y: 0, w: 1440, h: 810});
export const SAFE_SCENE = Object.freeze({x: 325, y: 72, w: 775, h: 680});
export const LAYOUT = Object.freeze({
  width: W, height: H, scene: SCENE, safeScene: SAFE_SCENE,
  left: Object.freeze({x: 3, y: 149, w: 300, h: 738}),
  right: Object.freeze({x: 1120, y: 0, w: 320, h: 810}),
  clock: Object.freeze({x: 1136, y: 72, w: 276, h: 144}),
  map: Object.freeze({x: 1138, y: 236, w: 268, h: 172}),
  weapon: Object.freeze({x: 1138, y: 428, w: 268, h: 72}),
  suitcase: Object.freeze({x: 1136, y: 524, w: 270, h: 242}),
  menu: Object.freeze({x: 1292, y: 18, w: 124, h: 38}),
  journal: Object.freeze({x: 20, y: 96, w: 132, h: 38}),
  dialogue: Object.freeze({x: 312, y: 310, w: 630, h: 346}),
  npc: Object.freeze({x: 954, y: 232, w: 148, h: 294}),
});

const THEMES = Object.freeze({
  investigator: Object.freeze({
    woodLo: '#241610', wood: '#573726', woodMid: '#6f4630', woodHi: '#8f5d40', grain: '#a87452',
    metal: '#cca05f', metalLo: '#745633', leatherLo: '#321e18', leather: '#5b392b', leatherHi: '#80523c',
    umbrella: '#2f3d44', umbrellaHi: '#4d656e',
    weaponName: '万用雨伞', portrait: './assets/portrait-investigator.svg',
  }),
});

const themeFor = (view, ui) => THEMES[ui.roleId ?? view.roleId] ?? THEMES.investigator;
const rr = (x, y, w, h) => ({x, y, w, h});
const isHot = (ui, id) => ui.hover === id || ui.hover?.id === id || ui.focus === id || ui.focus?.id === id;
const reg = (hit, b, id, label, kind = 'button', props = {}) => hit?.({...b, id, label, kind, ...props});

function f(r, value, x, y, {size = 18, color = SP.parchment, weight = 500, align = 'left', maxWidth, lineHeight, serif = false, mono = false, shadow = true} = {}) {
  r.text(value == null ? '' : String(value), x, y, {size, color, weight, align, maxWidth, lineHeight, serif, mono, shadow});
}

function drawToolIcon(r, id, x, y, c = SP.brassHi) {
  if (id === 'clamp') {
    // Steampunk brass tuning-fork resonance clamp with verdigris core
    r.rect(x + 4, y + 4, 22, 4, c);
    r.rect(x + 4, y + 8, 4, 15, c);
    r.rect(x + 4, y + 21, 22, 4, c);
    r.rect(x + 22, y + 6, 4, 6, SP.brass);
    r.rect(x + 22, y + 17, 4, 6, SP.brass);
    r.circle(x + 15, y + 14.5, 4.5, SP.verdigrisDark);
    r.circle(x + 15, y + 14.5, 3, SP.verdigrisHi);
    r.line(x + 10, y + 14.5, x + 22, y + 14.5, SP.verdigrisHi, 1.6);
  } else if (id === 'key') {
    // Ornate warded brass skeleton key
    r.ring(x + 9, y + 13, 6, c, 2.2);
    r.circle(x + 9, y + 13, 2, SP.brassLo);
    r.rect(x + 14, y + 11.5, 13, 3.2, c);
    r.rect(x + 22, y + 14.5, 3, 6.5, c);
    r.rect(x + 18, y + 14.5, 2.4, 4.5, c);
  } else if (id === 'gauge') {
    // Brass bypass caliper & verdigris vernier scale
    r.rect(x + 3, y + 10, 24, 9, c);
    r.rect(x + 5, y + 12, 20, 5, SP.verdigris);
    for (let i = 7; i <= 23; i += 4) r.rect(x + i, y + 10, 1.3, 5.5, SP.void);
    r.circle(x + 15, y + 14.5, 2, SP.brassGleam);
  } else if (id === 'lockpick') {
    // Bureau tension wrench & pick set
    r.line(x + 5, y + 20, x + 23, y + 9, c, 2.5);
    r.line(x + 23, y + 9, x + 26, y + 12, SP.brassGleam, 2.2);
    r.rect(x + 4, y + 17, 8, 5, SP.copperHi);
    r.line(x + 8, y + 8, x + 17, y + 22, SP.brassDim, 1.8);
  } else {
    r.poly([[x + 15, y + 6], [x + 23, y + 14], [x + 15, y + 22], [x + 7, y + 14]], c);
  }
}

function leftHeaderAndPortrait(r, v, ui, hit, theme) {
  // Top-left engraved Bureau case dossier & telemetry plate
  const plate = rr(14, 16, 294, 70);
  drawPlate(r, plate, {
    cut: 7,
    top: '#262022',
    bottom: '#16161c',
    border: SP.brassDim,
    accent: SP.brass,
    rivets: true,
    shadow: true,
  });

  // Mini emblem + case number & title
  r.circle(31, 35, 6.5, SP.brassLo);
  r.circle(31, 35, 3.8, SP.verdigrisHi);
  r.circle(31, 35, 1.6, SP.void);
  const caseNo = '外勤 ' + String((v.caseIndex ?? 0) + 1).padStart(2, '0') + ' / 02';
  f(r, caseNo + '  ·  ' + (v.title || '外勤现场'), 44, 24, {
    size: 16,
    color: SP.parchment,
    weight: 700,
    maxWidth: 254,
    serif: true,
  });

  // Subtle brass divider line inside case plate
  r.line(24, 51, 298, 51, SP.brassLo, 1, 0.75);

  // Condition telemetry on left, Wallet coin badge on right
  const wounded = (v.health ?? 6) < 5, grave = (v.health ?? 6) < 4;
  const condCol = grave ? SP.danger : wounded ? SP.amberHi : SP.jade;
  r.circle(31, 68, 5.2, SP.void, 0.85);
  r.circle(31, 68, 3.8, condCol);
  r.ring(31, 68, 5.5, condCol, 1, 0.45);
  f(r, v.healthLabel || '无碍', 43, 57, {size: 15, color: condCol, weight: 720});

  // Brass currency medallion + count
  r.circle(152, 68, 6.5, SP.brass);
  r.ring(152, 68, 5, SP.brassGleam, 1.2);
  r.circle(152, 68, 2, SP.walnutLo);
  f(r, '局外货币 ' + (v.wallet ?? 0), 165, 57, {size: 15, color: SP.brassHi, weight: 680});

  // Dossier journal button
  const jb = LAYOUT.journal;
  const jHot = isHot(ui, 'journal');
  drawSteampunkButton(r, jb, '调查案卷', {active: jHot, compact: true});
  reg(hit, jb, 'journal', '调查案卷', 'journal');

  // Full-body steampunk investigator standing on the left; boots & lower calves extend off-canvas!
  const box = LAYOUT.left;
  r.image(ui.portrait || theme.portrait, box.x, box.y, box.w, box.h, {
    fit: 'contain',
    sourceWidth: 300,
    sourceHeight: 738,
    alpha: grave ? 0.8 : wounded ? 0.91 : 1,
  });
}

function hangingRack(r, theme) {
  // Character-themed turned walnut standing coat rack with brass collars & iron scroll brackets
  const postX = 1404;

  // Deep cast shadow behind vertical post
  r.rect(postX + 6, 56, 26, 738, SP.void, 0.62);

  // Main turned walnut vertical shaft (multi-strip cylindrical shading)
  r.rect(postX, 54, 28, 732, theme.woodLo);
  r.hGradRect(postX + 3, 58, 22, 726, theme.woodHi, theme.woodLo);
  r.rect(postX + 7, 62, 5, 718, theme.grain, 0.55);
  for (let i = 0; i < 14; i++) {
    const gy = 86 + i * 48;
    r.rect(postX + 14 + (i % 3), gy, 2, 16 + (i % 4) * 3, theme.woodLo, 0.45);
  }

  // Lathe-turned top finial & brass crown
  r.rect(postX - 4, 52, 36, 10, theme.woodMid);
  r.line(postX - 4, 53, postX + 32, 53, theme.grain, 1.5, 0.8);
  r.circle(postX + 14, 42, 11, theme.wood);
  r.circle(postX + 12, 39, 7, theme.woodHi, 0.6);
  r.ring(postX + 14, 42, 11, theme.metalLo, 1.5);
  r.circle(postX + 14, 28, 5, theme.metal);
  r.circle(postX + 13, 27, 2, SP.brassGleam);

  // Weighted brass-shod pedestal base at bottom
  r.poly([
    [postX - 24, 804], [postX + 34, 804],
    [postX + 26, 782], [postX - 10, 782],
  ], theme.woodLo);
  r.gradRect(postX - 28, 796, 62, 10, theme.woodHi, theme.woodLo);
  r.rect(postX - 30, 804, 66, 6, theme.metal);

  // 4 carved wooden horizontal rack arms + brass collar bands + iron scroll braces
  const arms = [
    {y: 62, x: 1192},  // Clock suspension arm
    {y: 222, x: 1166}, // Map suspension arm
    {y: 410, x: 1164}, // Umbrella peg arm
    {y: 768, x: 1138}, // Suitcase base shelf
  ];

  for (const arm of arms) {
    const w = 1424 - arm.x;
    // Shadow beneath arm
    r.rect(arm.x + 4, arm.y + 8, w, 9, SP.void, 0.6);
    // Curved iron scroll bracket joining arm to vertical post
    r.line(postX + 2, arm.y + 30, postX - 22, arm.y + 10, SP.ironEdge, 3.2, 0.9);
    r.circle(postX - 9, arm.y + 21, 5.5, theme.metalLo, 0.85);
    r.circle(postX - 9, arm.y + 21, 2.5, SP.soot, 0.9);
    // Wooden horizontal beam with bevel highlight
    r.rect(arm.x, arm.y, w, 12, theme.woodLo);
    r.gradRect(arm.x + 2, arm.y + 1, w - 4, 9, theme.woodHi, theme.wood);
    r.line(arm.x + 4, arm.y + 1.5, arm.x + w - 4, arm.y + 1.5, theme.grain, 1.3, 0.75);
    // Brass cap & rivet at tip
    r.rect(arm.x, arm.y, 12, 12, theme.metalLo);
    r.rect(arm.x + 2, arm.y + 1, 8, 10, theme.metal);
    drawRivet(r, arm.x + 6, arm.y + 6, 2.6, true);
    // Brass joint collar on main vertical shaft
    r.rect(postX - 2, arm.y - 2, 32, 16, theme.metalLo);
    r.hGradRect(postX, arm.y, 28, 12, SP.brassHi, theme.metalLo);
    drawRivet(r, postX + 14, arm.y + 6, 2.4);
  }
}

function clockPanel(r, v, ui, hit, theme) {
  const b = LAYOUT.clock;
  const cx = b.x + 68, cy = b.y + 72;
  const n = Math.min(30, Math.max(0, v.time ?? 30));
  const tone = n <= 6 ? SP.danger : n <= 12 ? SP.amberHi : SP.verdigrisHi;
  const pulse = !ui.reducedMotion && n <= 6 && Math.floor((ui.now || 0) * 1.82) % 2 === 1;

  // Suspension brass chain & crown bow hanging from top rack arm (y = 68)
  r.line(cx, 68, cx - 18, cy - 56, theme.metal, 2.2);
  r.line(cx, 68, cx + 18, cy - 56, theme.metal, 2.2);
  r.ring(cx, 73, 5.5, SP.brassHi, 2);
  r.rect(cx - 7, cy - 66, 14, 10, theme.metal);

  // Drop shadow & heavy burnished brass chronometer casing
  r.circle(cx + 4, cy + 6, 62, SP.void, 0.64);
  r.circle(cx, cy, 60, SP.walnutLo);
  r.ring(cx, cy, 58, SP.brassDim, 6);
  r.ring(cx, cy, 55, SP.brassHi, 2.5);
  r.circle(cx, cy, 50, '#181e27');

  // Elapsed-time shaded sector & remaining-time glowing arc
  const startA = -Math.PI / 2;
  const elapsedA = startA + ((30 - n) / 30) * Math.PI * 2;
  if (n < 30) r.wedge(cx, cy, 47, startA, elapsedA, '#3d2424', 0.42);
  if (n > 0) r.arc(cx, cy, 46, elapsedA, startA + Math.PI * 2, pulse ? SP.brassGleam : tone, 3.6, 0.92);

  // Visible miniature brass escapement cog peeking inside lower dial
  const gearRot = ui.reducedMotion ? 0.3 : (ui.now || 0) * 0.45;
  r.circle(cx, cy + 16, 14, '#11151d', 0.95);
  r.gear(cx, cy + 16, 12, 9.2, 8, gearRot, SP.brassDim, 0.72, 4.2);
  r.ring(cx, cy + 16, 14, SP.brassLo, 1.2, 0.8);

  // Engraved 12-hour dial ticks
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6 - Math.PI / 2;
    const major = i % 3 === 0;
    const r0 = major ? 36 : 40, r1 = 44;
    r.line(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0,
      cx + Math.cos(a) * r1, cy + Math.sin(a) * r1,
      major ? SP.brassHi : SP.brassDim, major ? 2.2 : 1.2);
  }

  // Tapered chronometer hand & counterweight
  r.line(cx - Math.cos(elapsedA) * 10, cy - Math.sin(elapsedA) * 10,
    cx + Math.cos(elapsedA) * 35, cy + Math.sin(elapsedA) * 35,
    pulse ? SP.parchment : tone, 3);
  r.circle(cx, cy, 5.5, SP.brassHi);
  r.circle(cx, cy, 2.2, SP.void);
  // Subtle glass reflection highlight
  r.arc(cx, cy, 44, -Math.PI * 0.82, -Math.PI * 0.35, '#ffffff', 1.8, 0.22);

  // Side riveted brass readout plate
  const read = rr(b.x + 136, b.y + 12, 128, 76);
  drawPlate(r, read, {
    cut: 6,
    top: '#241e21',
    bottom: '#16161c',
    border: SP.brassDim,
    accent: SP.brass,
    rivets: false,
    shadow: true,
  });
  f(r, String(n).padStart(2, '0'), read.x + 12, read.y + 8, {
    size: 35,
    color: pulse ? SP.parchment : tone,
    weight: 800,
    mono: true,
  });
  // Day/Dusk badge
  const isDusk = v.moment === '黄昏';
  r.circle(read.x + read.w - 48, read.y + 27, 4, isDusk ? SP.amber : SP.brassHi);
  f(r, v.moment || '日间', read.x + read.w - 12, read.y + 17, {
    size: 14,
    color: isDusk ? SP.amberHi : SP.parchmentSoft,
    align: 'right',
    weight: 650,
  });
  r.line(read.x + 10, read.y + 52, read.x + read.w - 10, read.y + 52, SP.brassLo, 1, 0.7);
  f(r, '剩余行动时间', read.x + 12, read.y + 56, {size: 13, color: SP.parchmentMuted});

  // Tactile wait lever button
  const wait = (v.actions ?? []).find(a => a.id === 'wait' && !a.disabled);
  if (wait) {
    const wb = rr(b.x + 140, b.y + 98, 124, 34);
    drawSteampunkButton(r, wb, '原地等候', {active: isHot(ui, 'action:wait'), compact: true});
    reg(hit, wb, 'action:wait', '原地等候', 'wait', {actionId: wait.id});
  }
}

function mapArrangement(areas, b) {
  if (areas.length < 2) return areas.map(a => ({a, x: b.x + b.w * 0.5, y: b.y + 104}));
  if (areas.length === 2) return areas.map((a, i) => ({a, x: b.x + (i ? 194 : 74), y: b.y + 104}));
  const square = areas.find(x => x.id === 'square') || areas[0];
  const others = areas.filter(x => x !== square);
  return [{a: square, x: b.x + 134, y: b.y + 92}, ...others.map((a, i) => ({a, x: b.x + (i ? 196 : 72), y: b.y + 144}))];
}

function mapPanel(r, v, ui, hit, theme) {
  const b = LAYOUT.map;

  // Twin brass hanging wires from second rack arm (y = 228)
  r.line(b.x + 28, b.y + 2, b.x + 134, 226, theme.metal, 1.5);
  r.line(b.x + b.w - 28, b.y + 2, b.x + 134, 226, theme.metal, 1.5);
  r.circle(b.x + 134, 228, 3.8, SP.brassHi);

  // Carved walnut-and-brass survey chart frame
  drawPlate(r, b, {
    cut: 7,
    top: '#1b2b30',
    bottom: '#131d24',
    border: SP.brass,
    accent: SP.verdigrisMid,
    rivets: true,
    headerHeight: 36,
    headerTop: '#36251d',
    headerBottom: '#231915',
  });
  drawBrassCorner(r, b.x + 2, b.y + 2, 1, 1, 11, SP.brass);
  drawBrassCorner(r, b.x + b.w - 2, b.y + 2, -1, 1, 11, SP.brass);

  // Heading
  r.rect(b.x + 14, b.y + 11, 3, 18, SP.brassHi);
  f(r, '地区图', b.x + 25, b.y + 9, {size: 17, weight: 720, color: SP.brassHi, serif: true});
  f(r, '现场点位', b.x + b.w - 16, b.y + 13, {size: 12, color: SP.parchmentMuted, align: 'right'});

  // Blueprint survey grid & compass rose watermark
  for (let yy = b.y + 52; yy < b.y + b.h - 8; yy += 18) {
    r.line(b.x + 10, yy, b.x + b.w - 10, yy, '#2c484e', 1, 0.55);
  }
  for (let xx = b.x + 22; xx < b.x + b.w - 8; xx += 22) {
    r.line(xx, b.y + 42, xx, b.y + b.h - 10, '#2c484e', 1, 0.55);
  }
  drawCompassRose(r, b.x + b.w - 26, b.y + 62, 13, 0.42);

  // Dashed transit paths between sites
  const nodes = mapArrangement(v.areas ?? [], b), first = nodes[0];
  for (const node of nodes.slice(1)) {
    r.dashLine(first.x, first.y, node.x, node.y, SP.brass, 1.8, 6, 4, 0.78);
  }

  // Site pins
  for (const {a, x, y} of nodes) {
    const goto = (v.actions ?? []).find(k => k.group === 'navigate' && k.target === a.id && !k.disabled);
    const id = goto ? 'action:' + goto.id : null;
    const over = id && isHot(ui, id);
    const w = nodes.length === 3 ? 102 : 112;
    const n = rr(x - w / 2, y - 17, w, 34);

    r.chamferRect(n.x + 1.5, n.y + 2, n.w, n.h, 5, SP.void, 0.55);
    r.chamferRect(n.x, n.y, n.w, n.h, 5, a.current ? '#523b28' : over ? '#4d3a2c' : '#1b262e', 0.96);
    r.chamferOutline(n.x, n.y, n.w, n.h, 5, a.current ? SP.brassGleam : over ? SP.amberHi : goto ? SP.verdigrisMid : '#4a545e', a.current || over ? 1.8 : 1.2);
    r.circle(n.x + 11, y, a.current ? 3.8 : 2.5, a.current ? SP.verdigrisHi : goto ? SP.brass : SP.parchmentMuted);
    if (a.current) r.ring(n.x + 11, y, 6.2, SP.verdigrisHi, 1, 0.65);

    f(r, a.name, x + 5, y - 10, {
      size: 14,
      color: a.current ? SP.parchment : over ? '#fff3da' : goto ? SP.verdigrisHi : SP.parchmentMuted,
      align: 'center',
      weight: a.current ? 720 : 600,
    });
    if (goto) reg(hit, n, id, a.name, 'navigate', {actionId: goto.id});
  }
}

function umbrella(r, ui, hit, theme) {
  const b = LAYOUT.weapon, over = isHot(ui, 'weapon');

  // Brass peg & leather loop hanging from third rack arm (y = 416)
  r.line(1188, 416, 1188, 444, theme.metal, 2.4);
  r.ring(1188, 446, 6, over ? SP.brassGleam : theme.metal, 2.2);

  // Curved mahogany & brass J-handle
  const handleCol = over ? SP.brassHi : '#b37a52';
  r.arc(1194, 454, 9, Math.PI * 0.55, Math.PI * 1.65, handleCol, 5.5);
  r.line(1192, 463, 1212, 463, handleCol, 5);
  r.rect(1208, 459, 6, 8, SP.brass);

  // Shadow beneath rolled umbrella
  r.poly([[1216, 468], [1362, 468], [1356, 474], [1222, 474]], SP.void, 0.55);

  // Rolled steampunk oiled-canvas canopy & steel shaft
  r.line(1212, 463, 1386, 463, '#171b22', 4.5);
  r.poly([
    [1220, 455], [1358, 460], [1358, 466], [1220, 472],
  ], over ? theme.umbrellaHi : theme.umbrella);
  r.poly([
    [1224, 455], [1356, 460], [1356, 462], [1224, 459],
  ], '#667f87', over ? 0.85 : 0.42);
  r.poly([
    [1224, 468], [1356, 464], [1356, 466], [1224, 472],
  ], '#1c242b', 0.8);

  // Brass rib tips, leather cinch strap & pointed brass ferrule
  r.rect(1262, 454, 8, 18, theme.leatherHi);
  r.outline(1262, 454, 8, 18, SP.brass, 1.2);
  r.circle(1266, 463, 2.4, SP.brassGleam);
  r.rect(1356, 459, 8, 8, SP.brass);
  r.poly([[1364, 461], [1388, 463], [1364, 465]], over ? SP.brassGleam : SP.brassHi);

  // Hanging engraved brass label tag
  const tag = rr(1234, 476, 114, 24);
  r.chamferRect(tag.x, tag.y, tag.w, tag.h, 4, over ? '#4d3826' : '#231b18', 0.96);
  r.chamferOutline(tag.x, tag.y, tag.w, tag.h, 4, over ? SP.brassGleam : SP.brassDim, over ? 1.6 : 1.1);
  r.circle(tag.x + 8, tag.y + 12, 2, SP.brass);
  r.circle(tag.x + tag.w - 8, tag.y + 12, 2, SP.brass);
  f(r, theme.weaponName, tag.x + tag.w / 2, tag.y + 3, {
    size: 14,
    align: 'center',
    weight: 700,
    color: over ? SP.parchment : SP.brassHi,
  });

  reg(hit, b, 'weapon', theme.weaponName, 'weapon');
}

function suitcasePanel(r, v, ui, hit, theme) {
  // IMPORTANT: Keep idle suitcase rendering 100% deterministic (no time-varying animation)
  // so H-key hide/restore pixel checks remain byte-exact.
  const b = LAYOUT.suitcase;
  const used = Array(9).fill(false);
  const cx = b.x + 21, cy = b.y + 54, sw = 74, sh = 49, dx = 77, dy = 52;

  // Cast shadow
  r.chamferRect(b.x + 5, b.y + 7, b.w, b.h, 9, SP.void, 0.68);

  // Arched leather & brass top carrying handle
  r.rect(b.x + 96, b.y - 16, 78, 18, theme.leatherLo);
  r.rect(b.x + 100, b.y - 13, 70, 12, theme.leather);
  r.rect(b.x + 107, b.y - 8, 56, 8, SP.soot, 0.85);
  r.outline(b.x + 96, b.y - 16, 78, 18, SP.brassDim, 2);
  r.rect(b.x + 92, b.y - 4, 10, 10, SP.brass);
  r.rect(b.x + 168, b.y - 4, 10, 10, SP.brass);

  // Stitched leather Gladstone suitcase body
  r.chamferRect(b.x, b.y, b.w, b.h, 9, theme.leatherLo);
  r.gradRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8, theme.leather, theme.leatherLo);
  r.chamferOutline(b.x, b.y, b.w, b.h, 9, SP.brassDim, 2);

  // Twin vertical buckled leather straps & brass clasps
  for (const sx of [b.x + 13, b.x + b.w - 20]) {
    r.rect(sx, b.y + 6, 7, b.h - 12, theme.leatherHi);
    r.rect(sx - 1, b.y + 2, 9, 10, SP.brass);
    r.rect(sx - 1, b.y + b.h - 24, 9, 12, SP.brass);
    r.rect(sx + 1, b.y + b.h - 21, 5, 6, theme.leatherLo);
  }

  // Reinforced brass corner protectors with rivets
  drawBrassCorner(r, b.x + 1, b.y + 1, 1, 1, 16, SP.brass);
  drawBrassCorner(r, b.x + b.w - 1, b.y + 1, -1, 1, 16, SP.brass);
  drawBrassCorner(r, b.x + 1, b.y + b.h - 1, 1, -1, 16, SP.brass);
  drawBrassCorner(r, b.x + b.w - 1, b.y + b.h - 1, -1, -1, 16, SP.brass);

  // Recessed interior tray & header strip
  const inner = rr(b.x + 10, b.y + 10, b.w - 20, b.h - 20);
  r.rect(inner.x, inner.y, inner.w, inner.h, '#1d191e');
  r.outline(inner.x, inner.y, inner.w, inner.h, SP.brassLo, 1.4);

  r.gradRect(inner.x + 1, inner.y + 1, inner.w - 2, 34, '#33241d', '#221815');
  r.line(inner.x + 1, inner.y + 35, inner.x + inner.w - 1, inner.y + 35, SP.brassDim, 1.2);
  r.rect(b.x + 18, b.y + 18, 3, 18, SP.brassHi);
  f(r, '随身手提箱', b.x + 28, b.y + 16, {size: 16, weight: 720, color: SP.brassHi, serif: true});
  f(r, '3 × 3', b.x + b.w - 20, b.y + 19, {size: 12, color: SP.parchmentMuted, align: 'right', mono: true});

  // 3×3 Felt-lined compartment grid
  for (let i = 0; i < 9; i++) {
    const x = cx + (i % 3) * dx, y = cy + Math.floor(i / 3) * dy;
    r.rect(x, y, sw, sh, '#18181f');
    r.outline(x, y, sw, sh, '#3e3434', 1);
    // Subtle corner stitch marks
    r.rect(x + 3, y + 3, 4, 1, '#4c3c36');
    r.rect(x + sw - 7, y + sh - 4, 4, 1, '#4c3c36');
  }

  // Packed inventory items
  for (const obj of v.items ?? []) {
    const tw = Math.min(3, Math.max(1, obj.width || 1));
    const th = Math.min(3, Math.max(1, obj.height || 1));
    let slot = -1, cover = [];
    for (let i = 0; i < 9; i++) {
      if (i % 3 + tw > 3 || Math.floor(i / 3) + th > 3) continue;
      const cells = Array.from({length: tw * th}, (_, j) => i + j % tw + Math.floor(j / tw) * 3);
      if (cells.every(k => !used[k])) { slot = i; cover = cells; break; }
    }
    if (slot < 0) continue;
    cover.forEach(i => used[i] = true);

    const n = rr(cx + (slot % 3) * dx, cy + Math.floor(slot / 3) * dy, tw * dx - 3, th * dy - 3);
    const id = 'item:' + obj.id, active = ui.selectedItem === obj.id, over = isHot(ui, id);

    r.gradRect(n.x, n.y, n.w, n.h,
      active ? '#2b4a48' : over ? '#4d3a2c' : '#31292d',
      active ? '#1d3334' : over ? '#34261d' : '#221d23');
    r.outline(n.x, n.y, n.w, n.h, active ? SP.verdigrisHi : over ? SP.brassHi : SP.brassDim, active ? 2 : 1.2);
    if (active) r.rect(n.x + 2, n.y + 2, 3, n.h - 4, SP.verdigrisHi);

    drawToolIcon(r, obj.id, n.x + (tw === 1 ? 22 : 10), n.y + (tw === 1 ? 1 : 10), active ? SP.verdigrisHi : SP.brassHi);
    const isCompact = obj.name.length > 4;
    f(r, obj.name, tw === 1 ? n.x + n.w / 2 : n.x + 46, n.y + (tw === 1 ? 30 : 15), {
      size: tw === 1 ? (isCompact ? 12 : 13) : 16,
      align: tw === 1 ? 'center' : 'left',
      weight: 700,
      color: active ? '#dcfaf2' : SP.parchment,
    });
    reg(hit, n, id, obj.name, 'item', {itemId: obj.id, detail: obj.detail});
  }

  // Bottom rivets & selection prompt
  drawRivet(r, b.x + 14, b.y + b.h - 14, 2.8);
  drawRivet(r, b.x + b.w - 14, b.y + b.h - 14, 2.8);
  f(r, ui.selectedItem ? '使用中 · 再点道具取消' : '选择道具后，点击场景目标',
    b.x + b.w / 2, b.y + b.h - 26, {
      size: 14,
      color: ui.selectedItem ? SP.verdigrisHi : SP.parchmentMuted,
      align: 'center',
      weight: ui.selectedItem ? 650 : 500,
    });
}

export function drawHud(r, v, ui = {}, hit, now = 0) {
  const theme = themeFor(v, ui);
  leftHeaderAndPortrait(r, v, ui, hit, theme);
  hangingRack(r, theme);
  clockPanel(r, v, {...ui, now}, hit, theme);
  mapPanel(r, v, ui, hit, theme);
  umbrella(r, ui, hit, theme);
  suitcasePanel(r, v, ui, hit, theme);
  drawMainMenu(r, ui, hit);
}

export function drawMainMenu(r, ui = {}, hit) {
  const b = LAYOUT.menu;
  drawSteampunkButton(r, b, '主菜单', {active: isHot(ui, 'menu'), compact: true, badge: 'M'});
  reg(hit, b, 'menu', '主菜单', 'menu');
}

export function drawDialoguePortrait(r, ui = {}) {
  if (!ui.inDialogue || !ui.dialogueLabel) return;
  const n = LAYOUT.npc;
  drawPlate(r, n, {
    cut: 8,
    top: '#282226',
    bottom: '#17151b',
    border: SP.brass,
    accent: SP.brassHi,
    rivets: true,
    shadow: true,
  });
  const inner = rr(n.x + 8, n.y + 8, n.w - 16, n.h - 50);
  if (ui.dialoguePortrait) {
    r.image(ui.dialoguePortrait, inner.x, inner.y, inner.w, inner.h, {fit: 'contain', alpha: 1});
  } else if (!drawWorldPortrait(r, inner, ui.portraitKind)) {
    r.gradRect(inner.x, inner.y, inner.w, inner.h, '#2a242b', '#18161e');
    drawBureauCrest(r, inner.x + inner.w / 2, inner.y + inner.h / 2, 28, 0, true);
  }
  r.outline(inner.x, inner.y, inner.w, inner.h, SP.brassDim, 1.4);

  // Brass-framed NPC nameplate below cameo
  const plaque = rr(n.x + 8, n.y + n.h - 38, n.w - 16, 30);
  r.gradRect(plaque.x, plaque.y, plaque.w, plaque.h, '#3b281e', '#241814');
  r.outline(plaque.x, plaque.y, plaque.w, plaque.h, SP.brass, 1.2);
  f(r, ui.dialogueLabel, plaque.x + plaque.w / 2, plaque.y + 4, {
    size: 17,
    color: SP.brassGleam,
    align: 'center',
    weight: 740,
    serif: true,
  });
}
