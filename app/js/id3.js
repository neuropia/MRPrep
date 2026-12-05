/* ID3v2.3 태그 작성 (UTF-16 + BOM: 윈도우 탐색기·차량용/외장 플레이어 호환성이 가장 넓음) */
(function (g) {
  'use strict';

  function utf16(str) {
    const out = new Uint8Array(2 + str.length * 2);
    out[0] = 0xff; out[1] = 0xfe; // BOM (LE)
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      out[2 + i * 2] = c & 0xff; out[3 + i * 2] = c >> 8;
    }
    return out;
  }
  const latin1 = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 0xff);

  function concat(parts) {
    const len = parts.reduce((a, p) => a + p.length, 0);
    const out = new Uint8Array(len);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
  }

  function frame(id, body) {
    const h = new Uint8Array(10);
    h.set(latin1(id), 0);
    new DataView(h.buffer).setUint32(4, body.length);
    return concat([h, body]);
  }
  const textFrame = (id, text) => frame(id, concat([Uint8Array.of(1), utf16(text)]));
  const commFrame = (text) => frame('COMM', concat([Uint8Array.of(1), latin1('kor'), utf16(''), Uint8Array.of(0, 0), utf16(text)]));

  /** tags: { title, artist, album, albumArtist, track, total, year, genre, comment } */
  function build(tags) {
    const frames = [];
    const t = (id, v) => { if (v != null && String(v).trim() !== '') frames.push(textFrame(id, String(v).normalize('NFC').trim())); };
    t('TIT2', tags.title);
    t('TPE1', tags.artist);
    t('TPE2', tags.albumArtist || tags.artist);
    t('TALB', tags.album);
    if (tags.track) t('TRCK', tags.total ? `${tags.track}/${tags.total}` : tags.track);
    t('TYER', tags.year);
    t('TCON', tags.genre);
    if (tags.comment) frames.push(commFrame(String(tags.comment).normalize('NFC')));
    const body = concat([...frames, new Uint8Array(512)]); // 512 바이트 패딩
    const size = body.length;
    const head = Uint8Array.of(0x49, 0x44, 0x33, 3, 0, 0,
      (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f);
    return concat([head, body]);
  }

  /** 기존 ID3v2 / ID3v1 / APEv2 태그를 걷어낸 순수 MP3 프레임 */
  function strip(bytes) {
    let s = 0, e = bytes.length;
    while (e - s > 10 && bytes[s] === 0x49 && bytes[s + 1] === 0x44 && bytes[s + 2] === 0x33) {
      const sz = ((bytes[s + 6] & 0x7f) << 21) | ((bytes[s + 7] & 0x7f) << 14) | ((bytes[s + 8] & 0x7f) << 7) | (bytes[s + 9] & 0x7f);
      s += 10 + sz + ((bytes[s + 5] & 0x10) ? 10 : 0);
    }
    // 프레임 동기 비트를 찾을 때까지 (태그 뒤 쓰레기 0 바이트)
    while (s < e - 1 && !(bytes[s] === 0xff && (bytes[s + 1] & 0xe0) === 0xe0) && bytes[s] === 0) s++;
    const at = (o, str) => str.split('').every((c, i) => bytes[o + i] === c.charCodeAt(0));
    if (e - s > 128 && at(e - 128, 'TAG')) e -= 128;
    if (e - s > 32 && at(e - 32, 'APETAGEX')) {
      const dv = new DataView(bytes.buffer, bytes.byteOffset);
      const apeSize = dv.getUint32(e - 32 + 12, true);
      const hasHeader = dv.getUint32(e - 32 + 20, true) & 0x80000000;
      e -= apeSize + (hasHeader ? 32 : 0);
    }
    return bytes.subarray(s, Math.max(s, e));
  }

  g.ID3 = { build, strip, concat };
})(typeof self !== 'undefined' ? self : this);
