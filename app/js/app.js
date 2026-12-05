/* MRPrep — 화면 로직 */
{
  'use strict';
  const { Names, ID3, Tags, Zip, AudioDec, MP3 } = window;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n, w) => String(n).padStart(w, '0');
  const fmtTime = (s) => (s == null ? '' : `${Math.floor(s / 60)}:${pad(Math.round(s % 60) % 60, 2)}`);
  const fmtSize = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB');

  /* ---------- 설정 (이 브라우저에만 기억) ---------- */
  const FIELDS = ['titleSource', 'artist', 'album', 'genre', 'year', 'comment', 'kbps', 'naming', 'mr', 'stripNumber', 'underscore', 'others'];
  const DEFAULTS = { titleSource: 'tag', artist: '', album: '', genre: '', year: '', comment: '', kbps: '320', naming: 'num', mr: 'keep', stripNumber: true, underscore: true, others: true };
  const opt = { ...DEFAULTS };
  try { Object.assign(opt, JSON.parse(localStorage.getItem('mrprep.opt') || '{}')); } catch { /* 저장소 없음 */ }
  function bindSettings() {
    for (const k of FIELDS) {
      const el = document.getElementById('o-' + k);
      if (!el) continue;
      if (el.type === 'checkbox') el.checked = !!opt[k]; else el.value = opt[k];
      el.addEventListener(el.tagName === 'SELECT' || el.type === 'checkbox' ? 'change' : 'input', () => {
        opt[k] = el.type === 'checkbox' ? el.checked : el.value;
        try { localStorage.setItem('mrprep.opt', JSON.stringify(opt)); } catch { /* */ }
        if (['mr', 'stripNumber', 'underscore', 'titleSource'].includes(k)) items.forEach((it) => { if (!it.titleEdited) it.title = autoTitle(it); });
        if (k === 'kbps') items.forEach((it) => { if (it.kind === 'convert' && it.state !== 'error') { it.state = 'wait'; it.frames = null; } });
        render(); if (k === 'kbps') pump();
      });
    }
    $('#sunday').addEventListener('click', () => {
      const d = new Date(); d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
      const el = $('#o-album');
      el.value = `${d.getFullYear()}.${pad(d.getMonth() + 1, 2)}.${pad(d.getDate(), 2)} 주일예배`;
      el.dispatchEvent(new Event('input'));
    });
  }

  /* ---------- 대기열 ---------- */
  /** item: {id, path, src:Blob, kind:'convert'|'retag'|'rename', title, titleEdited, state, progress, frames, info, error} */
  let items = [], nextId = 1, running = 0;
  // 제목: 기존 태그(한글 복원된 것) 우선, 없으면 파일 이름에서
  const autoTitle = (it) => Names.titleFrom(opt.titleSource === 'tag' && it.tags && it.tags.title ? it.tags.title : Names.splitName(it.path).stem, opt);

  async function addEntries(entries) {
    const added = [];
    for (const { path, blob } of entries) {
      if (Names.isJunk(path)) continue;
      const { ext } = Names.splitName(path);
      if (ext === 'zip') {
        try {
          const inner = await Zip.read(await blob.arrayBuffer());
          added.push(...inner.map((f) => ({ path: f.path, blob: new Blob([f.data]), fromZip: Names.nfc(path), fixed: f.fixed })));
        } catch (e) { toast(`${Names.nfc(path)}: ${e.message}`); }
        continue;
      }
      added.push({ path, blob });
    }
    for (const { path, blob, fromZip, fixed } of added) {
      const { ext } = Names.splitName(path);
      const kind = ext === 'mp3' ? 'retag' : Names.isAudio(path) ? 'convert' : 'rename';
      const it = { id: nextId++, path, src: blob, kind, fixed: !!fixed || Names.isDecomposed(path), state: kind === 'convert' ? 'wait' : 'ready', progress: 0, info: '', fromZip };
      if (kind !== 'rename') {
        it.tags = await Tags.readBlob(blob, ext);
        it.tagFixed = it.tags.repaired.length > 0;
        if (kind === 'retag') it.info = `MP3 · ${fmtSize(blob.size)}`;
      }
      it.title = autoTitle(it);
      items.push(it);
    }
    sortAudioFirst();
    render(); pump();
  }

  function sortAudioFirst() {
    const rank = (it) => (it.kind === 'rename' ? 1 : 0);
    items.sort((a, b) => rank(a) - rank(b));
  }

  async function pump() {
    while (running < MP3.parallel) {
      const it = items.find((x) => x.state === 'wait');
      if (!it) break;
      running++;
      it.state = 'work'; it.progress = 0; render();
      convert(it).finally(() => { running--; render(); pump(); });
    }
  }

  async function convert(it) {
    const kbps = Number(opt.kbps);
    try {
      const { ext } = Names.splitName(it.path);
      const a = await AudioDec.decode(await it.src.arrayBuffer(), ext);
      const secs = a.channels[0].length / a.sampleRate;
      it.info = `${ext.toUpperCase()} ${a.sampleRate / 1000}kHz · ${fmtTime(secs)} → MP3 ${kbps}k`;
      it.secs = secs;
      render();
      let last = 0;
      const frames = await MP3.encode(a.channels, a.sampleRate, kbps, (p) => {
        it.progress = p;
        const now = performance.now();
        if (now - last > 120) { last = now; paintProgress(it); }
      });
      if (String(kbps) !== String(opt.kbps)) { it.state = 'wait'; return; } // 도중에 음질을 바꾼 경우
      it.frames = frames; it.state = 'ready';
    } catch (e) {
      it.state = 'error'; it.error = e.message || String(e);
    }
  }

  /* ---------- 결과물 만들기 ---------- */
  function outputs() {
    const audio = items.filter((it) => it.kind !== 'rename');
    const width = Math.max(2, String(audio.length).length);
    const list = [];
    audio.forEach((it, i) => {
      const n = i + 1;
      const title = (it.title || '').trim() || Names.splitName(it.path).stem;
      const stem = opt.naming === 'num' ? `${pad(n, width)}. ${title}` : opt.naming === 'title' ? title : Names.splitName(it.path).stem;
      list.push({ it, name: Names.safeFileName(stem) + '.mp3', track: n, total: audio.length, title });
    });
    if (opt.others) items.filter((it) => it.kind === 'rename').forEach((it) => {
      const { stem, ext } = Names.splitName(it.path);
      list.push({ it, name: Names.safeFileName(stem) + (ext ? '.' + ext : '') });
    });
    const uniq = Names.uniqueNames(list.map((o) => o.name));
    list.forEach((o, i) => (o.name = uniq[i]));
    return list;
  }

  async function bytesFor(o) {
    const it = o.it;
    if (it.kind === 'rename') return new Uint8Array(await it.src.arrayBuffer());
    const frames = it.kind === 'convert' ? it.frames : ID3.strip(new Uint8Array(await it.src.arrayBuffer()));
    // 설정 칸이 비어 있으면 파일에 원래 있던 값(한글 복원된 것)을 그대로 씀
    const t = it.tags || {};
    const pick = (k) => (String(opt[k] || '').trim() || t[k] || '');
    const tag = ID3.build({ title: o.title, artist: pick('artist'), album: pick('album'), track: o.track, total: o.total, year: pick('year'), genre: pick('genre'), comment: pick('comment') });
    return ID3.concat([tag, frames]);
  }

  const readyOutputs = () => outputs().filter((o) => o.it.state === 'ready');

  async function saveZip() {
    const outs = readyOutputs();
    if (!outs.length) return;
    busy(true, 'ZIP 만드는 중…');
    try {
      const files = [];
      for (const o of outs) files.push({ name: o.name, data: await bytesFor(o) });
      const blob = Zip.write(files);
      const base = Names.safeFileName(opt.album || 'MR');
      if (window.mrprep) await window.mrprep.saveFile(`${base}.zip`, new Uint8Array(await blob.arrayBuffer()));
      else downloadBlob(blob, `${base}.zip`);
      toast(`${outs.length}개 파일을 ZIP으로 저장했어요`);
    } catch (e) { toast('저장 실패: ' + e.message); }
    busy(false);
  }

  async function saveFolder() {
    const outs = readyOutputs();
    if (!outs.length) return;
    try {
      if (window.mrprep) {
        const dir = await window.mrprep.pickFolder();
        if (!dir) return;
        busy(true, '폴더에 저장 중…');
        for (const o of outs) await window.mrprep.writeFile(dir, o.name, await bytesFor(o));
        toast(`${outs.length}개 파일을 저장했어요 — ${dir}`);
        window.mrprep.openFolder(dir);
      } else if (window.showDirectoryPicker) {
        const dir = await window.showDirectoryPicker({ mode: 'readwrite', id: 'mrprep-out' });
        busy(true, '폴더에 저장 중…');
        for (const o of outs) {
          const fh = await dir.getFileHandle(o.name, { create: true });
          const w = await fh.createWritable();
          await w.write(await bytesFor(o)); await w.close();
        }
        toast(`${outs.length}개 파일을 "${dir.name}" 폴더에 저장했어요`);
      } else {
        toast('이 브라우저는 폴더 저장을 지원하지 않아 하나씩 내려받아요');
        for (const o of outs) { downloadBlob(new Blob([await bytesFor(o)], { type: 'audio/mpeg' }), o.name); await new Promise((r) => setTimeout(r, 350)); }
      }
    } catch (e) { if (e.name !== 'AbortError') toast('저장 실패: ' + e.message); }
    busy(false);
  }

  async function saveOne(id) {
    const o = outputs().find((x) => x.it.id === id);
    if (!o || o.it.state !== 'ready') return;
    const data = await bytesFor(o);
    if (window.mrprep) await window.mrprep.saveFile(o.name, data);
    else downloadBlob(new Blob([data]), o.name);
  }

  function downloadBlob(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }

  /* ---------- 그리기 ---------- */
  const STATE = { wait: '대기', work: '변환 중', ready: '완료', error: '오류' };
  function render() {
    const outs = outputs();
    const byId = new Map(outs.map((o) => [o.it.id, o]));
    document.body.classList.toggle('has-items', items.length > 0);
    const list = $('#queue');
    // 입력 중인 칸의 포커스를 지키기 위해 행은 재사용
    const keep = new Set();
    items.forEach((it) => {
      keep.add(String(it.id));
      let row = list.querySelector(`[data-id="${it.id}"]`);
      if (!row) {
        row = document.createElement('li');
        row.dataset.id = it.id;
        row.innerHTML = `
          <span class="num"></span>
          <button class="play" type="button" aria-label="미리 듣기"><svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z"/></svg></button>
          <div class="main">
            <input class="title" aria-label="제목" spellcheck="false">
            <div class="meta"><span class="from"></span><span class="badge fix">이름 복원</span><span class="badge tfix">태그 복원</span><span class="info"></span></div>
            <div class="tagnote"></div>
            <div class="out"></div>
          </div>
          <div class="side">
            <span class="state"></span>
            <div class="tools">
              <button type="button" class="up" aria-label="위로">▲</button>
              <button type="button" class="down" aria-label="아래로">▼</button>
              <button type="button" class="dl" aria-label="이 파일만 저장">↓</button>
              <button type="button" class="rm" aria-label="빼기">✕</button>
            </div>
          </div>
          <i class="prog"></i>`;
        list.append(row);
      }
      const o = byId.get(it.id);
      row.className = `row k-${it.kind} s-${it.state}${o ? '' : ' skip'}`;
      row.querySelector('.num').textContent = o && o.track ? pad(o.track, 2) : '·';
      const t = row.querySelector('.title');
      if (document.activeElement !== t) t.value = it.title;
      t.disabled = it.kind === 'rename';
      t.placeholder = it.kind === 'rename' ? '' : '제목';
      row.querySelector('.play').hidden = it.kind === 'rename';
      row.querySelector('.from').textContent = (it.fromZip ? it.fromZip + ' › ' : '') + Names.nfc(it.path);
      row.querySelector('.fix').hidden = !it.fixed;
      row.querySelector('.tfix').hidden = !it.tagFixed;
      row.querySelector('.tagnote').innerHTML = tagNote(it);
      row.querySelector('.info').textContent = it.state === 'error' ? it.error : it.kind === 'rename' ? `기타 파일 · ${fmtSize(it.src.size)} · 이름만 정리` : it.info;
      row.querySelector('.out').innerHTML = o ? `<span>저장 이름</span> ${esc(o.name)}` : '<span>저장 안 함</span>';
      row.querySelector('.state').textContent = it.state === 'work' ? `${Math.round(it.progress * 100)}%` : STATE[it.state];
      row.querySelector('.dl').disabled = it.state !== 'ready' || !o;
      row.style.setProperty('--p', it.state === 'work' ? it.progress : it.state === 'ready' ? 1 : 0);
    });
    [...list.children].forEach((r) => { if (!keep.has(r.dataset.id)) r.remove(); });
    // 순서 맞추기
    items.forEach((it) => list.append(list.querySelector(`[data-id="${it.id}"]`)));

    const audio = items.filter((i) => i.kind !== 'rename');
    const done = outs.filter((o) => o.it.state === 'ready').length;
    const fixed = items.filter((i) => i.fixed).length;
    const tfixed = items.filter((i) => i.tagFixed).length;
    const working = items.some((i) => i.state === 'wait' || i.state === 'work');
    const errs = items.filter((i) => i.state === 'error').length;
    $('#sum').innerHTML = items.length
      ? `<b>${audio.length}곡</b>${items.length > audio.length ? ` · 기타 ${items.length - audio.length}` : ''} · 이름 복원 ${fixed} · 태그 복원 ${tfixed} · 변환 ${items.filter((i) => i.kind === 'convert').length} · 태그만 ${items.filter((i) => i.kind === 'retag').length}${errs ? ` · <em>오류 ${errs}</em>` : ''}`
      : '파일을 넣으면 바로 변환을 시작해요';
    $('#save-folder').disabled = $('#save-zip').disabled = !done;
    $('#status').textContent = working ? `변환 중… ${done}/${outs.length}` : done ? `${done}개 저장 준비 완료` : '';
    $('#clear').hidden = !items.length;
  }

  const LABEL = { title: '제목', artist: '아티스트', album: '앨범', genre: '장르', comment: '메모', year: '연도', track: '번호' };
  const cut = (s, n = 28) => (s.length > n ? s.slice(0, n) + '…' : s);
  function tagNote(it) {
    const t = it.tags;
    if (!t) return '';
    if (t.repaired.length) {
      return t.repaired.map((k) => `<span>${LABEL[k] || k}</span> ${t.before[k].normalize('NFC') === t[k] ? '<s>자모 분리</s>' : `<s>${esc(cut(t.before[k]))}</s>`} →${esc(cut(t[k]))}`).join('<br>');
    }
    const have = ['title', 'artist', 'album'].filter((k) => t[k]).map((k) => `${LABEL[k]} ${esc(cut(t[k], 20))}`);
    return have.length ? `<span>기존 태그</span> ${have.join(' · ')}` : '';
  }

  function paintProgress(it) {
    const row = $(`#queue [data-id="${it.id}"]`);
    if (!row) return;
    row.style.setProperty('--p', it.progress);
    row.querySelector('.state').textContent = `${Math.round(it.progress * 100)}%`;
  }

  /* ---------- 이벤트 ---------- */
  const player = new window.Audio();
  let playing = null;
  $('#queue').addEventListener('input', (e) => {
    if (!e.target.classList.contains('title')) return;
    const it = items.find((x) => x.id === Number(e.target.closest('li').dataset.id));
    it.title = e.target.value; it.titleEdited = true;
    const o = outputs().find((x) => x.it === it);
    e.target.closest('li').querySelector('.out').innerHTML = `<span>저장 이름</span> ${esc(o.name)}`;
  });
  $('#queue').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const li = b.closest('li');
    const i = items.findIndex((x) => x.id === Number(li.dataset.id));
    const it = items[i];
    if (b.classList.contains('rm')) { items.splice(i, 1); if (playing === it) player.pause(); }
    else if (b.classList.contains('up') && i > 0) [items[i - 1], items[i]] = [items[i], items[i - 1]];
    else if (b.classList.contains('down') && i < items.length - 1) [items[i + 1], items[i]] = [items[i], items[i + 1]];
    else if (b.classList.contains('dl')) return saveOne(it.id);
    else if (b.classList.contains('play')) {
      document.querySelectorAll('.play.on').forEach((x) => x.classList.remove('on'));
      if (playing === it && !player.paused) { player.pause(); return; }
      if (player.src) URL.revokeObjectURL(player.src);
      player.src = URL.createObjectURL(it.src); playing = it;
      player.play().then(() => b.classList.add('on')).catch(() => toast('이 형식은 미리 듣기를 지원하지 않아요'));
      return;
    }
    sortAudioFirst(); render();
  });
  player.addEventListener('ended', () => document.querySelectorAll('.play.on').forEach((x) => x.classList.remove('on')));

  $('#clear').addEventListener('click', () => { items = items.filter((i) => i.state === 'work'); player.pause(); render(); });
  $('#save-zip').addEventListener('click', saveZip);
  $('#save-folder').addEventListener('click', saveFolder);
  $('#pick').addEventListener('change', (e) => { fromFileList(e.target.files); e.target.value = ''; });
  $('#pick-dir').addEventListener('change', (e) => { fromFileList(e.target.files); e.target.value = ''; });

  function fromFileList(files) {
    addEntries([...files].map((f) => ({ path: f.webkitRelativePath || f.name, blob: f })));
  }

  async function walk(entry, prefix, out) {
    if (entry.isFile) {
      const f = await new Promise((res, rej) => entry.file(res, rej));
      out.push({ path: prefix + f.name, blob: f });
    } else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch;
      do {
        batch = await new Promise((res, rej) => reader.readEntries(res, rej));
        for (const e of batch) await walk(e, prefix + entry.name + '/', out);
      } while (batch.length);
    }
  }

  let depth = 0;
  addEventListener('dragenter', (e) => { e.preventDefault(); depth++; document.body.classList.add('drag'); });
  addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; document.body.classList.remove('drag'); } });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault(); depth = 0; document.body.classList.remove('drag');
    const dt = e.dataTransfer;
    const ents = [...(dt.items || [])].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    if (ents.length) {
      const out = [];
      for (const en of ents) await walk(en, '', out);
      addEntries(out);
    } else fromFileList(dt.files);
  });

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4200);
  }
  function busy(on, msg) {
    document.body.classList.toggle('busy', on);
    if (on) $('#status').textContent = msg;
    else render();
  }

  if (!window.mrprep && !window.showDirectoryPicker) $('#save-folder').textContent = '하나씩 받기';
  if (window.mrprep) $('.dl-app').hidden = true; // 데스크톱 앱은 이미 설치됨
  bindSettings();
  render();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
