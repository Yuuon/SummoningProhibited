// Material-grouped fixed RGBA palettes for native pixel art.
// Each palette entry is [r, g, b, a]. Index 0 is always transparent.

export const rgba = (hex, a = 255) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
};

// Shared material palettes (strictly bounded, cohesive twilight-brass aesthetic)
export const MATERIALS = Object.freeze({
  // Outlines & deep shadows
  ink: {
    deep: rgba('#0d0f18'),
    slate: rgba('#161b29'),
    indigo: rgba('#222a3f'),
    mid: rgba('#323e59'),
  },
  // Stone & masonry
  stone: {
    dark: rgba('#262b38'),
    mid: rgba('#3d4558'),
    light: rgba('#5c677d'),
    hi: rgba('#8591a6'),
    warm: rgba('#6a6258'),
    warmHi: rgba('#988d7c'),
  },
  // Aged brass, copper & gold hardware
  brass: {
    dark: rgba('#4e3418'),
    mid: rgba('#8a5f28'),
    light: rgba('#c7923e'),
    hi: rgba('#f0c869'),
    copper: rgba('#a85832'),
    copperHi: rgba('#d97d4a'),
  },
  // Iron & industrial steel
  iron: {
    dark: rgba('#1c222e'),
    mid: rgba('#343f52'),
    light: rgba('#586880'),
    hi: rgba('#8da0b8'),
  },
  // Timber & wood planks
  wood: {
    dark: rgba('#2c1b14'),
    mid: rgba('#523222'),
    light: rgba('#7a4d33'),
    hi: rgba('#a6704b'),
  },
  // Paper, parchment & ledger pages
  paper: {
    shadow: rgba('#9e8e74'),
    mid: rgba('#cbb99b'),
    light: rgba('#eadbc0'),
    white: rgba('#f7f0e2'),
    seal: rgba('#a83232'),
  },
  // Cloth & coats
  cloth: {
    navyDark: rgba('#172236'),
    navy: rgba('#243857'),
    navyHi: rgba('#3b5982'),
    crimsonDark: rgba('#591b27'),
    crimson: rgba('#8f2d3e'),
    crimsonHi: rgba('#c24b5d'),
    tealDark: rgba('#183d42'),
    teal: rgba('#28666e'),
    tealHi: rgba('#49949c'),
    oliveDark: rgba('#2f3b26'),
    olive: rgba('#4c5e3a'),
    oliveHi: rgba('#738a59'),
    ochre: rgba('#a67b33'),
    ochreHi: rgba('#d4a650'),
  },
  // Skin tones
  skin: {
    shadow: rgba('#8c5b48'),
    mid: rgba('#c48c70'),
    light: rgba('#e6b698'),
    hi: rgba('#f7d5bc'),
  },
  // Hair tones
  hair: {
    dark: rgba('#1d171c'),
    brown: rgba('#473026'),
    chestnut: rgba('#734935'),
    blonde: rgba('#c79d52'),
    silver: rgba('#9aa6b5'),
  },
  // Sky, water & atmosphere
  sky: {
    dayTop: rgba('#2a4263'),
    dayMid: rgba('#4a6e91'),
    dayLow: rgba('#80a3bd'),
    dayHorizon: rgba('#c7d6d9'),
    duskTop: rgba('#1d1c38'),
    duskMid: rgba('#4f2f4f'),
    duskLow: rgba('#a85449'),
    duskHorizon: rgba('#e39759'),
    nightTop: rgba('#111626'),
    nightMid: rgba('#1c263d'),
    waterDark: rgba('#132233'),
    waterMid: rgba('#1f3b52'),
    waterHi: rgba('#3b657d'),
    mist: rgba('#8ba3b5'),
  },
  // Resonance glow, lanterns & steam
  fx: {
    amberDark: rgba('#9e5219'),
    amber: rgba('#e08e2b'),
    amberHi: rgba('#ffe07d'),
    cyanDark: rgba('#175e6e'),
    cyan: rgba('#38b5c9'),
    cyanHi: rgba('#9ef5ff'),
    steam: rgba('#ccd8e0'),
    steamSoft: rgba('#8c9ead'),
    blood: rgba('#9c2832'),
    bandage: rgba('#e3d7c3'),
  },
});

// Master character-to-RGBA dictionary for hand-crafted ASCII pixel matrices
export const SPRITE_PALETTE = Object.freeze({
  '.': [0, 0, 0, 0],
  ' ': [0, 0, 0, 0],
  'K': MATERIALS.ink.deep,       // Crisp outline black-indigo
  'k': MATERIALS.ink.slate,      // Soft inner outline
  'S': MATERIALS.skin.shadow,
  's': MATERIALS.skin.mid,
  'p': MATERIALS.skin.light,
  'P': MATERIALS.skin.hi,
  'H': MATERIALS.hair.dark,
  'h': MATERIALS.hair.brown,
  'r': MATERIALS.hair.chestnut,
  'y': MATERIALS.hair.blonde,
  'v': MATERIALS.hair.silver,
  'N': MATERIALS.cloth.navyDark,
  'n': MATERIALS.cloth.navy,
  'u': MATERIALS.cloth.navyHi,
  'R': MATERIALS.cloth.crimsonDark,
  'c': MATERIALS.cloth.crimson,
  'C': MATERIALS.cloth.crimsonHi,
  'T': MATERIALS.cloth.tealDark,
  't': MATERIALS.cloth.teal,
  'e': MATERIALS.cloth.tealHi,
  'O': MATERIALS.cloth.oliveDark,
  'o': MATERIALS.cloth.olive,
  'g': MATERIALS.cloth.oliveHi,
  'B': MATERIALS.brass.dark,
  'b': MATERIALS.brass.mid,
  'G': MATERIALS.brass.light,
  'Y': MATERIALS.brass.hi,
  'W': MATERIALS.wood.dark,
  'w': MATERIALS.wood.mid,
  'd': MATERIALS.wood.light,
  'D': MATERIALS.wood.hi,
  'I': MATERIALS.iron.dark,
  'i': MATERIALS.iron.mid,
  'm': MATERIALS.iron.light,
  'M': MATERIALS.iron.hi,
  'A': MATERIALS.paper.shadow,
  'a': MATERIALS.paper.mid,
  'L': MATERIALS.paper.light,
  'F': MATERIALS.paper.white,
  'Q': MATERIALS.paper.seal,
  'X': MATERIALS.fx.cyanDark,
  'x': MATERIALS.fx.cyan,
  'Z': MATERIALS.fx.cyanHi,
  'J': MATERIALS.fx.amber,
  'j': MATERIALS.fx.amberHi,
  'z': MATERIALS.fx.bandage,
  'E': MATERIALS.fx.blood,
  'U': MATERIALS.stone.dark,
  'V': MATERIALS.stone.mid,
  'l': MATERIALS.stone.light,
});
