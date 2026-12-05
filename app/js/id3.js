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

  /** 기존 MP3에서 제목 등 읽기 (v2.3/v2.4 텍스트 프레임만) */
  function read(bytes) {
    const out = {};
    if (!(bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)) return out;
    const ver = bytes[3];
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    if (ver < 3 || (bytes[5] & 0x80)) return out; // v2.2, unsync 미지원
    const dv = new DataView(bytes.buffer, bytes.byteOffset);
    let p = 10 + ((bytes[5] & 0x40) ? 4 + dv.getUint32(10) : 0);
    const end = Math.min(10 + size, bytes.length);
    const map = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TRCK: 'track', TCON: 'genre' };
    while (p + 10 < end) {
      const id = String.fromCharCode(bytes[p], bytes[p + 1], bytes[p + 2], bytes[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fs = ver === 4
        ? ((bytes[p + 4] & 0x7f) << 21) | ((bytes[p + 5] & 0x7f) << 14) | ((bytes[p + 6] & 0x7f) << 7) | (bytes[p + 7] & 0x7f)
        : dv.getUint32(p + 4);
      if (map[id] && fs > 1) {
        const enc = bytes[p + 10];
        const raw = bytes.subarray(p + 11, p + 10 + fs);
        let txt = '';
        try {
          if (enc === 0) {
            // Latin-1로 표기됐지만 실제로는 CP949인 경우가 흔함
            try { txt = new TextDecoder('utf-8', { fatal: true }).decode(raw); }
            catch { txt = new TextDecoder('euc-kr').decode(raw); }
          } else if (enc === 1 || enc === 2) txt = new TextDecoder(enc === 2 ? 'utf-16be' : (raw[0] === 0xfe ? 'utf-16be' : 'utf-16le')).decode(raw);
          else txt = new TextDecoder('utf-8').decode(raw);
        } catch { /* ignore */ }
        txt = txt.replace(/^﻿/, '').replace(/\u0000+$/, '').split('\u0000')[0].normalize('NFC').trim();
        if (txt) out[map[id]] = txt;
      }
      p += 10 + fs;
    }
    return out;
  }

  g.ID3 = { build, strip, read, concat };
})(typeof self !== 'undefined' ? self : this);
