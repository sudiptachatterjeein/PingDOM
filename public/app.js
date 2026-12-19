'use strict';

/* ============================== helpers ============================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const num = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : '–');
const avg = a => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);
const median = a => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const jitterOf = a => (a.length < 2 ? NaN : avg(a.slice(1).map((v, i) => Math.abs(v - a[i]))));
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } }
};
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}
const mbps = (bytes, ms) => (ms > 0 ? (bytes * 8) / (ms / 1000) / 1e6 : 0);

/* ============================== tabs ============================== */
function showTab(name) {
  $$('nav button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
  $$('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + name));
  if (name === 'history') renderHistory();
  if (name === 'monitor') renderMonitor();
  if (name === 'bloat' && lastBloat) drawBloat(lastBloat.points);
  history.replaceState(null, '', '#' + name);
}
$$('nav button').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

/* ============================== charts ============================== */
function drawChart(cv, o) {
  const dpr = window.devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const axis = o.axis !== false;
  const padL = axis ? 40 : 2, padB = axis ? 20 : 2, padT = 6, padR = 6;
  const pw = w - padL - padR, ph = h - padT - padB;
  const ys = o.series.flatMap(s => s.pts.map(p => p[1]).filter(Number.isFinite));
  const xs = o.series.flatMap(s => s.pts.map(p => p[0]));
  const xMin = o.xMin ?? 0, xMax = o.xMax ?? Math.max(1, ...xs);
  const yMin = o.yMin ?? 0;
  let yMax = o.yMax ?? Math.max(1, ...ys) * 1.15;
  if (!(yMax > yMin)) yMax = yMin + 1;
  const X = x => padL + ((x - xMin) / (xMax - xMin || 1)) * pw;
  const Y = y => padT + ph - ((y - yMin) / (yMax - yMin || 1)) * ph;
  const font = '11px ' + css('--font').split(',')[0].replace(/"/g, '') + ', sans-serif';

  (o.bands || []).forEach(b => {
    g.fillStyle = b.color;
    g.fillRect(X(b.from), padT, X(b.to) - X(b.from), ph);
    if (b.label) { g.fillStyle = css('--muted'); g.font = font; g.fillText(b.label, X(b.from) + 6, padT + 13); }
  });
  if (axis) {
    g.strokeStyle = css('--rule'); g.fillStyle = css('--muted'); g.font = font; g.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const v = yMin + ((yMax - yMin) * i) / 4, y = Math.round(Y(v)) + 0.5;
      g.beginPath(); g.moveTo(padL, y); g.lineTo(w - padR, y); g.stroke();
      g.textAlign = 'right'; g.fillText(v >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''), padL - 6, y + 4);
    }
    g.textAlign = 'left';
    const fx = o.xFmt || (v => v.toFixed(0) + 's');
    g.fillText(fx(xMin), padL, h - 5);
    g.textAlign = 'right'; g.fillText(fx(xMax), w - padR, h - 5); g.textAlign = 'left';
  }
  o.series.forEach(s => {
    g.strokeStyle = s.color; g.lineWidth = s.width || 2; g.lineJoin = 'round';
    g.beginPath();
    let pen = false, lastX = 0, firstX = 0;
    s.pts.forEach(([x, y]) => {
      if (!Number.isFinite(y)) { pen = false; return; }
      if (!pen) { g.moveTo(X(x), Y(y)); pen = true; firstX = X(x); } else g.lineTo(X(x), Y(y));
      lastX = X(x);
    });
    g.stroke();
    if (s.fill && s.pts.length > 1) {
      g.lineTo(lastX, Y(yMin)); g.lineTo(firstX, Y(yMin)); g.closePath();
      g.globalAlpha = 0.12; g.fillStyle = s.color; g.fill(); g.globalAlpha = 1;
    }
  });
}
window.addEventListener('resize', () => {
  if (traceState) drawTrace();
  if (lastBloat) drawBloat(lastBloat.points);
  if ($('#tab-history').classList.contains('active')) renderHistory();
  if ($('#tab-monitor').classList.contains('active')) renderMonitor();
});

/* ============================== network primitives ============================== */
async function ping(signal, timeout = 4000) {
  const c = new AbortController();
  const stop = () => c.abort();
  signal?.addEventListener('abort', stop);
  const to = setTimeout(stop, timeout);
  const t = performance.now();
  try {
    const r = await fetch('/api/ping?r=' + Math.random().toString(36).slice(2), { cache: 'no-store', signal: c.signal });
    await r.arrayBuffer();
    return performance.now() - t;
  } catch { return null; } finally { clearTimeout(to); signal?.removeEventListener('abort', stop); }
}

async function latencyTest(signal, count = 24, onSample) {
  const ok = [], all = [];
  for (let i = 0; i < count; i++) {
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
    const ms = await ping(signal, 2500);
    all.push(ms);
    if (ms != null) { ok.push(ms); if (i >= 2) onSample?.(ms); }
    await sleep(80);
  }
  const usable = ok.slice(2); // first requests include DNS, TLS and connection setup
  const loss = (all.filter(v => v == null).length / all.length) * 100;
  return {
    min: usable.length ? Math.min(...usable) : NaN,
    median: median(usable), jitter: jitterOf(usable), loss, samples: usable
  };
}

/* Load generators run N parallel streams until stop() is called. */
function downloadLoad(streams = 6) {
  const ctrl = new AbortController();
  let bytes = 0;
  const loop = async () => {
    while (!ctrl.signal.aborted) {
      try {
        const r = await fetch('/api/download?bytes=25000000&r=' + Math.random(), { cache: 'no-store', signal: ctrl.signal });
        const rd = r.body.getReader();
        for (;;) { const { done, value } = await rd.read(); if (done) break; bytes += value.byteLength; }
      } catch { if (ctrl.signal.aborted) return; await sleep(250); }
    }
  };
  const jobs = Array.from({ length: streams }, loop);
  return { bytes: () => bytes, stop: async () => { ctrl.abort(); await Promise.allSettled(jobs); } };
}

let uploadPayload;
function getPayload() {
  if (!uploadPayload) {
    const buf = new Uint8Array(2 * 1024 * 1024);
    for (let i = 0; i < buf.length; i += 65536) crypto.getRandomValues(buf.subarray(i, i + 65536));
    uploadPayload = new Blob([buf]);
  }
  return uploadPayload;
}
function uploadLoad(streams = 4) {
  let stopped = false, bytes = 0;
  const open = new Set();
  const loop = async () => {
    while (!stopped) {
      await new Promise(res => {
        const x = new XMLHttpRequest(); let last = 0;
        open.add(x);
        x.open('POST', '/api/upload?r=' + Math.random());
        x.upload.onprogress = e => { bytes += e.loaded - last; last = e.loaded; };
        x.onloadend = () => { open.delete(x); res(); };
        x.send(getPayload());
      });
    }
  };
  const jobs = Array.from({ length: streams }, loop);
  return {
    bytes: () => bytes,
    stop: async () => { stopped = true; open.forEach(x => x.abort()); await Promise.allSettled(jobs); }
  };
}

/* Run a throughput phase: warm-up is ignored, the rest is averaged. */
async function throughputTest(kind, ms, signal, onTick) {
  const load = kind === 'down' ? downloadLoad(6) : uploadLoad(4);
  const t0 = performance.now();
  const warm = Math.min(2000, ms * 0.25);
  let warmBytes = null, warmAt = 0, prev = { t: t0, b: 0 };
  const series = [];
  try {
    while (performance.now() - t0 < ms) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      await sleep(200);
      const now = performance.now(), b = load.bytes(), t = now - t0;
      const inst = mbps(b - prev.b, now - prev.t);
      prev = { t: now, b };
      series.push([t / 1000, inst]);
      if (warmBytes === null && t >= warm) { warmBytes = b; warmAt = now; }
      onTick?.(t / 1000, inst, series);
    }
  } finally { await load.stop(); }
  const end = performance.now();
  const final = warmBytes === null ? mbps(load.bytes(), end - t0) : mbps(load.bytes() - warmBytes, end - warmAt);
  const peak = Math.max(0, ...series.map(s => s[1]));
  return { mbps: final, peak, series };
}

/* ============================== bufferbloat ============================== */
function gradeFor(ms) {
  if (ms < 5) return 'A+';
  if (ms < 30) return 'A';
  if (ms < 60) return 'B';
  if (ms < 200) return 'C';
  if (ms < 400) return 'D';
  return 'F';
}
const GRADE_ORDER = ['A+', 'A', 'B', 'C', 'D', 'F'];
const worseGrade = (a, b) => (GRADE_ORDER.indexOf(a) > GRADE_ORDER.indexOf(b) ? a : b);

async function bufferbloatTest(signal, onPoint, onPhase) {
  const phases = [
    { id: 'idle', label: 'Measuring idle latency', ms: 5000 },
    { id: 'down', label: 'Latency while downloading', ms: 9000 },
    { id: 'up', label: 'Latency while uploading', ms: 9000 }
  ];
  const points = [], bands = [];
  let phase = 'settle', running = true, t0 = performance.now(), lost = 0;

  const pinger = (async () => {
    while (running) {
      const t = (performance.now() - t0) / 1000, p = phase;
      const ms = await ping(signal, 3000);
      if (ms == null) { lost++; } else if (p !== 'settle') {
        const pt = { t, ms, phase: p }; points.push(pt); onPoint?.(pt, points, bands);
      }
      await sleep(100);
    }
  })();

  try {
    for (const ph of phases) {
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      onPhase?.(ph.label);
      const load = ph.id === 'down' ? downloadLoad(8) : ph.id === 'up' ? uploadLoad(6) : null;
      const from = (performance.now() - t0) / 1000;
      phase = ph.id;
      const end = performance.now() + ph.ms;
      while (performance.now() < end) {
        if (signal.aborted) { await load?.stop(); throw new DOMException('aborted', 'AbortError'); }
        await sleep(100);
      }
      phase = 'settle';
      await load?.stop();
      bands.push({ id: ph.id, from, to: (performance.now() - t0) / 1000 });
      onPoint?.(null, points, bands);
      await sleep(1200); // let queues drain between phases
    }
  } finally { running = false; await pinger.catch(() => {}); }

  const pick = id => points.filter(p => p.phase === id).map(p => p.ms);
  const idle = pick('idle').slice(3), down = pick('down'), up = pick('up');
  const idleMs = median(idle);
  const downMs = avg(down), upMs = avg(up);
  const dInc = Math.max(0, downMs - idleMs), uInc = Math.max(0, upMs - idleMs);
  const grade = worseGrade(gradeFor(dInc), gradeFor(uInc));
  return { points, bands, idle: idleMs, down: downMs, up: upMs, downInc: dInc, upInc: uInc, grade, lost };
}

const BLOAT_TEXT = {
  'A+': ['Excellent. Your latency barely moves under load.', 'Busy uploads and downloads will not disturb calls, games or video chats.'],
  A: ['Very good. Latency rises only slightly under load.', 'Real-time apps should stay smooth even while the connection is busy.'],
  B: ['Good, with a small penalty under load.', 'You may notice a brief hiccup in games or calls when someone uploads or downloads heavily.'],
  C: ['Noticeable bufferbloat.', 'Calls and online games will stutter while the connection is saturated. Enabling SQM on your router should help.'],
  D: ['Heavy bufferbloat.', 'Latency climbs by hundreds of milliseconds under load, so real-time apps will struggle whenever anything else is transferring.'],
  F: ['Severe bufferbloat.', 'Your connection becomes close to unusable for real-time traffic when it is busy. This is worth fixing at the router.']
};

let lastBloat = null;
function drawBloat(points) {
  const col = { down: 'var(--bandA)', up: 'var(--bandB)' };
  const bands = [];
  if (lastBloat) lastBloat.bands.forEach(b => b.id !== 'idle' && bands.push({
    from: b.from, to: b.to, color: b.id === 'down' ? css('--bandA') : css('--bandB'),
    label: b.id === 'down' ? 'Downloading' : 'Uploading'
  }));
  const idle = lastBloat?.bands.find(b => b.id === 'idle');
  if (idle) bands.unshift({ from: idle.from, to: idle.to, color: 'transparent', label: 'Idle' });
  void col;
  const xMax = Math.max(10, ...points.map(p => p.t), ...(lastBloat?.bands.map(b => b.to) || [0]));
  drawChart($('#bloatChart'), {
    xMax, yMin: 0, bands,
    series: [{ pts: points.map(p => [p.t, p.ms]), color: css('--lat'), width: 1.8, fill: true }]
  });
}

/* ============================== speed test UI ============================== */
let busy = false, abortCtl = null, traceState = null;

function setBig(v, unit, label) {
  if (v != null) $('#big').textContent = v;
  if (unit) $('#bigUnit').textContent = unit;
  if (label) $('#phaseLabel').textContent = label;
}
function drawTrace() {
  if (!traceState) return;
  const { series, color, unit } = traceState;
  $('#traceTitle').textContent = traceState.title;
  drawChart($('#trace'), {
    series: [{ pts: series, color, fill: true }], xMin: 0,
    xMax: Math.max(traceState.span, ...series.map(p => p[0])), yMin: 0,
    yMax: Math.max(traceState.floor, ...series.map(p => p[1])) * 1.15, xFmt: v => v.toFixed(0) + 's', unit
  });
}
function startTrace(title, color, unit, span, floor) { traceState = { title, series: [], color, unit, span, floor }; drawTrace(); }

function usageVerdicts(r) {
  const bl = r.bloat ? GRADE_ORDER.indexOf(r.bloat) : 2;
  const items = [
    {
      name: 'Browsing and email', need: 'Needs about 3 Mbps down',
      v: r.down >= 3 ? 'good' : r.down >= 1 ? 'warn' : 'bad'
    },
    {
      name: 'HD video streaming', need: 'Needs about 8 Mbps down',
      v: r.down >= 8 ? 'good' : r.down >= 4 ? 'warn' : 'bad'
    },
    {
      name: '4K video streaming', need: 'Needs about 25 Mbps down',
      v: r.down >= 25 ? 'good' : r.down >= 15 ? 'warn' : 'bad'
    },
    {
      name: 'Video calls', need: 'Needs 3 Mbps up, latency under 100 ms, steady jitter',
      v: r.up >= 3 && r.ping < 100 && r.jitter < 30 && r.loss < 2 && bl <= 2 ? 'good'
        : r.up >= 1.5 && r.ping < 200 && r.loss < 5 ? 'warn' : 'bad'
    },
    {
      name: 'Online gaming', need: 'Needs latency under 50 ms, jitter under 15 ms, almost no loss',
      v: r.ping < 50 && r.jitter < 15 && r.loss < 1 && bl <= 2 ? 'good'
        : r.ping < 100 && r.jitter < 30 && r.loss < 3 ? 'warn' : 'bad'
    },
    {
      name: 'Cloud backups and large uploads', need: 'Needs about 10 Mbps up',
      v: r.up >= 10 ? 'good' : r.up >= 3 ? 'warn' : 'bad'
    }
  ];
  const label = { good: 'Good', warn: 'Borderline', bad: 'Poor' };
  $('#usage').innerHTML = items.map(i =>
    `<li><span class="dot ${i.v === 'good' ? 'ok' : i.v}"></span><div>${i.name}<small>${i.need}</small></div><span class="verdict">${label[i.v]}</span></li>`
  ).join('');
}

async function runFullTest() {
  if (busy) { abortCtl?.abort(); return; }
  busy = true; abortCtl = new AbortController();
  const sig = abortCtl.signal, dur = +$('#dur').value, withBloat = $('#withBloat').checked;
  const btn = $('#startBtn'); btn.textContent = 'Stop'; btn.classList.add('stop');
  ['mPing', 'mJitter', 'mDown', 'mUp', 'mLoss', 'mBloat'].forEach(id => ($('#' + id).textContent = '–'));
  const res = {};
  try {
    // 1. latency
    setBig('0', 'ms', 'Measuring latency'); startTrace('Round-trip time', css('--lat'), 'ms', 6, 20);
    const lat = await latencyTest(sig, 24, ms => {
      traceState.series.push([traceState.series.length * 0.2, ms]); drawTrace(); setBig(num(ms, 0));
    });
    Object.assign(res, { ping: lat.median, jitter: lat.jitter, loss: lat.loss, minPing: lat.min });
    $('#mPing').textContent = num(lat.median, 0); $('#mJitter').textContent = num(lat.jitter, 1);
    $('#mLoss').textContent = num(lat.loss, 1);
    setBig(num(lat.median, 0), 'ms', 'Latency');

    // 2. download
    setBig('0.0', 'Mbps', 'Testing download'); startTrace('Download speed', css('--down'), 'Mbps', dur / 1000, 10);
    const d = await throughputTest('down', dur, sig, (t, v, s) => {
      traceState.series = s.slice(); drawTrace(); setBig(num(v, v >= 100 ? 0 : 1));
    });
    res.down = d.mbps; $('#mDown').textContent = num(d.mbps, d.mbps >= 100 ? 0 : 1);
    setBig(num(d.mbps, d.mbps >= 100 ? 0 : 1), 'Mbps', 'Download complete');
    await sleep(500);

    // 3. upload
    setBig('0.0', 'Mbps', 'Testing upload'); startTrace('Upload speed', css('--up'), 'Mbps', dur / 1000, 5);
    const u = await throughputTest('up', dur, sig, (t, v, s) => {
      traceState.series = s.slice(); drawTrace(); setBig(num(v, v >= 100 ? 0 : 1));
    });
    res.up = u.mbps; $('#mUp').textContent = num(u.mbps, u.mbps >= 100 ? 0 : 1);
    setBig(num(u.mbps, u.mbps >= 100 ? 0 : 1), 'Mbps', 'Upload complete');

    // 4. bufferbloat
    if (withBloat) {
      await sleep(600);
      startTrace('Latency under load', css('--lat'), 'ms', 25, 50);
      lastBloat = null;
      const b = await bufferbloatTest(sig, pt => {
        if (pt) { traceState.series.push([pt.t, pt.ms]); drawTrace(); setBig(num(pt.ms, 0), 'ms'); }
      }, label => setBig(null, 'ms', label));
      lastBloat = b; res.bloat = b.grade; res.bloatDown = b.downInc; res.bloatUp = b.upInc;
      $('#mBloat').textContent = b.grade; fillBloat(b);
    }
    setBig(null, null, 'Done');
    usageVerdicts(res); saveResult(res); toast('Test complete');
  } catch (e) {
    if (e.name === 'AbortError') setBig(null, null, 'Stopped');
    else { console.error(e); setBig(null, null, 'Something went wrong. Check your connection and try again.'); }
  } finally {
    busy = false; btn.textContent = 'Start test'; btn.classList.remove('stop'); $('#bloatBtn').disabled = false;
  }
}
$('#startBtn').addEventListener('click', runFullTest);

/* standalone bufferbloat run */
function fillBloat(b) {
  const g = $('#bGrade'); g.textContent = b.grade; g.className = 'grade ' + b.grade.replace('+', 'p');
  $('#bTitle').textContent = BLOAT_TEXT[b.grade][0]; $('#bText').textContent = BLOAT_TEXT[b.grade][1];
  $('#bIdle').textContent = num(b.idle, 0);
  $('#bDown').textContent = num(b.down, 0); $('#bDownD').textContent = `ms (+${num(b.downInc, 0)})`;
  $('#bUp').textContent = num(b.up, 0); $('#bUpD').textContent = `ms (+${num(b.upInc, 0)})`;
  drawBloat(b.points);
}
$('#bloatBtn').addEventListener('click', async () => {
  if (busy) { abortCtl?.abort(); return; }
  busy = true; abortCtl = new AbortController();
  const btn = $('#bloatBtn'); btn.textContent = 'Stop'; btn.classList.add('stop');
  $('#bGrade').textContent = '…'; $('#bGrade').className = 'grade';
  ['bIdle', 'bDown', 'bUp'].forEach(id => ($('#' + id).textContent = '–'));
  $('#bDownD').textContent = $('#bUpD').textContent = '';
  lastBloat = { points: [], bands: [] };
  try {
    const b = await bufferbloatTest(abortCtl.signal, (pt, pts, bands) => {
      lastBloat = { points: pts, bands }; drawBloat(pts);
    }, label => { $('#bTitle').textContent = label; $('#bText').textContent = 'Keep this tab open and avoid other network use for about 30 seconds.'; });
    lastBloat = b; fillBloat(b);
    const hist = store.get('np.history', []);
    hist.unshift({ ts: Date.now(), bloat: b.grade, bloatDown: b.downInc, bloatUp: b.upInc, ping: b.idle, edge: edgeId });
    store.set('np.history', hist.slice(0, 100));
  } catch (e) {
    $('#bGrade').textContent = '–';
    $('#bTitle').textContent = e.name === 'AbortError' ? 'Test stopped' : 'The test could not finish';
    $('#bText').textContent = 'Run it again when you are ready.';
  } finally { busy = false; btn.textContent = 'Run bufferbloat test'; btn.classList.remove('stop'); }
});

/* ============================== connection info ============================== */
let edgeId = null;
async function loadInfo() {
  const rows = [];
  try {
    const t = performance.now();
    const r = await fetch('/api/info', { cache: 'no-store' });
    const i = await r.json();
    edgeId = i.edge;
    const where = [i.city, i.region, i.country].filter(Boolean).join(', ');
    rows.push(['IP address', i.ip || 'Unknown']);
    if (where) rows.push(['Location (approximate)', where]);
    if (i.edge) rows.push(['Test server', 'Vercel edge ' + i.edge]);
    void t;
  } catch { rows.push(['Test server', 'Unreachable']); }
  try {
    const e = performance.getEntriesByType('resource').filter(x => x.name.includes('/api/')).pop();
    if (e?.nextHopProtocol) rows.push(['Protocol', { h2: 'HTTP/2', h3: 'HTTP/3', 'http/1.1': 'HTTP/1.1' }[e.nextHopProtocol] || e.nextHopProtocol]);
  } catch { /* not supported */ }
  const c = navigator.connection;
  if (c) {
    if (c.type) rows.push(['Link type', c.type]);
    if (c.effectiveType) rows.push(['Browser estimate', c.effectiveType.toUpperCase() + (c.downlink ? `, ${c.downlink} Mbps` : '') + (c.rtt ? `, ${c.rtt} ms` : '')]);
    if (c.saveData) rows.push(['Data saver', 'On']);
  }
  rows.push(['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone]);
  $('#conn').innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(String(v))}</dd></div>`).join('');
}
const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function syncOnline() {
  const on = navigator.onLine;
  $('#onlineDot').className = 'dot ' + (on ? 'ok' : 'bad');
  $('#onlineState').textContent = on ? 'Online' : 'Offline';
}
window.addEventListener('online', () => { syncOnline(); monLogEvent('ok', 'Browser reports the network is back'); });
window.addEventListener('offline', () => { syncOnline(); monLogEvent('bad', 'Browser reports the network is offline'); });

/* ============================== history ============================== */
function saveResult(r) {
  const h = store.get('np.history', []);
  h.unshift({ ts: Date.now(), down: r.down, up: r.up, ping: r.ping, jitter: r.jitter, loss: r.loss, bloat: r.bloat, bloatDown: r.bloatDown, bloatUp: r.bloatUp, edge: edgeId });
  store.set('np.history', h.slice(0, 100));
}
function renderHistory() {
  const h = store.get('np.history', []);
  $('#histRows').innerHTML = h.length ? h.map(r => `<tr>
    <td>${new Date(r.ts).toLocaleString()}</td>
    <td>${r.down != null ? num(r.down) + ' Mbps' : '–'}</td><td>${r.up != null ? num(r.up) + ' Mbps' : '–'}</td>
    <td>${num(r.ping, 0)} ms</td><td>${r.jitter != null ? num(r.jitter) + ' ms' : '–'}</td>
    <td>${r.loss != null ? num(r.loss) + '%' : '–'}</td><td>${r.bloat || '–'}</td><td>${r.edge || '–'}</td></tr>`).join('')
    : '<tr><td colspan="8" class="empty">No results yet. Run a speed test and it will appear here.</td></tr>';
  const pts = h.filter(r => r.down != null).reverse();
  drawChart($('#histChart'), {
    xMin: 0, xMax: Math.max(1, pts.length - 1), xFmt: v => '#' + (v + 1),
    series: [
      { pts: pts.map((r, i) => [i, r.down]), color: css('--down') },
      { pts: pts.map((r, i) => [i, r.up]), color: css('--up') }
    ]
  });
}
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#expJson').addEventListener('click', () => download('netpulse-history.json', JSON.stringify(store.get('np.history', []), null, 2), 'application/json'));
$('#expCsv').addEventListener('click', () => {
  const h = store.get('np.history', []);
  const cols = ['ts', 'down', 'up', 'ping', 'jitter', 'loss', 'bloat', 'bloatDown', 'bloatUp', 'edge'];
  const csv = [cols.join(','), ...h.map(r => cols.map(c => c === 'ts' ? new Date(r.ts).toISOString() : (r[c] ?? '')).join(','))].join('\n');
  download('netpulse-history.csv', csv, 'text/csv');
});
$('#histClear').addEventListener('click', () => {
  if (!store.get('np.history', []).length) return;
  if (confirm('Delete all saved results from this browser?')) { store.set('np.history', []); renderHistory(); }
});

/* ============================== live monitor ============================== */
const DEFAULT_TARGETS = [
  { id: 'self', name: 'This site (Vercel edge)', url: '/api/ping', own: true },
  { id: 'cf', name: 'Cloudflare', url: 'https://1.1.1.1/cdn-cgi/trace' },
  { id: 'google', name: 'Google', url: 'https://www.google.com/generate_204' },
  { id: 'ms', name: 'Microsoft', url: 'https://www.msftconnecttest.com/connecttest.txt' },
  { id: 'apple', name: 'Apple', url: 'https://captive.apple.com/' },
  { id: 'github', name: 'GitHub', url: 'https://github.com/robots.txt' }
];
let targets = store.get('np.targets', DEFAULT_TARGETS);
const mon = { running: false, timer: null, data: {}, fails: {}, started: 0, log: store.get('np.log', []) };
const MAX_SAMPLES = 120;

async function probe(t, timeout = 3000) {
  const c = new AbortController(), to = setTimeout(() => c.abort(), timeout), s = performance.now();
  try {
    const url = t.url + (t.url.includes('?') ? '&' : '?') + '_=' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    const r = await fetch(url, { mode: t.own ? 'same-origin' : 'no-cors', cache: 'no-store', signal: c.signal, referrerPolicy: 'no-referrer' });
    if (t.own) await r.arrayBuffer();
    return performance.now() - s;
  } catch { return null; } finally { clearTimeout(to); }
}
function stats(t) {
  const d = mon.data[t.id] || [];
  const ok = d.filter(v => v != null);
  return {
    last: d.length ? d[d.length - 1] : undefined, avg: avg(ok), min: ok.length ? Math.min(...ok) : NaN,
    max: ok.length ? Math.max(...ok) : NaN, jitter: jitterOf(ok),
    loss: d.length ? (d.length - ok.length) / d.length * 100 : NaN, n: d.length
  };
}
function monLogEvent(kind, text) {
  mon.log.unshift({ ts: Date.now(), kind, text }); mon.log = mon.log.slice(0, 200);
  store.set('np.log', mon.log); renderLog();
}
function renderLog() {
  $('#monLog').innerHTML = mon.log.length
    ? mon.log.map(e => `<li><time>${new Date(e.ts).toLocaleTimeString()}</time><span class="dot ${e.kind}"></span><span>${escapeHtml(e.text)}</span></li>`).join('')
    : '<li><time></time><span></span><span class="empty">Nothing yet. Outages and recoveries will be listed here.</span></li>';
}
function renderMonitor() {
  const rows = $('#monRows');
  if (rows.children.length !== targets.length || rows.dataset.sig !== targets.map(t => t.id).join()) {
    rows.dataset.sig = targets.map(t => t.id).join();
    rows.innerHTML = targets.map(t => `<tr data-id="${t.id}">
      <td class="name">${escapeHtml(t.name)}<small>${t.own ? 'Same origin' : escapeHtml(t.url)}</small></td>
      <td data-k="last"></td><td data-k="avg"></td><td data-k="min"></td><td data-k="max"></td><td data-k="jitter"></td><td data-k="loss"></td>
      <td><canvas></canvas></td><td>${targets.length > 1 && !t.fixed ? `<button class="rm" title="Remove ${escapeHtml(t.name)}" aria-label="Remove ${escapeHtml(t.name)}">×</button>` : ''}</td></tr>`).join('');
  }
  let down = 0, up = 0;
  targets.forEach(t => {
    const tr = rows.querySelector(`tr[data-id="${t.id}"]`); if (!tr) return;
    const s = stats(t), set = (k, v) => (tr.querySelector(`[data-k=${k}]`).textContent = v);
    set('last', s.last === undefined ? '–' : s.last === null ? 'Lost' : num(s.last, 0) + ' ms');
    set('avg', Number.isFinite(s.avg) ? num(s.avg, 0) + ' ms' : '–');
    set('min', Number.isFinite(s.min) ? num(s.min, 0) + ' ms' : '–');
    set('max', Number.isFinite(s.max) ? num(s.max, 0) + ' ms' : '–');
    set('jitter', Number.isFinite(s.jitter) ? num(s.jitter, 1) + ' ms' : '–');
    set('loss', Number.isFinite(s.loss) ? num(s.loss, 1) + '%' : '–');
    const d = mon.data[t.id] || [], cap = 120;
    const maxV = Math.max(50, ...d.filter(v => v != null));
    drawChart(tr.querySelector('canvas'), {
      axis: false, xMin: 0, xMax: cap, yMin: 0, yMax: maxV * 1.1,
      series: [{ pts: d.map((v, i) => [cap - d.length + i, v]), color: css('--lat'), width: 1.5 }]
    });
    if (mon.running && (mon.fails[t.id] || 0) >= 3) down++; else if (s.last != null) up++;
  });
  if (!mon.running) { $('#monDot').className = 'dot'; $('#monStatus').textContent = 'Not running'; }
  else if (down === 0) { $('#monDot').className = 'dot ok'; $('#monStatus').textContent = 'All targets reachable'; }
  else if (up === 0 && down === targets.length) { $('#monDot').className = 'dot bad'; $('#monStatus').textContent = 'Everything is unreachable, so your connection looks down'; }
  else { $('#monDot').className = 'dot warn'; $('#monStatus').textContent = `${down} of ${targets.length} unreachable, so the problem is likely upstream`; }
  renderLog();
}
async function monTick() {
  if (!mon.running) return;
  const batch = [...targets];
  await Promise.all(batch.map(async t => {
    const ms = await probe(t);
    const d = (mon.data[t.id] ||= []); d.push(ms); if (d.length > MAX_SAMPLES) d.shift();
    const prev = mon.fails[t.id] || 0;
    mon.fails[t.id] = ms == null ? prev + 1 : 0;
    if (ms == null && prev + 1 === 3) monLogEvent('bad', `${t.name} stopped responding`);
    if (ms != null && prev >= 3) monLogEvent('ok', `${t.name} is reachable again`);
  }));
  if ($('#tab-monitor').classList.contains('active')) renderMonitor();
  if (mon.running) mon.timer = setTimeout(monTick, +$('#monInt').value);
}
$('#monBtn').addEventListener('click', () => {
  mon.running = !mon.running;
  $('#monBtn').textContent = mon.running ? 'Stop monitoring' : 'Start monitoring';
  $('#monBtn').classList.toggle('stop', mon.running);
  clearTimeout(mon.timer);
  if (mon.running) { monLogEvent('ok', 'Monitoring started'); monTick(); } else { monLogEvent('warn', 'Monitoring stopped'); renderMonitor(); }
});
$('#monReset').addEventListener('click', () => { mon.data = {}; mon.fails = {}; mon.log = []; store.set('np.log', []); renderMonitor(); });
$('#monRows').addEventListener('click', e => {
  const b = e.target.closest('.rm'); if (!b) return;
  const id = b.closest('tr').dataset.id;
  targets = targets.filter(t => t.id !== id); store.set('np.targets', targets); renderMonitor();
});
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  let url = $('#addUrl').value.trim();
  try { url = new URL(url).href; } catch { toast('Enter a full URL starting with https://'); return; }
  const name = $('#addName').value.trim() || new URL(url).hostname;
  targets.push({ id: 't' + Date.now().toString(36), name, url });
  store.set('np.targets', targets); e.target.reset(); renderMonitor(); toast('Target added');
});

/* ============================== boot ============================== */
syncOnline(); loadInfo(); renderLog();
const initial = location.hash.slice(1);
if (['test', 'bloat', 'monitor', 'history'].includes(initial)) showTab(initial);
document.fonts?.ready.then(() => { if (traceState) drawTrace(); });
