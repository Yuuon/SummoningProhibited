// Pure integer native pixel grid author/compositor.
// Strictly integer coordinates, zero anti-aliasing, deterministic RGBA Uint8Array.

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

export class PixelGrid {
  constructor(width, height, fillColor = null) {
    this.width = width | 0;
    this.height = height | 0;
    this.rgba = new Uint8Array(this.width * this.height * 4);
    if (fillColor) this.fillRect(0, 0, this.width, this.height, fillColor);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  get(x, y) {
    x |= 0; y |= 0;
    if (!this.inBounds(x, y)) return [0, 0, 0, 0];
    const i = (y * this.width + x) * 4;
    return [this.rgba[i], this.rgba[i + 1], this.rgba[i + 2], this.rgba[i + 3]];
  }

  set(x, y, col) {
    x |= 0; y |= 0;
    if (!this.inBounds(x, y) || !col) return;
    const a = col[3] ?? 255;
    if (a === 0) return;
    const i = (y * this.width + x) * 4;
    if (a >= 255 || this.rgba[i + 3] === 0) {
      this.rgba[i] = col[0];
      this.rgba[i + 1] = col[1];
      this.rgba[i + 2] = col[2];
      this.rgba[i + 3] = a;
      return;
    }
    const inv = 255 - a;
    this.rgba[i] = ((col[0] * a + this.rgba[i] * inv) / 255) | 0;
    this.rgba[i + 1] = ((col[1] * a + this.rgba[i + 1] * inv) / 255) | 0;
    this.rgba[i + 2] = ((col[2] * a + this.rgba[i + 2] * inv) / 255) | 0;
    this.rgba[i + 3] = Math.min(255, this.rgba[i + 3] + a);
  }

  clearPixel(x, y) {
    x |= 0; y |= 0;
    if (!this.inBounds(x, y)) return;
    const i = (y * this.width + x) * 4;
    this.rgba[i] = 0; this.rgba[i + 1] = 0; this.rgba[i + 2] = 0; this.rgba[i + 3] = 0;
  }

  fillRect(x, y, w, h, col) {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.width, (x + w) | 0);
    const y1 = Math.min(this.height, (y + h) | 0);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) this.set(px, py, col);
    }
  }

  strokeRect(x, y, w, h, col) {
    x |= 0; y |= 0; w |= 0; h |= 0;
    this.fillRect(x, y, w, 1, col);
    this.fillRect(x, y + h - 1, w, 1, col);
    this.fillRect(x, y, 1, h, col);
    this.fillRect(x + w - 1, y, 1, h, col);
  }

  // Ordered Bayer 4x4 pixel-dithered vertical gradient
  ditherGradV(x, y, w, h, stops) {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.width, (x + w) | 0);
    const y1 = Math.min(this.height, (y + h) | 0);
    const n = stops.length - 1;
    if (n <= 0) return this.fillRect(x, y, w, h, stops[0]);
    for (let py = y0; py < y1; py++) {
      const t = h > 1 ? (py - y) / (h - 1) : 0;
      const seg = Math.min(n - 1, Math.max(0, Math.floor(t * n)));
      const local = Math.max(0, Math.min(1, t * n - seg));
      const cA = stops[seg];
      const cB = stops[seg + 1];
      for (let px = x0; px < x1; px++) {
        const threshold = (BAYER4[py & 3][px & 3] + 0.5) / 16;
        this.set(px, py, local > threshold ? cB : cA);
      }
    }
  }

  // Checkerboard / Bayer dithered rect for pixel shading & atmosphere
  ditherRect(x, y, w, h, col, density = 0.5) {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(this.width, (x + w) | 0);
    const y1 = Math.min(this.height, (y + h) | 0);
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        if ((BAYER4[py & 3][px & 3] + 0.5) / 16 < density) this.set(px, py, col);
      }
    }
  }

  // Integer Bresenham line
  line(x0, y0, x1, y1, col) {
    x0 |= 0; y0 |= 0; x1 |= 0; y1 |= 0;
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.set(x0, y0, col);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  fillCircle(cx, cy, r, col) {
    cx |= 0; cy |= 0; r |= 0;
    const r2 = r * r;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r2) this.set(cx + dx, cy + dy, col);
      }
    }
  }

  strokeCircle(cx, cy, r, col) {
    cx |= 0; cy |= 0; r |= 0;
    const rOuter = (r + 0.4) * (r + 0.4);
    const rInner = Math.max(0, r - 0.8) * Math.max(0, r - 0.8);
    for (let dy = -r - 1; dy <= r + 1; dy++) {
      for (let dx = -r - 1; dx <= r + 1; dx++) {
        const d2 = dx * dx + dy * dy;
        if (d2 <= rOuter && d2 >= rInner) this.set(cx + dx, cy + dy, col);
      }
    }
  }

  // Dithered radial glow (lanterns, summoning rings, windows)
  ditherGlow(cx, cy, r, col, maxDensity = 0.65) {
    cx |= 0; cy |= 0; r |= 0;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > r) continue;
        const falloff = (1 - dist / r) * maxDensity;
        const px = cx + dx, py = cy + dy;
        if (!this.inBounds(px, py)) continue;
        if ((BAYER4[py & 3][px & 3] + 0.5) / 16 < falloff) this.set(px, py, col);
      }
    }
  }

  // Filled pixel polygon (horizontal scanline, strict integer)
  fillPoly(points, col) {
    if (points.length < 3) return;
    let minY = this.height, maxY = 0;
    for (const [, py] of points) {
      if (py < minY) minY = Math.floor(py);
      if (py > maxY) maxY = Math.ceil(py);
    }
    minY = Math.max(0, minY);
    maxY = Math.min(this.height - 1, maxY);
    for (let y = minY; y <= maxY; y++) {
      const xs = [];
      for (let i = 0; i < points.length; i++) {
        const [x1, y1] = points[i];
        const [x2, y2] = points[(i + 1) % points.length];
        if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
          xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
        }
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const a = Math.max(0, Math.ceil(xs[i]));
        const b = Math.min(this.width - 1, Math.floor(xs[i + 1]));
        for (let x = a; x <= b; x++) this.set(x, y, col);
      }
    }
  }

  // Stamp hand-authored ASCII indexed matrix
  stampAscii(rows, palette, ox = 0, oy = 0, scale = 1) {
    for (let ry = 0; ry < rows.length; ry++) {
      const row = rows[ry];
      for (let rx = 0; rx < row.length; rx++) {
        const ch = row[rx];
        const col = palette[ch];
        if (!col || (col[3] ?? 255) === 0) continue;
        if (scale === 1) this.set(ox + rx, oy + ry, col);
        else this.fillRect(ox + rx * scale, oy + ry * scale, scale, scale, col);
      }
    }
  }

  // Blit another PixelGrid at integer coordinates (strictly nearest)
  blit(src, dx = 0, dy = 0, flipX = false) {
    dx |= 0; dy |= 0;
    for (let sy = 0; sy < src.height; sy++) {
      for (let sx = 0; sx < src.width; sx++) {
        const tx = flipX ? src.width - 1 - sx : sx;
        const i = (sy * src.width + tx) * 4;
        const a = src.rgba[i + 3];
        if (a === 0) continue;
        this.set(dx + sx, dy + sy, [src.rgba[i], src.rgba[i + 1], src.rgba[i + 2], a]);
      }
    }
  }

  // Add crisp 1-pixel exterior outline around all opaque pixels
  addOutline(outlineCol) {
    const copy = new Uint8Array(this.rgba);
    const w = this.width, h = this.height;
    const isOpaque = (x, y) => x >= 0 && y >= 0 && x < w && y < h && copy[(y * w + x) * 4 + 3] > 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (isOpaque(x, y)) continue;
        if (isOpaque(x - 1, y) || isOpaque(x + 1, y) || isOpaque(x, y - 1) || isOpaque(x, y + 1)) {
          this.set(x, y, outlineCol);
        }
      }
    }
  }

  // Deterministic pseudo-random brick/tile texture helper
  brickWall(x, y, w, h, base, mortar, hi, shadow, bw = 12, bh = 6) {
    this.fillRect(x, y, w, h, mortar);
    for (let row = 0; row * bh < h; row++) {
      const py = y + row * bh;
      const offset = (row & 1) ? (bw >> 1) : 0;
      for (let bx = -offset; bx < w; bx += bw) {
        const px = Math.max(x, x + bx + 1);
        const rx = Math.min(x + w, x + bx + bw);
        const ry = Math.min(y + h, py + bh - 1);
        if (rx <= px || ry <= py) continue;
        const hash = ((row * 31 + bx * 17) & 7);
        const col = hash === 0 ? hi : hash === 7 ? shadow : base;
        this.fillRect(px, py + 1, rx - px, ry - py - 1, col);
        if (hash < 3) this.fillRect(px, py + 1, rx - px, 1, hi);
      }
    }
  }
}

export function fromAscii(rows, palette, pad = 0, outlineCol = null) {
  const h = rows.length + pad * 2;
  const w = Math.max(...rows.map(r => r.length)) + pad * 2;
  const g = new PixelGrid(w, h);
  g.stampAscii(rows, palette, pad, pad, 1);
  if (outlineCol) g.addOutline(outlineCol);
  return g;
}
