/* 오디오 디코딩: WAV(PCM 8/16/24/32, float)·AIFF/AIFC는 직접 파싱, 나머지는 브라우저 디코더
 * 결과: { sampleRate, channels: Float32Array[] } (최대 2채널, MP3 지원 샘플레이트로 리샘플) */
(function (g) {
  'use strict';

  const str4 = (dv, o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));

  function readSamples(dv, off, frames, nch, bits, fmt, little) {
    const ch = Array.from({ length: nch }, () => new Float32Array(frames));
    const bps = bits / 8;
    let p = off;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < nch; c++, p += bps) {
        let v;
        if (fmt === 'float') v = bits === 64 ? dv.getFloat64(p, little) : dv.getFloat32(p, little);
        else if (bits === 8) v = little ? (dv.getUint8(p) - 128) / 128 : dv.getInt8(p) / 128;
        else if (bits === 16) v = dv.getInt16(p, little) / 32768;
        else if (bits === 24) {
          const b0 = dv.getUint8(p), b1 = dv.getUint8(p + 1), b2 = dv.getUint8(p + 2);
          let x = little ? (b2 << 16) | (b1 << 8) | b0 : (b0 << 16) | (b1 << 8) | b2;
          if (x & 0x800000) x -= 0x1000000;
          v = x / 8388608;
        } else v = dv.getInt32(p, little) / 2147483648;
        ch[c][i] = v;
      }
    }
    return ch;
  }

  function parseWav(buf) {
    const dv = new DataView(buf);
    if (str4(dv, 0) !== 'RIFF' || str4(dv, 8) !== 'WAVE') return null;
    let p = 12, fmt = null, data = null;
    while (p + 8 <= dv.byteLength) {
      const id = str4(dv, p);
      let size = dv.getUint32(p + 4, true);
      if (id === 'fmt ') {
        let tag = dv.getUint16(p + 8, true);
        if (tag === 0xfffe && size >= 26) tag = dv.getUint16(p + 32, true);
        fmt = { tag, nch: dv.getUint16(p + 10, true), sr: dv.getUint32(p + 12, true), bits: dv.getUint16(p + 22, true) };
      } else if (id === 'data') {
        if (size === 0 || size === 0xffffffff || p + 8 + size > dv.byteLength) size = dv.byteLength - p - 8;
        data = { off: p + 8, size };
        if (fmt) break;
      }
      p += 8 + size + (size & 1);
    }
    if (!fmt || !data) throw new Error('WAV 구조가 올바르지 않아요');
    if (fmt.tag !== 1 && fmt.tag !== 3) throw new Error(`압축된 WAV(코덱 ${fmt.tag})는 브라우저 디코더로 시도`);
    const frames = Math.floor(data.size / (fmt.nch * fmt.bits / 8));
    return { sampleRate: fmt.sr, channels: readSamples(dv, data.off, frames, fmt.nch, fmt.bits, fmt.tag === 3 ? 'float' : 'int', true) };
  }

  function ext80(dv, o) { // IEEE 754 80-bit extended → number
    const exp = dv.getUint16(o) & 0x7fff;
    const hi = dv.getUint32(o + 2), lo = dv.getUint32(o + 6);
    if (exp === 0 && hi === 0 && lo === 0) return 0;
    return (hi * 2 ** 32 + lo) * 2 ** (exp - 16383 - 63);
  }

  function parseAiff(buf) {
    const dv = new DataView(buf);
    if (str4(dv, 0) !== 'FORM') return null;
    const kind = str4(dv, 8);
    if (kind !== 'AIFF' && kind !== 'AIFC') return null;
    let p = 12, comm = null, ssnd = null;
    while (p + 8 <= dv.byteLength) {
      const id = str4(dv, p);
      let size = dv.getUint32(p + 4);
      if (id === 'COMM') {
        comm = { nch: dv.getUint16(p + 8), frames: dv.getUint32(p + 10), bits: dv.getUint16(p + 14), sr: ext80(dv, p + 16), comp: kind === 'AIFC' ? str4(dv, p + 26) : 'NONE' };
      } else if (id === 'SSND') {
        if (p + 8 + size > dv.byteLength) size = dv.byteLength - p - 8;
        ssnd = { off: p + 16 + dv.getUint32(p + 8), size: size - 8 };
      }
      p += 8 + size + (size & 1);
    }
    if (!comm || !ssnd) throw new Error('AIFF 구조가 올바르지 않아요');
    const c = comm.comp.toLowerCase();
    let little = false, f = 'int';
    if (c === 'sowt') little = true;
    else if (c === 'fl32' || c === 'fl64') { f = 'float'; comm.bits = c === 'fl64' ? 64 : 32; }
    else if (c !== 'none' && c !== 'twos' && c !== 'in24' && c !== 'in32') throw new Error(`압축 AIFF(${comm.comp}) 미지원`);
    const frames = Math.min(comm.frames, Math.floor(ssnd.size / (comm.nch * comm.bits / 8)));
    return { sampleRate: Math.round(comm.sr), channels: readSamples(dv, ssnd.off, frames, comm.nch, comm.bits, f, little) };
  }

  let ctx;
  async function decodeGeneric(buf) {
    ctx = ctx || new (g.AudioContext || g.webkitAudioContext)();
    const ab = await ctx.decodeAudioData(buf.slice(0));
    return { sampleRate: ab.sampleRate, channels: Array.from({ length: ab.numberOfChannels }, (_, i) => ab.getChannelData(i)) };
  }

  async function resample(a, target) {
    const len = Math.ceil(a.channels[0].length * target / a.sampleRate);
    const oc = new OfflineAudioContext(a.channels.length, len, target);
    const src = oc.createBuffer(a.channels.length, a.channels[0].length, a.sampleRate);
    a.channels.forEach((d, i) => src.copyToChannel(d, i));
    const node = oc.createBufferSource();
    node.buffer = src; node.connect(oc.destination); node.start();
    const out = await oc.startRendering();
    return { sampleRate: target, channels: Array.from({ length: out.numberOfChannels }, (_, i) => out.getChannelData(i)) };
  }

  async function decode(buf, ext) {
    let a = null;
    try {
      if (ext === 'wav' || ext === 'wave') a = parseWav(buf);
      else if (ext === 'aif' || ext === 'aiff' || ext === 'aifc') a = parseAiff(buf);
    } catch (e) { a = null; }
    if (!a) a = await decodeGeneric(buf);
    if (!a.channels.length || !a.channels[0].length) throw new Error('소리 데이터가 비어 있어요');
    if (a.channels.length > 2) { // 다채널 → 스테레오 다운믹스
      const L = new Float32Array(a.channels[0].length), R = new Float32Array(L.length);
      a.channels.forEach((d, i) => { const t = i % 2 ? R : L; for (let k = 0; k < d.length; k++) t[k] += d[k] / Math.ceil(a.channels.length / 2); });
      a = { sampleRate: a.sampleRate, channels: [L, R] };
    }
    if (![32000, 44100, 48000].includes(a.sampleRate)) {
      a = await resample(a, a.sampleRate % 44100 === 0 || a.sampleRate < 44100 ? 44100 : 48000);
    }
    return a;
  }

  g.AudioDec = { decode, parseWav, parseAiff };
})(typeof self !== 'undefined' ? self : this);
