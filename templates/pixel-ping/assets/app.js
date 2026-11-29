(function () {
'use strict';

var PING_URL = '/assets/ping.txt';
var DL_URL = '/assets/payload.bin';
var UP_URL = '/upload';

var PING_ROUNDS = 8;
var DL_STREAMS = 3;
var DL_MS = 3500;
var DL_MAX_BYTES = 128 * 1048576;
var UP_WORKERS = 4;
var UP_CHUNK = 900 * 1024;
var UP_MS = 3000;
var UP_MAX_BYTES = 24 * 1048576;
var HISTORY_KEY = 'pixelping.history';
var HISTORY_MAX = 8;

var $ = function (s, r) { return (r || document).querySelector(s); };
var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

var GLYPH = {
  '0': '01110 10001 10001 10001 10001 10001 01110',
  '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111',
  '3': '11111 00010 00100 00010 00001 10001 01110',
  '4': '00010 00110 01010 10010 11111 00010 00010',
  '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110',
  '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110',
  '9': '01110 10001 10001 01111 00001 00010 01100',
  '.': '00000 00000 00000 00000 00000 00100 00100',
  ',': '00000 00000 00000 00000 00100 00100 01000',
  '-': '00000 00000 00000 11111 00000 00000 00000',
  ' ': '00000 00000 00000 00000 00000 00000 00000'
};

function drawGlyphs(g, text, x, y, color, scale) {
  g.fillStyle = color;
  var cx = x;
  for (var i = 0; i < text.length; i++) {
    var rows = (GLYPH[text[i]] || GLYPH[' ']).split(' ');
    for (var r = 0; r < 7; r++) {
      for (var c = 0; c < 5; c++) {
        if (rows[r][c] === '1') g.fillRect(cx + c * scale, y + r * scale, scale, scale);
      }
    }
    cx += 6 * scale;
  }
  return cx - x - scale;
}

var Big = {
  cv: null,
  g: null,
  value: '0.0',

  init: function () {
    this.cv = $('#big');
    if (!this.cv) return;
    this.g = this.cv.getContext('2d');
    this.resize();
    var self = this;
    window.addEventListener('resize', function () { self.resize(); self.paint(); });
  },

  resize: function () {
    if (!this.cv) return;
    var w = Math.max(240, Math.round(this.cv.clientWidth || 640));
    var h = Math.round(w * 0.235);
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w;
      this.cv.height = h;
    }
  },

  set: function (text) {
    this.value = String(text);
    this.paint();
  },

  paint: function () {
    if (!this.g) return;
    var w = this.cv.width, h = this.cv.height;
    this.g.clearRect(0, 0, w, h);

    var text = this.value;
    var scale = Math.floor(Math.min((h - 12) / 7, (w - 16) / (text.length * 6)));
    scale = Math.max(2, scale);
    var tw = text.length * 6 * scale;
    var x = Math.round((w - tw) / 2);
    var y = Math.round((h - 7 * scale) / 2);

    drawGlyphs(this.g, text, x + Math.max(2, Math.round(scale / 4)), y + Math.max(2, Math.round(scale / 4)), 'rgba(0,0,0,.55)', scale);
    drawGlyphs(this.g, text, x, y, '#3dff9a', scale);
  }
};

var Chart = {
  cv: null,
  g: null,
  data: [],
  accent: '#3dff9a',

  init: function () {
    this.cv = $('#chart');
    if (!this.cv) return;
    this.g = this.cv.getContext('2d');
    this.resize();
    var self = this;
    window.addEventListener('resize', function () { self.resize(); self.paint(); });
  },

  resize: function () {
    if (!this.cv) return;
    var w = Math.max(240, Math.round(this.cv.clientWidth || 640));
    var h = Math.round(clamp(w * 0.17, 70, 130));
    if (this.cv.width !== w || this.cv.height !== h) {
      this.cv.width = w;
      this.cv.height = h;
    }
  },

  reset: function (accent) {
    this.data = [];
    this.accent = accent || '#3dff9a';
    this.paint();
  },

  load: function (arr, accent) {
    this.data = (arr || []).slice(-90);
    this.accent = accent || '#3dff9a';
    this.paint();
  },

  push: function (v) {
    this.data.push(v);
    if (this.data.length > 90) this.data.shift();
    this.paint();
  },

  paint: function () {
    var g = this.g;
    if (!g) return;
    var w = this.cv.width, h = this.cv.height;
    g.fillStyle = '#060f0a';
    g.fillRect(0, 0, w, h);

    g.fillStyle = 'rgba(30,58,46,.55)';
    for (var gy = 1; gy < 4; gy++) {
      var yy = Math.floor(h * gy / 4);
      for (var gx = 0; gx < w; gx += 10) g.fillRect(gx, yy, 5, 1);
    }

    var n = 90;
    var gap = Math.max(2, Math.floor(w / n));
    var bw = Math.max(2, gap - 1);
    var max = 1;
    for (var i = 0; i < this.data.length; i++) if (this.data[i] > max) max = this.data[i];
    var top = max * 1.15;

    var baseY = h - 3;
    for (i = 0; i < n; i++) {
      var idx = this.data.length - n + i;
      var x = i * gap + 1;
      if (idx < 0) {
        g.fillStyle = '#0c1a13';
        g.fillRect(x, baseY - 2, bw, 2);
        continue;
      }
      var v = this.data[idx];
      var bh = Math.max(2, Math.round((v / top) * (h - 8)));
      g.fillStyle = i === n - 1 ? '#ffc84a' : this.accent;
      g.fillRect(x, baseY - bh, bw, bh);
      g.fillStyle = 'rgba(255,255,255,.35)';
      g.fillRect(x, baseY - bh, bw, 1);
    }

    g.fillStyle = '#1e3a2e';
    g.fillRect(0, h - 1, w, 1);
  }
};

function mbps(bytes, seconds) {
  if (!seconds || seconds <= 0) return 0;
  return (bytes * 8) / seconds / 1e6;
}

function fmtSpeed(v) {
  if (!v || v < 0.05) return '0,0';
  if (v >= 1000) return (v / 1000).toFixed(2).replace('.', ',');
  if (v >= 100) return v.toFixed(0).replace('.', ',');
  if (v >= 10) return v.toFixed(1).replace('.', ',');
  return v.toFixed(2).replace('.', ',');
}

function speedUnit(v) { return v >= 1000 ? 'Гбит/с' : 'Мбит/с'; }

function speedText(v) { return fmtSpeed(v) + ' ' + speedUnit(v); }

function speedHtml(v) { return fmtSpeed(v) + ' <small>' + speedUnit(v) + '</small>'; }

function fmtPing(v) {
  if (!v) return '—';
  return v < 10 ? v.toFixed(1).replace('.', ',') : Math.round(v) + '';
}

async function measurePing(onRound) {
  var rtts = [];
  for (var i = 0; i < PING_ROUNDS; i++) {
    var t0 = performance.now();
    try {
      await fetch(PING_URL + '?n=' + i + '&r=' + Math.random(), { method: 'HEAD', cache: 'no-store' });
    } catch (e) {
      break;
    }
    rtts.push(performance.now() - t0);
    if (onRound) onRound(rtts.length);
    await sleep(45);
  }
  if (!rtts.length) return null;

  var warm = rtts.length > 2 ? rtts.slice(1) : rtts.slice();
  var sorted = warm.slice().sort(function (a, b) { return a - b; });
  var ping = sorted[Math.floor(sorted.length / 2)];
  var jitter = 0;
  for (var k = 1; k < sorted.length; k++) jitter += Math.abs(sorted[k] - sorted[k - 1]);
  jitter = sorted.length > 1 ? jitter / (sorted.length - 1) : 0;
  return { ping: ping, jitter: jitter };
}

async function measureDownload(onSample) {
  var t0 = performance.now();
  var deadline = t0 + DL_MS;
  var total = 0;
  var marks = [];

  function bump(n) {
    total += n;
    var t = performance.now() - t0;
    if (!marks.length || t - marks[marks.length - 1].t > 25) {
      marks.push({ t: t, b: total });
      if (t > 50) {
        var n2 = marks.length;
        if (n2 > 2) {
          var a2 = marks[Math.max(1, n2 - 8)];
          var b2 = marks[n2 - 1];
          if (b2.t - a2.t > 30) onSample(mbps(b2.b - a2.b, (b2.t - a2.t) / 1000));
        }
      }
    }
  }

  async function stream() {
    while (performance.now() < deadline && total < DL_MAX_BYTES) {
      var res;
      try {
        res = await fetch(DL_URL + '?r=' + Math.random(), { cache: 'no-store' });
      } catch (e) {
        return;
      }
      if (!res.ok || !res.body) return;
      var reader = res.body.getReader();
      for (;;) {
        var chunk;
        try {
          chunk = await reader.read();
        } catch (e) {
          return;
        }
        if (chunk.done) break;
        bump(chunk.value.byteLength);
        if (performance.now() >= deadline || total >= DL_MAX_BYTES) {
          try { reader.cancel(); } catch (e) {}
          return;
        }
      }
    }
  }

  var workers = [];
  for (var i = 0; i < DL_STREAMS; i++) workers.push(stream());
  await Promise.all(workers);

  if (!marks.length || total < 1048576) return null;

  var cut = total * 0.2;
  var a = marks[0];
  var b = marks[marks.length - 1];
  for (i = 0; i < marks.length; i++) {
    if (marks[i].b >= cut) { a = marks[i]; break; }
  }
  var win = b.t - a.t;
  if (win < 80 && marks.length > 1) {
    a = marks[0];
    b = marks[marks.length - 1];
    win = b.t - a.t;
  }
  var speed = 0;
  if (win > 20) speed = mbps(b.b - a.b, win / 1000);
  if (!speed) speed = mbps(total, (performance.now() - t0) / 1000);
  return { mbps: speed, bytes: total, ms: performance.now() - t0 };
}

function makePayload(size) {
  var buf = new Uint8Array(size);
  var chunk = 65536;
  for (var off = 0; off < size; off += chunk) {
    crypto.getRandomValues(buf.subarray(off, Math.min(size, off + chunk)));
  }
  return new Blob([buf], { type: 'application/octet-stream' });
}

async function measureUpload(onSample) {
  var t0 = performance.now();
  var deadline = t0 + UP_MS;
  var payload = makePayload(UP_CHUNK);
  var sent = 0;
  var attempted = 0;
  var marks = [];

  function bump(n) {
    sent += n;
    var t = performance.now() - t0;
    if (!marks.length || t - marks[marks.length - 1].t > 90) {
      marks.push({ t: t, b: sent });
      if (t > 250 && sent < UP_MAX_BYTES) onSample(mbps(sent, t / 1000));
    }
  }

  function worker() {
    return new Promise(function (resolve) {
      function next() {
        if (performance.now() >= deadline || sent >= UP_MAX_BYTES) return resolve();
        var xhr = new XMLHttpRequest();
        var last = 0;
        attempted += payload.size;
        xhr.open('POST', UP_URL + '?r=' + Math.random(), true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = function (e) {
          if (e.loaded > last) {
            bump(e.loaded - last);
            last = e.loaded;
          }
        };
        xhr.onloadend = function () { next(); };
        try {
          xhr.send(payload);
        } catch (e) {
          resolve();
        }
      }
      next();
    });
  }

  var workers = [];
  for (var i = 0; i < UP_WORKERS; i++) workers.push(worker());
  await Promise.all(workers);

  var elapsed = (performance.now() - t0) / 1000;
  var ratio = attempted ? sent / attempted : 0;
  if (sent < 262144 || ratio < 0.5) return null;
  return { mbps: mbps(sent, elapsed), bytes: sent, ms: performance.now() - t0 };
}

async function preflight() {
  try {
    var res = await fetch(DL_URL + '?r=' + Math.random(), { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
    var len = Number(res.headers.get('content-length') || 0);
    return len >= 1048576;
  } catch (e) {
    return false;
  }
}

async function preflight() {
  try {
    var res = await fetch(DL_URL + '?r=' + Math.random(), { method: 'HEAD', cache: 'no-store' });
    if (!res.ok) return false;
    var len = Number(res.headers.get('content-length') || 0);
    return len >= 1048576;
  } catch (e) {
    return false;
  }
}

function gradeFor(down) {
  if (down >= 300) return { k: 's', mark: 'S', title: 'ТЯНЕТ ВСЁ', text: '8K-стрим, торренты и облачные бэкапы — без вопросов.' };
  if (down >= 100) return { k: 'a', mark: 'A', title: 'ОТЛИЧНО', text: '4K без буферизации, игры и большие загрузки идут спокойно.' };
  if (down >= 50) return { k: 'b', mark: 'B', text: 'Full HD без рывков, 4K — с паузами на буфер.', title: 'ХОРОШО' };
  if (down >= 20) return { k: 'c', mark: 'C', title: 'ТЕРПИМО', text: 'HD тянет, но большой файл будет качаться долго.' };
  return { k: 'd', mark: 'D', title: 'СЛАБО', text: 'Хватит на почту и мессенджеры, видео придётся ждать.' };
}

function loadHistory() {
  try {
    var raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}

function saveHistory(list) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX))); } catch (e) {}
}

function pad(n) { return (n < 10 ? '0' : '') + n; }

function renderHistory() {
  var list = loadHistory();
  var body = $('#histBody');
  var empty = $('#histEmpty');
  if (!body) return;
  body.innerHTML = '';
  if (!list.length) {
    if (empty) empty.style.display = '';
    return;
  }
  if (empty) empty.style.display = 'none';
  list.forEach(function (row) {
    var tr = document.createElement('tr');
    var d = new Date(row.ts);
    var g = gradeFor(row.down || 0);
    tr.innerHTML =
      '<td class="num">' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' · ' + pad(d.getDate()) + '.' + pad(d.getMonth() + 1) + '</td>' +
      '<td class="num">' + speedText(row.down) + '</td>' +
      '<td class="num">' + (row.up ? speedText(row.up) : '—') + '</td>' +
      '<td class="num">' + fmtPing(row.ping) + ' мс</td>' +
      '<td class="num">' + (row.jitter ? row.jitter.toFixed(1).replace('.', ',') : '—') + ' мс</td>' +
      '<td class="num">' + g.mark + '</td>';
    body.appendChild(tr);
  });
}

var App = {
  running: false,
  phase: 'idle',
  last: null,

  init: function () {
    Big.init();
    Chart.init();
    Big.paint();
    Chart.paint();
    renderHistory();

    var self = this;
    $('#start').addEventListener('click', function () { self.run(); });
    var clear = $('#clearHistory');
    if (clear) {
      clear.addEventListener('click', function () {
        saveHistory([]);
        renderHistory();
      });
    }
  },

  setPhase: function (text, kind) {
    var el = $('#phase');
    if (!el) return;
    el.textContent = text;
    el.className = 'phase' + (kind ? ' ' + kind : '');
  },

  setHint: function (text) {
    var el = $('#hint');
    if (el) el.textContent = text;
  },

  setStep: function (name, state, value) {
    var li = $('#step-' + name);
    if (li) li.className = state || '';
    var v = $('#st' + name.charAt(0).toUpperCase() + name.slice(1));
    if (v && value !== undefined) v.textContent = value;
  },

  setStat: function (id, text) {
    var el = $(id);
    if (el) el.innerHTML = text;
  },

  show: function (v, kind) {
    Big.set(fmtSpeed(v));
    var unit = $('#unit');
    if (unit) unit.textContent = speedUnit(v).toUpperCase();
    var fill = $('#barFill');
    if (fill) {
      var pct = Math.min(100, Math.sqrt(Math.max(0, v) / 1000) * 100);
      fill.style.width = pct.toFixed(1) + '%';
      var bar = fill.parentNode;
      if (bar) bar.className = 'bar' + (kind === 'up' ? ' up' : '');
    }
  },

  run: async function () {
    if (this.running) return;
    this.running = true;

    var btn = $('#start');
    btn.disabled = true;
    btn.textContent = 'ТЕСТ ИДЁТ…';
    $('#clock').textContent = '00:00';

    var t0 = performance.now();
    var clock = setInterval(function () {
      var s = Math.floor((performance.now() - t0) / 1000);
      $('#clock').textContent = pad(Math.floor(s / 60)) + ':' + pad(s % 60);
    }, 200);

    this.setStep('ping', '', '—');
    this.setStep('down', '', '—');
    this.setStep('up', '', '—');
    this.setStat('#rDown', '—');
    this.setStat('#rUp', '—');
    this.setStat('#rPing', '—');
    this.setStat('#rJitter', '—');
    $('#grade').className = 'grade';
    $('#gradeMark').textContent = '—';
    $('#gradeTitle').textContent = 'ИДЁТ ИЗМЕРЕНИЕ';
    $('#gradeText').textContent = 'Не закрывайте вкладку.';

    var ok = await preflight();
    if (!ok) {
      this.fail('УЗЕЛ НЕ ОТВЕЧАЕТ', 'Тестовый файл недоступен. Попробуйте ещё раз через минуту.');
      clearInterval(clock);
      return;
    }

    this.setPhase('ПИНГ', 'busy');
    this.setHint('Измеряем задержку до узла');
    this.setStep('ping', 'active', '…');
    this.show(0);
    Chart.reset('#3dff9a');

    var pingRes = null;
    try {
      pingRes = await measurePing();
    } catch (e) {}
    if (!pingRes) {
      this.fail('НЕТ ОТВЕТА', 'Узел не ответил на запросы задержки.');
      clearInterval(clock);
      return;
    }
    this.setStep('ping', 'done', fmtPing(pingRes.ping) + ' мс');
    this.setStat('#rPing', fmtPing(pingRes.ping) + ' <small>мс</small>');
    this.setStat('#rJitter', (pingRes.jitter ? pingRes.jitter.toFixed(1).replace('.', ',') : '0,0') + ' <small>мс</small>');

    this.setPhase('СКАЧИВАНИЕ', 'busy');
    this.setHint('Тянем поток с узла');
    this.setStep('down', 'active', '…');
    Chart.reset('#3dff9a');
    this.show(0);

    var self = this;
    var downRes = null;
    var downSamples = [];
    try {
      downRes = await measureDownload(function (v) {
        downSamples.push(v);
        self.show(v);
        Chart.push(v);
      });
    } catch (e) {}

    if (!downRes || !downRes.mbps) {
      this.fail('СКАЧИВАНИЕ НЕ ИЗМЕРЕНО', 'Поток оборвался. Проверьте соединение и повторите.');
      clearInterval(clock);
      return;
    }
    this.setStep('down', 'done', speedText(downRes.mbps));
    this.setStat('#rDown', speedHtml(downRes.mbps));

    this.setPhase('ОТДАЧА', 'busy');
    this.setHint('Отправляем пакет на узел');
    this.setStep('up', 'active', '…');
    Chart.reset('#ffc84a');
    this.show(0);

    var upRes = null;
    try {
      upRes = await measureUpload(function (v) {
        self.show(v, 'up');
        Chart.push(v);
      });
    } catch (e) {}

    if (upRes && upRes.mbps) {
      this.setStep('up', 'done', speedText(upRes.mbps));
      this.setStat('#rUp', speedHtml(upRes.mbps));
    } else {
      this.setStep('up', 'note', 'недоступно');
      this.setStat('#rUp', '—');
    }

    var down = downRes.mbps;
    var up = upRes ? upRes.mbps : 0;
    var g = gradeFor(down);

    this.show(down);
    if (!downSamples.length && downRes.mbps) downSamples.push(downRes.mbps);
    Chart.load(downSamples, '#3dff9a');
    this.setPhase('ГОТОВО', 'done');
    this.setHint('Измерение завершено');
    $('#grade').className = 'grade ' + g.k;
    $('#gradeMark').textContent = g.mark;
    $('#gradeTitle').textContent = g.title;
    $('#gradeText').textContent = g.text;

    this.last = {
      ts: Date.now(),
      down: Math.round(down * 10) / 10,
      up: Math.round(up * 10) / 10,
      ping: pingRes.ping,
      jitter: pingRes.jitter
    };

    var hist = loadHistory();
    hist.unshift(this.last);
    saveHistory(hist);
    renderHistory();

    clearInterval(clock);
    this.running = false;
    btn.disabled = false;
    btn.textContent = '▶ ПОВТОРИТЬ ТЕСТ';
  },

  fail: function (phase, hint) {
    this.setPhase(phase, 'err');
    this.setHint(hint);
    $('#grade').className = 'grade d';
    $('#gradeMark').textContent = '!';
    $('#gradeTitle').textContent = 'ТЕСТ НЕ УДАЛСЯ';
    $('#gradeText').textContent = hint;
    this.running = false;
    var btn = $('#start');
    btn.disabled = false;
    btn.textContent = '▶ НАЧАТЬ ТЕСТ';
  }
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', function () { App.init(); });
} else {
  App.init();
}

})();
