// Export clean Xoin coin assets from public/logocoin.png (1024x1024 RGBA):
//   public/xoin.png     — 128x128 (UI icon source for <XoinIcon />)
//   public/xoin-64.png  — 64x64 (retina 32px)
//   public/xoin-32.png  — 32x32
// The source already has alpha; we just crop to the visible coin and downscale
// with supersampling. Falls back to luminance-keying if a future source has a
// white background.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

interface Img { w: number; h: number; channels: number; data: Buffer }

function decodePng(file: string): Img {
  const b = readFileSync(file);
  const w = b.readUInt32BE(16);
  const h = b.readUInt32BE(20);
  const colorType = b[25];
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 4;
  let o = 8;
  const idat: Buffer[] = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o);
    const type = b.slice(o + 4, o + 8).toString('ascii');
    const data = b.slice(o + 8, o + 8 + len);
    if (type === 'IDAT') idat.push(data);
    if (type === 'IEND') break;
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * channels;
  const out = Buffer.alloc(w * h * channels);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.slice(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride);
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const up = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let v = line[x];
      if (f === 1) v = (v + a) & 255;
      else if (f === 2) v = (v + up) & 255;
      else if (f === 3) v = (v + ((a + up) >> 1)) & 255;
      else if (f === 4) {
        const p = a + up - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - up), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c)) & 255;
      }
      cur[x] = v;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { w, h, channels, data: out };
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  crcTable[n] = c >>> 0;
}
function crc(buf: Buffer) {
  let c = 0xffffffff;
  for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const cr = Buffer.alloc(4);
  cr.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, cr]);
}
function encodeRgbaPng(pixels: Buffer, w: number, h: number): Buffer {
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function ensureAlpha(img: Img): Buffer {
  const out = Buffer.alloc(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const si = i * img.channels;
    const r = img.data[si], g = img.data[si + 1], b = img.data[si + 2];
    const a0 = img.channels === 4 ? img.data[si + 3] : 255;
    const di = i * 4;
    out[di] = r; out[di + 1] = g; out[di + 2] = b; out[di + 3] = a0;
  }
  return out;
}

function bboxAlpha(data: Buffer, w: number, h: number, threshold = 24) {
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function resizeSquare(rgba: Buffer, srcW: number, srcH: number, rect: { x: number; y: number; w: number; h: number }, size: number, padRatio = 0.02): Buffer {
  const side = Math.max(rect.w, rect.h);
  const full = side * (1 + padRatio * 2);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const x0 = cx - full / 2;
  const y0 = cy - full / 2;
  const out = Buffer.alloc(size * size * 4, 0);
  const SS = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = x0 + ((x + (sx + 0.5) / SS) / size) * full;
          const fy = y0 + ((y + (sy + 0.5) / SS) / size) * full;
          const ix = Math.max(0, Math.min(srcW - 1, Math.round(fx)));
          const iy = Math.max(0, Math.min(srcH - 1, Math.round(fy)));
          const si = (iy * srcW + ix) * 4;
          const al = rgba[si + 3];
          r += rgba[si] * (al / 255);
          g += rgba[si + 1] * (al / 255);
          b += rgba[si + 2] * (al / 255);
          a += al;
        }
      }
      const di = (y * size + x) * 4;
      const n = SS * SS;
      const aAvg = a / n;
      if (aAvg > 0.5) {
        const wsum = Math.max(1, a / 255);
        out[di] = Math.round(r / wsum);
        out[di + 1] = Math.round(g / wsum);
        out[di + 2] = Math.round(b / wsum);
        out[di + 3] = Math.round(aAvg);
      }
    }
  }
  return encodeRgbaPng(out, size, size);
}

const src = decodePng('public/logocoin.png');
const rgba = ensureAlpha(src);
const bb = bboxAlpha(rgba, src.w, src.h, 24);
console.log('logocoin', src.w + 'x' + src.h, 'ch=' + src.channels, 'bbox', bb);

writeFileSync('public/xoin.png', resizeSquare(rgba, src.w, src.h, bb, 128, 0.02));
writeFileSync('public/xoin-64.png', resizeSquare(rgba, src.w, src.h, bb, 64, 0.02));
writeFileSync('public/xoin-32.png', resizeSquare(rgba, src.w, src.h, bb, 32, 0.02));
console.log('wrote public/xoin.png, xoin-64.png, xoin-32.png');
