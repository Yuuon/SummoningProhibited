/* Shared Steampunk Field-Investigation visual language:
 * Burnished brass, smoked walnut, cast soot-iron, verdigris resonance, wax seals. */
export const SP = Object.freeze({
  void: '#0b0c10',
  soot: '#12151c',
  ironDark: '#181c24',
  iron: '#202630',
  ironHi: '#2c3442',
  ironEdge: '#3d4757',
  walnutLo: '#221611',
  walnut: '#3b251b',
  walnutMid: '#593929',
  walnutHi: '#7d523a',
  walnutGrain: '#98694a',
  leatherLo: '#2d1c17',
  leather: '#4b2f24',
  leatherHi: '#704938',
  brassLo: '#61482c',
  brassDim: '#8e6b42',
  brass: '#c99b5a',
  brassHi: '#ebca8b',
  brassGleam: '#fae6be',
  copper: '#a85f3f',
  copperHi: '#cf805b',
  parchmentDark: '#231d19',
  parchmentMid: '#2f2620',
  parchment: '#f5e8cf',
  parchmentSoft: '#d8c6a9',
  parchmentMuted: '#a6947c',
  verdigrisDark: '#193232',
  verdigris: '#386e6b',
  verdigrisMid: '#5ea89e',
  verdigrisHi: '#93e5d5',
  amber: '#e8a246',
  amberHi: '#ffd07d',
  waxDark: '#5b1e1b',
  wax: '#94302a',
  waxHi: '#c84b40',
  danger: '#ee8976',
  jade: '#90cfa8',
});

export function drawRivet(r, x, y, radius = 3.2, bright = false) {
  r.circle(x + 0.8, y + 1, radius + 0.5, SP.void, 0.7);
  r.circle(x, y, radius, SP.brassLo);
  r.circle(x - radius * 0.22, y - radius * 0.22, radius * 0.65, bright ? SP.brassHi : SP.brass);
  r.line(x - radius * 0.55, y - radius * 0.15, x + radius * 0.55, y + radius * 0.15, SP.walnutLo, 1, 0.7);
}

export function drawBrassCorner(r, x, y, sx, sy, size = 14, color = SP.brass) {
  const pts = [
    [x, y],
    [x + sx * size, y],
    [x + sx * size, y + sy * 4],
    [x + sx * 4, y + sy * 4],
    [x + sx * 4, y + sy * size],
    [x, y + sy * size],
  ];
  r.poly(pts, color, 0.92);
  r.line(x, y, x + sx * size, y, SP.brassGleam, 1.2, 0.7);
  r.line(x, y, x, y + sy * size, SP.brassGleam, 1.2, 0.7);
}

export function drawPlate(r, a, {
  cut = 8,
  top = '#232028',
  bottom = '#18171e',
  border = SP.brassDim,
  accent = SP.brass,
  rivets = true,
  shadow = true,
  headerHeight = 0,
  headerTop = '#30241d',
  headerBottom = '#211916',
} = {}) {
  if (shadow) {
    r.chamferRect(a.x + 8, a.y + 11, a.w, a.h, cut + 1, SP.void, 0.68);
    r.chamferRect(a.x + 3, a.y + 5, a.w, a.h, cut, SP.void, 0.45);
  }
  // Outer brass lip
  r.chamferRect(a.x - 1, a.y - 1, a.w + 2, a.h + 2, cut + 1, SP.walnutLo, 0.96);
  r.chamferRect(a.x, a.y, a.w, a.h, cut, top, 0.98);
  // Vertical body gradient inside chamfered bounds
  const pad = Math.max(4, Math.floor(cut * 0.65));
  r.gradRect(a.x + pad, a.y + 2, a.w - pad * 2, a.h - 4, top, bottom, 0.96, 0.98);
  r.gradRect(a.x + 2, a.y + pad, a.w - 4, a.h - pad * 2, top, bottom, 0.96, 0.98);
  // Optional sculpted header bar
  if (headerHeight > 0) {
    r.gradRect(a.x + pad, a.y + 2, a.w - pad * 2, headerHeight, headerTop, headerBottom, 0.98, 0.98);
    r.line(a.x + 12, a.y + headerHeight + 2, a.x + a.w - 12, a.y + headerHeight + 2, border, 1.5, 0.9);
    r.line(a.x + 12, a.y + headerHeight + 4, a.x + a.w - 12, a.y + headerHeight + 4, SP.void, 1.5, 0.7);
  }
  // Top specular brass edge & inner hairline
  r.line(a.x + cut + 4, a.y + 1.5, a.x + a.w - cut - 4, a.y + 1.5, SP.brassHi, 1.4, 0.55);
  r.chamferOutline(a.x, a.y, a.w, a.h, cut, border, 2, 0.95);
  r.chamferOutline(a.x + 5, a.y + 5, a.w - 10, a.h - 10, Math.max(3, cut - 3), accent, 1, 0.36);

  if (rivets) {
    const o = Math.max(11, cut + 4);
    drawRivet(r, a.x + o, a.y + o, 2.8);
    drawRivet(r, a.x + a.w - o, a.y + o, 2.8);
    drawRivet(r, a.x + o, a.y + a.h - o, 2.8);
    drawRivet(r, a.x + a.w - o, a.y + a.h - o, 2.8);
  }
}

function measureButtonText(r, str, size, weight) {
  const m = r.measure?.(str, {size, weight});
  if (typeof m === 'number' && Number.isFinite(m)) return m;
  let est = 0;
  for (const ch of String(str ?? '')) est += /[\u2e80-\uffff]/.test(ch) ? size * 1.02 : size * 0.56;
  return est;
}

function splitTwoLines(r, str, availW, size, weight) {
  const chars = [...String(str ?? '')];
  let best = -1, bestScore = Infinity;
  for (let i = 1; i < chars.length; i++) {
    const a = chars.slice(0, i).join('').trimEnd();
    const b = chars.slice(i).join('').trimStart();
    if (!a || !b) continue;
    const wa = measureButtonText(r, a, size, weight);
    const wb = measureButtonText(r, b, size, weight);
    const overflow = Math.max(0, wa - availW) + Math.max(0, wb - availW);
    const punctBonus = /[，、：:·\s]$/.test(a) ? -14 : 0;
    const score = overflow * 20 + Math.abs(wa - wb) + punctBonus;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  if (best < 0) return [String(str ?? '')];
  return [chars.slice(0, best).join('').trimEnd(), chars.slice(best).join('').trimStart()];
}

export function drawSteampunkButton(r, a, label, {
  active = false,
  chosen = false,
  disabled = false,
  quiet = false,
  danger = false,
  compact = false,
  badge = null,
  baseLabel = null,
  costText = null,
} = {}) {
  const cut = compact ? 5 : 7;
  let top, bot, border, textCol, pipCol, costCol;
  if (disabled) {
    top = '#26242b'; bot = '#1d1c22'; border = '#4a4249'; textCol = '#a3958b'; pipCol = '#4d474c'; costCol = '#c4a988';
  } else if (danger) {
    top = active ? '#87332c' : '#652420';
    bot = active ? '#5c1f1a' : '#421614';
    border = active ? SP.amberHi : SP.waxHi;
    textCol = '#fff0df';
    pipCol = SP.amberHi;
    costCol = SP.amberHi;
  } else if (chosen) {
    top = active ? '#87633e' : '#6f4f32';
    bot = active ? '#583d25' : '#48321f';
    border = SP.brassGleam;
    textCol = '#fff6e4';
    pipCol = SP.verdigrisHi;
    costCol = SP.amberHi;
  } else if (active) {
    top = '#6c4d34'; bot = '#473222'; border = SP.brassHi; textCol = '#fff4df'; pipCol = SP.amberHi; costCol = '#ffe3a8';
  } else if (quiet) {
    top = '#2a2a33'; bot = '#1e1f27'; border = '#695645'; textCol = SP.parchmentSoft; pipCol = SP.brassDim; costCol = SP.brassHi;
  } else {
    top = '#443127'; bot = '#2d1f19'; border = SP.brass; textCol = SP.parchment; pipCol = SP.brass; costCol = SP.amberHi;
  }

  // Subtle drop shadow
  if (!disabled) r.chamferRect(a.x + 2, a.y + 3, a.w, a.h, cut, SP.void, 0.55);
  // Plate fill
  r.chamferRect(a.x, a.y, a.w, a.h, cut, bot, 0.98);
  r.gradRect(a.x + cut * 0.6, a.y + 1, a.w - cut * 1.2, a.h - 2, top, bot, 0.98, 0.98);
  // Metallic bevel highlight
  if (!disabled) {
    r.line(a.x + cut + 2, a.y + 1.5, a.x + a.w - cut - 2, a.y + 1.5, active || chosen ? SP.brassGleam : SP.brassHi, 1.2, active || chosen ? 0.72 : 0.34);
    r.line(a.x + cut + 2, a.y + a.h - 2, a.x + a.w - cut - 2, a.y + a.h - 2, SP.void, 1.4, 0.55);
  }
  r.chamferOutline(a.x, a.y, a.w, a.h, cut, border, active || chosen ? 1.8 : 1.2, 0.96);

  // Side mechanical pip / brass pin
  if (a.w >= 96) {
    r.circle(a.x + 9, a.y + a.h / 2, compact ? 2.2 : 2.6, SP.void, 0.75);
    r.circle(a.x + 9, a.y + a.h / 2, compact ? 1.6 : 2, pipCol, 0.95);
    r.circle(a.x + a.w - 9, a.y + a.h / 2, compact ? 2.2 : 2.6, SP.void, 0.75);
    r.circle(a.x + a.w - 9, a.y + a.h / 2, compact ? 1.6 : 2, disabled ? '#453f44' : SP.brassDim, 0.8);
  }

  const fullText = String(label ?? '');
  const weight = active || chosen ? 720 : 650;
  const padL = badge ? 15 : a.w >= 96 ? 15 : 6;
  const padR = badge ? 36 : a.w >= 96 ? 15 : 6;
  const availW = Math.max(20, a.w - padL - padR);
  const cx = a.x + padL + availW / 2;

  let head = baseLabel, tail = costText;
  if (!tail) {
    const m = fullText.match(/^(.*?)\s+(·\s*\d+\s*时)$/);
    if (m) { head = m[1]; tail = m[2]; }
  }

  const baseSize = compact ? 15 : 17;
  const costWeight = Math.min(760, weight + 40);
  const measureFull = (sz) => {
    if (tail && head) {
      const hw = measureButtonText(r, head, sz, weight);
      const tw = measureButtonText(r, tail, sz, costWeight);
      const sp = Math.max(4, measureButtonText(r, ' ', sz, weight));
      return {total: hw + sp + tw, hw, tw, sp};
    }
    return {total: measureButtonText(r, fullText, sz, weight), hw: 0, tw: 0, sp: 0};
  };

  let singleSize = null, singleMetrics = null;
  for (let sz = baseSize; sz >= 12; sz -= 0.5) {
    const metrics = measureFull(sz);
    if (metrics.total <= availW - 4) {
      singleSize = sz;
      singleMetrics = metrics;
      break;
    }
  }

  if (singleSize !== null) {
    const textY = a.y + Math.round((a.h - singleSize * 1.34) / 2);
    const hasExactMeasure = typeof r.measure?.(fullText, {size: singleSize, weight}) === 'number';
    if (tail && head && hasExactMeasure) {
      const startX = cx - singleMetrics.total / 2;
      r.text(head, startX, textY, {
        size: singleSize,
        color: textCol,
        weight,
        align: 'left',
        maxWidth: availW + 8,
        maxLines: 1,
        shadow: !disabled,
      });
      r.text(tail, startX + singleMetrics.hw + singleMetrics.sp, textY, {
        size: singleSize,
        color: costCol,
        weight: costWeight,
        align: 'left',
        maxWidth: availW + 8,
        maxLines: 1,
        shadow: !disabled,
      });
    } else {
      r.text(fullText, cx, textY, {
        size: singleSize,
        color: textCol,
        weight,
        align: 'center',
        maxWidth: availW + 8,
        maxLines: 1,
        shadow: !disabled,
      });
    }
  } else {
    // Graceful 2-line layout clamped strictly inside [a.y + 3, a.y + a.h - 3]
    let size = 12;
    let line1 = '', line2 = '', line2Col = textCol;
    let fitCostSplit = false;
    if (tail && head) {
      for (let sz = 12; sz >= 10.5; sz -= 0.5) {
        if (measureButtonText(r, head, sz, weight) <= availW - 4 && measureButtonText(r, tail, sz, costWeight) <= availW - 4) {
          size = sz;
          line1 = head;
          line2 = tail;
          line2Col = costCol;
          fitCostSplit = true;
          break;
        }
      }
    }
    if (!fitCostSplit) {
      for (let sz = 12; sz >= 10; sz -= 0.5) {
        size = sz;
        [line1, line2 = ''] = splitTwoLines(r, fullText, availW - 4, sz, weight);
        if (measureButtonText(r, line1, sz, weight) <= availW - 4 && measureButtonText(r, line2, sz, weight) <= availW - 4) break;
      }
    }
    const lh = Math.min(Math.floor((a.h - 6) / 2), Math.ceil(size * 1.24));
    const blockH = line2 ? lh + size * 1.28 : size * 1.32;
    const startY = a.y + Math.max(3, Math.round((a.h - blockH) / 2));
    r.text(line1, cx, startY, {
      size,
      color: textCol,
      weight,
      align: 'center',
      maxWidth: availW + 4,
      maxLines: 1,
      shadow: !disabled,
    });
    if (line2) {
      r.text(line2, cx, startY + lh, {
        size,
        color: line2Col,
        weight: line2Col === costCol ? costWeight : weight,
        align: 'center',
        maxWidth: availW + 4,
        maxLines: 1,
        shadow: !disabled,
      });
    }
  }

  if (badge) {
    const bw = 22, bh = 16;
    const bx = a.x + a.w - bw - 8, by = a.y + (a.h - bh) / 2;
    r.rect(bx, by, bw, bh, SP.soot, 0.78);
    r.outline(bx, by, bw, bh, SP.brassDim, 1, 0.8);
    r.text(badge, bx + bw / 2, by + 1, {size: 11, color: SP.brassHi, weight: 700, align: 'center', mono: true});
  }
}

export function drawWaxSeal(r, cx, cy, radius = 19, letter = '') {
  r.circle(cx + 2, cy + 3, radius + 1, SP.void, 0.55);
  // Scalloped wax outer blob
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    r.circle(cx + Math.cos(a) * (radius * 0.82), cy + Math.sin(a) * (radius * 0.82), radius * 0.34, SP.waxDark);
  }
  r.circle(cx, cy, radius * 0.9, SP.wax);
  r.ring(cx, cy, radius * 0.76, SP.waxHi, 2.2, 0.85);
  r.ring(cx, cy, radius * 0.66, SP.waxDark, 1.4, 0.85);
  r.arc(cx, cy, radius * 0.72, -Math.PI * 0.85, -Math.PI * 0.25, '#f09482', 1.5, 0.55);
  if (letter) {
    r.text(letter, cx, cy - radius * 0.52, {
      size: Math.round(radius * 0.92),
      color: SP.brassGleam,
      weight: 800,
      align: 'center',
      serif: true,
      shadow: SP.waxDark,
    });
  }
}

export function drawBureauCrest(r, cx, cy, radius = 24, t = 0, reducedMotion = false) {
  const rot = reducedMotion ? 0.35 : t * 0.28;
  r.glow(cx, cy, radius * 1.5, radius * 1.5, SP.amber, 0.14);
  r.gear(cx, cy, radius, radius * 0.76, 12, rot, SP.brassDim, 0.85, radius * 0.52);
  r.ring(cx, cy, radius * 0.68, SP.brassHi, 1.8, 0.92);
  r.circle(cx, cy, radius * 0.54, SP.ironDark, 0.95);
  // Cardinal astrolabe needles
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    r.line(cx + Math.cos(a) * radius * 0.18, cy + Math.sin(a) * radius * 0.18,
      cx + Math.cos(a) * radius * 0.58, cy + Math.sin(a) * radius * 0.58, SP.brassGleam, 1.5, 0.9);
  }
  r.circle(cx, cy, radius * 0.18, SP.verdigrisHi, 0.92);
  r.circle(cx, cy, radius * 0.08, SP.void, 0.9);
}

export function drawGearPair(r, x, y, r1, r2, t = 0, reducedMotion = false, alpha = 0.28) {
  const a1 = reducedMotion ? 0.25 : t * 0.35;
  const ratio = r1 / r2;
  const dist = r1 * 0.86 + r2 * 0.86;
  const x2 = x + dist * 0.82, y2 = y + dist * 0.56;
  r.gear(x, y, r1, r1 * 0.78, 12, a1, SP.brass, alpha, r1 * 0.48);
  r.gear(x2, y2, r2, r2 * 0.76, 9, -a1 * ratio + 0.2, SP.brassDim, alpha * 0.9, r2 * 0.44);
}

export function drawSteamPlume(r, x, y, scale, t, seed, alpha = 0.11, reducedMotion = false) {
  const phase = reducedMotion ? (seed * 0.37) % 1 : ((t * 0.14 + seed * 0.37) % 1);
  for (let i = 0; i < 4; i++) {
    const p = (phase + i * 0.25) % 1;
    const rise = p * 95 * scale;
    const drift = Math.sin(p * 4.2 + seed) * 14 * scale + p * 18 * scale;
    const rad = (14 + p * 26) * scale;
    const fade = Math.sin(p * Math.PI) * alpha;
    r.glow(x + drift, y - rise, rad * 1.35, rad * 0.88, '#cfd8d4', fade, 16);
  }
}

export function drawCompassRose(r, cx, cy, radius = 16, alpha = 0.42) {
  r.ring(cx, cy, radius, SP.brassDim, 1, alpha);
  r.ring(cx, cy, radius * 0.72, SP.brassDim, 1, alpha * 0.65);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 - Math.PI / 2;
    const tipX = cx + Math.cos(a) * radius * 1.12;
    const tipY = cy + Math.sin(a) * radius * 1.12;
    const lx = cx + Math.cos(a + Math.PI / 2) * (radius * 0.18);
    const ly = cy + Math.sin(a + Math.PI / 2) * (radius * 0.18);
    const rx = cx + Math.cos(a - Math.PI / 2) * (radius * 0.18);
    const ry = cy + Math.sin(a - Math.PI / 2) * (radius * 0.18);
    r.poly([[cx, cy], [tipX, tipY], [lx, ly]], i === 0 ? SP.brassHi : SP.brass, alpha);
    r.poly([[cx, cy], [tipX, tipY], [rx, ry]], SP.brassLo, alpha);
  }
  r.circle(cx, cy, 2.2, SP.brassGleam, alpha);
}
