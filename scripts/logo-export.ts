// Export clean logo assets from the source PNGs in public/:
//   logo-icon.png      — transparent square icon (favicon, apple touch, PWA, SEO JSON-LD)
//   logo-mark.png      — logo with the dark tile (navbar / small placements)
//   logo-wordmark.png  — logo + "FREE HOSTING / BY ZAPPLINK" on the dark tile (footer, OG image)
// Also writes favicon.ico (16/32/48) and favicon.svg wrapper text for SEO meta tags.
import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

interface Img {
  w: number;
  h: number;
  channels: number;
  data: Buffer;
}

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

function bbox(img: Img, isContent: (r: number, g: number, b: number, a: number) => boolean) {
  const { w, h, channels, data } = img;
  let minX = w, minY = h, maxX = -1, maxY = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * channels;
      const a = channels === 4 ? data[i + 3] : 255;
      if (isContent(data[i], data[i + 1], data[i + 2], a)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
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

/** Extract rect from img with optional transparent padding fraction, resized to `size` (square). */
function extractSquare(img: Img, rect: { x: number; y: number; w: number; h: number }, opts: { size: number; pad?: number; makeTransparent?: (r: number, g: number, b: number) => number | null }) {
  const pad = opts.pad ?? 0.08;
  const side = Math.max(rect.w, rect.h);
  const full = Math.round(side * (1 + pad * 2));
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  const x0 = cx - full / 2;
  const y0 = cy - full / 2;
  const size = opts.size;
  const out = Buffer.alloc(size * size * 4, 0);
  const ch = img.channels;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // supersample 2x2 for smoother downscale
      let rs = 0, gs = 0, bs = 0, as = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const fx = x0 + ((x + (sx + 0.5) / 2) / size) * full;
          const fy = y0 + ((y + (sy + 0.5) / 2) / size) * full;
          const ix = Math.max(0, Math.min(img.w - 1, Math.round(fx)));
          const iy = Math.max(0, Math.min(img.h - 1, Math.round(fy)));
          const si = (iy * img.w + ix) * ch;
          const a = ch === 4 ? img.data[si + 3] : 255;
          let r = img.data[si], g = img.data[si + 1], b = img.data[si + 2];
          let alpha = a;
          if (opts.makeTransparent) {
            const t = opts.makeTransparent(r, g, b);
            if (t !== null) alpha = Math.round(alpha * t);
          }
          rs += r * (alpha / 255);
          gs += g * (alpha / 255);
          bs += b * (alpha / 255);
          as += alpha;
        }
      }
      const di = (y * size + x) * 4;
      const aAvg = as / 4;
      if (aAvg > 0.5) {
        const wsum = Math.max(1, as / 255);
        out[di] = Math.round(rs / wsum);
        out[di + 1] = Math.round(gs / wsum);
        out[di + 2] = Math.round(bs / wsum);
        out[di + 3] = Math.round(aAvg);
      }
    }
  }
  return encodeRgbaPng(out, size, size);
}

/** Resize non-square (wordmark) with supersampled area sampling. */
function extractRect(img: Img, rect: { x: number; y: number; w: number; h: number }, outW: number) {
  const outH = Math.round((rect.h / rect.w) * outW);
  const out = Buffer.alloc(outW * outH * 4, 0);
  const ch = img.channels;
  for (let y = 0; y < outH; y++) {
    for (let x = 0; x < outW; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const fx = rect.x + ((x + (sx + 0.5) / 2) / outW) * rect.w;
          const fy = rect.y + ((y + (sy + 0.5) / 2) / outH) * rect.h;
          const ix = Math.max(0, Math.min(img.w - 1, Math.round(fx)));
          const iy = Math.max(0, Math.min(img.h - 1, Math.round(fy)));
          const si = (iy * img.w + ix) * ch;
          r += img.data[si];
          g += img.data[si + 1];
          b += img.data[si + 2];
          a += ch === 4 ? img.data[si + 3] : 255;
        }
      }
      const di = (y * outW + x) * 4;
      out[di] = Math.round(r / 4);
      out[di + 1] = Math.round(g / 4);
      out[di + 2] = Math.round(b / 4);
      out[di + 3] = Math.round(a / 4);
    }
  }
  return { png: encodeRgbaPng(out, outW, outH), w: outW, h: outH };
}

/* ───────────── Build ───────────── */

const iconSrc = decodePng('public/logotransparant.png');
const iconRect = bbox(iconSrc, (_r, _g, _b, a) => a > 16);

const markSrc = decodePng('public/logonotulisan.png');
// dark tile #09090B-ish; content = anything noticeably different from the tile
const markRect = bbox(markSrc, (r, g, b) => Math.abs(r - 9) + Math.abs(g - 11) + Math.abs(b - 12) > 48);

const wordSrc = decodePng('public/logoadatulisan.png');
const wordRect = bbox(wordSrc, (r, g, b) => Math.abs(r - 10) + Math.abs(g - 12) + Math.abs(b - 14) > 48);

// 1. Transparent icon (navbar icon, favicon, PWA). Content bbox is tight already.
const iconPng = extractSquare(iconSrc, iconRect, { size: 256, pad: 0.04 });
writeFileSync('public/logo-icon.png', iconPng);

// 2. Favicon: 32/48 quickly? A 64x64 png works as favicon; also favicon.ico from 32px png-in-ico.
const fav32 = extractSquare(iconSrc, iconRect, { size: 32, pad: 0.02 });
writeFileSync('public/favicon-32.png', fav32);
const fav192 = extractSquare(iconSrc, iconRect, { size: 192, pad: 0.04 });
writeFileSync('public/icon-192.png', fav192);
const fav512 = extractSquare(iconSrc, iconRect, { size: 512, pad: 0.04 });
writeFileSync('public/icon-512.png', fav512);
const apple180 = extractSquare(iconSrc, iconRect, { size: 180, pad: 0.04 });
writeFileSync('public/apple-touch-icon.png', apple180);

// ICO with 16/32/48 entries, each a PNG (supported by all modern browsers).
const icoSizes = [16, 32, 48];
const icoPngs = icoSizes.map((s) => extractSquare(iconSrc, iconRect, { size: s, pad: 0.02 }));
{
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(icoSizes.length, 4);
  const entries: Buffer[] = [];
  let offset = 6 + 16 * icoSizes.length;
  icoSizes.forEach((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s === 256 ? 0 : s;
    e[1] = s === 256 ? 0 : s;
    e[2] = 0;
    e[3] = 0;
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(icoPngs[i].length, 8);
    e.writeUInt32LE(offset, 12);
    offset += icoPngs[i].length;
    entries.push(e);
  });
  writeFileSync('public/favicon.ico', Buffer.concat([header, ...entries, ...icoPngs]));
}

// 3. Dark-tile mark (logo with dark square) — transparent around the tile did not exist,
// so keep the tile as-is but crop to a square and round it a little via content only.
const markPng = extractSquare(markSrc, markRect, { size: 192, pad: 0.02 });
writeFileSync('public/logo-mark.png', markPng);

// 4. Wordmark: full lockup on dark tile, for the footer.
const word = extractRect(wordSrc, { x: wordRect.x - 20, y: wordRect.y - 20, w: wordRect.w + 40, h: wordRect.h + 40 }, 560);
writeFileSync('public/logo-wordmark.png', word.png);

console.log({
  icon: iconRect,
  mark: markRect,
  word: { ...wordRect, out: `${word.w}x${word.h}` },
});
