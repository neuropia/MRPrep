/* MP3(CBR) 인코딩: 워커가 있으면 병렬, 없으면(file:// 등) 메인 스레드에서 쉬어가며 인코딩 */
(function (g) {
  'use strict';

  const BLOCK = 1152 * 20;

  function toInt16(f, s, e) {
    const out = new Int16Array(e - s);
    for (let i = s; i < e; i++) {
      const v = f[i] < -1 ? -1 : f[i] > 1 ? 1 : f[i];
      out[i - s] = v < 0 ? v * 32768 : v * 32767;
    }
    return out;
  }

  /** 순수 인코딩 루프. yieldEvery>0이면 주기적으로 쉬어감(메인 스레드용) */
  async function encode(channels, sampleRate, kbps, onProgress, yieldEvery = 0) {
    const nch = Math.min(2, channels.length);
    const enc = new g.lamejs.Mp3Encoder(nch, sampleRate, kbps);
    const len = channels[0].length;
    const chunks = [];
    let n = 0;
    for (let s = 0; s < len; s += BLOCK) {
      const e = Math.min(len, s + BLOCK);
      const L = toInt16(channels[0], s, e);
      const out = nch === 2 ? enc.encodeBuffer(L, toInt16(channels[1], s, e)) : enc.encodeBuffer(L);
      if (out.length) chunks.push(new Uint8Array(out));
      if (onProgress && (++n % 8 === 0)) onProgress(e / len);
      if (yieldEvery && n % yieldEvery === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const tail = enc.flush();
    if (tail.length) chunks.push(new Uint8Array(tail));
    const total = chunks.reduce((a, c) => a + c.length, 0);
    const mp3 = new Uint8Array(total);
    let o = 0;
    for (const c of chunks) { mp3.set(c, o); o += c.length; }
    if (onProgress) onProgress(1);
    return mp3;
  }

  // ---- 워커 쪽 ----
  if (typeof document === 'undefined' && typeof importScripts === 'function') {
    importScripts('../vendor/lame.min.js');
    self.onmessage = async (ev) => {
      const { id, channels, sampleRate, kbps } = ev.data;
      try {
        const mp3 = await encode(channels, sampleRate, kbps, (p) => self.postMessage({ id, progress: p }));
        self.postMessage({ id, mp3 }, [mp3.buffer]);
      } catch (e) { self.postMessage({ id, error: String(e && e.message || e) }); }
    };
    return;
  }

  // ---- 페이지 쪽: 워커 풀 ----
  const size = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  let workers = null, workerOk = true, seq = 0;
  const jobs = new Map();

  function makeWorkers() {
    if (workers || !workerOk) return;
    try {
      workers = Array.from({ length: size }, () => {
        const w = new Worker('js/mp3.js');
        w.busy = false;
        w.onmessage = (ev) => {
          const j = jobs.get(ev.data.id);
          if (!j) return;
          if (ev.data.progress != null) return j.onProgress && j.onProgress(ev.data.progress);
          jobs.delete(ev.data.id); w.busy = false;
          ev.data.error ? j.reject(new Error(ev.data.error)) : j.resolve(ev.data.mp3);
        };
        w.onerror = (e) => { // file:// 등으로 워커를 못 띄우면 메인 스레드로
          e.preventDefault(); workerOk = false;
          for (const [id, j] of jobs) if (j.worker === w) { jobs.delete(id); j.fallback(); }
        };
        return w;
      });
    } catch { workerOk = false; workers = null; }
  }

  function runMain(channels, sampleRate, kbps, onProgress) {
    return encode(channels, sampleRate, kbps, onProgress, 4);
  }

  /** 동시 실행 수는 호출하는 쪽(app.js)에서 size 이하로 제한 */
  function encodeAsync(channels, sampleRate, kbps, onProgress) {
    makeWorkers();
    const w = workerOk && workers && workers.find((x) => !x.busy);
    if (!w) return runMain(channels, sampleRate, kbps, onProgress);
    return new Promise((resolve, reject) => {
      const id = ++seq;
      w.busy = true;
      const copy = channels.map((c) => c.slice()); // 원본 유지(재변환 대비)
      jobs.set(id, {
        worker: w, resolve, reject, onProgress,
        fallback: () => { w.busy = false; runMain(channels, sampleRate, kbps, onProgress).then(resolve, reject); },
      });
      w.postMessage({ id, channels: copy, sampleRate, kbps }, copy.map((c) => c.buffer));
    });
  }

  g.MP3 = { encode: encodeAsync, parallel: size };
})(typeof self !== 'undefined' ? self : this);
