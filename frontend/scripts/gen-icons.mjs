// Generates public/icons/icon-192.png and icon-512.png from the LineUP mark.
// Run once: node scripts/gen-icons.mjs
import { writeFileSync, mkdirSync } from 'fs';
import zlib from 'zlib';

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function crc32(buf) {
  const table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c;
    }
    return t;
  })();
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBytes, data, crcBuf]);
}

function makePNG(size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowSize = 1 + size * 3;
  const raw = Buffer.alloc(size * rowSize);

  function setPixel(x, y, r, g, b) {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = y * rowSize + 1 + x * 3;
    raw[i] = r;
    raw[i + 1] = g;
    raw[i + 2] = b;
  }

  function fillRect(x0, y0, w, h, r, g, b) {
    for (let y = Math.max(0, y0); y < Math.min(size, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(size, x0 + w); x++) setPixel(x, y, r, g, b);
    }
  }

  function fillCircle(cx, cy, radius, r, g, b) {
    const rr = radius * radius;
    for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y++) {
      for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= rr) setPixel(x, y, r, g, b);
      }
    }
  }

  for (let y = 0; y < size; y++) {
    raw[y * rowSize] = 0;
    for (let x = 0; x < size; x++) setPixel(x, y, 0x56, 0x69, 0xfc);
  }

  const s = size / 100;
  const white = [0xff, 0xff, 0xff];

  fillRect(Math.round(26.4 * s), Math.round(30.3 * s), Math.round(2.6 * s), Math.round(11.7 * s), ...white);
  fillRect(Math.round(26.4 * s), Math.round(58.0 * s), Math.round(2.6 * s), Math.round(11.7 * s), ...white);
  fillCircle(27.7 * s, 22.3 * s, 5.4 * s, ...white);
  fillCircle(27.7 * s, 50.0 * s, 5.4 * s, ...white);
  fillCircle(27.7 * s, 77.7 * s, 5.4 * s, ...white);
  fillRect(Math.round(39.4 * s), Math.round(17.0 * s), Math.round(14.1 * s), Math.round(66.1 * s), ...white);
  fillRect(Math.round(39.4 * s), Math.round(70.1 * s), Math.round(38.2 * s), Math.round(13.0 * s), ...white);

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    PNG_SIG,
    chunk('IHDR', ihdr),
    chunk('IDAT', compressed),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', makePNG(192));
writeFileSync('public/icons/icon-512.png', makePNG(512));

console.log('Icons generated: public/icons/icon-192.png, public/icons/icon-512.png');

