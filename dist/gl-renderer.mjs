// Pure WebGL 1.0 native-pixel renderer.
// Renders all pixel art strictly with gl.NEAREST; uses an offscreen 2D canvas
// solely for rasterizing crisp UI text blocks into cached WebGL textures.
// Zero 2D fallback on the visible game canvas.

import { buildAllPixelAssets, sceneAssetFor, portraitAssetFor, spriteAssetForHotspot } from './pixel/assets.mjs';

const VS_SRC = `
attribute vec2 aPos;
attribute vec2 aUv;
uniform vec2 uRes;
varying vec2 vUv;
void main() {
  vec2 clip = (aPos / uRes) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vUv = aUv;
}
`;

const FS_SRC = `
precision mediump float;
uniform sampler2D uTex;
uniform vec4 uColor;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(uTex, vUv) * uColor;
}
`;

const C = Object.freeze({
  bg: [0.051, 0.059, 0.094, 1],
  panel: [0.075, 0.094, 0.145, 0.94],
  panelDeep: [0.051, 0.063, 0.102, 0.96],
  panelGlass: [0.075, 0.094, 0.145, 0.84],
  card: [0.114, 0.141, 0.212, 0.96],
  cardHover: [0.165, 0.204, 0.302, 0.98],
  cardSelected: [0.125, 0.255, 0.310, 0.98],
  brassDark: [0.306, 0.204, 0.094, 1],
  brassMid: [0.541, 0.373, 0.157, 1],
  brassLight: [0.780, 0.573, 0.243, 1],
  brassHi: [0.941, 0.784, 0.412, 1],
  cyan: [0.220, 0.710, 0.788, 1],
  cyanHi: [0.620, 0.961, 1.0, 1],
  cyanDim: [0.090, 0.369, 0.431, 0.85],
  crimson: [0.561, 0.176, 0.243, 1],
  crimsonHi: [0.761, 0.294, 0.365, 1],
  olive: [0.298, 0.369, 0.227, 1],
  text: '#f2e8d5',
  textMuted: '#a6b0c4',
  textGold: '#f0c869',
  textCyan: '#88eefc',
  textDanger: '#f28b96',
  backdrop: [0.031, 0.039, 0.067, 0.76],
  white: [1, 1, 1, 1],
  shadow: [0.03, 0.04, 0.07, 0.65],
});

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error('WebGL shader error: ' + gl.getShaderInfoLog(s));
  }
  return s;
}

class TextTextureCache {
  constructor(gl, maxEntries = 220) {
    this.gl = gl;
    this.maxEntries = maxEntries;
    this.map = new Map();
    this.off = null;
    this.ctx = null;
  }

  _ensureCanvas() {
    if (!this.off && typeof document !== 'undefined') {
      this.off = document.createElement('canvas');
      this.ctx = this.off.getContext('2d');
    }
    return this.ctx;
  }

  clear() {
    this.map.clear();
  }

  _wrapLines(text, maxW, font) {
    const ctx = this._ensureCanvas();
    if (!ctx) return [String(text ?? '')];
    ctx.font = font;
    const paragraphs = String(text ?? '').split('\n');
    const lines = [];
    for (const para of paragraphs) {
      if (!maxW || maxW <= 0) {
        lines.push(para);
        continue;
      }
      let line = '';
      for (const ch of para) {
        const next = line + ch;
        if (ctx.measureText(next).width > maxW && line.length > 0) {
          lines.push(line);
          line = ch;
        } else {
          line = next;
        }
      }
      lines.push(line);
    }
    return lines;
  }

  get(text, { size = 14, color = C.text, bold = false, maxW = 0, align = 'left', lineHeight = 1.32, dpr = 1 } = {}) {
    const key = `${text}|${size}|${color}|${bold ? 1 : 0}|${Math.round(maxW)}|${align}|${lineHeight}|${dpr}`;
    const existing = this.map.get(key);
    if (existing) {
      this.map.delete(key);
      this.map.set(key, existing);
      return existing;
    }

    const scale = Math.max(1, Math.min(2, dpr));
    const font = `${bold ? '700' : '500'} ${size}px "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif`;
    const ctx = this._ensureCanvas();
    if (!ctx) return null;
    ctx.font = font;
    const lines = this._wrapLines(text, maxW, font);
    const lh = Math.ceil(size * lineHeight);
    let measuredW = 4;
    for (const l of lines) measuredW = Math.max(measuredW, Math.ceil(ctx.measureText(l).width));
    const cssW = Math.max(4, maxW > 0 ? Math.min(Math.ceil(maxW), measuredW + 4) : measuredW + 4);
    const cssH = Math.max(lh, lines.length * lh + 2);

    this.off.width = Math.max(2, Math.ceil(cssW * scale));
    this.off.height = Math.max(2, Math.ceil(cssH * scale));
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.font = font;
    ctx.textBaseline = 'top';
    ctx.fillStyle = color;
    ctx.textAlign = align;

    const tx = align === 'center' ? cssW / 2 : align === 'right' ? cssW - 1 : 1;
    // Crisp subtle dark shadow for readability over pixel scenes
    ctx.shadowColor = 'rgba(8, 10, 18, 0.85)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;
    lines.forEach((l, i) => ctx.fillText(l, tx, i * lh + 1));

    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.off);

    const entry = { tex, w: cssW, h: cssH };
    this.map.set(key, entry);
    if (this.map.size > this.maxEntries) {
      const oldestKey = this.map.keys().next().value;
      const oldest = this.map.get(oldestKey);
      gl.deleteTexture(oldest.tex);
      this.map.delete(oldestKey);
    }
    return entry;
  }
}

export class WebGLPixelRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
    });
    if (!gl) {
      throw new Error('WebGL 1.0 context unavailable (no 2D fallback permitted).');
    }
    this.canvas = canvas;
    this.gl = gl;
    this.dpr = 1;
    this.cssW = 1280;
    this.cssH = 720;
    this.contextLost = false;
    this.quadData = new Float32Array(24);
    this.pixelTextures = new Map();
    this.textCache = new TextTextureCache(gl);
    this.prog = null;
    this.vbo = null;
    this.whiteTex = null;

    this.initResources();
  }

  initResources() {
    const gl = this.gl;
    const vs = compileShader(gl, gl.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('WebGL link error: ' + gl.getProgramInfoLog(prog));
    }
    this.prog = prog;
    this.locPos = gl.getAttribLocation(prog, 'aPos');
    this.locUv = gl.getAttribLocation(prog, 'aUv');
    this.locRes = gl.getUniformLocation(prog, 'uRes');
    this.locTex = gl.getUniformLocation(prog, 'uTex');
    this.locColor = gl.getUniformLocation(prog, 'uColor');

    this.vbo = gl.createBuffer();
    this.whiteTex = this._uploadRgba(1, 1, new Uint8Array([255, 255, 255, 255]));

    // Upload all native pixel assets strictly with gl.NEAREST from identical author data
    this.pixelTextures.clear();
    const assets = buildAllPixelAssets();
    for (const asset of Object.values(assets)) {
      this.pixelTextures.set(asset.id, {
        tex: this._uploadRgba(asset.width, asset.height, asset.rgba),
        width: asset.width,
        height: asset.height,
      });
    }

    this.textCache.clear();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (this.canvas.width > 0 && this.canvas.height > 0) {
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  isLost() {
    return this.contextLost || (typeof this.gl.isContextLost === 'function' && this.gl.isContextLost());
  }

  handleContextLost() {
    this.contextLost = true;
    this.prog = null;
    this.vbo = null;
    this.whiteTex = null;
    this.pixelTextures.clear();
    this.textCache.clear();
  }

  handleContextRestored() {
    this.initResources();
    this.contextLost = false;
    this.resize(this.cssW, this.cssH, this.dpr);
  }

  _uploadRgba(width, height, rgba) {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
    return tex;
  }

  resize(cssW, cssH, dpr = 1) {
    this.cssW = Math.max(320, Math.round(cssW));
    this.cssH = Math.max(240, Math.round(cssH));
    this.dpr = Math.max(1, Math.min(2, dpr));
    const bw = Math.round(this.cssW * this.dpr);
    const bh = Math.round(this.cssH * this.dpr);
    if (this.canvas.width !== bw || this.canvas.height !== bh) {
      this.canvas.width = bw;
      this.canvas.height = bh;
    }
    if (!this.isLost()) {
      this.gl.viewport(0, 0, bw, bh);
    }
  }

  quad(tex, x, y, w, h, color = C.white) {
    const gl = this.gl;
    const x1 = x + w, y1 = y + h;
    const d = this.quadData;
    d[0] = x;  d[1] = y;  d[2] = 0; d[3] = 0;
    d[4] = x1; d[5] = y;  d[6] = 1; d[7] = 0;
    d[8] = x;  d[9] = y1; d[10] = 0; d[11] = 1;
    d[12] = x;  d[13] = y1; d[14] = 0; d[15] = 1;
    d[16] = x1; d[17] = y;  d[18] = 1; d[19] = 0;
    d[20] = x1; d[21] = y1; d[22] = 1; d[23] = 1;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform4fv(this.locColor, color);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.STREAM_DRAW);
    gl.enableVertexAttribArray(this.locPos);
    gl.vertexAttribPointer(this.locPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(this.locUv);
    gl.vertexAttribPointer(this.locUv, 2, gl.FLOAT, false, 16, 8);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }

  rect(x, y, w, h, color) {
    this.quad(this.whiteTex, x, y, w, h, color);
  }

  border(x, y, w, h, color, t = 2) {
    this.rect(x, y, w, t, color);
    this.rect(x, y + h - t, w, t, color);
    this.rect(x, y, t, h, color);
    this.rect(x + w - t, y, t, h, color);
  }

  brassPanel(r, bg = C.panel, borderCol = C.brassMid, rivets = true) {
    this.rect(r.x, r.y, r.w, r.h, bg);
    this.border(r.x, r.y, r.w, r.h, borderCol, 2);
    this.border(r.x + 2, r.y + 2, r.w - 4, r.h - 4, [0, 0, 0, 0.45], 1);
    if (rivets && r.w > 32 && r.h > 32) {
      const rv = C.brassHi;
      this.rect(r.x + 5, r.y + 5, 3, 3, rv);
      this.rect(r.x + r.w - 8, r.y + 5, 3, 3, rv);
      this.rect(r.x + 5, r.y + r.h - 8, 3, 3, rv);
      this.rect(r.x + r.w - 8, r.y + r.h - 8, 3, 3, rv);
    }
  }

  sprite(id, x, y, w, h, tint = C.white) {
    const entry = this.pixelTextures.get(id);
    if (!entry) return;
    this.quad(entry.tex, Math.round(x), Math.round(y), Math.round(w), Math.round(h), tint);
  }

  // Pixel-aligned integer line segment (used for clock hands & minimap connectors)
  line(x0, y0, x1, y1, color, thickness = 2) {
    const dx = x1 - x0, dy = y1 - y0;
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
    const half = thickness / 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      this.rect(x0 + dx * t - half, y0 + dy * t - half, thickness, thickness, color);
    }
  }

  text(str, x, y, opts = {}) {
    if (!str) return { w: 0, h: 0 };
    const entry = this.textCache.get(str, { ...opts, dpr: this.dpr });
    if (!entry) return { w: 0, h: 0 };
    let dx = x;
    if (opts.align === 'center' && !opts.maxW) dx = x - entry.w / 2;
    else if (opts.align === 'center' && opts.maxW) dx = x + (opts.maxW - entry.w) / 2;
    else if (opts.align === 'right' && !opts.maxW) dx = x - entry.w;
    else if (opts.align === 'right' && opts.maxW) dx = x + opts.maxW - entry.w;
    this.quad(entry.tex, Math.round(dx), Math.round(y), entry.w, entry.h, C.white);
    return entry;
  }

  drawButton(btn, hovered, focused) {
    const r = btn.rect;
    const disabled = !!btn.disabled;
    let fill = C.card;
    let borderCol = C.brassMid;
    if (btn.tone === 'primary') { fill = [0.16, 0.27, 0.36, 0.96]; borderCol = C.brassLight; }
    else if (btn.tone === 'accent') { fill = [0.27, 0.21, 0.11, 0.96]; borderCol = C.brassHi; }
    else if (btn.tone === 'cyan') { fill = [0.09, 0.26, 0.32, 0.96]; borderCol = C.cyan; }
    else if (btn.tone === 'danger') { fill = [0.32, 0.11, 0.15, 0.96]; borderCol = C.crimsonHi; }
    if (btn.selected) { fill = C.cardSelected; borderCol = C.cyanHi; }
    if (disabled) { fill = [0.10, 0.11, 0.14, 0.72]; borderCol = [0.28, 0.30, 0.36, 0.7]; }
    else if (hovered || focused) {
      fill = [Math.min(1, fill[0] + 0.08), Math.min(1, fill[1] + 0.08), Math.min(1, fill[2] + 0.08), 0.98];
      borderCol = C.brassHi;
    }

    this.rect(r.x, r.y, r.w, r.h, fill);
    this.border(r.x, r.y, r.w, r.h, borderCol, hovered || focused ? 2 : 1);

    const hasSub = !!btn.sub;
    const textCol = disabled ? '#788091' : C.text;
    if (hasSub) {
      this.text(btn.label, r.x + 12, r.y + 7, { size: 14, bold: true, color: textCol, maxW: r.w - 24 });
      this.text(btn.sub, r.x + 12, r.y + 27, { size: 11, color: disabled ? '#626a7a' : C.textMuted, maxW: r.w - 24 });
    } else {
      this.text(btn.label, r.x + 6, r.y + Math.max(4, Math.floor((r.h - 17) / 2)), {
        size: 13, bold: true, color: textCol, align: 'center', maxW: r.w - 12,
      });
    }
  }

  render(layout, gameView, ui, timeSec = 0, hoveredHit = null, focusedId = null) {
    if (this.isLost() || !this.prog) return false;
    const gl = this.gl;
    gl.useProgram(this.prog);
    gl.uniform2f(this.locRes, this.cssW, this.cssH);
    gl.uniform1i(this.locTex, 0);
    gl.clearColor(C.bg[0], C.bg[1], C.bg[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);

    const pulse = ui.reduceMotion ? 0.5 : (Math.sin(timeSec * 3.2) * 0.5 + 0.5);

    // 1. Full-screen Native Pixel Scene Background
    const bgId = gameView ? sceneAssetFor(gameView.area.id, gameView.moment) : 'scene_works';
    const sr = layout.sceneRect;
    this.sprite(bgId, sr.x, sr.y, sr.w, sr.h, gameView ? C.white : [0.62, 0.64, 0.72, 1]);

    // Subtle atmospheric vignette on left/bottom behind portrait
    if (layout.portraitRect) {
      this.rect(0, 0, layout.portraitRect.x + layout.portraitRect.w + 18, layout.height, [0.04, 0.05, 0.09, 0.35]);
    }

    // 2. Scene Hotspots (NPCs, props, hidden clues, tool-revealed echoes)
    if (layout.screen === 'play' && gameView?.phase === 'explore') {
      this._renderHotspots(layout, ui, pulse, hoveredHit, focusedId);
    }

    // 3. Left Cropped Full-Body Protagonist Portrait (when HUD not hidden)
    if (layout.screen === 'play' && gameView && layout.portraitRect) {
      const pr = layout.portraitRect;
      const pId = portraitAssetFor(gameView.health);
      const bob = ui.reduceMotion ? 0 : Math.round(Math.sin(timeSec * 1.8) * 1.5);
      this.sprite(pId, pr.x, pr.y + bob, pr.w, pr.h);
    }

    // 4. Top Area Header & Bottom Notice Ticker (strictly within central stage)
    if (layout.screen === 'play' && gameView && layout.topBarRect && layout.bottomBarRect) {
      this._renderStageBars(layout, gameView, ui);
    }

    // 5. Right Themed Brass-Frame HUD Rail
    if (layout.screen === 'play' && gameView && layout.hud) {
      this._renderHud(layout.hud, gameView, ui, pulse, hoveredHit, focusedId);
    }

    // 6. Active Overlay / Modal (Title, Menu, Hotspot Confirm, Dossier, Umbrella, Combat, Resupply, Ending)
    if (layout.overlay) {
      this._renderOverlay(layout, gameView, ui, hoveredHit, focusedId);
    }
    return true;
  }

  _renderHotspots(layout, ui, pulse, hoveredHit, focusedId) {
    for (const h of layout.hotspots) {
      // Unrevealed tool hotspot: completely invisible until tool selected!
      if (h.isToolMode && !h.revealed) continue;
      // Hidden copper key disappears once collected
      if (h.id === 'office-key' && h.completed) continue;

      const spriteId = spriteAssetForHotspot(h);
      const hr = h.rect;
      const isHovered = hoveredHit?.type === 'hotspot' && hoveredHit.id === h.id && h.showCursor;
      const isFocused = focusedId === `hotspot:${h.id}` && h.showHighlight;
      const matchesTool = !!h.matchingItemAction;

      // Ground halo / highlight ONLY for visible or revealed hotspots (NEVER for hidden clues!)
      if (h.showHighlight) {
        if (h.isToolMode || matchesTool) {
          const glowAlpha = 0.25 + pulse * 0.25;
          this.rect(hr.x - 4, hr.y - 4, hr.w + 8, hr.h + 8, [0.22, 0.71, 0.79, glowAlpha]);
          this.border(hr.x - 4, hr.y - 4, hr.w + 8, hr.h + 8, C.cyanHi, 2);
        } else if (isHovered || isFocused) {
          this.rect(hr.x - 3, hr.y - 3, hr.w + 6, hr.h + 6, [0.94, 0.78, 0.41, 0.22]);
          this.border(hr.x - 3, hr.y - 3, hr.w + 6, hr.h + 6, C.brassHi, 2);
        } else if (!h.completed) {
          const goldAlpha = 0.20 + pulse * 0.22;
          this.rect(hr.x + 4, hr.y + hr.h - 6, hr.w - 8, 6, [0.94, 0.78, 0.41, goldAlpha]);
        }
      }

      // Draw native pixel sprite (hidden clues render subtly integrated with zero glow/outline box)
      const tint = h.completed && h.showHighlight ? [0.72, 0.75, 0.80, 0.92] : C.white;
      this.sprite(spriteId, hr.x, hr.y, hr.w, hr.h, tint);

      // Draw crisp nameplate ONLY when showLabel is true (never on hidden clues!)
      if (h.showLabel) {
        const lr = h.labelRect;
        const bg = (h.isToolMode || matchesTool)
          ? C.cyanDim
          : isHovered || isFocused
            ? [0.24, 0.19, 0.10, 0.96]
            : C.panelGlass;
        const bCol = (h.isToolMode || matchesTool)
          ? C.cyanHi
          : isHovered || isFocused
            ? C.brassHi
            : h.completed ? [0.42, 0.46, 0.54, 0.85] : C.brassLight;
        this.rect(lr.x, lr.y, lr.w, lr.h, bg);
        this.border(lr.x, lr.y, lr.w, lr.h, bCol, isHovered || isFocused || matchesTool ? 2 : 1);
        const tag = h.completed ? `${h.label} ✓` : h.label;
        this.text(tag, lr.x + 4, lr.y + 4, {
          size: 12,
          bold: true,
          color: (h.isToolMode || matchesTool) ? C.textCyan : h.completed ? C.textMuted : C.textGold,
          align: 'center',
          maxW: lr.w - 8,
        });
      }
    }
  }

  _renderStageBars(layout, gameView, ui) {
    const tb = layout.topBarRect;
    const compact = layout.layoutMode && layout.layoutMode !== 'desktop';
    this.brassPanel(tb, C.panelGlass, C.brassMid, false);
    const modeTag = gameView.reform === 'justice'
      ? '改革·正义感'
      : gameView.reform === 'wary'
        ? '改革·多疑'
        : (gameView.seed % 2 === 1 ? 'v0.1·换位版' : 'v0.1·标准版');
    if (compact) {
      this.text(`${gameView.area.name} · ${gameView.title}`, tb.x + 8, tb.y + 8, {
        size: 13, bold: true, color: C.textGold, maxW: tb.w - 92,
      });
      const rTag = gameView.identity
        ? `已认明`
        : `币 ${gameView.wallet}`;
      this.text(rTag, tb.x + tb.w - 84, tb.y + 9, {
        size: 11, bold: true, color: gameView.identity ? C.textCyan : C.textMuted, align: 'right', maxW: 76,
      });
    } else {
      this.text(`${gameView.title}  ·  ${gameView.area.name}`, tb.x + 12, tb.y + 7, {
        size: 15, bold: true, color: C.textGold, maxW: tb.w - 190,
      });
      this.text(gameView.area.description, tb.x + 12, tb.y + 27, {
        size: 11, color: C.textMuted, maxW: tb.w - 190,
      });
      const rightTag = gameView.identity
        ? `已认明：${gameView.suspects.find(s => s.id === gameView.identity)?.name ?? ''}`
        : `${modeTag} · 币 ${gameView.wallet}`;
      this.text(rightTag, tb.x + tb.w - 180, tb.y + 14, {
        size: 12, bold: true, color: gameView.identity ? C.textCyan : C.text, align: 'right', maxW: 168,
      });
    }

    // Bottom Narrative / Feedback Strip
    const bb = layout.bottomBarRect;
    const isErr = !!ui.saveError && !!ui.toast;
    this.brassPanel(bb, C.panel, isErr ? C.crimsonHi : ui.selectedItemId ? C.cyan : C.brassMid, false);
    const msg = ui.toast || gameView.notice;
    const msgColor = isErr ? C.textDanger : ui.selectedItemId ? C.textCyan : C.text;
    if (compact) {
      this.text(msg, bb.x + 8, bb.y + 6, {
        size: 11, color: msgColor, maxW: bb.w - 16,
      });
    } else {
      this.text(msg, bb.x + 12, bb.y + 8, {
        size: 13, color: msgColor, maxW: bb.w - 24,
      });
      const shortcutHint = ui.selectedItemId
        ? '已持道具：点击场景目标使用（含道具显形线索） · 再次点击或按 Esc 取消'
        : '点击场景对象查看与确认 · [D] 调查案卷 · [M] 主菜单 · [H] 隐藏/显示界面';
      this.text(shortcutHint, bb.x + 12, bb.y + bb.h - 19, {
        size: 11, color: C.textMuted, maxW: bb.w - 24,
      });
    }
  }

  _renderHud(hud, gameView, ui, pulse, hoveredHit, focusedId) {
    // Outer brass HUD rail / dock
    this.brassPanel(hud.frame, C.panelDeep, C.brassMid, true);

    // 1. Fixed Top-Right Main Menu Button
    this.drawButton(
      { id: 'hud:menu', label: hud.menuBtn.w < 92 ? '菜单' : '主菜单 [M]', tone: 'accent', rect: hud.menuBtn },
      hoveredHit?.id === 'hud:menu',
      focusedId === 'hud:menu'
    );

    // 2. Action Clock + Health Status (adapts cleanly for desktop, narrow dock, and short rail)
    const cr = hud.clockRect;
    this.brassPanel(cr, C.card, C.brassDark, false);
    const narrowClock = cr.h < 68;
    const stackedClock = !narrowClock && cr.w < 160;
    const dialR = narrowClock
      ? Math.max(14, Math.floor((cr.h - 10) / 2))
      : stackedClock
        ? 22
        : Math.min(34, Math.floor((cr.h - 18) / 2));
    const dcx = stackedClock ? cr.x + Math.floor(cr.w / 2) : cr.x + dialR + (narrowClock ? 8 : 14);
    const dcy = stackedClock ? cr.y + dialR + 8 : cr.y + Math.floor(cr.h / 2);

    // Brass clock bezel & dial face
    this.rect(dcx - dialR - 2, dcy - dialR - 2, (dialR + 2) * 2, (dialR + 2) * 2, C.brassDark);
    this.rect(dcx - dialR, dcy - dialR, dialR * 2, dialR * 2, C.panelDeep);
    this.border(dcx - dialR, dcy - dialR, dialR * 2, dialR * 2, C.brassLight, 2);

    // 30-step tick markers around dial (0..11 day brass, 12..29 dusk crimson)
    const elapsed = 30 - gameView.time;
    for (let i = 0; i < 30; i++) {
      const a = -Math.PI / 2 + (i / 30) * Math.PI * 2;
      const tx = dcx + Math.cos(a) * (dialR - 4);
      const ty = dcy + Math.sin(a) * (dialR - 4);
      const spent = i < elapsed;
      const col = spent
        ? [0.25, 0.28, 0.34, 0.8]
        : (i >= 12 ? C.crimsonHi : C.brassHi);
      this.rect(tx - 1, ty - 1, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2, col);
    }
    // Clock hand pointing to elapsed progress
    const handAngle = -Math.PI / 2 + (elapsed / 30) * Math.PI * 2;
    this.line(dcx, dcy, dcx + Math.cos(handAngle) * Math.max(5, dialR - 8), dcy + Math.sin(handAngle) * Math.max(5, dialR - 8), C.brassHi, 2);
    this.rect(dcx - 2, dcy - 2, 4, 4, C.brassLight);

    const healthColor = gameView.health >= 5 ? '#8ee0a1' : gameView.health >= 4 ? C.textGold : C.textDanger;
    if (narrowClock) {
      const tx = dcx + dialR + 8;
      const tw = cr.x + cr.w - tx - 4;
      this.text(`时 ${gameView.time}/30 · ${gameView.moment}`, tx, cr.y + 8, { size: 12, bold: true, color: gameView.time <= 6 ? C.textDanger : C.textGold, maxW: tw });
      this.text(`${gameView.healthLabel} · 币 ${gameView.wallet}`, tx, cr.y + 28, { size: 11, bold: true, color: healthColor, maxW: tw });
    } else if (stackedClock) {
      const ty = dcy + dialR + 6;
      this.text(`行动时 ${gameView.time}/30`, cr.x + 6, ty, { size: 12, bold: true, color: gameView.time <= 6 ? C.textDanger : C.textGold, align: 'center', maxW: cr.w - 12 });
      this.text(`${gameView.moment} · ${gameView.healthLabel}`, cr.x + 6, ty + 18, { size: 11, bold: true, color: healthColor, align: 'center', maxW: cr.w - 12 });
      this.text(`局外币：${gameView.wallet}`, cr.x + 6, ty + 35, { size: 10, color: C.textMuted, align: 'center', maxW: cr.w - 12 });
    } else {
      const tx = dcx + dialR + 12;
      const tw = cr.x + cr.w - tx - 8;
      this.text(`行动时 ${gameView.time}/30`, tx, cr.y + 12, { size: 15, bold: true, color: gameView.time <= 6 ? C.textDanger : C.textGold, maxW: tw });
      this.text(`时段：${gameView.moment}`, tx, cr.y + 36, { size: 12, color: gameView.moment === '黄昏' ? '#f2a46b' : C.text, maxW: tw });
      this.text(`状态：${gameView.healthLabel}`, tx, cr.y + 58, { size: 12, bold: true, color: healthColor, maxW: tw });
      this.text(`局外币：${gameView.wallet}`, tx, cr.y + 78, { size: 11, color: C.textMuted, maxW: tw });
    }

    // 3. Quick Bar: Dossier + Wait
    const evCount = gameView.evidence.length;
    this.drawButton(
      { id: 'hud:dossier', label: `案卷 (${evCount})`, tone: gameView.identity ? 'cyan' : 'primary', rect: hud.dossierBtn },
      hoveredHit?.id === 'hud:dossier',
      focusedId === 'hud:dossier'
    );
    this.drawButton(
      { id: 'hud:wait', label: '等候', tone: 'neutral', rect: hud.waitBtn },
      hoveredHit?.id === 'hud:wait',
      focusedId === 'hud:wait'
    );

    // 4. Area Minimap
    const mm = hud.minimapRect;
    this.brassPanel(mm, C.card, C.brassDark, false);
    this.text('区域小地图', mm.x + 8, mm.y + 5, { size: 11, bold: true, color: C.textGold });
    for (const node of hud.minimapNodes) {
      const nr = node.rect;
      const hov = hoveredHit?.type === 'minimap' && hoveredHit.id === node.id;
      const fill = node.current ? [0.16, 0.30, 0.38, 0.96] : hov ? C.cardHover : C.panelDeep;
      const bCol = node.current ? C.cyanHi : hov ? C.brassHi : C.brassDark;
      this.rect(nr.x, nr.y, nr.w, nr.h, fill);
      this.border(nr.x, nr.y, nr.w, nr.h, bCol, 1);
      const prefix = node.current ? '● ' : '→ ';
      this.text(prefix + node.name, nr.x + 8, nr.y + Math.max(2, Math.floor((nr.h - 14) / 2)), {
        size: 12, bold: node.current, color: node.current ? C.textCyan : C.text, maxW: nr.w - 14,
      });
    }

    // 5. Tactical Umbrella (strictly ABOVE 3x3 Briefcase!)
    const ub = hud.umbrellaBtn;
    const ubHov = hoveredHit?.id === 'hud:umbrella' || focusedId === 'hud:umbrella';
    this.brassPanel(ub, ubHov ? C.cardHover : C.card, ubHov ? C.brassHi : C.brassLight, false);
    if (ub.w < 170) {
      this.sprite('hud_umbrella', ub.x + Math.floor((ub.w - 48) / 2), ub.y + 4, 48, 18);
      this.text('万用雨伞 · 分类', ub.x + 4, ub.y + Math.max(22, ub.h - 17), {
        size: 11, bold: true, color: C.textGold, align: 'center', maxW: ub.w - 8,
      });
    } else {
      const uScale = Math.max(1, Math.min(2, Math.floor((ub.h - 8) / 18)));
      const uw = 48 * uScale, uh = 18 * uScale;
      this.sprite('hud_umbrella', ub.x + 8, ub.y + Math.floor((ub.h - uh) / 2), uw, uh);
      this.text('万用雨伞', ub.x + uw + 14, ub.y + 8, { size: 13, bold: true, color: C.textGold });
      this.text('点开查看动作分类', ub.x + uw + 14, ub.y + 26, { size: 10, color: C.textMuted });
    }

    // 6. 3x3 Grid Briefcase
    const br = hud.briefcaseRect;
    this.brassPanel(br, [0.13, 0.09, 0.07, 0.96], C.brassMid, true);
    this.text('外勤行李箱 (3×3)', br.x + 8, br.y + 5, { size: 11, bold: true, color: C.textGold });

    for (const cell of hud.briefcaseCells) {
      this.rect(cell.rect.x, cell.rect.y, cell.rect.w, cell.rect.h, [0.07, 0.06, 0.08, 0.92]);
      this.border(cell.rect.x, cell.rect.y, cell.rect.w, cell.rect.h, C.brassDark, 1);
    }

    for (const bi of hud.briefcaseItems) {
      const ir = bi.rect;
      const selected = ui.selectedItemId === bi.item.id;
      const hov = hoveredHit?.type === 'item' && hoveredHit.id === bi.item.id;
      const bg = selected ? C.cardSelected : hov ? C.cardHover : [0.14, 0.16, 0.23, 0.95];
      const bCol = selected ? C.cyanHi : hov ? C.brassHi : C.brassLight;
      this.rect(ir.x, ir.y, ir.w, ir.h, bg);
      this.border(ir.x, ir.y, ir.w, ir.h, bCol, selected ? 2 : 1);
      if (selected && !ui.reduceMotion) {
        this.rect(ir.x + 2, ir.y + 2, ir.w - 4, ir.h - 4, [0.22, 0.71, 0.79, 0.14 + pulse * 0.14]);
      }

      const texId = `item_${bi.item.id}`;
      const texInfo = this.pixelTextures.get(texId);
      if (texInfo) {
        const sc = Math.max(1, Math.floor(Math.min((ir.w - 8) / texInfo.width, (ir.h - 14) / texInfo.height)));
        const sw = texInfo.width * sc;
        const sh = texInfo.height * sc;
        this.sprite(texId, ir.x + Math.floor((ir.w - sw) / 2), ir.y + Math.floor((ir.h - 12 - sh) / 2) + 2, sw, sh);
      }
      this.text(bi.item.name, ir.x + 2, ir.y + ir.h - 14, {
        size: 10, bold: selected, color: selected ? C.textCyan : C.text, align: 'center', maxW: ir.w - 4,
      });
    }
  }

  _renderOverlay(layout, gameView, ui, hoveredHit, focusedId) {
    const ov = layout.overlay;
    this.rect(0, 0, layout.width, layout.height, C.backdrop);
    this.brassPanel(ov.panel, C.panel, C.brassLight, true);

    if (ov.closeBtn) {
      const hov = hoveredHit?.id === 'modal:close';
      this.rect(ov.closeBtn.x, ov.closeBtn.y, ov.closeBtn.w, ov.closeBtn.h, hov ? C.crimson : C.card);
      this.border(ov.closeBtn.x, ov.closeBtn.y, ov.closeBtn.w, ov.closeBtn.h, C.brassMid, 1);
      this.text('×', ov.closeBtn.x, ov.closeBtn.y + 4, { size: 16, bold: true, color: C.text, align: 'center', maxW: ov.closeBtn.w });
    }

    const p = ov.panel;

    if (ov.kind === 'title') {
      this.text('异世界召唤？禁止！', p.x + 24, p.y + 20, { size: 24, bold: true, color: C.textGold });
      this.text('时空管理局外勤调查 · 原生像素版 v0.2（单 WebGL 画布）', p.x + 24, p.y + 52, { size: 13, color: C.textMuted });
      if (ui.toast) {
        this.text(ui.toast, p.x + 24, p.y + 72, { size: 12, color: C.textCyan, maxW: p.w - 48 });
      }
      for (const c of ov.cards) {
        this.brassPanel(c.rect, C.card, C.brassDark, false);
        this.text(c.title, c.rect.x + 12, c.rect.y + 8, { size: 15, bold: true, color: C.textGold });
        this.text(c.subtitle, c.rect.x + 12, c.rect.y + 28, { size: 11, color: C.textMuted, maxW: c.rect.w - 24 });
        const status = c.save?.canContinue
          ? `进行中：${c.save.title} · ${c.save.areaName}（剩余 ${c.save.time} 时 · 币 ${c.save.wallet}）`
          : `局外币余额：${c.save?.wallet ?? 0}`;
        this.text(status, c.rect.x + 12, c.rect.y + 48, { size: 11, color: c.save?.canContinue ? C.textCyan : C.textMuted });
      }
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'in-game-menu') {
      this.text('外勤主菜单', p.x + 18, p.y + 18, { size: 19, bold: true, color: C.textGold });
      const subText = ui.toast || `${gameView?.title ?? ''} · 行动时 ${gameView?.time ?? 0}/30 · 局外币 ${gameView?.wallet ?? 0}`;
      this.text(subText, p.x + 18, p.y + 44, { size: 12, color: ui.saveError && ui.toast ? C.textDanger : C.textMuted, maxW: p.w - 58 });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'settings') {
      this.text('显示与动画设置', p.x + 24, p.y + 22, { size: 19, bold: true, color: C.textGold });
      this.text('开启「减少动画」将关闭场景光效脉冲与立绘律动，保持完全静止清晰画面。', p.x + 24, p.y + 50, { size: 12, color: C.textMuted, maxW: p.w - 48 });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'abandon') {
      this.text('确认放弃本轮出征？', p.x + 24, p.y + 24, { size: 19, bold: true, color: C.textDanger });
      this.text('当前未完成的案件进度将被清除并返回主菜单。此前已结算的局外货币会安全保留。', p.x + 24, p.y + 62, {
        size: 13, color: C.text, maxW: p.w - 48,
      });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'umbrella') {
      this.text('万用雨伞 · 战术动作分类', p.x + 22, p.y + 18, { size: 18, bold: true, color: C.textGold });
      this.text('管理局配发的折叠战术装备（本试玩切片为分类预览，不消耗行动时间）', p.x + 22, p.y + 42, { size: 11, color: C.textMuted });
      for (const row of ov.rows) {
        this.rect(row.rect.x, row.rect.y, row.rect.w, row.rect.h, C.card);
        this.border(row.rect.x, row.rect.y, row.rect.w, row.rect.h, C.brassDark, 1);
        this.text(row.title, row.rect.x + 12, row.rect.y + 6, { size: 14, bold: true, color: C.text });
        this.text(row.status, row.rect.x + row.rect.w - 78, row.rect.y + 7, { size: 11, bold: true, color: C.textGold, align: 'right', maxW: 66 });
        this.text(row.detail, row.rect.x + 12, row.rect.y + 25, { size: 11, color: C.textMuted, maxW: row.rect.w - 24 });
      }
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'hotspot') {
      this.text(ov.title, p.x + 22, p.y + 18, { size: 18, bold: true, color: C.textGold, maxW: p.w - 68 });
      this.text(ov.description, p.x + 22, p.y + 46, { size: 12, color: C.text, maxW: p.w - 44 });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'dossier') {
      this.text(`调查案卷 · ${gameView?.title ?? ''}`, p.x + 20, p.y + 16, { size: 18, bold: true, color: C.textGold });
      const ruleText = gameView?.identity
        ? `已确认被召唤者：${gameView.suspects.find(s => s.id === gameView.identity)?.name ?? ''}（请回到主要区域场景中选择收尾方式）`
        : `身份核查要求：至少 ${gameView?.identitySourcesRequired ?? 1} 处独立来源的核实事实；点击下方条目与嫌疑人提交认定。`;
      this.text(ruleText, p.x + 20, p.y + 42, { size: 12, color: gameView?.identity ? C.textCyan : C.textMuted, maxW: p.w - 64 });

      // Column containers
      this.brassPanel(ov.factColRect, C.panelDeep, C.brassDark, false);
      this.text('核实事实 (Facts)', ov.factColRect.x + 10, ov.factColRect.y + 6, { size: 13, bold: true, color: C.textCyan });
      this.brassPanel(ov.claimColRect, C.panelDeep, C.brassDark, false);
      this.text('人物说法 (Claims)', ov.claimColRect.x + 10, ov.claimColRect.y + 6, { size: 13, bold: true, color: C.textGold });

      if (ov.evidenceCards.filter(e => e.column === 'fact').length === 0) {
        this.text('暂未收集到经核实的事实。', ov.factColRect.x + 12, ov.factColRect.y + 34, { size: 12, color: C.textMuted });
      }
      if (ov.evidenceCards.filter(e => e.column === 'claim').length === 0) {
        this.text('暂未记录人物说法。', ov.claimColRect.x + 12, ov.claimColRect.y + 34, { size: 12, color: C.textMuted });
      }

      for (const card of ov.evidenceCards) {
        const selected = ui.dossierEvidenceId === card.id;
        const hov = hoveredHit?.type === 'evidence' && hoveredHit.id === card.id;
        const compact = card.rect.h < 46;
        this.rect(card.rect.x, card.rect.y, card.rect.w, card.rect.h, selected ? C.cardSelected : hov ? C.cardHover : C.card);
        this.border(card.rect.x, card.rect.y, card.rect.w, card.rect.h, selected ? C.cyanHi : hov ? C.brassHi : C.brassDark, selected ? 2 : 1);
        const head = card.sourceLabel ? `${card.title}  [${card.sourceLabel}]` : card.title;
        this.text(head, card.rect.x + 8, card.rect.y + (compact ? 3 : 5), {
          size: compact ? 11 : 12, bold: true, color: selected ? C.textCyan : C.textGold, maxW: card.rect.w - 16,
        });
        const body = compact && card.text.length > 34 ? card.text.slice(0, 33) + '…' : card.text;
        this.text(body, card.rect.x + 8, card.rect.y + (compact ? 17 : 22), {
          size: compact ? 10 : 11, color: C.text, maxW: card.rect.w - 16,
        });
      }

      // Submission bar
      this.brassPanel(ov.submitRect, C.panelDeep, C.brassMid, false);
      if (gameView?.identity) {
        this.text('身份认定已通过。收尾行动不在案卷中进行，请合上案卷并在主区域场景中前往结案处办理交接。',
          ov.submitRect.x + 12, ov.submitRect.y + 18, { size: 13, color: C.textCyan, maxW: ov.submitRect.w - 24 });
      } else {
        const selEv = gameView?.evidence.find(e => e.id === ui.dossierEvidenceId);
        const hint = selEv ? `已选证据：「${selEv.title}」 — 再选择嫌疑人后提交` : '步骤：先点选上方一条已取得证据，再选定被召唤者（误判扣 1 行动时）';
        this.text(hint, ov.submitRect.x + 10, ov.submitRect.y + 6, { size: 11, color: selEv ? C.textCyan : C.textMuted, maxW: ov.submitRect.w - 20 });
      }
      if (ui.toast) {
        this.text(ui.toast, ov.submitRect.x + 10, ov.submitRect.y + ov.submitRect.h - 24, { size: 11, color: C.textDanger, maxW: ov.submitRect.w - 140 });
      }
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'combat') {
      this.text('现场冲突 · 守卫拦阻', p.x + 24, p.y + 20, { size: 19, bold: true, color: C.textDanger });
      this.sprite('npc_guard', p.x + 30, p.y + 64, 84, 120);
      const ix = p.x + 132;
      const iw = p.w - 156;
      this.text(`守卫体力：${'■ '.repeat(gameView?.guard ?? 0)}${'□ '.repeat(Math.max(0, 4 - (gameView?.guard ?? 0)))}`, ix, p.y + 70, { size: 15, bold: true, color: C.textGold });
      this.text(`你的状态：${gameView?.healthLabel ?? ''}`, ix, p.y + 100, { size: 14, color: C.text });
      this.text(`剩余行动时间：${gameView?.time ?? 0} / 30`, ix, p.y + 126, { size: 13, color: C.textMuted });
      this.text(gameView?.notice ?? '', ix, p.y + 154, { size: 13, color: C.textCyan, maxW: iw });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'resupply' || ov.kind === 'resupply-confirm') {
      const rep = gameView?.currentReport;
      this.text(`结案报告 · ${rep?.title ?? ''}`, p.x + 24, p.y + 18, { size: 19, bold: true, color: C.textGold });
      this.text(`评价：${rep?.grade ?? '-'}${rep?.score != null ? `（${rep.score} 分）` : '（独立评价）'}  ·  耗时 ${rep?.elapsed ?? 0} 时`, p.x + 24, p.y + 46, { size: 14, bold: true, color: C.textCyan });
      this.text(rep?.summary ?? '', p.x + 24, p.y + 72, { size: 12, color: C.text, maxW: p.w - 48 });
      const reasons = (rep?.reasons ?? []).join('  ');
      this.text(`评价依据：${reasons}`, p.x + 24, p.y + 124, { size: 11, color: C.textMuted, maxW: p.w - 48 });

      const invNames = (gameView?.items ?? []).map(i => i.name).join('、');
      this.text(`关间补给与交接  ·  可用补给点：${gameView?.budget ?? 0}  ·  当前携带：${invNames}  ·  状态：${gameView?.healthLabel ?? ''}`,
        p.x + 24, p.y + 162, { size: 12, bold: true, color: C.textGold, maxW: p.w - 48 });

      if (ov.kind === 'resupply-confirm' && ov.chosen) {
        const box = { x: p.x + 24, y: p.y + 198, w: p.w - 48, h: p.h - 274 };
        this.brassPanel(box, C.cardSelected, C.cyanHi, false);
        this.text(`确认选择：${ov.chosen.label}`, box.x + 16, box.y + 16, { size: 16, bold: true, color: C.textGold });
        this.text(ov.chosen.detail, box.x + 16, box.y + 48, { size: 13, color: C.text, maxW: box.w - 32 });
        const preview = ov.chosen.id === 'continue'
          ? '将保留现有当地物品与当前健康状态，直接进入《渡口的误召》（行动时间重置为 30）。'
          : ov.chosen.id === 'exchange'
            ? '将上交所有当地物品、恢复满健康，消耗 2 补给点换取「制式开锁器」（回声夹保留），进入《渡口的误召》。'
            : '将上交所有当地物品、恢复满健康，不兑换额外装备（回声夹保留），进入《渡口的误召》。';
        this.text(preview, box.x + 16, box.y + 84, { size: 12, color: C.textCyan, maxW: box.w - 32 });
      }

      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
      return;
    }

    if (ov.kind === 'ending') {
      const failed = gameView?.phase === 'failed';
      this.text(failed ? '出征中止 · 时间耗尽' : '本轮出征结算完成', p.x + 24, p.y + 20, {
        size: 21, bold: true, color: failed ? C.textDanger : C.textGold,
      });
      this.text(gameView?.notice ?? '', p.x + 24, p.y + 52, { size: 13, color: C.text, maxW: p.w - 48 });

      let ry = p.y + 94;
      for (const rep of gameView?.reports ?? []) {
        const card = { x: p.x + 24, y: ry, w: p.w - 48, h: 98 };
        this.brassPanel(card, C.card, C.brassDark, false);
        this.text(`${rep.title}  —  评级 ${rep.grade}（耗时 ${rep.elapsed} 时）`, card.x + 12, card.y + 8, { size: 14, bold: true, color: C.textGold });
        this.text(rep.summary, card.x + 12, card.y + 30, { size: 12, color: C.text, maxW: card.w - 24 });
        this.text((rep.reasons ?? []).join(' '), card.x + 12, card.y + 72, { size: 11, color: C.textMuted, maxW: card.w - 24 });
        ry += 108;
      }
      if ((gameView?.reports ?? []).length === 0) {
        this.text('本轮尚无已结案的委托记录。', p.x + 24, ry + 8, { size: 13, color: C.textMuted });
      }

      this.text(`本轮发放局外货币：+${gameView?.award ?? 0}    |    当前局外货币总余额：${gameView?.wallet ?? 0}`,
        p.x + 24, p.y + p.h - 92, { size: 15, bold: true, color: C.textCyan });
      for (const b of ov.buttons) this.drawButton(b, hoveredHit?.id === b.id, focusedId === b.id);
    }
  }
}
