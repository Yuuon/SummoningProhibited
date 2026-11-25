// Layered 320x180 native pixel art scenes for all 7 areas (+ dusk clocktower square).
// Every pixel is authored directly on an integer 320x180 grid with Bayer dithering,
// material palettes, architectural perspective, lighting, and atmosphere.

import { MATERIALS as M } from './palettes.mjs';
import { PixelGrid } from './canvas-grid.mjs';

export const SCENE_W = 320;
export const SCENE_H = 180;

// Shared architectural helpers
function drawCopperPipe(g, x0, y, w, h) {
  g.fillRect(x0, y, w, h, M.brass.dark);
  g.fillRect(x0, y + 1, w, Math.max(1, h - 2), M.brass.copper);
  g.fillRect(x0, y + 1, w, Math.max(1, (h >> 2) + 1), M.brass.copperHi);
  g.fillRect(x0, y + h - 1, w, 1, M.ink.deep);
  // Pipe flange joints every 28px
  for (let fx = x0 + 14; fx < x0 + w - 4; fx += 28) {
    g.fillRect(fx, y - 1, 3, h + 2, M.brass.dark);
    g.fillRect(fx + 1, y, 1, h, M.brass.hi);
  }
}

function drawSteamPlume(g, cx, cy, r) {
  g.ditherGlow(cx, cy, r, M.fx.steamSoft, 0.55);
  g.ditherGlow(cx - 2, cy - 3, Math.max(4, (r * 2) / 3), M.fx.steam, 0.45);
}

function drawLantern(g, cx, cy, glowRadius = 26) {
  g.ditherGlow(cx, cy, glowRadius, M.fx.amber, 0.45);
  g.ditherGlow(cx, cy, Math.floor(glowRadius * 0.5), M.fx.amberHi, 0.55);
  g.fillRect(cx - 2, cy - 4, 5, 7, M.ink.deep);
  g.fillRect(cx - 1, cy - 3, 3, 5, M.fx.amberHi);
  g.fillRect(cx - 3, cy - 5, 7, 1, M.iron.light);
  g.fillRect(cx - 2, cy + 3, 5, 1, M.iron.light);
}

function drawCobbles(g, yStart, cBase, cDark, cHi) {
  g.fillRect(0, yStart, SCENE_W, SCENE_H - yStart, cDark);
  for (let row = 0; yStart + row * 7 < SCENE_H; row++) {
    const y = yStart + row * 7;
    const h = 6 + (row > 5 ? 1 : 0);
    const tileW = 14 + row * 2;
    const shift = (row & 1) ? (tileW >> 1) : 0;
    for (let x = -shift; x < SCENE_W; x += tileW) {
      const hash = (row * 19 + x * 7) & 7;
      g.fillRect(x + 1, y + 1, tileW - 2, h - 1, hash === 0 ? cHi : cBase);
      g.fillRect(x + 1, y + 1, tileW - 2, 1, cHi);
    }
  }
}

function drawArchedDoor(g, x, y, w, h, frameCol, woodCol, woodHi) {
  g.fillRect(x - 3, y - 3, w + 6, h + 3, frameCol);
  g.fillRect(x, y, w, h, woodCol);
  g.fillRect(x + 2, y + 2, w - 4, h - 2, woodHi);
  // Arch top bevel
  g.fillRect(x - 2, y - 4, w + 4, 2, frameCol);
  // Vertical planks & iron hinges
  for (let px = x + 5; px < x + w - 2; px += 5) g.fillRect(px, y + 1, 1, h - 1, M.wood.dark);
  g.fillRect(x + 1, y + 8, 5, 2, M.iron.dark);
  g.fillRect(x + 1, y + h - 10, 5, 2, M.iron.dark);
  g.fillRect(x + w - 5, y + (h >> 1), 3, 3, M.brass.hi);
}

// ---------------------------------------------------------------------------
// 1. REFORM CASE — WORKS (泵站前庭)
// ---------------------------------------------------------------------------

function buildSceneWorks() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Industrial overcast-brass sky
  g.ditherGradV(0, 0, SCENE_W, 82, [M.sky.dayTop, M.sky.dayMid, M.sky.dayLow, M.sky.dayHorizon]);

  // Distant smokestacks & pump-house skyline
  g.fillRect(24, 26, 12, 56, M.stone.dark);
  g.fillRect(26, 26, 3, 56, M.stone.mid);
  g.fillRect(88, 18, 16, 64, M.stone.dark);
  g.fillRect(90, 18, 4, 64, M.stone.mid);
  g.fillRect(218, 22, 14, 60, M.stone.dark);
  g.fillRect(256, 30, 44, 52, M.iron.dark);
  drawSteamPlume(g, 30, 22, 16);
  drawSteamPlume(g, 96, 14, 22);
  drawSteamPlume(g, 224, 18, 18);

  // Main brick pump-station facade wall (y 48..112)
  g.brickWall(0, 52, SCENE_W, 60, M.stone.mid, M.stone.dark, M.stone.light, M.ink.slate, 14, 7);
  // Upper riveted iron gantry bridge crossing background
  g.fillRect(0, 44, SCENE_W, 10, M.iron.dark);
  g.fillRect(0, 45, SCENE_W, 2, M.iron.light);
  g.fillRect(0, 52, SCENE_W, 2, M.ink.deep);
  for (let x = 6; x < SCENE_W; x += 16) {
    g.fillRect(x, 36, 2, 10, M.iron.mid);
    g.fillRect(x, 36, 16, 2, M.iron.light);
    g.line(x, 44, x + 14, 52, M.iron.mid);
  }

  // Thick copper pipes running beneath gantry & into station
  drawCopperPipe(g, 0, 56, SCENE_W, 7);
  drawCopperPipe(g, 0, 66, 250, 5);
  // Vertical exhaust pipe & pressure dial
  g.fillRect(142, 44, 9, 68, M.brass.dark);
  g.fillRect(144, 44, 5, 68, M.brass.copper);
  g.fillRect(145, 44, 2, 68, M.brass.copperHi);
  g.fillCircle(146, 80, 6, M.brass.light);
  g.fillCircle(146, 80, 4, M.paper.light);
  g.line(146, 80, 149, 78, M.paper.seal);

  // Arched tall factory windows letting warm glow through
  for (const wx of [54, 114, 178]) {
    g.fillRect(wx, 72, 22, 30, M.iron.dark);
    g.fillRect(wx + 2, 74, 18, 26, M.fx.amberDark);
    g.ditherRect(wx + 2, 74, 18, 26, M.fx.amber, 0.45);
    g.fillRect(wx + 10, 74, 2, 26, M.iron.dark);
    g.fillRect(wx + 2, 86, 18, 2, M.iron.dark);
  }

  // Control room iron doorway on right side (aligned near u=0.86)
  drawArchedDoor(g, 240, 66, 30, 46, M.iron.light, M.iron.dark, M.iron.mid);
  g.fillRect(245, 74, 20, 10, M.brass.dark);
  g.fillRect(247, 76, 16, 6, M.fx.cyanDark);
  g.ditherRect(247, 76, 16, 6, M.fx.cyan, 0.5);

  // Courtyard stone flagstones (y 112..180)
  drawCobbles(g, 112, M.stone.mid, M.stone.dark, M.stone.light);
  // Brass floor drain grates across courtyard
  g.fillRect(92, 134, 130, 7, M.iron.dark);
  for (let gx = 95; gx < 220; gx += 5) g.fillRect(gx, 135, 2, 5, M.iron.light);
  drawSteamPlume(g, 118, 132, 14);
  drawSteamPlume(g, 198, 132, 12);

  // Wall lanterns
  drawLantern(g, 42, 74, 22);
  drawLantern(g, 232, 72, 24);

  // Foreground vignette & depth shadow on far edges
  g.ditherRect(0, 0, 22, SCENE_H, M.ink.deep, 0.35);
  g.ditherRect(SCENE_W - 22, 0, 22, SCENE_H, M.ink.deep, 0.35);
  return g;
}

// ---------------------------------------------------------------------------
// 2. REFORM CASE — CONTROL (调压机房)
// ---------------------------------------------------------------------------

function buildSceneControl() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Deep steel-and-brick turbine interior
  g.brickWall(0, 0, SCENE_W, 122, M.iron.dark, M.ink.deep, M.iron.mid, M.ink.slate, 18, 9);

  // Ceiling structural beams
  g.fillRect(0, 0, SCENE_W, 14, M.ink.deep);
  for (let bx = 24; bx < SCENE_W; bx += 64) {
    g.fillRect(bx, 0, 10, 122, M.iron.dark);
    g.fillRect(bx + 2, 0, 2, 122, M.iron.mid);
  }

  // Overhead brass pressure conduits
  drawCopperPipe(g, 0, 16, SCENE_W, 8);
  drawCopperPipe(g, 0, 28, SCENE_W, 6);

  // Giant Intake Summoning Ring mounted on center back wall (aligned near u=0.55)
  const rx = 168, ry = 76;
  g.ditherGlow(rx, ry, 42, M.fx.cyanDark, 0.45);
  g.ditherGlow(rx, ry, 28, M.fx.cyan, 0.35);
  g.strokeCircle(rx, ry, 30, M.brass.dark);
  g.strokeCircle(rx, ry, 29, M.brass.light);
  g.strokeCircle(rx, ry, 28, M.brass.hi);
  g.strokeCircle(rx, ry, 24, M.iron.dark);
  g.strokeCircle(rx, ry, 22, M.fx.cyan);
  // Spokes & coil insulators around ring
  for (let a = 0; a < 8; a++) {
    const rad = (a * Math.PI) / 4;
    const ix = Math.round(rx + Math.cos(rad) * 29);
    const iy = Math.round(ry + Math.sin(rad) * 29);
    g.fillCircle(ix, iy, 3, M.brass.copperHi);
    g.set(ix, iy, M.fx.cyanHi);
  }
  // Ring center dark core with faint residual arcs
  g.fillCircle(rx, ry, 20, M.ink.slate);
  g.ditherGlow(rx, ry, 18, M.fx.cyan, 0.25);

  // Massive brass pressure boiler & gauges on right (near u=0.75)
  g.fillRect(228, 38, 54, 84, M.brass.dark);
  g.fillRect(231, 40, 48, 80, M.brass.copper);
  g.fillRect(236, 40, 12, 80, M.brass.copperHi);
  // Rivet bands
  for (const by of [54, 82, 108]) {
    g.fillRect(228, by, 54, 4, M.brass.dark);
    for (let x = 232; x < 280; x += 6) g.set(x, by + 1, M.brass.hi);
  }
  // Pressure dial & red valve wheel
  g.fillCircle(255, 68, 9, M.brass.hi);
  g.fillCircle(255, 68, 7, M.paper.white);
  g.line(255, 68, 260, 64, M.paper.seal);
  g.strokeCircle(238, 96, 7, M.cloth.crimsonHi);
  g.line(231, 96, 245, 96, M.cloth.crimson);
  g.line(238, 89, 238, 103, M.cloth.crimson);

  // Return heavy bulkhead door on left (near u=0.16)
  drawArchedDoor(g, 54, 58, 28, 64, M.iron.light, M.iron.dark, M.iron.mid);
  g.fillCircle(68, 88, 6, M.brass.light);
  g.fillCircle(68, 88, 3, M.iron.dark);

  // Iron catwalk floor & tiled machine deck (y 122..180)
  g.fillRect(0, 122, SCENE_W, 58, M.iron.dark);
  for (let y = 124; y < SCENE_H; y += 6) {
    g.fillRect(0, y, SCENE_W, 1, M.iron.mid);
  }
  for (let x = 0; x < SCENE_W; x += 16) {
    g.line(x, 122, x + (x - 160) * 0.35, 180, M.ink.deep);
  }
  // Yellow/black industrial caution strip along machine plinth edge
  for (let x = 86; x < 252; x += 10) {
    g.fillRect(x, 122, 5, 3, M.brass.hi);
    g.fillRect(x + 5, 122, 5, 3, M.ink.deep);
  }

  // Hanging warm industrial lamps
  drawLantern(g, 114, 38, 26);
  drawLantern(g, 214, 38, 26);
  drawSteamPlume(g, 242, 116, 16);
  return g;
}

// ---------------------------------------------------------------------------
// 3. LEGACY CASE 1 — SQUARE (钟楼广场: Day & Dusk variants)
// ---------------------------------------------------------------------------

function buildSceneSquare(dusk = false) {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Sky gradient down to plaza horizon (ensuring 100% opaque backdrop)
  g.ditherGradV(0, 0, SCENE_W, 116, dusk
    ? [M.sky.duskTop, M.sky.duskMid, M.sky.duskLow, M.sky.duskHorizon]
    : [M.sky.dayTop, M.sky.dayMid, M.sky.dayLow, M.sky.dayHorizon]);

  // Distant terraced town roofs & side-alley walls extending cleanly to plaza level (y=116)
  g.fillPoly([[0, 116], [0, 62], [38, 50], [74, 62], [74, 116]], dusk ? M.ink.indigo : M.stone.dark);
  g.fillPoly([[240, 116], [240, 56], [278, 44], [320, 58], [320, 116]], dusk ? M.ink.indigo : M.stone.dark);
  // Side-alley distant townhouse masonry & lit windows on far right and far left
  g.fillRect(0, 74, 16, 42, dusk ? M.ink.slate : M.stone.mid);
  g.fillRect(4, 84, 6, 9, dusk ? M.fx.amber : M.sky.dayLow);
  g.brickWall(260, 66, 60, 50, dusk ? M.stone.dark : M.stone.mid, M.ink.deep, M.stone.light, M.ink.slate, 12, 6);
  for (const wx of [272, 296]) {
    g.fillRect(wx, 78, 12, 16, M.wood.dark);
    g.fillRect(wx + 2, 80, 8, 12, dusk ? M.fx.amber : M.sky.dayLow);
  }

  // Iconic Gothic-Brass Clocktower rising in right-center (x 190..264)
  g.brickWall(194, 18, 66, 98, dusk ? M.stone.dark : M.stone.mid, M.ink.deep, M.stone.light, M.stone.dark, 12, 6);
  // Spire roof
  g.fillPoly([[190, 20], [227, 2], [264, 20]], M.cloth.navyDark);
  g.fillPoly([[227, 2], [264, 20], [227, 20]], M.ink.deep);
  // Large Illuminated Clock Face
  const cx = 227, cy = 44;
  if (dusk) g.ditherGlow(cx, cy, 24, M.fx.amber, 0.45);
  g.fillCircle(cx, cy, 15, M.brass.dark);
  g.fillCircle(cx, cy, 13, M.brass.hi);
  g.fillCircle(cx, cy, 11, dusk ? M.fx.amberHi : M.paper.white);
  // Clock ticks & hands
  for (let h = 0; h < 12; h++) {
    const a = (h * Math.PI) / 6;
    g.set(Math.round(cx + Math.cos(a) * 9), Math.round(cy + Math.sin(a) * 9), M.ink.deep);
  }
  g.line(cx, cy, cx + 1, cy - 8, M.ink.deep);
  g.line(cx, cy, cx + 6, cy + 2, M.ink.deep);

  // Left archival Clerk's Office building (x 14..108)
  g.brickWall(14, 52, 94, 64, M.stone.warm, M.stone.dark, M.stone.warmHi, M.stone.dark, 12, 6);
  g.fillPoly([[10, 54], [61, 34], [112, 54]], M.wood.dark);
  g.fillRect(10, 53, 102, 3, M.wood.light);
  // Office arched doorway (left) & glowing mullioned window
  drawArchedDoor(g, 38, 76, 22, 40, M.stone.hi, M.wood.dark, M.wood.mid);
  g.fillRect(72, 72, 22, 22, M.wood.dark);
  g.fillRect(74, 74, 18, 18, dusk ? M.fx.amber : M.sky.dayLow);
  g.fillRect(82, 74, 2, 18, M.wood.dark);
  g.fillRect(74, 82, 18, 2, M.wood.dark);

  // Central stone colonnade & town balustrade connecting buildings
  g.fillRect(108, 78, 86, 38, dusk ? M.stone.dark : M.stone.mid);
  for (let ax = 114; ax < 186; ax += 22) {
    g.fillRect(ax, 84, 14, 28, M.ink.slate);
    g.fillRect(ax + 2, 82, 10, 2, M.ink.slate);
  }
  // Wooden town noticeboard in center plaza (register moves here on seed%2===1!)
  g.fillRect(136, 82, 28, 20, M.wood.dark);
  g.fillRect(138, 84, 24, 16, M.wood.light);
  g.fillRect(140, 86, 8, 11, M.paper.light);
  g.fillRect(151, 86, 9, 10, M.paper.white);
  g.fillRect(148, 102, 4, 14, M.wood.dark);

  // Clocktower entrance archway on right
  drawArchedDoor(g, 214, 78, 26, 38, M.brass.mid, M.ink.deep, M.ink.slate);

  // Cobblestone plaza ground (y 116..180)
  drawCobbles(g, 116, dusk ? M.stone.dark : M.stone.mid, M.ink.slate, dusk ? M.stone.mid : M.stone.light);

  // Wrought-iron street lanterns (glow brightly at dusk!)
  for (const lx of [104, 190]) {
    g.fillRect(lx, 76, 2, 44, M.iron.dark);
    g.fillRect(lx - 2, 116, 6, 4, M.iron.mid);
    if (dusk) drawLantern(g, lx + 1, 74, 30);
    else {
      g.fillRect(lx - 1, 71, 4, 5, M.iron.dark);
      g.fillRect(lx, 72, 2, 3, M.paper.light);
    }
  }

  // Dusk twilight overlay tint
  if (dusk) {
    g.ditherRect(0, 0, SCENE_W, SCENE_H, M.sky.duskTop, 0.2);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 4. LEGACY CASE 1 — OFFICE (文书房)
// ---------------------------------------------------------------------------

function buildSceneOffice() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Paneled wood & plaster study walls
  g.fillRect(0, 0, SCENE_W, 118, M.wood.dark);
  g.brickWall(0, 0, SCENE_W, 86, M.stone.warm, M.stone.dark, M.stone.warmHi, M.wood.dark, 20, 12);
  // Dark wood wainscoting
  g.fillRect(0, 82, SCENE_W, 36, M.wood.dark);
  for (let px = 8; px < SCENE_W; px += 24) {
    g.strokeRect(px, 86, 18, 28, M.wood.mid);
  }

  // Tall archival bookshelves packed with color-coded ledgers
  for (const bx of [86, 224]) {
    g.fillRect(bx, 18, 66, 98, M.wood.dark);
    g.strokeRect(bx, 18, 66, 98, M.wood.light);
    for (let sy = 26; sy < 108; sy += 18) {
      g.fillRect(bx + 2, sy + 13, 62, 3, M.wood.light);
      const bookCols = [M.cloth.crimson, M.cloth.navy, M.cloth.olive, M.wood.light, M.brass.mid, M.cloth.teal];
      for (let i = 0; i < 12; i++) {
        const col = bookCols[(sy + i * 5) % bookCols.length];
        const bh = 10 + ((i + sy) % 3);
        g.fillRect(bx + 4 + i * 5, sy + 13 - bh, 4, bh, col);
        g.set(bx + 5 + i * 5, sy + 15 - bh, M.brass.hi);
      }
    }
  }

  // Tall arched mullioned window in center-right casting cool daylight shaft
  g.fillRect(160, 16, 50, 62, M.wood.dark);
  g.fillRect(164, 20, 42, 54, M.sky.dayLow);
  g.ditherGradV(164, 20, 42, 54, [M.sky.dayMid, M.sky.dayLow, M.sky.dayHorizon]);
  g.fillRect(184, 20, 2, 54, M.wood.dark);
  g.fillRect(164, 46, 42, 2, M.wood.dark);

  // Return oak door propped open on left (near u=0.15)
  drawArchedDoor(g, 38, 44, 34, 74, M.wood.light, M.wood.mid, M.wood.hi);

  // Wooden floorboards (y 118..180)
  g.fillRect(0, 118, SCENE_W, 62, M.wood.mid);
  for (let y = 122; y < SCENE_H; y += 7) g.fillRect(0, y, SCENE_W, 1, M.wood.dark);
  for (let x = 10; x < SCENE_W; x += 42) g.fillRect(x, 118, 1, 62, M.wood.dark);

  // Angled cool window light beam on floor
  g.fillPoly([[164, 76], [206, 76], [176, 170], [118, 170]], [199, 214, 217, 45]);

  // Heavy clerk's mahogany desk in center-right (holds ledger/note AND hidden copper key!)
  g.fillRect(114, 102, 126, 44, M.wood.dark);
  g.fillRect(112, 98, 130, 8, M.wood.light);
  g.fillRect(114, 98, 126, 2, M.wood.hi);
  g.fillRect(122, 110, 40, 26, M.wood.mid);
  g.fillRect(192, 110, 40, 26, M.wood.mid);
  g.fillRect(139, 119, 6, 2, M.brass.hi); // drawer pulls
  g.fillRect(209, 119, 6, 2, M.brass.hi);
  // Wax seal, inkwell, and subtle glinting copper key on right corner of desk
  g.fillRect(188, 92, 6, 6, M.ink.deep);
  g.line(191, 92, 196, 84, M.paper.white); // quill
  // Subtle copper key pixel detail on right of desk
  g.fillRect(216, 100, 8, 2, M.brass.copperHi);
  g.fillCircle(215, 101, 2, M.brass.light);
  g.set(215, 100, M.brass.hi);

  // Desk brass green-shaded banker lamp
  drawLantern(g, 130, 88, 26);
  return g;
}

// ---------------------------------------------------------------------------
// 5. LEGACY CASE 1 — TOWER (钟楼内侧)
// ---------------------------------------------------------------------------

function buildSceneTower() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Curved stone bell-tower interior
  g.brickWall(0, 0, SCENE_W, 126, M.stone.dark, M.ink.deep, M.stone.mid, M.ink.slate, 16, 8);

  // Narrow gothic lancet windows streaming diagonal light shafts
  for (const wx of [104, 214]) {
    g.fillRect(wx, 18, 14, 48, M.ink.deep);
    g.fillRect(wx + 2, 20, 10, 44, M.sky.dayLow);
    g.fillPoly([[wx + 2, 64], [wx + 12, 64], [wx - 12, 160], [wx - 34, 160]], [199, 214, 217, 36]);
  }

  // Enormous interlocking brass clockwork gears behind the chamber
  const gears = [
    { x: 162, y: 46, r: 34, col: M.brass.dark, hi: M.brass.mid },
    { x: 242, y: 66, r: 28, col: M.brass.mid, hi: M.brass.light },
    { x: 96, y: 68, r: 22, col: M.brass.dark, hi: M.brass.mid },
  ];
  for (const gr of gears) {
    g.strokeCircle(gr.x, gr.y, gr.r, gr.col);
    g.strokeCircle(gr.x, gr.y, gr.r - 2, gr.hi);
    g.strokeCircle(gr.x, gr.y, Math.floor(gr.r * 0.45), gr.col);
    for (let t = 0; t < 12; t++) {
      const a = (t * Math.PI) / 6;
      const tx = Math.round(gr.x + Math.cos(a) * (gr.r + 3));
      const ty = Math.round(gr.y + Math.sin(a) * (gr.r + 3));
      g.fillRect(tx - 2, ty - 2, 4, 4, gr.hi);
      if (t % 3 === 0) g.line(gr.x, gr.y, tx, ty, gr.col);
    }
    g.fillCircle(gr.x, gr.y, 4, M.iron.light);
  }

  // Heavy bell ropes hanging vertically
  g.fillRect(280, 0, 3, 130, M.paper.shadow);
  g.fillRect(288, 0, 2, 118, M.paper.mid);

  // Return arched doorway on left (near u=0.16)
  drawArchedDoor(g, 38, 66, 26, 60, M.stone.light, M.wood.dark, M.wood.mid);

  // Stone flagstone floor (y 126..180)
  drawCobbles(g, 126, M.stone.dark, M.ink.deep, M.stone.mid);

  // Central carved stone summoning plinth (echo residue revealed by clamp!)
  g.fillRect(138, 108, 64, 34, M.stone.mid);
  g.fillRect(134, 104, 72, 8, M.stone.hi);
  g.fillRect(142, 116, 56, 20, M.stone.dark);
  // Subtle faint summoning inscription (not glowing brightly until clamp reveals tool hotspot)
  g.strokeCircle(170, 104, 14, M.fx.cyanDark);
  g.ditherGlow(170, 102, 18, M.fx.cyanDark, 0.3);

  drawLantern(g, 74, 70, 24);
  drawLantern(g, 264, 74, 24);
  return g;
}

// ---------------------------------------------------------------------------
// 6. CASE 2 — PIER (渡口)
// ---------------------------------------------------------------------------

function buildScenePier() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Misty twilight harbor sky
  g.ditherGradV(0, 0, SCENE_W, 88, [M.sky.nightTop, M.sky.nightMid, M.sky.dayTop, M.sky.mist]);

  // Distant harbor headland & moored sailboat silhouette
  g.fillPoly([[0, 88], [0, 72], [44, 68], [92, 78], [136, 88]], M.ink.slate);
  // Sailboat mast & rigging
  g.fillRect(86, 40, 2, 46, M.ink.deep);
  g.fillPoly([[88, 44], [108, 72], [88, 74]], M.stone.mid);
  g.fillPoly([[70, 78], [108, 78], [102, 86], [74, 86]], M.wood.dark);

  // Rippling harbor water (y 84..122)
  g.ditherGradV(0, 84, SCENE_W, 38, [M.sky.waterDark, M.sky.waterMid, M.sky.waterDark]);
  for (let wy = 88; wy < 120; wy += 4) {
    for (let wx = (wy * 7) % 19; wx < SCENE_W; wx += 26) {
      g.fillRect(wx, wy, 10 + (wy & 3), 1, M.sky.waterHi);
    }
  }

  // Timber warehouse facade on right side (x 216..320)
  g.fillRect(216, 36, 104, 86, M.wood.dark);
  for (let px = 220; px < SCENE_W; px += 8) g.fillRect(px, 38, 6, 82, M.wood.mid);
  g.fillPoly([[210, 38], [268, 16], [320, 34], [320, 38]], M.iron.dark);
  // Warehouse side door (near u=0.84)
  drawArchedDoor(g, 244, 64, 28, 56, M.iron.mid, M.wood.dark, M.wood.light);

  // Old mechanical cargo lift gantry crane frame in center-back (near u=0.53)
  g.fillRect(154, 42, 4, 78, M.iron.dark);
  g.fillRect(194, 42, 4, 78, M.iron.dark);
  g.fillRect(150, 40, 52, 5, M.iron.mid);
  g.fillRect(172, 45, 2, 26, M.brass.mid); // hoist cable
  g.strokeRect(162, 70, 24, 24, M.brass.dark); // hanging basket frame
  g.fillRect(164, 86, 20, 8, M.wood.mid);

  // Wet wooden pier planks & pilings (y 118..180)
  g.fillRect(0, 118, SCENE_W, 62, M.wood.dark);
  for (let y = 120; y < SCENE_H; y += 6) {
    g.fillRect(0, y, SCENE_W, 4, (y % 12 === 0) ? M.wood.mid : M.wood.dark);
    g.ditherRect(0, y, SCENE_W, 2, M.sky.waterHi, 0.12); // wet sheen
  }
  // Heavy rope bollards along pier edge
  for (const bx of [54, 132, 204]) {
    g.fillRect(bx, 110, 8, 16, M.iron.dark);
    g.fillRect(bx - 1, 108, 10, 3, M.iron.light);
    g.fillRect(bx + 1, 116, 6, 3, M.paper.shadow); // coiled rope
  }

  // Notice post on left pier
  g.fillRect(62, 74, 22, 16, M.wood.mid);
  g.fillRect(65, 76, 16, 12, M.paper.light);
  g.fillRect(71, 90, 4, 30, M.wood.dark);

  // Warm dockside oil lanterns reflecting on water
  drawLantern(g, 236, 62, 26);
  drawLantern(g, 48, 88, 22);
  g.ditherRect(42, 98, 14, 18, M.fx.amber, 0.22); // water reflection
  return g;
}

// ---------------------------------------------------------------------------
// 7. CASE 2 — STORE (仓房)
// ---------------------------------------------------------------------------

function buildSceneStore() {
  const g = new PixelGrid(SCENE_W, SCENE_H);
  // Dark timber warehouse interior walls
  g.fillRect(0, 0, SCENE_W, 120, M.wood.dark);
  for (let px = 0; px < SCENE_W; px += 12) {
    g.fillRect(px + 1, 0, 10, 120, M.ink.slate);
    g.fillRect(px + 2, 0, 8, 120, M.wood.dark);
  }
  // Cross-braced ceiling rafters
  g.fillRect(0, 0, SCENE_W, 14, M.ink.deep);
  for (let rx = 20; rx < SCENE_W; rx += 70) {
    g.fillRect(rx, 0, 8, 120, M.wood.mid);
    g.line(rx + 8, 14, rx + 30, 36, M.wood.mid);
  }

  // Stacked shipping crates & barrels in background
  const drawCrate = (x, y, w, h) => {
    g.fillRect(x, y, w, h, M.wood.mid);
    g.strokeRect(x, y, w, h, M.wood.dark);
    g.fillRect(x + 1, y + 1, w - 2, 2, M.wood.light);
    g.line(x + 2, y + 2, x + w - 3, y + h - 3, M.wood.dark);
  };
  drawCrate(84, 72, 34, 30);
  drawCrate(90, 48, 26, 24);
  drawCrate(120, 82, 28, 26);
  drawCrate(196, 76, 32, 32);

  // Side exit door back to pier on left (near u=0.16)
  drawArchedDoor(g, 38, 56, 28, 64, M.iron.mid, M.wood.mid, M.wood.light);

  // Old cargo lift shaft & hanging basket on right (near u=0.79)
  g.fillRect(236, 14, 44, 108, M.ink.deep);
  g.fillRect(236, 14, 4, 108, M.iron.mid);
  g.fillRect(276, 14, 4, 108, M.iron.mid);
  g.fillRect(256, 14, 2, 54, M.brass.mid);
  g.strokeRect(244, 68, 28, 34, M.brass.light);
  g.fillRect(246, 94, 24, 8, M.wood.light);

  // Dusty plank warehouse floor (y 120..180)
  g.fillRect(0, 120, SCENE_W, 60, M.wood.dark);
  for (let y = 124; y < SCENE_H; y += 8) g.fillRect(0, y, SCENE_W, 1, M.ink.deep);

  // Wooden handcart in center with subtle summoning trace beside it (near u=0.50)
  g.fillRect(142, 114, 38, 12, M.wood.light);
  g.strokeRect(142, 114, 38, 12, M.wood.dark);
  g.fillCircle(150, 130, 6, M.wood.mid);
  g.fillCircle(150, 130, 2, M.iron.light);
  g.fillCircle(174, 130, 6, M.wood.mid);
  g.fillCircle(174, 130, 2, M.iron.light);
  // Subtle faint summoning mark on floor beside handcart
  g.strokeCircle(164, 144, 12, M.fx.cyanDark);

  // Hanging central oil lantern casting warm amber pool
  g.fillRect(159, 0, 2, 40, M.iron.mid);
  drawLantern(g, 160, 44, 52);
  // Warm light pool on floorboards
  g.ditherGlow(160, 138, 46, M.fx.amberDark, 0.35);
  return g;
}

export function buildAllScenes() {
  return {
    scene_works: buildSceneWorks(),
    scene_control: buildSceneControl(),
    scene_square: buildSceneSquare(false),
    scene_square_dusk: buildSceneSquare(true),
    scene_office: buildSceneOffice(),
    scene_tower: buildSceneTower(),
    scene_pier: buildScenePier(),
    scene_store: buildSceneStore(),
  };
}
