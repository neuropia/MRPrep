// 앱 아이콘 PNG 생성 (icon.svg와 같은 모양) — 외부 도구 없이 node만으로
const fs = require('fs'), zlib = require('zlib'), path = require('path');
function png(size) {
  const k = size / 512, R = 112 * k, W = 22 * k;
  const pts = [[150, 360], [150, 160], [256, 256], [362, 160], [362, 360]].map(([x, y]) => [x * k, y * k]);
  const segD = (px, py, [ax, ay], [bx, by]) => {
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  };
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const SS = 4; // 안티에일리어싱
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let inBox = 0, inM = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const px = x + (sx + .5) / SS, py = y + (sy + .5) / SS;
        const cx = Math.min(Math.max(px, R), size - R), cy = Math.min(Math.max(py, R), size - R);
        if (Math.hypot(px - cx, py - cy) <= R) {
          inBox++;
          let d = Infinity; for (let i = 0; i < pts.length - 1; i++) d = Math.min(d, segD(px, py, pts[i], pts[i + 1]));
          if (d <= W) inM++;
        }
      }
      const a = inBox / (SS * SS), m = inBox ? inM / inBox : 0;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = Math.round(255 * m + 0xff * (1 - m)); raw[o + 1] = Math.round(255 * m + 0x4a * (1 - m));
      raw[o + 2] = Math.round(255 * m + 0x1c * (1 - m)); raw[o + 3] = Math.round(a * 255);
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const root = path.join(__dirname, '..');
fs.writeFileSync(path.join(root, 'app', 'icon-512.png'), png(512));
fs.writeFileSync(path.join(root, 'build', 'icon.png'), png(1024));
console.log('icons written');
