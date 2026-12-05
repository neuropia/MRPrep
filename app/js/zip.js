/* ZIP 읽기/쓰기
 * - 읽기: macOS 압축(UTF-8인데 플래그 없음)·윈도우 압축(CP949) 파일명 모두 해석, __MACOSX 등 제외
 * - 쓰기: 무압축(STORE) + UTF-8 플래그 → 윈도우 탐색기/리눅스에서 한글 정상 표시 */
(function (g) {
  'use strict';

  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(bytes, crc = 0) {
    crc = ~crc >>> 0;
    for (let i = 0; i < bytes.length; i++) crc = CRC[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    return ~crc >>> 0;
  }

  function decodeName(raw, utf8Flag) {
    if (utf8Flag) return new TextDecoder('utf-8').decode(raw);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(raw); }
    catch { return new TextDecoder('euc-kr').decode(raw); }
  }

  async function inflateRaw(bytes) {
    const ds = new DecompressionStream('deflate-raw');
    const buf = await new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer();
    return new Uint8Array(buf);
  }

  /** @returns {Promise<Array<{path:string, data:Uint8Array}>>} */
  async function read(buffer) {
    const b = new Uint8Array(buffer);
    const dv = new DataView(buffer);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('ZIP 파일 구조를 찾을 수 없어요');
    const count = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = [];
    for (let n = 0; n < count; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const flags = dv.getUint16(p + 8, true);
      const method = dv.getUint16(p + 10, true);
      const csize = dv.getUint32(p + 20, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const rawName = b.subarray(p + 46, p + 46 + nlen);
      const decoded = decodeName(rawName, flags & 0x800);
      const path = decoded.normalize('NFC');
      // 윈도우에서 깨져 보였을 이름: NFD이거나, 한글인데 UTF-8 표시가 없음
      const fixed = decoded !== path || (!(flags & 0x800) && rawName.some((x) => x > 0x7f));
      p += 46 + nlen + xlen + clen;
      if (path.endsWith('/') || g.Names.isJunk(path)) continue;
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const raw = b.subarray(start, start + csize);
      if (flags & 1) throw new Error('암호가 걸린 ZIP은 열 수 없어요');
      let data;
      if (method === 0) data = raw.slice();
      else if (method === 8) data = await inflateRaw(raw);
      else throw new Error(`지원하지 않는 압축 방식(${method}): ${path}`);
      out.push({ path, data, fixed });
    }
    return out;
  }

  /** files: [{name, data:Uint8Array}] → Blob */
  function write(files) {
    const parts = [], central = [];
    let offset = 0;
    const now = new Date();
    const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    for (const f of files) {
      const name = new TextEncoder().encode(f.name.normalize('NFC'));
      const crc = crc32(f.data);
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x800, true);
      lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true);
      lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
      parts.push(new Uint8Array(lh.buffer), name, f.data);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 0x031e, true); ch.setUint16(6, 20, true);
      ch.setUint16(8, 0x800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true); ch.setUint32(24, f.data.length, true);
      ch.setUint16(28, name.length, true); ch.setUint32(38, 0o100644 << 16, true); ch.setUint32(42, offset, true);
      central.push(new Uint8Array(ch.buffer), name);
      offset += 30 + name.length + f.data.length;
    }
    const cdSize = central.reduce((a, p) => a + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
  }

  g.Zip = { read, write, crc32 };
})(typeof self !== 'undefined' ? self : this);
