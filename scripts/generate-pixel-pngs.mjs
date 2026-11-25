#!/usr/bin/env node
// Zero-dependency native 1x PNG exporter for all authored pixel assets.
// Reads the exact same pixel author data used by the WebGL runtime (dist/pixel/assets.mjs)
// and writes genuine RGBA PNG files to dist/assets/pixel/ for 1x visual inspection.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { buildAllPixelAssets } from '../dist/pixel/assets.mjs';

const PNG_SIG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

// Standard IEEE 802.3 CRC32 table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u32be(n) {
  const b = new Uint8Array(4);
  b[0] = (n >>> 24) & 0xff;
  b[1] = (n >>> 16) & 0xff;
  b[2] = (n >>> 8) & 0xff;
  b[3] = n & 0xff;
  return b;
}

function chunk(type, data) {
  const t = Buffer.from(type, 'ascii');
  const body = Buffer.concat([t, Buffer.from(data)]);
  return Buffer.concat([Buffer.from(u32be(data.length)), body, Buffer.from(u32be(crc32(body)))]);
}

export function encodePngRgba(width, height, rgba) {
  if (rgba.length !== width * height * 4) {
    throw new RangeError(`RGBA buffer size mismatch: got ${rgba.length}, expected ${width * height * 4}`);
  }
  const ihdr = new Uint8Array(13);
  ihdr.set(u32be(width), 0);
  ihdr.set(u32be(height), 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression deflate
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // no interlace

  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowOut = y * (stride + 1);
    raw[rowOut] = 0; // PNG filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), rowOut + 1);
  }
  const compressed = deflateSync(raw, { level: 9 });

  return Buffer.concat([
    Buffer.from(PNG_SIG),
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

export function generateAllPngs(outDir) {
  mkdirSync(outDir, { recursive: true });
  const assets = buildAllPixelAssets();
  const manifest = [];
  for (const asset of Object.values(assets)) {
    const png = encodePngRgba(asset.width, asset.height, asset.rgba);
    const file = resolve(outDir, `${asset.id}.png`);
    writeFileSync(file, png);
    manifest.push({
      id: asset.id,
      category: asset.category,
      width: asset.width,
      height: asset.height,
      bytes: png.length,
      file: `${asset.id}.png`,
    });
  }
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify({ generatedBy: 'scripts/generate-pixel-pngs.mjs', assets: manifest }, null, 2) + '\n');
  return manifest;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const outDir = resolve(root, 'dist/assets/pixel');
  const manifest = generateAllPngs(outDir);
  console.log(`Generated ${manifest.length} native 1x pixel PNG assets into ${outDir}`);
}
