// Decode a PNG (8-bit RGB/RGBA) and report the bounding box of "content" vs the
// background (edge colour), so we can crop the logo assets tightly.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

function decodePng(file: string) {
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

function bbox(img: ReturnType<typeof decodePng>, isContent: (r: number, g: number, b: number, a: number) => boolean) {
  const { w, h, channels, data } = img;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * channels;
      const r = data[i], g = data[i + 1], b = data[i + 2], a = channels === 4 ? data[i + 3] : 255;
      if (isContent(r, g, b, a)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

function cornerColor(img: ReturnType<typeof decodePng>, x: number, y: number) {
  const i = (y * img.w + x) * img.channels;
  return [img.data[i], img.data[i + 1], img.data[i + 2], img.channels === 4 ? img.data[i + 3] : 255];
}

for (const f of ['public/logotransparant.png', 'public/logonotulisan.png', 'public/logoadatulisan.png']) {
  const img = decodePng(f);
  const c1 = cornerColor(img, 0, 0);
  const c2 = cornerColor(img, img.w - 1, 0);
  const c3 = cornerColor(img, 0, img.h - 1);
  const c4 = cornerColor(img, img.w - 1, img.h - 1);
  const isTransparent = img.channels === 4;
  const bb = isTransparent
    ? bbox(img, (_r, _g, _b, a) => a > 16)
    : bbox(img, (r, g, b) => Math.abs(r - c1[0]) + Math.abs(g - c1[1]) + Math.abs(b - c1[2]) > 40);
  console.log(`\n${f}: ${img.w}x${img.h} ch=${img.channels}`);
  console.log(' corners:', JSON.stringify([c1, c2, c3, c4]));
  console.log(' content bbox:', JSON.stringify(bb));
  console.log(' crop rect (x,y,w,h):', bb.minX, bb.minY, bb.w, bb.h);
}

/** Crop (and optionally pad / resize) an RGBA/RGB PNG and write it back. */
export function cropPng(src: string, dst: string, rect: { x: number; y: number; w: number; h: number }, opts: { size?: number; pad?: number } = {}) {
  const img = decodePng(src);
  const pad = opts.pad ?? 0;
  const outW = opts.size ?? rect.w + pad * 2;
  const outH = opts.size ?? rect.h + pad * 2;
  const ch = img.channels;
  const result = Buffer.alloc(outW * outH * 4, 0);
  const scaleX = (rect.w) / (outW - pad * 2);
  const scaleY = (rect.h) / (outH - pad * 2);
  for (let y = 0; y < outH - pad * 2; y++) {
    for (let x = 0; x < outW - pad * 2; x++) {
      const sx = rect.x + Math.min(rect.w - 1, Math.floor(x * scaleX));
      const sy = rect.y + Math.min(rect.h - 1, Math.floor(y * scaleY));
      const si = (sy * img.w + sx) * ch;
      const di = ((y + pad) * outW + (x + pad)) * 4;
      result[di] = img.data[si];
      result[di + 1] = img.data[si + 1];
      result[di + 2] = img.data[si + 2];
      result[di + 3] = ch === 4 ? img.data[si + 3] : 255;
    }
  }
  // Encode PNG (RGBA, filter 0)
  const stride = outW * 4;
  const raw = Buffer.alloc((stride + 1) * outH);
  for (let y = 0; y < outH; y++) {
    raw[y * (stride + 1)] = 0;
    result.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const cr = Buffer.alloc(4);
    cr.writeUInt32BE(crc(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, cr]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(outW, 0);
  ihdr.writeUInt32BE(outH, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(dst, png);
  return { outW, outH, bytes: png.length };
}
