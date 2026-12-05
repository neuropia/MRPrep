/* 기존 태그 읽기 + 깨진 한글 자동 복원
 * 읽는 곳: MP3(ID3v2.2/2.3/2.4, ID3v1), WAV(LIST-INFO, id3 청크), AIFF(NAME/AUTH/ANNO, ID3 청크)
 * 고치는 깨짐:
 *  - CP949(윈도우 한글)를 Latin-1로 잘못 읽은 것   예) "ÁÖ´ÔÀÇ ¸¶À½" → "주님의 마음"
 *  - UTF-8을 Latin-1/CP1252로 잘못 읽은 것         예) "ì£¼ë‹˜ì˜" → "주님의"
 *  - 맥에서 쓴 자모 분리(NFD) 한글                  예) "ㅈㅜㄴㅣㅁ" → "주님" */
(function (g) {
  'use strict';

  const HANGUL = /[가-힣]/g;
  // CP1252 0x80–0x9F 자리의 문자 → 원래 바이트
  const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };

  function tryDecode(bytes, enc) {
    try { return new TextDecoder(enc, { fatal: true }).decode(bytes); } catch { return null; }
  }
  const hasHigh = (b) => b.some((x) => x > 0x7f);

  /** 바이트열 → 글자 (인코딩 표시를 믿을 수 없을 때): UTF-8 → CP949 → Latin-1 순서 */
  function decodeBytes(bytes) {
    if (!hasHigh(bytes)) return String.fromCharCode(...bytes);
    const u = tryDecode(bytes, 'utf-8');
    if (u != null) return u;
    const k = tryDecode(bytes, 'euc-kr');
    if (k != null && (k.match(HANGUL) || []).length) return k;
    return new TextDecoder('windows-1252').decode(bytes);
  }

  /** 한 번 잘못 읽혀 저장된 글자(모지바케)를 되살림. 바뀌지 않으면 그대로 */
  function repairText(s) {
    if (!s) return s;
    let t = s.normalize('NFC');
    if (/[\u0080-ÿ]/.test(t)) {
      const bytes = [];
      for (const ch of t) {
        const c = ch.codePointAt(0);
        if (c <= 0xff) bytes.push(c);
        else if (CP1252[c] != null) bytes.push(CP1252[c]);
        else return t; // 0xFF를 넘는 진짜 글자가 섞여 있으면 깨진 게 아님
      }
      const b = Uint8Array.from(bytes);
      for (const enc of ['utf-8', 'euc-kr']) {
        const d = tryDecode(b, enc);
        if (!d) continue;
        const hangul = (d.match(HANGUL) || []).length;
        const nonAscii = [...d].filter((c) => c.codePointAt(0) > 0x7f).length;
        // 한글이 나오고, 비ASCII 대부분이 한글/한자/전각일 때만 인정 (Café 같은 진짜 라틴 문자 보호)
        const cjk = [...d].filter((c) => /[ᄀ-ᇿ　-鿿가-힣＀-￯]/.test(c)).length;
        if (hangul && cjk >= nonAscii * 0.8) { t = d.normalize('NFC'); break; }
      }
    }
    return t;
  }

  const clean = (s) => (s || '').replace(/^﻿/, '').replace(/\u0000+$/, '').split('\u0000')[0].replace(/[\s\u0000]+$/, '').trim();

  /* ---------- ID3v2 ---------- */
  const syncsafe = (b, o) => ((b[o] & 0x7f) << 21) | ((b[o + 1] & 0x7f) << 14) | ((b[o + 2] & 0x7f) << 7) | (b[o + 3] & 0x7f);
  function deunsync(b) {
    const out = [];
    for (let i = 0; i < b.length; i++) { out.push(b[i]); if (b[i] === 0xff && b[i + 1] === 0x00) i++; }
    return Uint8Array.from(out);
  }

  /** 인코딩 바이트 + 본문 → [원래 글자, 고친 글자] */
  function decodeFrameText(enc, raw) {
    let s;
    if (enc === 0) {
      const latin = new TextDecoder('windows-1252').decode(raw);
      s = decodeBytes(raw);
      return [clean(latin), clean(s)];
    }
    if (enc === 1) s = new TextDecoder(raw[0] === 0xfe && raw[1] === 0xff ? 'utf-16be' : 'utf-16le').decode(raw);
    else if (enc === 2) s = new TextDecoder('utf-16be').decode(raw);
    else s = new TextDecoder('utf-8').decode(raw);
    s = clean(s);
    return [s, repairText(s)];
  }

  // 텍스트 + 인코딩별 종결자 위치
  function splitTerm(enc, raw) {
    const wide = enc === 1 || enc === 2;
    for (let i = 0; i < raw.length; i += wide ? 2 : 1) {
      if (raw[i] === 0 && (!wide || raw[i + 1] === 0)) return raw.subarray(i + (wide ? 2 : 1));
    }
    return raw.subarray(raw.length);
  }

  const V22 = { TT2: 'title', TP1: 'artist', TAL: 'album', TRK: 'track', TCO: 'genre', TYE: 'year', COM: 'comment' };
  const V23 = { TIT2: 'title', TPE1: 'artist', TALB: 'album', TRCK: 'track', TCON: 'genre', TYER: 'year', TDRC: 'year', COMM: 'comment' };

  function readID3v2(b, put) {
    if (!(b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33)) return false;
    const ver = b[3], flags = b[5];
    let body = b.subarray(10, Math.min(b.length, 10 + syncsafe(b, 6)));
    if (flags & 0x80 && ver < 4) body = deunsync(body);
    const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
    let p = 0;
    if (flags & 0x40) p += ver === 4 ? syncsafe(body, 0) : 4 + dv.getUint32(0);
    const idLen = ver === 2 ? 3 : 4, hLen = ver === 2 ? 6 : 10;
    while (p + hLen < body.length) {
      const id = String.fromCharCode(...body.subarray(p, p + idLen));
      if (!/^[A-Z0-9]+$/.test(id)) break;
      const size = ver === 2 ? (body[p + 3] << 16) | (body[p + 4] << 8) | body[p + 5]
        : ver === 4 ? syncsafe(body, p + 4) : dv.getUint32(p + 4);
      let data = body.subarray(p + hLen, p + hLen + size);
      if (ver === 4) {
        const ff = body[p + 9];
        if (ff & 0x01) data = data.subarray(4);
        if (ff & 0x02) data = deunsync(data);
        if (ff & 0x0c) { p += hLen + size; continue; } // 압축·암호화 프레임은 건너뜀
      } else if (ver === 3 && body[p + 9] & 0xc0) { p += hLen + size; continue; }
      const key = (ver === 2 ? V22 : V23)[id];
      if (key && data.length > 1) {
        const enc = data[0];
        let raw = data.subarray(1);
        if (key === 'comment') raw = splitTerm(enc, raw.subarray(3)); // 언어(3) + 설명 건너뜀
        put(key, ...decodeFrameText(enc, raw));
      }
      p += hLen + size;
    }
    return true;
  }

  function readID3v1(b, put) {
    if (b.length < 128 || !(b[0] === 0x54 && b[1] === 0x41 && b[2] === 0x47)) return;
    const f = (o, n) => {
      const raw = b.subarray(o, o + n);
      const end = raw.indexOf(0);
      const r = end >= 0 ? raw.subarray(0, end) : raw;
      return [clean(new TextDecoder('windows-1252').decode(r)), clean(decodeBytes(r))];
    };
    put('title', ...f(3, 30), true); put('artist', ...f(33, 30), true); put('album', ...f(63, 30), true);
    put('year', ...f(93, 4), true);
    if (b[125] === 0 && b[126]) put('track', String(b[126]), String(b[126]), true);
  }

  /* ---------- WAV / AIFF 청크 ---------- */
  const INFO = { INAM: 'title', IART: 'artist', IPRD: 'album', IGNR: 'genre', ICRD: 'year', ICMT: 'comment', ITRK: 'track', IPRT: 'track' };
  const AIFFTXT = { NAME: 'title', AUTH: 'artist', ANNO: 'comment' };

  async function readChunks(blob, big, startAt, put) {
    let p = startAt, guard = 0;
    while (p + 8 <= blob.size && guard++ < 2000) {
      const h = new DataView(await blob.slice(p, p + 8).arrayBuffer());
      const id = String.fromCharCode(h.getUint8(0), h.getUint8(1), h.getUint8(2), h.getUint8(3));
      const size = h.getUint32(4, !big);
      const want = id === 'LIST' || /^(id3 |ID3 )$/.test(id) || AIFFTXT[id];
      if (want && size < 4 * 1048576) {
        const data = new Uint8Array(await blob.slice(p + 8, p + 8 + size).arrayBuffer());
        if (id === 'LIST' && String.fromCharCode(...data.subarray(0, 4)) === 'INFO') {
          const dv = new DataView(data.buffer);
          for (let q = 4; q + 8 <= data.length;) {
            const sid = String.fromCharCode(...data.subarray(q, q + 4));
            const sz = dv.getUint32(q + 4, true);
            if (INFO[sid]) {
              const raw = data.subarray(q + 8, q + 8 + sz);
              const end = raw.indexOf(0);
              const r = end >= 0 ? raw.subarray(0, end) : raw;
              put(INFO[sid], clean(new TextDecoder('windows-1252').decode(r)), clean(decodeBytes(r)), true);
            }
            q += 8 + sz + (sz & 1);
          }
        } else if (AIFFTXT[id]) {
          put(AIFFTXT[id], clean(new TextDecoder('windows-1252').decode(data)), clean(decodeBytes(data)), true);
        } else if (id !== 'LIST') readID3v2(data, put);
      }
      p += 8 + size + (size & 1);
    }
  }

  /**
   * 파일에서 태그를 읽어 한글을 고친 결과
   * @returns {Promise<{title?,artist?,album?,genre?,year?,comment?,track?, repaired:string[], before:{}}>}
   */
  async function readBlob(blob, ext) {
    const out = { repaired: [], before: {} };
    // 같은 항목이 여러 곳에 있으면 ID3v2 > INFO/ID3v1 순서로 우선 (weak=true는 비어 있을 때만 채움)
    const put = (key, before, after, weak) => {
      if (!after || (weak && out[key])) return;
      after = after.normalize('NFC');
      const norm = (s) => (key === 'genre' ? s.replace(/^\((\d+)\)(?=\S)/, '') : key === 'track' ? s.split('/')[0].trim() : key === 'year' ? s.slice(0, 4) : s);
      after = norm(after); before = norm(before);
      out[key] = after;
      out.before[key] = before;
      const i = out.repaired.indexOf(key);
      if (before !== after) { if (i < 0) out.repaired.push(key); }
      else if (i >= 0) out.repaired.splice(i, 1);
    };
    try {
      if (ext === 'mp3') {
        const head = new Uint8Array(await blob.slice(0, 10).arrayBuffer());
        if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) {
          const size = syncsafe(head, 6);
          readID3v2(new Uint8Array(await blob.slice(0, 10 + size).arrayBuffer()), put);
        }
        readID3v1(new Uint8Array(await blob.slice(Math.max(0, blob.size - 128)).arrayBuffer()), put);
      } else if (['wav', 'wave', 'aif', 'aiff', 'aifc'].includes(ext)) {
        const h = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
        const tag = String.fromCharCode(...h.subarray(0, 4));
        if (tag === 'RIFF') await readChunks(blob, false, 12, put);
        else if (tag === 'FORM') await readChunks(blob, true, 12, put);
      }
    } catch { /* 태그가 망가져 있어도 변환은 계속 */ }
    return out;
  }

  g.Tags = { readBlob, repairText, decodeBytes };
})(typeof self !== 'undefined' ? self : this);
