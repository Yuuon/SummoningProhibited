// Hand-crafted native pixel sprites on fixed integer grids.
// Protagonist (64x128, feet & lower calves cropped), NPCs (28x40),
// scene props (28x28), briefcase items (32x16 / 16x16), and tactical umbrella (48x18).

import { MATERIALS as M, SPRITE_PALETTE as P } from './palettes.mjs';
import { PixelGrid, fromAscii } from './canvas-grid.mjs';

// ---------------------------------------------------------------------------
// 1. Briefcase Items & HUD Native Sprites (ASCII indexed matrices)
// ---------------------------------------------------------------------------

const ITEM_CLAMP_ROWS = [
  '................................',
  '.............KKKKKK.............',
  '............KGGYYGGK............',
  '....KKKKKKKKGbBKKBbGKKKKKKKK....',
  '...KZZxxXXKKGbBKKBbGKKXXxxZZK...',
  '..KZZxKKXXKKbBGGGGbBKKXXKKxZZK..',
  '..KXxK..KKKKbBGYYGbBKKKK..KxXK..',
  '..KXK......KbBGGGGbBK......KXK..',
  '..KXxK..KKKKbBGGGGbBKKKK..KxXK..',
  '..KZZxKKXXKKbBbKKbBbKKXXKKxZZK..',
  '...KZZxxXXKKbBbKKbBbKKXXxxZZK...',
  '....KKKKKKKKbBbKKbBbKKKKKKKK....',
  '............KbbKKbbK............',
  '.............KK..KK.............',
  '................................',
  '................................',
];

const ITEM_KEY_ROWS = [
  '................',
  '....KKKKKK......',
  '...KGGYYGGK.....',
  '..KGYK..KGGK....',
  '..KGBK..KBGK....',
  '...KGGbbGGK.....',
  '....KKbBKK......',
  '......KbBK......',
  '......KbBKKKK...',
  '......KbBGYGK...',
  '......KbBKKbK...',
  '......KbBGYGK...',
  '......KbBKKBK...',
  '......KBBK......',
  '.......KK.......',
  '................',
];

const ITEM_LOCKPICK_ROWS = [
  '................',
  '...........KKK..',
  '..........KMMK..',
  '.........KmMK...',
  '........KiMK....',
  '.......KiMK.....',
  '......KiMK..KK..',
  '.....KiMK..KMK..',
  '....KBBK..KiMK..',
  '...KBGbK.KiMK...',
  '..KBGbK.KiMK....',
  '..KBBK.KBBK.....',
  '...KK.KBGbK.....',
  '......KBBK......',
  '.......KK.......',
  '................',
];

const ITEM_GAUGE_ROWS = [
  '................',
  '..KKKKKKKKKKKK..',
  '.KGYYYYGGGGGGGK.',
  '.KGBKBKBKBKBKGK.',
  '.KGGbGbGbGbGGGK.',
  '.KKKKKKKKKKKKKK.',
  '.....KbbGK......',
  '.....KbBGK......',
  '....KKXZZKK.....',
  '...KbbXZZbbK....',
  '...KbBGYYGbK....',
  '...KbbGGGGbK....',
  '....KKbBBKK.....',
  '......KKKK......',
  '................',
  '................',
];

const HUD_UMBRELLA_ROWS = [
  '................................................',
  '................................................',
  '..............KKKKKKKKKKKKKKKKKK................',
  '..........KKKKnnnnnuuuuunnnnnnnnKKKK............',
  '.......KKKnnnnuuKKuuunnnnnKKnnnnnnnnKKK.........',
  '.....KKnnnuuuuKKuunnnnnnnnKKnnnnNNnnnnnKK.......',
  '....KnnnuuuKKKnnnGGGGGGnnnKKKnnnNNNNnnnnnK......',
  '...KnnKKKKKbbGYYGGGGGGGGGGGGYbbKKKKKKnnnnnK.....',
  '..KGGGGYYGGbbbbBBBBBBBBBBBBbbbbGGGGYYGGGGGGKK...',
  '..KKKKKKKKKbbbKKKKKKKKKKKKKKbbbKKKKKKKKKKKBGK...',
  '.........................................KbBK...',
  '........................................KBGK....',
  '........................................KBGK....',
  '.........................................KK.....',
  '................................................',
  '................................................',
  '................................................',
  '................................................',
];

const HUD_DOSSIER_ROWS = [
  '................',
  '..KKKKKK........',
  '.KddddDDKKKKKK..',
  '.KdLLLLLLLLLLdK.',
  '.KdLAAALLLLLLdK.',
  '.KdLLLLLLLLLLdK.',
  '.KdLAAAAAALLLdK.',
  '.KdLLLLLLQQLLdK.',
  '.KdLAAAALQQLLdK.',
  '.KdLLLLLLLLLLdK.',
  '.KdLAAAAAAALLdK.',
  '.KdLLLLLLLLLLdK.',
  '.KddddddddddddK.',
  '..KKKKKKKKKKKK..',
  '................',
  '................',
];

// ---------------------------------------------------------------------------
// 2. Protagonist Full-Body Native Portrait (64 x 128, cropped at mid-calf)
// ---------------------------------------------------------------------------

function buildProtagonist(state = 'healthy') {
  const g = new PixelGrid(64, 128);
  const injured = state === 'injured';
  const critical = state === 'critical';
  const dy = critical ? 4 : injured ? 1 : 0; // slightly slumped when critical

  const coatD = M.cloth.navyDark;
  const coatM = M.cloth.navy;
  const coatH = M.cloth.navyHi;
  const scarfD = M.cloth.crimsonDark;
  const scarfM = M.cloth.crimson;
  const scarfH = M.cloth.crimsonHi;

  // Back hair & coat silhouette behind torso
  g.fillRect(21, 14 + dy, 22, 22, M.hair.dark);
  g.fillRect(19, 18 + dy, 26, 14, M.hair.dark);

  // Bureau investigator fedora/peaked cap (signature silhouette!)
  g.fillRect(15, 13 + dy, 34, 3, coatD);
  g.fillRect(13, 15 + dy, 38, 2, coatM);
  g.fillRect(20, 7 + dy, 24, 7, coatM);
  g.fillRect(22, 6 + dy, 20, 2, coatH);
  g.fillRect(20, 12 + dy, 24, 2, scarfM); // crimson hatband
  g.fillRect(30, 11 + dy, 4, 3, M.brass.hi); // brass bureau crest on cap

  // Face & jaw (head: y 17..35)
  g.fillRect(23, 17 + dy, 18, 15, M.skin.light);
  g.fillRect(25, 31 + dy, 14, 3, M.skin.light);
  g.fillRect(27, 33 + dy, 10, 2, M.skin.mid);
  // Subtle facial shadow under hat brim & jaw
  g.fillRect(23, 17 + dy, 18, 2, M.skin.shadow);
  g.fillRect(23, 19 + dy, 3, 11, M.skin.mid);
  g.fillRect(38, 20 + dy, 3, 9, M.skin.mid);
  // Hair bangs framing face
  g.fillRect(21, 17 + dy, 4, 12, M.hair.dark);
  g.fillRect(39, 17 + dy, 4, 12, M.hair.dark);
  g.fillRect(24, 17 + dy, 5, 4, M.hair.brown);
  g.fillRect(34, 17 + dy, 6, 3, M.hair.brown);

  // Eyes (sharp investigator gaze; narrowed/squinting if critical)
  if (critical) {
    g.fillRect(26, 23 + dy, 4, 1, M.ink.deep);
    g.fillRect(34, 23 + dy, 4, 1, M.ink.deep);
    g.fillRect(27, 24 + dy, 2, 1, M.fx.cyan);
    g.fillRect(35, 24 + dy, 2, 1, M.fx.cyan);
  } else {
    g.fillRect(26, 22 + dy, 4, 3, M.paper.white);
    g.fillRect(34, 22 + dy, 4, 3, M.paper.white);
    g.fillRect(27, 22 + dy, 2, 3, M.ink.deep);
    g.fillRect(35, 22 + dy, 2, 3, M.ink.deep);
    g.set(27, 22 + dy, M.fx.cyanHi);
    g.set(35, 22 + dy, M.fx.cyanHi);
    // Eyebrows
    g.fillRect(25, 20 + dy, 5, 1, M.hair.dark);
    g.fillRect(34, 20 + dy, 5, 1, M.hair.dark);
  }
  // Nose & mouth
  g.fillRect(31, 26 + dy, 2, 2, M.skin.mid);
  g.fillRect(29, 30 + dy, 6, 1, critical ? M.skin.shadow : M.skin.mid);

  // Injury details on face
  if (injured || critical) {
    // Bandage strip on cheek
    g.fillRect(35, 26 + dy, 5, 3, M.fx.bandage);
    g.fillRect(37, 27 + dy, 1, 1, M.fx.blood);
  }
  if (critical) {
    // Forehead bandage + bruise
    g.fillRect(23, 18 + dy, 8, 3, M.fx.bandage);
    g.fillRect(26, 19 + dy, 2, 1, M.fx.blood);
    g.fillRect(25, 26 + dy, 3, 2, M.skin.shadow);
  }

  // Neck & high collar + crimson Chrono Bureau scarf
  g.fillRect(28, 34 + dy, 8, 5, M.skin.mid);
  g.fillRect(22, 36 + dy, 20, 7, scarfM);
  g.fillRect(23, 37 + dy, 18, 2, scarfH);
  g.fillRect(22, 41 + dy, 20, 2, scarfD);
  // Scarf trailing end tucked across chest
  g.fillRect(26, 42 + dy, 8, 11, scarfM);
  g.fillRect(27, 43 + dy, 3, 9, scarfH);
  g.fillRect(32, 43 + dy, 2, 10, scarfD);

  // Shoulders & trench coat torso (y 38..74)
  g.fillPoly([
    [14, 42 + dy], [23, 38 + dy], [41, 38 + dy], [50, 42 + dy],
    [47, 74 + dy], [17, 74 + dy],
  ], coatM);
  // Coat capelet / storm flap over shoulders
  g.fillRect(14, 41 + dy, 36, 11, coatH);
  g.fillRect(15, 49 + dy, 34, 3, coatD);
  g.fillRect(24, 39 + dy, 16, 13, coatM);
  // Wide lapel collars
  g.fillPoly([[22, 39 + dy], [27, 43 + dy], [25, 53 + dy], [19, 49 + dy]], coatH);
  g.fillPoly([[42, 39 + dy], [37, 43 + dy], [39, 53 + dy], [45, 49 + dy]], coatH);
  // Inner waistcoat (dark vest under coat)
  g.fillRect(27, 45 + dy, 10, 25, M.iron.dark);
  g.fillRect(28, 47 + dy, 8, 22, M.wood.dark);
  // Brass pocket watch chain across waistcoat
  g.line(29, 58 + dy, 35, 61 + dy, M.brass.hi);
  g.set(32, 60 + dy, M.brass.light);
  // Brass bureau badge on left chest
  g.fillRect(38, 46 + dy, 5, 5, M.brass.light);
  g.fillRect(39, 47 + dy, 3, 3, M.brass.hi);
  g.set(40, 48 + dy, M.fx.cyan);

  // Double-breasted brass coat buttons
  for (const by of [54, 61, 68]) {
    g.fillRect(24, by + dy, 2, 2, M.brass.hi);
    g.fillRect(38, by + dy, 2, 2, M.brass.hi);
  }

  // Leather cross-body satchel strap & waist belt
  g.line(18, 42 + dy, 45, 70 + dy, M.wood.light);
  g.line(19, 42 + dy, 46, 70 + dy, M.wood.dark);
  g.fillRect(17, 69 + dy, 30, 5, M.wood.dark);
  g.fillRect(17, 70 + dy, 30, 2, M.wood.light);
  g.fillRect(29, 69 + dy, 6, 5, M.brass.light); // brass buckle
  g.fillRect(31, 70 + dy, 2, 3, M.wood.dark);

  // Left arm (viewer's left) resting near belt / holding coat hem
  g.fillPoly([[14, 42 + dy], [20, 46 + dy], [18, 72 + dy], [11, 70 + dy]], coatM);
  g.fillRect(12, 45 + dy, 3, 22, coatH);
  g.fillRect(17, 50 + dy, 2, 20, coatD);
  // Gloved hand
  g.fillRect(11, 70 + dy, 7, 7, M.wood.dark);
  g.fillRect(12, 71 + dy, 4, 4, M.wood.mid);

  // Right arm (viewer's right): raised slightly adjusting lapel/pocket watch, or clutching side when critical
  if (critical) {
    g.fillPoly([[44, 44 + dy], [50, 42 + dy], [52, 66 + dy], [42, 68 + dy]], coatM);
    g.fillRect(34, 62 + dy, 12, 7, coatD);
    g.fillRect(31, 63 + dy, 7, 6, M.wood.dark); // gloved hand clutching ribs
    g.fillRect(34, 65 + dy, 4, 3, M.fx.blood);
  } else {
    g.fillPoly([[44, 44 + dy], [50, 42 + dy], [53, 70 + dy], [46, 72 + dy]], coatM);
    g.fillRect(48, 45 + dy, 3, 22, coatH);
    g.fillRect(46, 70 + dy, 7, 7, M.wood.dark);
    g.fillRect(48, 71 + dy, 4, 4, M.wood.mid);
    // Small brass pocket watch glint in right hand when healthy
    if (!injured) {
      g.fillCircle(50, 77 + dy, 3, M.brass.light);
      g.fillCircle(50, 77 + dy, 1, M.brass.hi);
    }
  }

  // Long flaring trench coat tails (y 74..116)
  g.fillPoly([
    [17, 74 + dy], [47, 74 + dy], [53, 114 + dy], [35, 114 + dy],
    [32, 88 + dy], [29, 114 + dy], [11, 114 + dy],
  ], coatM);
  // Coat shadow folds & highlights
  g.fillPoly([[17, 74 + dy], [23, 74 + dy], [18, 114 + dy], [11, 114 + dy]], coatH);
  g.fillPoly([[42, 74 + dy], [47, 74 + dy], [53, 114 + dy], [46, 114 + dy]], coatD);
  g.fillRect(12, 112 + dy, 17, 2, coatD);
  g.fillRect(35, 112 + dy, 18, 2, coatD);

  // Scuffs / tears / arm bandage for injured & critical states
  if (injured || critical) {
    // Torn sleeve + bandage wrap on left forearm
    g.fillRect(12, 59 + dy, 6, 5, M.fx.bandage);
    g.fillRect(13, 61 + dy, 3, 1, M.fx.blood);
    // Dust & coat scuffed marks
    g.ditherRect(14, 92 + dy, 12, 16, M.stone.warm, 0.35);
    g.ditherRect(38, 86 + dy, 12, 20, M.stone.dark, 0.35);
  }
  if (critical) {
    // Diagonal slash across lower coat & dark crimson stain
    g.line(20, 78 + dy, 30, 88 + dy, M.ink.deep);
    g.line(21, 78 + dy, 31, 88 + dy, M.fx.blood);
    g.fillRect(45, 56 + dy, 6, 5, M.fx.bandage);
    g.fillRect(47, 58 + dy, 2, 2, M.fx.blood);
  }

  // Trousers & upper calves extending all the way to bottom edge y=127
  // Feet and lower calves are intentionally cropped off below y=127!
  g.fillRect(20, 84 + dy, 10, 44 - dy, M.iron.dark);
  g.fillRect(34, 84 + dy, 10, 44 - dy, M.iron.dark);
  g.fillRect(22, 86 + dy, 4, 42 - dy, M.iron.mid);
  g.fillRect(36, 86 + dy, 4, 42 - dy, M.iron.mid);
  // Subtle knee creases
  g.fillRect(21, 108 + dy, 8, 2, M.ink.deep);
  g.fillRect(35, 108 + dy, 8, 2, M.ink.deep);

  // Crisp 1-pixel exterior dark outline
  g.addOutline(M.ink.deep);
  // Ensure bottom crop edge stays clean (no bottom horizontal cap closing off cropped legs)
  for (let x = 0; x < 64; x++) {
    const above = g.get(x, 126);
    if (above[3] > 0) g.set(x, 127, above);
  }
  return g;
}

// ---------------------------------------------------------------------------
// 3. NPC Full-Figure Native Pixel Sprites (28 x 40)
// ---------------------------------------------------------------------------

function buildNpc(cfg) {
  const g = new PixelGrid(28, 40);
  // Ground shadow oval (semi-transparent dark)
  g.fillRect(7, 36, 14, 3, [13, 15, 24, 150]);
  g.fillRect(9, 35, 10, 4, [13, 15, 24, 170]);

  // Boots & legs
  g.fillRect(9, 28, 4, 8, cfg.pants);
  g.fillRect(15, 28, 4, 8, cfg.pants);
  g.fillRect(8, 34, 5, 3, M.wood.dark);
  g.fillRect(15, 34, 5, 3, M.wood.dark);

  // Torso / Coat / Tunic
  g.fillRect(8, 16, 12, 13, cfg.coat);
  g.fillRect(9, 17, 4, 11, cfg.coatHi);
  g.fillRect(17, 17, 3, 11, cfg.coatDark);

  // Arms
  g.fillRect(5, 17, 3, 10, cfg.coat);
  g.fillRect(20, 17, 3, 10, cfg.coatDark);
  g.fillRect(5, 26, 3, 3, M.skin.light);
  g.fillRect(20, 26, 3, 3, M.skin.mid);

  // Accent (apron, scarf, badge, cape, toolbag)
  if (cfg.accent === 'apron') {
    g.fillRect(10, 19, 8, 12, M.wood.light);
    g.fillRect(11, 20, 6, 9, M.wood.hi);
    g.fillRect(12, 22, 4, 2, M.brass.hi); // copper dust / pocket
  } else if (cfg.accent === 'badge') {
    g.fillRect(10, 19, 8, 10, cfg.coatHi);
    g.fillRect(15, 19, 4, 4, M.brass.hi); // bright "异客" badge!
    g.fillRect(16, 20, 2, 2, M.paper.white);
  } else if (cfg.accent === 'cape') {
    g.fillPoly([[6, 16], [22, 16], [24, 31], [4, 31]], cfg.coatDark);
    g.fillRect(8, 16, 12, 3, M.paper.light); // fur trim collar
    g.fillRect(11, 20, 6, 9, cfg.coat);
    g.line(22, 24, 24, 36, M.brass.light); // cane
    g.set(22, 23, M.brass.hi);
  } else if (cfg.accent === 'goggles') {
    g.fillRect(10, 17, 8, 12, cfg.coatHi);
    g.fillRect(9, 24, 10, 2, M.wood.dark); // tool belt
    g.fillRect(12, 24, 4, 2, M.brass.hi);
    // Roll of blueprint/schedule in hand
    g.fillRect(20, 22, 4, 7, M.paper.light);
    g.fillRect(21, 23, 2, 5, M.paper.white);
  } else if (cfg.accent === 'vest') {
    g.fillRect(9, 17, 10, 11, M.wood.mid);
    g.fillRect(12, 17, 4, 11, M.paper.light);
    g.fillRect(16, 20, 2, 2, M.brass.light); // local foreman badge
  } else if (cfg.accent === 'bag') {
    g.fillRect(19, 25, 6, 7, M.wood.mid); // wet tool bag
    g.fillRect(20, 26, 4, 5, M.wood.light);
    g.fillRect(21, 24, 2, 2, M.iron.hi); // protruding wrench
  } else if (cfg.accent === 'ledger') {
    g.fillRect(9, 16, 10, 3, M.wood.hi); // fur collar
    g.fillRect(18, 21, 6, 7, M.cloth.crimson); // merchant ledger
    g.fillRect(19, 22, 4, 5, M.paper.light);
  } else if (cfg.accent === 'halberd') {
    g.fillRect(9, 17, 10, 9, M.iron.light); // breastplate
    g.fillRect(11, 18, 6, 5, M.iron.hi);
    g.line(23, 4, 23, 36, M.wood.light); // polearm shaft
    g.fillPoly([[21, 4], [25, 4], [26, 11], [23, 12]], M.iron.hi); // blade
  }

  // Head
  g.fillRect(10, 7, 8, 8, M.skin.light);
  g.fillRect(10, 13, 8, 2, M.skin.mid);
  // Eyes
  g.set(12, 10, M.ink.deep);
  g.set(16, 10, M.ink.deep);
  // Hair
  g.fillRect(9, 5, 10, 4, cfg.hair);
  g.fillRect(9, 8, 2, 5, cfg.hair);
  g.fillRect(17, 8, 2, 5, cfg.hair);
  if (cfg.longHair) {
    g.fillRect(8, 10, 2, 7, cfg.hair);
    g.fillRect(18, 10, 2, 7, cfg.hair);
  }

  // Headgear
  if (cfg.hat === 'goggles') {
    g.fillRect(9, 6, 10, 2, M.wood.dark);
    g.fillRect(10, 5, 3, 3, M.brass.hi);
    g.fillRect(15, 5, 3, 3, M.brass.hi);
    g.set(11, 6, M.fx.cyanHi);
    g.set(16, 6, M.fx.cyanHi);
  } else if (cfg.hat === 'cap') {
    g.fillRect(8, 4, 12, 3, cfg.coatDark);
    g.fillRect(9, 3, 10, 2, cfg.coat);
  } else if (cfg.hat === 'tophat') {
    g.fillRect(7, 5, 14, 2, M.ink.slate);
    g.fillRect(9, 1, 10, 5, M.ink.slate);
    g.fillRect(9, 4, 10, 1, M.brass.light);
  } else if (cfg.hat === 'helm') {
    g.fillRect(9, 3, 10, 6, M.iron.mid);
    g.fillRect(10, 4, 8, 2, M.iron.hi);
    g.fillRect(13, 1, 2, 3, M.cloth.crimson);
  }

  g.addOutline(M.ink.deep);
  return g;
}

// ---------------------------------------------------------------------------
// 4. Interactive Scene Props (28 x 28 native pixels)
// ---------------------------------------------------------------------------

function buildProp(kind) {
  const g = new PixelGrid(28, 28);
  if (kind === 'door') {
    // Arched brass-framed doorway marker
    g.fillRect(6, 5, 16, 21, M.wood.dark);
    g.fillRect(8, 7, 12, 18, M.wood.mid);
    g.fillRect(9, 8, 4, 16, M.wood.light);
    g.strokeRect(6, 5, 16, 21, M.brass.mid);
    g.fillRect(7, 4, 14, 2, M.brass.light);
    g.fillRect(17, 15, 2, 3, M.brass.hi); // brass handle
  } else if (kind === 'notice') {
    // Wooden notice board with pinned sheets & red seal
    g.fillRect(3, 5, 22, 16, M.wood.dark);
    g.fillRect(4, 6, 20, 14, M.wood.light);
    g.fillRect(6, 8, 7, 9, M.paper.light);
    g.fillRect(7, 10, 5, 1, M.ink.mid);
    g.fillRect(7, 12, 4, 1, M.ink.mid);
    g.fillRect(14, 7, 8, 10, M.paper.white);
    g.fillRect(15, 9, 6, 1, M.ink.slate);
    g.fillRect(15, 11, 5, 1, M.ink.slate);
    g.fillRect(19, 14, 2, 2, M.paper.seal);
    g.fillRect(12, 21, 4, 6, M.wood.dark);
  } else if (kind === 'book') {
    // Open thick ledger on stand with brass clasp
    g.fillRect(4, 11, 20, 12, M.wood.dark);
    g.fillRect(5, 9, 9, 11, M.paper.light);
    g.fillRect(14, 9, 9, 11, M.paper.white);
    g.fillRect(13, 9, 2, 12, M.wood.mid);
    for (const y of [11, 13, 15, 17]) {
      g.fillRect(6, y, 6, 1, M.ink.mid);
      g.fillRect(16, y, 5, 1, M.ink.mid);
    }
    g.fillRect(18, 17, 3, 2, M.paper.seal);
  } else if (kind === 'folder') {
    // Case closing desk & sealed Bureau dossier
    g.fillRect(3, 14, 22, 11, M.wood.mid);
    g.fillRect(4, 14, 20, 2, M.wood.hi);
    g.fillRect(6, 7, 16, 11, M.brass.mid);
    g.fillRect(7, 8, 14, 9, M.paper.light);
    g.fillRect(9, 10, 8, 1, M.ink.deep);
    g.fillRect(9, 12, 6, 1, M.ink.mid);
    g.fillCircle(18, 14, 2, M.paper.seal);
    g.set(18, 14, M.brass.hi);
  } else if (kind === 'plinth') {
    // Brass pressure bench / stone summoning plinth
    g.fillRect(4, 10, 20, 14, M.stone.mid);
    g.fillRect(5, 10, 18, 3, M.stone.hi);
    g.fillRect(7, 6, 14, 5, M.brass.mid);
    g.fillRect(8, 7, 12, 3, M.brass.light);
    g.fillCircle(14, 8, 2, M.fx.cyan);
    g.set(14, 8, M.fx.cyanHi);
    g.fillRect(6, 15, 16, 7, M.stone.dark);
    g.fillRect(9, 17, 10, 3, M.brass.dark);
  } else if (kind === 'crate') {
    // Summoning residue / handcart / brass ring marker
    g.fillRect(4, 9, 20, 14, M.wood.mid);
    g.strokeRect(4, 9, 20, 14, M.wood.dark);
    g.line(5, 10, 22, 22, M.wood.light);
    g.line(22, 10, 5, 22, M.wood.light);
    g.strokeCircle(14, 16, 6, M.fx.cyan);
    g.set(14, 10, M.fx.cyanHi);
    g.set(14, 22, M.fx.cyanHi);
  } else if (kind === 'key') {
    // Subtle glinting copper key resting on table (for hidden clue)
    g.fillCircle(10, 14, 3, M.brass.copper);
    g.fillCircle(10, 14, 1, M.wood.dark);
    g.fillRect(13, 13, 9, 2, M.brass.copperHi);
    g.fillRect(18, 15, 2, 3, M.brass.light);
    g.fillRect(21, 15, 2, 2, M.brass.light);
    g.set(10, 12, M.brass.hi);
  } else if (kind === 'lift') {
    // Mechanical dock cargo lift basket & brass bypass dial
    g.fillRect(13, 2, 2, 7, M.brass.light); // cable
    g.strokeRect(5, 8, 18, 17, M.iron.light);
    g.fillRect(6, 18, 16, 6, M.wood.mid);
    g.fillRect(7, 19, 14, 2, M.wood.hi);
    g.fillCircle(14, 13, 3, M.brass.hi);
    g.set(14, 13, M.fx.cyanHi);
  } else if (kind === 'ring') {
    // Glowing intake summoning resonance ring (revealed by clamp)
    g.strokeCircle(14, 14, 9, M.brass.light);
    g.strokeCircle(14, 14, 7, M.fx.cyan);
    g.ditherGlow(14, 14, 6, M.fx.cyanHi, 0.55);
    g.fillCircle(14, 5, 2, M.brass.hi);
    g.fillCircle(14, 23, 2, M.brass.hi);
    g.fillCircle(5, 14, 2, M.brass.hi);
    g.fillCircle(23, 14, 2, M.brass.hi);
  }
  g.addOutline(M.ink.deep);
  return g;
}

export function buildAllSprites() {
  return {
    protagonist_healthy: buildProtagonist('healthy'),
    protagonist_injured: buildProtagonist('injured'),
    protagonist_critical: buildProtagonist('critical'),

    npc_eve: buildNpc({
      coat: M.cloth.teal, coatHi: M.cloth.tealHi, coatDark: M.cloth.tealDark,
      pants: M.iron.dark, hair: M.hair.chestnut, longHair: true, hat: 'goggles', accent: 'goggles',
    }),
    npc_eda: buildNpc({
      coat: M.cloth.olive, coatHi: M.cloth.oliveHi, coatDark: M.cloth.oliveDark,
      pants: M.wood.dark, hair: M.hair.brown, hat: 'cap', accent: 'vest',
    }),
    npc_miya: buildNpc({
      coat: M.cloth.teal, coatHi: M.cloth.tealHi, coatDark: M.cloth.tealDark,
      pants: M.iron.dark, hair: M.hair.blonde, longHair: true, accent: 'apron',
    }),
    npc_ino: buildNpc({
      coat: M.cloth.navy, coatHi: M.cloth.navyHi, coatDark: M.cloth.navyDark,
      pants: M.stone.dark, hair: M.hair.dark, accent: 'badge',
    }),
    npc_official: buildNpc({
      coat: M.cloth.crimson, coatHi: M.cloth.crimsonHi, coatDark: M.cloth.crimsonDark,
      pants: M.ink.slate, hair: M.hair.silver, hat: 'tophat', accent: 'cape',
    }),
    npc_shipwright: buildNpc({
      coat: M.cloth.ochre, coatHi: M.cloth.ochreHi, coatDark: M.wood.mid,
      pants: M.iron.dark, hair: M.hair.brown, hat: 'cap', accent: 'bag',
    }),
    npc_merchant: buildNpc({
      coat: M.cloth.olive, coatHi: M.cloth.oliveHi, coatDark: M.cloth.oliveDark,
      pants: M.ink.slate, hair: M.hair.dark, hat: 'tophat', accent: 'ledger',
    }),
    npc_guard: buildNpc({
      coat: M.iron.mid, coatHi: M.iron.light, coatDark: M.iron.dark,
      pants: M.ink.slate, hair: M.hair.dark, hat: 'helm', accent: 'halberd',
    }),

    prop_door: buildProp('door'),
    prop_notice: buildProp('notice'),
    prop_book: buildProp('book'),
    prop_folder: buildProp('folder'),
    prop_plinth: buildProp('plinth'),
    prop_crate: buildProp('crate'),
    prop_key: buildProp('key'),
    prop_lift: buildProp('lift'),
    prop_ring: buildProp('ring'),

    item_clamp: fromAscii(ITEM_CLAMP_ROWS, P),
    item_key: fromAscii(ITEM_KEY_ROWS, P),
    item_lockpick: fromAscii(ITEM_LOCKPICK_ROWS, P),
    item_gauge: fromAscii(ITEM_GAUGE_ROWS, P),
    hud_umbrella: fromAscii(HUD_UMBRELLA_ROWS, P),
    hud_dossier: fromAscii(HUD_DOSSIER_ROWS, P),
  };
}
