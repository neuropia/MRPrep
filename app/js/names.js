/* 파일명/제목 정리: macOS(NFD) 한글 자모 분리 → NFC, 제목 추출, 윈도우 안전 파일명 */
(function (g) {
  'use strict';

  const AUDIO_EXT = ['wav', 'wave', 'aif', 'aiff', 'aifc', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus', 'caf'];
  const JUNK = /(^|\/)(__MACOSX\/|\._|\.DS_Store$|Thumbs\.db$|desktop\.ini$|\.localized$)/i;

  const nfc = (s) => (s || '').normalize('NFC');
  // NFD로 저장된 한글(조합형 자모)이 섞여 있는지
  const isDecomposed = (s) => !!s && s !== s.normalize('NFC');

  function splitName(path) {
    const base = nfc(path).split('/').pop();
    const i = base.lastIndexOf('.');
    if (i <= 0) return { stem: base, ext: '' };
    return { stem: base.slice(0, i), ext: base.slice(i + 1).toLowerCase() };
  }

  const isAudio = (path) => AUDIO_EXT.includes(splitName(path).ext);
  const isJunk = (path) => JUNK.test(path);

  /**
   * 파일 이름에서 제목 만들기
   * opts: { stripNumber, underscore, mr: 'keep' | 'remove' | 'suffix' }
   */
  function titleFrom(stem, opts) {
    let t = nfc(stem);
    // "01. 곡", "1-곡", "02_곡", "03 곡", "Track 04 곡" → 번호 제거 ("100 Reasons" 같은 제목은 유지)
    if (opts.stripNumber) t = t.replace(/^\s*(?:track\s*\d{1,3}\s*[.\-_)\]]?\s*|\d{1,3}\s*[.\-_)\]]\s*|0\d{1,2}\s+)/i, '');
    if (opts.underscore) t = t.replace(/_+/g, ' ');
    const mrRe = /\s*[\[(（]?\s*\bM\.?R\b\s*[\])）]?\s*$|\s*[\[(（]\s*M\.?R\s*[\])）]|(?:^|\s)[-–]\s*M\.?R\b/gi;
    if (opts.mr === 'remove' || opts.mr === 'suffix') for (let prev; prev !== t;) { prev = t; t = t.replace(mrRe, ' ').trim(); }
    t = t.replace(/\s{2,}/g, ' ').trim().replace(/[-–_.\s]+$/, '').trim();
    if (!t) t = nfc(stem).trim();
    if (opts.mr === 'suffix') t += ' (MR)';
    return t;
  }

  const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
  function safeFileName(s) {
    let n = nfc(s)
      .replace(/[\\/]/g, '-')
      .replace(/:/g, '：')
      .replace(/\?/g, '？')
      .replace(/\*/g, '＊')
      .replace(/"/g, "'")
      .replace(/</g, '＜').replace(/>/g, '＞').replace(/\|/g, '｜')
      .replace(/[\u0000-\u001f]/g, '')
      .replace(/[. ]+$/, '')
      .trim();
    if (!n) n = 'untitled';
    if (RESERVED.test(n)) n = '_' + n;
    return n.slice(0, 180);
  }

  /** 같은 이름이 있으면 "이름 (2).ext" */
  function uniqueNames(list) {
    const seen = new Map();
    return list.map((name) => {
      const key = name.toLowerCase();
      if (!seen.has(key)) { seen.set(key, 1); return name; }
      const { stem, ext } = splitName(name);
      let k = seen.get(key) + 1, cand;
      do { cand = `${stem} (${k})${ext ? '.' + ext : ''}`; k++; } while (seen.has(cand.toLowerCase()));
      seen.set(key, k - 1); seen.set(cand.toLowerCase(), 1);
      return cand;
    });
  }

  g.Names = { nfc, isDecomposed, splitName, isAudio, isJunk, titleFrom, safeFileName, uniqueNames, AUDIO_EXT };
})(typeof self !== 'undefined' ? self : this);
