/* Танчики Онлайн — движок игры (HTML5 Canvas, без зависимостей). */
(function () {
  'use strict';

  var canvas = document.getElementById('game');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');

  var TILE = 40, COLS = 13, ROWS = 13;
  var W = COLS * TILE, H = ROWS * TILE;
  var TANK = 36, LANE = (TILE - TANK) / 2;
  var PLAYER_SPEED = 130;
  var BULLET_SPEED = 380;

  var EMPTY = 0, BRICK = 1, STEEL = 2, WATER = 3, TREES = 4, BASE = 5;

  var BASE_C = 6, BASE_R = 12;
  var PLAYER_SPAWN = { c: 4, r: 12 };
  var ENEMY_SPAWNS = [{ c: 0, r: 0 }, { c: 6, r: 0 }, { c: 12, r: 0 }];

  var MAPS = [
    [
      '.............',
      '..BB..B..BB..',
      '..BB..B..BB..',
      '.....SSS.....',
      '.SS.B...B.SS.',
      '.SS.B...B.SS.',
      '....B...B....',
      '..B..BBB..B..',
      '..B.TTT...B..',
      '..B.WW.WW.B..',
      '..B.WW.WW.B..',
      '..B.BSBBS.B..',
      '...B.BEB.B...'
    ],
    [
      '.............',
      '.S.........S.',
      '.S.BBB.BBB.S.',
      '.S.B.....B.S.',
      '...B.WWW.B...',
      '...B.WWW.B...',
      '.....B.B.....',
      '.BB..B.B..BB.',
      '.BB.......BB.',
      '....B.B.B....',
      '..B.B.B.B.B..',
      '..B...B...B..',
      '...B.BEB.B...'
    ],
    [
      '.............',
      '..S..B.B..S..',
      '..S..B.B..S..',
      '..S.......S..',
      '..S.BBBBB.S..',
      '....B...B....',
      '.BB.B.W.B.BB.',
      '.BB.B.W.B.BB.',
      '....B...B....',
      '..B.TTT...B..',
      '..B.SSSSS.B..',
      '..B...B...B..',
      '...B.BEB.B...'
    ],
    [
      '.............',
      '.BB.BBBBB.BB.',
      '.BB.B...B.BB.',
      '.....B.B.....',
      '.SS.BB.BB.SS.',
      '..B.......B..',
      '..B.TTT.T.B..',
      '..B.TTT.T.B..',
      '..B.......B..',
      '.SS.BB.BB.SS.',
      '.....B.B.....',
      '..B...B...B..',
      '...B.BEB.B...'
    ],
    [
      '.............',
      '..B.......B..',
      '..B.BBBBB.B..',
      '..B.B...B.B..',
      '....B.S.B....',
      '.BB.B.S.B.BB.',
      '.BB...S...BB.',
      '....B.S.B....',
      '..B.B...B.B..',
      '..B.BBBBB.B..',
      '..B.......B..',
      '..B.SBSBS.B..',
      '...B.BEB.B...'
    ],
    [
      '.............',
      '.SSS.....SSS.',
      '....B.B.B....',
      '.BB.B.B.B.BB.',
      '.BB...B...BB.',
      '..B..B.B..B..',
      '..B..B.B..B..',
      '.BB...B...BB.',
      '.BB.B...B.BB.',
      '....B.B.B....',
      '..B.......B..',
      '..B.SSSSS.B..',
      '...B.BEB.B...'
    ]
  ];

  /* MAPGEN-START */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /*
   * Детерминированная карта для уровня: один и тот же номер уровня всегда даёт
   * одну и ту же карту. Гарантируем: пустые спавны, открытые «магистрали»
   * (колонки 0/6/12 и нижний ряд), защита базы и проходимость от игрока до базы.
   */
  function makeLevelMap(levelIndex) {
    var t = Math.min(1, levelIndex / (LEVEL_COUNT - 1));
    var rnd = mulberry32(0x51ED2701 ^ (levelIndex * 7919));
    var g = [];
    var r, c;
    for (r = 0; r < ROWS; r++) {
      var row = [];
      for (c = 0; c < COLS; c++) row.push('.');
      g.push(row);
    }

    var style = Math.floor(rnd() * 3);          // 0 — россыпь, 1 — крепости, 2 — лабиринт
    var density = 0.10 + t * 0.14;              // общая плотность 10%..24%
    var steelShare = 0.10 + t * 0.28;           // доля стали среди стен

    function pickWall() {
      var x = rnd();
      if (x < steelShare) return 'S';
      if (x < steelShare + 0.10) return 'W';
      if (x < steelShare + 0.22) return 'T';
      return 'B';
    }
    function put(cc, rr, ch) {
      g[rr][cc] = ch;
      g[rr][COLS - 1 - cc] = ch;
    }

    if (style === 0) {
      for (r = 1; r <= 11; r++) {
        for (c = 1; c <= 5; c++) {
          if (rnd() < density) put(c, r, pickWall());
        }
      }
    } else if (style === 1) {
      for (r = 2; r <= 10; r += 4) {
        for (c = 2; c <= 4; c += 2) {
          if (rnd() < 0.6) continue;
          put(c - 1, r, 'B');
          put(c + 1, r, 'B');
          g[r - 1][c] = 'B';
          g[r + 1][c] = 'B';
          if (rnd() < 0.4) g[r][c] = 'S';
        }
      }
      for (r = 1; r <= 11; r++) {
        for (c = 1; c <= 5; c++) {
          if (rnd() < density * 0.5) put(c, r, pickWall());
        }
      }
    } else {
      for (r = 2; r <= 10; r += 3) {
        if (rnd() < 0.7) {
          var c0 = 1 + Math.floor(rnd() * 3);
          var c1 = Math.min(5, c0 + 2 + Math.floor(rnd() * 2));
          for (c = c0; c <= c1; c++) put(c, r, rnd() < 0.2 ? 'S' : 'B');
        }
      }
      for (c = 2; c <= 4; c++) {
        if (rnd() < 0.6) {
          var r0 = 2 + Math.floor(rnd() * 4);
          var r1 = Math.min(10, r0 + 2 + Math.floor(rnd() * 2));
          for (r = r0; r <= r1; r++) put(c, r, rnd() < 0.2 ? 'S' : 'B');
        }
      }
    }

    // «Магистрали»: колонки 0/6/12 и верхний/нижний ряды остаются открытыми.
    for (r = 0; r < ROWS; r++) { g[r][0] = '.'; g[r][6] = '.'; g[r][COLS - 1] = '.'; }
    for (c = 0; c < COLS; c++) { g[0][c] = '.'; g[ROWS - 1][c] = '.'; }

    // Защита базы, база и спавны.
    g[11][5] = 'B'; g[11][6] = 'B'; g[11][7] = 'B';
    g[12][5] = 'B'; g[12][7] = 'B';
    g[12][4] = '.';
    g[12][6] = 'E';
    g[0][0] = '.'; g[0][6] = '.'; g[0][COLS - 1] = '.';

    return g.map(function (row) { return row.join(''); });
  }
  /* MAPGEN-END */

  var LEVEL_COUNT = 100;
  var LEVELS = (function () {
    var list = [];
    for (var i = 0; i < LEVEL_COUNT; i++) {
      var t = i / (LEVEL_COUNT - 1);            // 0 — старт, 1 — финал
      var boss = ((i + 1) % 10 === 0);          // каждый 10-й уровень — с боссом
      var total = 9 + Math.round(t * 31);       // 9 → 40 врагов за уровень
      if (boss) total = Math.max(3, total - 1); // последний «враг» — это босс
      list.push({
        // первые уровни — ручные карты, дальше у каждого уровня своя.
        map: i < MAPS.length ? MAPS[i] : makeLevelMap(i),
        total: total,
        maxAlive: 3 + Math.round(t * 5),        // 3 → 8 врагов одновременно
        speed: 52 + Math.round(t * 52),         // 52 → 104 px/с
        fire: 1.8 - t * 1.25,                   // пауза между выстрелами 1.8 → 0.55 с
        spawnGap: 1.8 - t * 1.05,               // интервал спавна 1.8 → 0.75 с
        bossTier: boss ? Math.floor((i + 1) / 10) : 0,   // 1..10 — насколько силён босс
        boss: boss
      });
    }
    return list;
  })();

  var PLAYER_STYLE = { tracks: '#123524', hull: '#3fae67', turret: '#6be08f', barrel: '#c8ffe0' };
  var ENEMY_STYLES = [
    { tracks: '#3a1414', hull: '#b23f3a', turret: '#e46a5f', barrel: '#ffb0a0' },
    { tracks: '#3a2410', hull: '#a8642a', turret: '#d99a47', barrel: '#ffd9a0' },
    { tracks: '#2a1f3a', hull: '#6d5aa8', turret: '#9a86d8', barrel: '#d6c8ff' }
  ];
  var BOSS_STYLE = { tracks: '#241010', hull: '#7c1a1a', turret: '#c9302a', barrel: '#ffd166' };

  var DX = { up: 0, right: 1, down: 0, left: -1 };
  var DY = { up: -1, right: 0, down: 1, left: 0 };

  var KEY_DIR = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    w: 'up', W: 'up', '\u0446': 'up', '\u0426': 'up',
    s: 'down', S: 'down', '\u044b': 'down', '\u042b': 'down',
    a: 'left', A: 'left', '\u0444': 'left', '\u0424': 'left',
    d: 'right', D: 'right', '\u0432': 'right', '\u0412': 'right'
  };

  var state = 'ready';
  var hudIdle = true;
  var playerName = '';
  var currentScores = [];   // таблица с сервера (или из кэша, если сервер недоступен)
  var serverOnline = false; // сервер отдал рекорды — таблица считается серверной
  var serverPending = false; // запрос к серверу ещё в пути: кэш на экран не подставляем
  var sessionToken = null;  // подписанное сервером время старта партии
  var sessionPromise = null;
  var postPending = false;
  var levelIndex = 0, levelConfig = LEVELS[0];
  var score = 0, best = 0, lives = 3;
  var map = null, player = null, enemies = [], bullets = [], particles = [];
  var spawnRemaining = 0, spawnTimer = 0, respawnTimer = 0, levelClearTimer = 0;
  var bossSpawned = false;
  var baseAlive = true, waterPhase = 0, lastTs = 0;
  var dirStack = [];
  var soundOn = true, AC = null;

  function parseMap(rows) {
    var m = [];
    for (var r = 0; r < ROWS; r++) {
      var line = rows[r] || '';
      var row = [];
      for (var c = 0; c < COLS; c++) {
        var ch = line[c] || '.';
        row.push(ch === 'B' ? BRICK : ch === 'S' ? STEEL : ch === 'W' ? WATER : ch === 'T' ? TREES : ch === 'E' ? BASE : EMPTY);
      }
      m.push(row);
    }
    return m;
  }
  function aligned(c) { return c * TILE + LANE; }
  function setText(id, v) {
    var el = document.getElementById(id);
    if (!el) return;
    var s = String(v);
    if (el.textContent !== s) el.textContent = s;
  }

  /* ---------- Звук ---------- */
  function sfx(kind) {
    if (!soundOn) return;
    try {
      var Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      if (!AC) AC = new Ctor();
      if (AC.state === 'suspended') AC.resume();
      var t0 = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
      o.connect(g); g.connect(AC.destination);
      var f = 620, dur = 0.06, type = 'square', vol = 0.03;
      if (kind === 'shoot') { f = 760; dur = 0.05; vol = 0.03; }
      else if (kind === 'eshoot') { f = 300; dur = 0.05; vol = 0.022; }
      else if (kind === 'hit') { f = 220; dur = 0.07; type = 'sawtooth'; vol = 0.028; }
      else if (kind === 'boom') { f = 95; dur = 0.28; type = 'sawtooth'; vol = 0.045; }
      else if (kind === 'level') { f = 520; dur = 0.3; type = 'triangle'; vol = 0.04; }
      o.type = type;
      o.frequency.setValueAtTime(f, t0);
      if (kind === 'level') o.frequency.linearRampToValueAtTime(1040, t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch (e) { /* звук не критичен */ }
  }

  /* ---------- Хранилище ---------- */
  // «Рекорд» в HUD — это лучший результат ТЕКУЩЕГО ника из таблицы рекордов
  // (а не топ-1 и не отдельное личное значение).
  // У ника с сервера берём только серверную таблицу: локальный кэш браузера
  // правится через DevTools и на экран попадать не должен. Анонимному
  // «Игроку» сервер результатов не хранит, поэтому ему — кэш.
  function recalcBest() {
    var name = playerName || 'Игрок';
    // Локальный кэш учитываем только для «Игрока» (сервер его не хранит) и
    // когда сервер точно не ответил: иначе правка localStorage поднимала бы
    // «Рекорд» в HUD.
    var useLocal = (name === 'Игрок') || (!serverOnline && !serverPending);
    var list = useLocal ? currentScores.concat(loadScores()) : currentScores;
    var top = 0;
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === name) {
        var v = parseInt(list[i].score, 10) || 0;
        if (v > top) top = v;
      }
    }
    best = top;
  }
  function loadNick() { try { return localStorage.getItem('tankcity.nick') || ''; } catch (e) { return ''; } }
  function saveNick(v) { try { localStorage.setItem('tankcity.nick', v); } catch (e) {} }

  var API_URL = 'api.php';
  function loadScores() { try { var a = JSON.parse(localStorage.getItem('tankcity.scores') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function saveScores(a) { try { localStorage.setItem('tankcity.scores', JSON.stringify(a.slice(0, 8))); } catch (e) {} }

  // Сервер выдаёт подписанный токен старта партии: по нему он потом проверяет,
  // что заявленные очки и уровень физически можно было набрать за прошедшее
  // время. Без токена результат на сервер не принимается.
  function startSession() {
    sessionToken = null;
    sessionPromise = null;
    if (typeof fetch !== 'function') return;
    try {
      sessionPromise = fetch(API_URL + '?start=1&t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then(function (data) {
          if (!data || data.ok !== true || typeof data.token !== 'string' || !data.token) {
            throw new Error('bad start');
          }
          sessionToken = data.token;
          return sessionToken;
        });
      sessionPromise.catch(function () { sessionToken = null; });
    } catch (e) {
      sessionPromise = null;
    }
  }

  // Дождаться токена, но не дольше четырёх секунд: партия может закончиться
  // раньше, чем ответит сервер.
  function sessionTokenReady() {
    if (sessionToken) return Promise.resolve(sessionToken);
    if (!sessionPromise) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        resolve(sessionToken);
      }, 4000);
      sessionPromise.then(function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(sessionToken);
      }, function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(null);
      });
    });
  }
  function fmtDate(d) {
    var dd = ('0' + d.getDate()).slice(-2), mm = ('0' + (d.getMonth() + 1)).slice(-2);
    return dd + '.' + mm + '.' + d.getFullYear();
  }
  function renderScores(list) {
    var body = document.getElementById('scoresBody');
    var empty = document.getElementById('scoresEmpty');
    if (!body) return;
    var rows = normalizeScores(list || loadScores());
    body.innerHTML = '';
    if (!rows.length) { if (empty) empty.style.display = 'block'; return; }
    if (empty) empty.style.display = 'none';
    rows.forEach(function (s, i) {
      var tr = document.createElement('tr');
      var tds = [i + 1, s.name || 'Игрок', s.score || 0, s.level || 1, s.date || ''];
      tds.forEach(function (v, k) {
        var td = document.createElement('td');
        td.textContent = String(v);
        if (k === 0) td.style.color = 'var(--amber)';
        if (k === 1) td.style.color = 'var(--ink)';
        if (k === 1 && s.local) {
          var tag = document.createElement('span');
          tag.className = 'local-tag';
          tag.textContent = 'локально';
          tag.title = 'Хранится только в этом браузере и не попадает в общую таблицу';
          td.appendChild(tag);
        }
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
  }

  // Пока сервер не ответил, общую таблицу не заполняем даже из кэша: иначе на
  // долю секунды мелькали бы локальные записи (в том числе анонимный «Игрок»),
  // а потом исчезали. Пустая таблица без «Пока пусто» выглядит спокойнее.
  function showScoresLoading() {
    var body = document.getElementById('scoresBody');
    var empty = document.getElementById('scoresEmpty');
    if (body) body.innerHTML = '';
    if (empty) empty.style.display = 'none';
  }

  function setScoresStatus(text, kind) {
    var el = document.getElementById('scoresStatus');
    if (!el) return;
    if (!text || kind === 'ok') {
      el.textContent = '';
      el.className = 'scores-status';
      el.style.display = 'none';
      return;
    }
    el.textContent = text;
    el.className = 'scores-status' + (kind ? ' ' + kind : '');
    el.style.display = '';
  }

  function normalizeScores(list) {
    var best = {}, order = [];
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s || !s.name) continue;
      var item = {
        name: s.name,
        score: parseInt(s.score, 10) || 0,
        level: parseInt(s.level, 10) || 1,
        date: String(s.date || ''),
        local: s.local === true
      };
      if (!best[item.name]) {
        best[item.name] = item;
        order.push(item.name);
      } else if (item.score > best[item.name].score) {
        best[item.name] = item;
      }
    }
    var out = order.map(function (n) { return best[n]; });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 50);
  }

  // Локальный кэш — личный запас на случай, когда сервер недоступен или игрок
  // играет без ника. Именные записи в общую таблицу не подмешиваются: иначе
  // достаточно поправить localStorage через DevTools, чтобы чужой «рекорд»
  // появился на странице. Видна только своя анонимная строка — и с пометкой.
  function localBestOf(name) {
    var list = loadScores();
    var topScore = 0, topLevel = 1, topDate = '';
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row || row.name !== name) continue;
      var v = parseInt(row.score, 10) || 0;
      if (v > topScore) {
        topScore = v;
        topLevel = parseInt(row.level, 10) || 1;
        topDate = String(row.date || '');
      }
    }
    return { score: topScore, level: topLevel, date: topDate };
  }

  // Что показываем в таблице: серверные записи плюс своя анонимная строка из
  // кэша. Сервер её не хранит, поэтому без неё результат «Игрока» пропадал бы
  // из таблицы совсем. Пометка «локально» отделяет её от общих рекордов.
  function scoresView(serverRows) {
    var rows = normalizeScores(serverRows);
    var local = localBestOf('Игрок');
    if (!local.score) return rows;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].name === 'Игрок') return rows;
    }
    rows.push({ name: 'Игрок', score: local.score, level: local.level, date: local.date, local: true });
    rows.sort(function (a, b) { return b.score - a.score; });
    return rows.slice(0, 50);
  }

  function serverBestOf(name) {
    var top = 0;
    for (var i = 0; i < currentScores.length; i++) {
      if (currentScores[i].name === name) top = parseInt(currentScores[i].score, 10) || 0;
    }
    return top;
  }

  function setScoresNote(text) {
    var el = document.getElementById('scoresNote');
    if (!el) return;
    if (!text) {
      el.textContent = '';
      el.style.display = 'none';
      return;
    }
    el.textContent = text;
    el.style.display = '';
  }

  // Строка «Игрок» видна в таблице (с пометкой «локально»), так что отдельное
  // примечание нужно только для ника, чей результат сервер не принял.
  function updateScoresNote() {
    if (!serverOnline || postPending) return;
    var name = playerName || 'Игрок';
    if (name === 'Игрок') {
      setScoresNote('');
      return;
    }
    var local = localBestOf(name);
    if (!local.score || local.score <= serverBestOf(name)) {
      setScoresNote('');
      return;
    }
    setScoresNote('Ваш результат — ' + local.score + ' очков, уровень ' + local.level +
      ' — сохранён только в этом браузере и в общую таблицу не попал.');
  }

  function applyScores(list) {
    serverPending = false;
    serverOnline = true;
    currentScores = normalizeScores(list);
    renderScores(scoresView(currentScores));
    recalcBest();
    updateHud();
    updateScoresNote();
  }

  function goOffline(reason) {
    serverPending = false;
    serverOnline = false;
    currentScores = normalizeScores(loadScores());
    renderScores(currentScores);
    recalcBest();
    updateHud();
    setScoresNote('');
    setScoresStatus(reason, 'warn');
  }

  function fetchServerScores() {
    if (typeof fetch !== 'function') {
      goOffline('Браузер не поддерживает fetch — рекорды только в этом браузере.');
      return;
    }
    serverPending = true;
    fetch(API_URL + '?health=1&t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (health) {
        if (!health || health.ok !== true) throw new Error('bad health');
        if (health.writable === false) {
          var who = health.user ? (' (пользователь ' + health.user + ')') : '';
          var dir = health.dir || 'каталог сайта';
          if (health.file && health.file_writable === false) {
            setScoresStatus('PHP работает' + who + ', но файл scores.json недоступен для записи. Выполните на сервере: chmod 666 ' + dir + '/scores.json', 'err');
          } else {
            setScoresStatus('PHP работает' + who + ', но не может писать в ' + dir + '. Дайте права на папку (chown -R ' + (health.user || 'www-data') + ': ' + dir + ' или chmod 775 ' + dir + ') либо создайте файл scores.json рядом с api.php и выдайте на него chmod 666.', 'err');
          }
        } else {
          setScoresStatus('');
        }
        return fetch(API_URL + '?t=' + Date.now(), { cache: 'no-store' });
      })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (data) {
        if (!data || !Array.isArray(data.scores)) throw new Error('bad json');
        applyScores(data.scores);
      })
      .catch(function () {
        goOffline('Сервер рекордов недоступен: PHP не выполняется или api.php не найден. Результаты сохраняются только в этом браузере.');
      });
  }

  function postScore(entry) {
    if (typeof fetch !== 'function') return;
    if (!entry || entry.name === 'Игрок') return;
    postPending = true;
    sessionTokenReady().then(function (token) {
      if (!token) {
        // Сервер не выдал игровую сессию — результат остаётся локальным.
        postPending = false;
        updateScoresNote();
        return;
      }
      fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: entry.name, score: entry.score, level: entry.level, token: token })
      }).then(function (r) {
        if (!r || !r.ok) throw new Error('http');
        return r.json();
      }).then(function (data) {
        if (!data || data.ok !== true) throw new Error('rejected');
        postPending = false;
        fetchServerScores();
      }).catch(function () {
        postPending = false;
        updateScoresNote();
      });
    }, function () {
      postPending = false;
      updateScoresNote();
    });
  }

  /* ---------- Геометрия / столкновения ---------- */
  function isSolidTile(t) { return t === BRICK || t === STEEL || t === WATER || t === BASE; }

  function rectBlocked(x, y, self) {
    if (x < 0 || y < 0 || x + TANK > W || y + TANK > H) return true;
    var c0 = Math.floor(x / TILE), c1 = Math.floor((x + TANK - 1) / TILE);
    var r0 = Math.floor(y / TILE), r1 = Math.floor((y + TANK - 1) / TILE);
    for (var r = r0; r <= r1; r++) {
      for (var c = c0; c <= c1; c++) {
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return true;
        if (isSolidTile(map[r][c])) return true;
      }
    }
    var all = enemies.slice();
    if (player) all.push(player);
    for (var i = 0; i < all.length; i++) {
      var o = all[i];
      if (!o || o === self || !o.alive) continue;
      if (x < o.x + TANK - 5 && x + TANK - 5 > o.x && y < o.y + TANK - 5 && y + TANK - 5 > o.y) return true;
    }
    return false;
  }

  function makeTank(o) {
    return {
      x: aligned(o.c), y: aligned(o.r), dir: o.dir || 'up',
      speed: o.speed, isPlayer: !!o.isPlayer, style: o.style,
      alive: true, fireCd: 0, fireDelay: o.fireDelay || 0.5,
      bulletsMax: o.bulletsMax || 1, invuln: o.invuln || 0,
      spawnAnim: 0, dirTimer: 0.5,
      isBoss: !!o.isBoss, hp: o.hp || 1, maxHp: o.hp || 1, hitFlash: 0
    };
  }

  function moveTank(t, dt) {
    if (!t.alive) return false;
    var d = t.dir, sp = t.speed * dt, moved = false;
    if (d === 'up' || d === 'down') {
      var tx = aligned(Math.round((t.x - LANE) / TILE));
      var diff = tx - t.x;
      if (Math.abs(diff) > 0.01) {
        var s = Math.min(Math.abs(diff), t.speed * 1.5 * dt);
        var nx = t.x + (diff > 0 ? s : -s);
        if (!rectBlocked(nx, t.y, t)) { t.x = nx; moved = true; }
      }
    } else {
      var ty = aligned(Math.round((t.y - LANE) / TILE));
      var diff2 = ty - t.y;
      if (Math.abs(diff2) > 0.01) {
        var s2 = Math.min(Math.abs(diff2), t.speed * 1.5 * dt);
        var ny = t.y + (diff2 > 0 ? s2 : -s2);
        if (!rectBlocked(t.x, ny, t)) { t.y = ny; moved = true; }
      }
    }
    var nx2 = t.x, ny2 = t.y;
    if (d === 'up') ny2 -= sp;
    else if (d === 'down') ny2 += sp;
    else if (d === 'left') nx2 -= sp;
    else nx2 += sp;
    if (!rectBlocked(nx2, ny2, t)) { t.x = nx2; t.y = ny2; moved = true; }
    return moved;
  }

  /* ---------- Стрельба и снаряды ---------- */
  function fire(t) {
    if (!t.alive || t.fireCd > 0) return;
    var live = 0;
    for (var i = 0; i < bullets.length; i++) if (bullets[i].owner === t && bullets[i].alive) live++;
    if (live >= (t.bulletsMax || 1)) return;
    t.fireCd = t.fireDelay;
    var bx = t.x + TANK / 2, by = t.y + TANK / 2;
    if (t.dir === 'up') by = t.y - 2;
    else if (t.dir === 'down') by = t.y + TANK + 2;
    else if (t.dir === 'left') bx = t.x - 2;
    else bx = t.x + TANK + 2;
    bullets.push({
      x: bx, y: by, dir: t.dir,
      speed: t.isPlayer ? BULLET_SPEED : BULLET_SPEED * 0.75,
      owner: t, isPlayer: t.isPlayer, alive: true
    });
    sfx(t.isPlayer ? 'shoot' : 'eshoot');
  }

  function enemyBulletHits(b, t) {
    if (!t || !t.alive) return false;
    return b.x > t.x + 2 && b.x < t.x + TANK - 2 && b.y > t.y + 2 && b.y < t.y + TANK - 2;
  }

  function checkBullet(b) {
    if (b.x < 0 || b.y < 0 || b.x > W || b.y > H) { b.alive = false; return; }
    var c = Math.floor(b.x / TILE), r = Math.floor(b.y / TILE);
    if (r < 0 || r >= ROWS || c < 0 || c >= COLS) { b.alive = false; return; }
    var tile = map[r][c];
    if (tile === BRICK) { map[r][c] = EMPTY; b.alive = false; burst(b.x, b.y, '#c96a2e', 6, 0.3); sfx('hit'); return; }
    if (tile === STEEL) { b.alive = false; burst(b.x, b.y, '#aab6c8', 5, 0.2); sfx('hit'); return; }
    if (tile === BASE) { b.alive = false; destroyBase(); return; }

    var target = null;
    if (b.isPlayer) {
      for (var i = 0; i < enemies.length; i++) if (enemyBulletHits(b, enemies[i])) { target = enemies[i]; break; }
    } else if (enemyBulletHits(b, player)) {
      target = player;
    }
    if (target) { b.alive = false; hitTank(target); return; }

    for (var j = 0; j < bullets.length; j++) {
      var o = bullets[j];
      if (o === b || !o.alive || o.isPlayer === b.isPlayer) continue;
      var dx = o.x - b.x, dy = o.y - b.y;
      if (dx * dx + dy * dy < 144) { b.alive = false; o.alive = false; burst(b.x, b.y, '#ffe9a8', 6, 0.25); return; }
    }
  }

  function updateBullets(dt) {
    for (var i = 0; i < bullets.length; i++) {
      var b = bullets[i];
      if (!b.alive) continue;
      var dist = b.speed * dt;
      var steps = Math.max(1, Math.ceil(dist / 10));
      var s = dist / steps;
      for (var k = 0; k < steps && b.alive; k++) {
        b.x += DX[b.dir] * s;
        b.y += DY[b.dir] * s;
        checkBullet(b);
      }
    }
    bullets = bullets.filter(function (b) { return b.alive; });
  }

  /* ---------- Взрывы ---------- */
  function burst(x, y, color, count, life) {
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 170;
      particles.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: life * (0.55 + Math.random() * 0.6), max: life,
        size: 2 + Math.random() * 4, color: color
      });
    }
  }
  function updateParticles(dt) {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= 0.94; p.vy *= 0.94;
      p.life -= dt;
    }
    particles = particles.filter(function (p) { return p.life > 0; });
  }

  /* ---------- Урон ---------- */
  function hitTank(t) {
    if (t.isPlayer) {
      if (t.invuln > 0) return;
      burst(t.x + TANK / 2, t.y + TANK / 2, '#7ee0a0', 16, 0.6);
      sfx('boom');
      t.alive = false;
      lives--;
      updateHud();
      if (lives <= 0) {
        setTimeout(function () { endGame('Игра окончена', 'Танк уничтожен. Счёт: ' + score); }, 600);
      } else {
        respawnTimer = 0.8;
      }
    } else if (t.isBoss) {
      t.hp -= 1;
      t.hitFlash = 0.28;
      sfx('hit');
      burst(t.x + TANK / 2, t.y + TANK / 2, '#ffb04a', 8, 0.3);
      if (t.hp <= 0) {
        t.alive = false;
        score += 500;
        updateHud();
        burst(t.x + TANK / 2, t.y + TANK / 2, '#ff5c3a', 26, 0.9);
        sfx('boom');
      }
    } else {
      t.alive = false;
      score += 100;
      updateHud();
      burst(t.x + TANK / 2, t.y + TANK / 2, '#ff8a5c', 14, 0.55);
      sfx('boom');
    }
  }

  function destroyBase() {
    if (!baseAlive) return;
    baseAlive = false;
    burst(BASE_C * TILE + TILE / 2, BASE_R * TILE + TILE / 2, '#ffb53a', 26, 1);
    sfx('boom');
    endGame('База уничтожена', 'Враги прорвались к базе. Счёт: ' + score);
  }

  /* ---------- Противники ---------- */
  function chooseDir(e) {
    var free = [];
    ['up', 'right', 'down', 'left'].forEach(function (d) {
      if (!rectBlocked(e.x + DX[d] * 6, e.y + DY[d] * 6, e)) free.push(d);
    });
    if (!free.length) return e.dir;
    if (Math.random() < 0.65) {
      var ex = e.x + TANK / 2, ey = e.y + TANK / 2;
      var bx = BASE_C * TILE + TILE / 2, by = BASE_R * TILE + TILE / 2;
      var dx = bx - ex, dy = by - ey;
      var want = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      if (free.indexOf(want) >= 0) return want;
    }
    return free[Math.floor(Math.random() * free.length)];
  }

  // Босс умнее: идёт за игроком (или к базе), а с ростом «тира» — ещё и с
  // упреждением, и реже ошибается с направлением.
  function bossChooseDir(e) {
    var tier = Math.min(10, Math.max(1, e.tier || 1));
    var free = [];
    ['up', 'right', 'down', 'left'].forEach(function (d) {
      if (!rectBlocked(e.x + DX[d] * 6, e.y + DY[d] * 6, e)) free.push(d);
    });
    if (!free.length) return e.dir;

    var tx, ty;
    if (player && player.alive) {
      var lead = tier >= 4 ? TILE * 0.5 : 0;   // упреждение по движению игрока
      tx = player.x + TANK / 2 + (player.dir ? DX[player.dir] * lead : 0);
      ty = player.y + TANK / 2 + (player.dir ? DY[player.dir] * lead : 0);
    } else {
      tx = BASE_C * TILE + TILE / 2;
      ty = BASE_R * TILE + TILE / 2;
    }
    var dx = tx - (e.x + TANK / 2), dy = ty - (e.y + TANK / 2);
    var horiz = dx > 0 ? 'right' : 'left';
    var vert = dy > 0 ? 'down' : 'up';
    var order = Math.abs(dx) > Math.abs(dy) ? [horiz, vert] : [vert, horiz];

    if (Math.random() < 0.55 + tier * 0.04) {
      for (var i = 0; i < order.length; i++) {
        if (free.indexOf(order[i]) >= 0) return order[i];
      }
      var best = free[0], bestD = Infinity;
      for (var k = 0; k < free.length; k++) {
        var d = free[k];
        var dist = Math.abs(tx - (e.x + TANK / 2 + DX[d] * TILE)) + Math.abs(ty - (e.y + TANK / 2 + DY[d] * TILE));
        if (dist < bestD) { bestD = dist; best = d; }
      }
      return best;
    }
    return free[Math.floor(Math.random() * free.length)];
  }

  function enemyAims(e) {
    var ex = e.x + TANK / 2, ey = e.y + TANK / 2;
    if (player && player.alive) {
      var px = player.x + TANK / 2, py = player.y + TANK / 2;
      if (Math.abs(ex - px) < TILE * 0.6 || Math.abs(ey - py) < TILE * 0.6) return true;
    }
    var bx = BASE_C * TILE + TILE / 2, by = BASE_R * TILE + TILE / 2;
    return Math.abs(ex - bx) < TILE * 0.6 || Math.abs(ey - by) < TILE * 0.6;
  }

  // Прицел босса: чем выше его «тир», тем шире он ловит игрока на линии.
  function bossAims(e) {
    var tier = e.tier || 1;
    var tol = TILE * (0.75 + tier * 0.04);
    var ex = e.x + TANK / 2, ey = e.y + TANK / 2;
    if (player && player.alive) {
      var px = player.x + TANK / 2, py = player.y + TANK / 2;
      if (Math.abs(ex - px) < tol || Math.abs(ey - py) < tol) return true;
    }
    var bx = BASE_C * TILE + TILE / 2, by = BASE_R * TILE + TILE / 2;
    return Math.abs(ex - bx) < tol || Math.abs(ey - by) < tol;
  }

  function updateEnemy(e, dt) {
    if (!e.alive) return;
    if (e.spawnAnim > 0) { e.spawnAnim -= dt; if (e.spawnAnim < 0) e.spawnAnim = 0; return; }
    if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

    if (e.isBoss) {
      // Босс: чем выше «тир», тем чаще стреляет и быстрее реагирует.
      var tier = Math.min(10, Math.max(1, e.tier || 1));
      e.fireCd = Math.max(0, e.fireCd - dt);
      if (e.fireCd <= 0) {
        if (bossAims(e) || Math.random() < 0.6 + tier * 0.03) fire(e);
        else e.fireCd = 0.15;
      }
      e.dirTimer -= dt;
      if (e.dirTimer <= 0) {
        e.dir = bossChooseDir(e);
        e.dirTimer = Math.max(0.15, 0.45 - tier * 0.025) + Math.random() * Math.max(0.15, 0.5 - tier * 0.02);
      }
      var movedB = moveTank(e, dt);
      if (!movedB) { e.dir = bossChooseDir(e); e.dirTimer = 0.1; }
      return;
    }

    e.fireCd = Math.max(0, e.fireCd - dt);
    if (e.fireCd <= 0) {
      if (enemyAims(e) || Math.random() < 0.5) fire(e);
      else e.fireCd = 0.25;
    }
    e.dirTimer -= dt;
    if (e.dirTimer <= 0) { e.dir = chooseDir(e); e.dirTimer = 0.6 + Math.random() * 1.4; }
    var moved = moveTank(e, dt);
    if (!moved) { e.dir = chooseDir(e); e.dirTimer = 0.2; }
  }

  function spawnTick(dt) {
    if (spawnRemaining <= 0) return;
    if (enemies.length >= levelConfig.maxAlive) return;
    spawnTimer -= dt;
    if (spawnTimer > 0) return;
    var sp = ENEMY_SPAWNS[Math.floor(Math.random() * ENEMY_SPAWNS.length)];
    var x = aligned(sp.c), y = aligned(sp.r);
    if (rectBlocked(x, y, null)) return;
    var st = ENEMY_STYLES[Math.floor(Math.random() * ENEMY_STYLES.length)];
    var e = makeTank({ c: sp.c, r: sp.r, dir: 'down', speed: levelConfig.speed, style: st, fireDelay: levelConfig.fire });
    e.spawnAnim = 0.5;
    enemies.push(e);
    spawnRemaining--;
    spawnTimer = levelConfig.spawnGap;
    updateHud();
  }

  // Босс выходит последним: когда обычные враги уровня закончились.
  // Чем выше «тир» (10-й уровень → 1, 100-й → 10), тем он быстрее и злее.
  function spawnBoss() {
    var tier = Math.min(10, Math.max(1, levelConfig.bossTier || 1));
    var sp = ENEMY_SPAWNS[Math.floor(Math.random() * ENEMY_SPAWNS.length)];
    var x = aligned(sp.c), y = aligned(sp.r);
    if (rectBlocked(x, y, null)) return false;
    var e = makeTank({
      c: sp.c, r: sp.r, dir: 'down',
      speed: Math.min(140, levelConfig.speed * (1.08 + tier * 0.035)),
      style: BOSS_STYLE,
      fireDelay: Math.max(0.3, levelConfig.fire * (0.65 - tier * 0.03)),
      bulletsMax: tier >= 6 ? 3 : 2,
      hp: 3,
      isBoss: true
    });
    e.tier = tier;
    e.spawnAnim = 0.9;
    enemies.push(e);
    bossSpawned = true;
    banner('БОСС');
    sfx('level');
    updateHud();
    return true;
  }

  /* ---------- Уровни ---------- */
  function startLevel(i) {
    levelIndex = i;
    levelConfig = LEVELS[i];
    map = parseMap(levelConfig.map);
    hudIdle = false;
    enemies = [];
    bullets = [];
    particles = [];
    spawnRemaining = levelConfig.total;
    spawnTimer = 0.8;
    baseAlive = true;
    respawnTimer = 0;
    bossSpawned = false;
    player = makeTank({
      c: PLAYER_SPAWN.c, r: PLAYER_SPAWN.r, dir: 'up', speed: PLAYER_SPEED,
      isPlayer: true, style: PLAYER_STYLE, fireDelay: 0.32, bulletsMax: 2, invuln: 2
    });
    state = 'playing';
    hideOverlay();
    banner('УРОВЕНЬ ' + (i + 1));
    updateHud();
  }

  function newGame() {
    if (nickInput) {
      var v = nickInput.value.replace(/\s+/g, ' ').trim();
      if (v) {
        playerName = v.slice(0, 16);
        nickInput.value = playerName;
        saveNick(playerName);
      } else {
        playerName = 'Игрок';
      }
    } else {
      playerName = 'Игрок';
    }
    recalcBest();
    score = 0;
    lives = 3;
    levelIndex = 0;
    baseAlive = true;
    respawnTimer = 0;
    dirStack.length = 0;
    startSession();
    startLevel(0);
  }

  function saveResult() {
    var entry = { name: playerName || 'Игрок', score: score, level: levelIndex + 1, date: fmtDate(new Date()) };
    var list = loadScores();
    var found = false;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].name === entry.name) {
        found = true;
        if (entry.score > (parseInt(list[i].score, 10) || 0)) {
          list[i] = entry;   // новый личный рекорд — обновляем
        }
        // хуже — старый рекорд остаётся
        break;
      }
    }
    if (!found) list.push(entry);
    list.sort(function (a, b) { return (parseInt(b.score, 10) || 0) - (parseInt(a.score, 10) || 0); });
    saveScores(list);
    // Пока идёт запрос к серверу, таблицу не трогаем: её перерисует
    // fetchServerScores(), когда ответит (или goOffline(), если сервера нет).
    if (!serverOnline && !serverPending) {
      currentScores = normalizeScores(list);
      renderScores(currentScores);
    } else if (serverOnline) {
      // Строка «Игрок» в таблице — из кэша: после партии обновляем её сразу.
      // Именной результат появится из серверной таблицы после ответа сервера.
      renderScores(scoresView(currentScores));
    }
    recalcBest();
    updateHud();
    // В базу на сервер уходят только результаты с никнеймом: сервер проверит
    // игровую сессию и правдоподобность очков. Анонимный «Игрок» остаётся
    // в кэше браузера под этим ником.
    if (entry.name !== 'Игрок') postScore(entry);
    updateScoresNote();
  }

  function endGame(title, text) {
    if (state === 'over' || state === 'win') return;
    state = 'over';
    saveResult();
    showOverlay(title, text, 'Играть снова', newGame, { nick: true });
  }
  function winGame() {
    if (state === 'over' || state === 'win') return;
    state = 'win';
    saveResult();
    showOverlay('Победа!', 'Все уровни пройдены. Итоговый счёт: ' + score, 'Играть снова', newGame, { nick: true });
  }

  function respawnPlayer() {
    if (state !== 'playing') return;
    player = makeTank({
      c: PLAYER_SPAWN.c, r: PLAYER_SPAWN.r, dir: 'up', speed: PLAYER_SPEED,
      isPlayer: true, style: PLAYER_STYLE, fireDelay: 0.32, bulletsMax: 2, invuln: 2.2
    });
    updateHud();
  }

  /* ---------- HUD и оверлей ---------- */
  function updateHud() {
    if (hudIdle) {
      setText('hudName', '—');
      setText('hudScore', '—');
      setText('hudBest', '—');
      setText('hudLevel', '—');
      setText('hudEnemies', '—');
      setText('hudLives', '—');
      return;
    }
    setText('hudName', playerName || '—');
    setText('hudScore', score);
    setText('hudBest', best);
    setText('hudLevel', levelIndex + 1);
    // Считаем только живых: убитый танк не должен «висеть» в счётчике.
    var alive = 0;
    for (var i = 0; i < enemies.length; i++) if (enemies[i].alive) alive++;
    setText('hudEnemies', Math.max(0, spawnRemaining) + alive);
    setText('hudLives', Math.max(0, lives));
  }

  var overlay = document.getElementById('overlay');
  var ovTitle = document.getElementById('ovTitle');
  var ovText = document.getElementById('ovText');
  var ovBtn = document.getElementById('ovBtn');
  var nickField = document.getElementById('nickField');
  var nickInput = document.getElementById('nickInput');
  var bannerEl = document.getElementById('banner');
  var bannerTimer = null;

  function showOverlay(title, text, btnLabel, handler, opts) {
    opts = opts || {};
    if (!overlay) return;
    if (ovTitle) ovTitle.textContent = title;
    if (ovText) ovText.textContent = text;
    if (ovBtn) { ovBtn.textContent = btnLabel; ovBtn.onclick = handler; }
    if (nickField) nickField.style.display = opts.nick ? '' : 'none';
    if (opts.nick && nickInput && !nickInput.value) nickInput.value = playerName || loadNick();
    overlay.classList.remove('hidden');
  }
  function hideOverlay() { if (overlay) overlay.classList.add('hidden'); }
  function banner(text) {
    if (!bannerEl) return;
    bannerEl.textContent = text;
    bannerEl.classList.add('show');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { bannerEl.classList.remove('show'); }, 1600);
  }

  function togglePause() {
    if (state === 'playing') {
      state = 'paused';
      dirStack.length = 0;
      showOverlay('Пауза', 'Игра приостановлена.', 'Продолжить', function () { state = 'playing'; hideOverlay(); }, { nick: false });
    } else if (state === 'paused') {
      state = 'playing';
      hideOverlay();
    }
  }

  /* ---------- Отрисовка ---------- */
  function drawGround() {
    ctx.fillStyle = '#05070c';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(255,255,255,.035)';
    ctx.lineWidth = 1;
    for (var i = 1; i < COLS; i++) { ctx.beginPath(); ctx.moveTo(i * TILE + .5, 0); ctx.lineTo(i * TILE + .5, H); ctx.stroke(); }
    for (var j = 1; j < ROWS; j++) { ctx.beginPath(); ctx.moveTo(0, j * TILE + .5); ctx.lineTo(W, j * TILE + .5); ctx.stroke(); }
  }

  function drawBrick(x, y) {
    ctx.fillStyle = '#4a2210';
    ctx.fillRect(x, y, TILE, TILE);
    for (var i = 0; i < 2; i++) {
      for (var j = 0; j < 2; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#c46a2e' : '#a5521f';
        ctx.fillRect(x + i * 20 + 1, y + j * 20 + 1, 18, 18);
      }
    }
  }
  function drawSteel(x, y) {
    ctx.fillStyle = '#323b48';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#7b8ba1';
    ctx.fillRect(x + 2, y + 2, TILE - 4, TILE - 4);
    ctx.fillStyle = '#b7c4d6';
    ctx.fillRect(x + 3, y + 3, TILE - 8, 4);
    ctx.fillStyle = '#556374';
    ctx.fillRect(x + TILE / 2 - 1, y + 6, 2, TILE - 12);
    ctx.fillRect(x + 6, y + TILE / 2 - 1, TILE - 12, 2);
  }
  function drawWater(x, y) {
    ctx.fillStyle = '#0f3557';
    ctx.fillRect(x, y, TILE, TILE);
    var off = Math.sin(waterPhase * 2 + (x + y) * 0.03) * 4;
    ctx.fillStyle = 'rgba(90,170,255,.35)';
    ctx.fillRect(x, y + 9 + off, TILE, 3);
    ctx.fillRect(x, y + 25 + off * 0.5, TILE, 3);
  }
  function drawTree(x, y) {
    ctx.fillStyle = '#0e2a17';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#1f7a3a';
    ctx.fillRect(x + 4, y + 4, 14, 14);
    ctx.fillRect(x + 22, y + 8, 14, 12);
    ctx.fillRect(x + 8, y + 22, 12, 12);
    ctx.fillRect(x + 24, y + 24, 12, 12);
    ctx.fillStyle = '#2f9c4d';
    ctx.fillRect(x + 6, y + 6, 6, 6);
    ctx.fillRect(x + 24, y + 10, 6, 5);
    ctx.fillRect(x + 10, y + 24, 5, 5);
  }
  function drawBase(x, y) {
    ctx.fillStyle = '#0b1119';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#d4a72c';
    ctx.fillRect(x + 10, y + 7, 20, 4);
    ctx.fillRect(x + 8, y + 11, 24, 9);
    ctx.fillRect(x + 11, y + 20, 18, 6);
    ctx.fillRect(x + 15, y + 26, 10, 4);
    ctx.fillStyle = '#ffe08a';
    ctx.fillRect(x + 18, y + 12, 4, 3);
    ctx.fillRect(x + 16, y + 15, 8, 3);
    ctx.fillRect(x + 18, y + 18, 4, 3);
    ctx.fillStyle = '#8a6a1e';
    ctx.fillRect(x + 8, y + 30, 24, 3);
  }
  function drawBaseRuin(x, y) {
    ctx.fillStyle = '#120d0a';
    ctx.fillRect(x, y, TILE, TILE);
    ctx.fillStyle = '#3a2a20';
    ctx.fillRect(x + 8, y + 26, 24, 8);
    ctx.fillRect(x + 12, y + 18, 8, 8);
    ctx.fillRect(x + 22, y + 22, 6, 6);
    ctx.fillStyle = '#7a2a1a';
    ctx.fillRect(x + 14, y + 12, 4, 20);
    ctx.fillRect(x + 22, y + 12, 4, 20);
    ctx.fillRect(x + 10, y + 24, 20, 4);
  }
  function drawTankObj(t) {
    var cx = t.x + TANK / 2, cy = t.y + TANK / 2;
    var ang = t.dir === 'up' ? 0 : t.dir === 'right' ? Math.PI / 2 : t.dir === 'down' ? Math.PI : -Math.PI / 2;
    ctx.save();
    ctx.translate(cx, cy);
    if (t.spawnAnim > 0) {
      ctx.strokeStyle = 'rgba(255,220,120,.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, TANK / 2 + 4 + Math.sin(t.spawnAnim * 20) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.rotate(ang);
    if (t.isBoss) ctx.scale(1.12, 1.12);
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.fillRect(-TANK / 2 + 2, -TANK / 2 + 3, TANK, TANK);
    ctx.fillStyle = t.style.tracks;
    ctx.fillRect(-TANK / 2, -TANK / 2, 7, TANK);
    ctx.fillRect(TANK / 2 - 7, -TANK / 2, 7, TANK);
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    for (var i = -TANK / 2 + 3; i < TANK / 2 - 3; i += 6) {
      ctx.fillRect(-TANK / 2 + 1, i, 5, 2);
      ctx.fillRect(TANK / 2 - 6, i, 5, 2);
    }
    ctx.fillStyle = t.style.hull;
    ctx.fillRect(-TANK / 2 + 7, -TANK / 2 + 3, TANK - 14, TANK - 6);
    ctx.fillStyle = t.style.turret;
    ctx.fillRect(-9, -9, 18, 18);
    ctx.fillStyle = 'rgba(0,0,0,.2)';
    ctx.fillRect(-9, -9, 18, 3);
    ctx.fillStyle = t.style.barrel;
    ctx.fillRect(-2.5, -TANK / 2 - 5, 5, 12);
    if (t.isBoss && t.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.75, t.hitFlash * 2.4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-TANK / 2, -TANK / 2, TANK, TANK);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (t.isBoss) {
      ctx.strokeStyle = 'rgba(255,90,60,.9)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - TANK / 2 - 1, cy - TANK / 2 - 1, TANK + 2, TANK + 2);
      var pipW = 6, pipGap = 3;
      var totalW = t.maxHp * pipW + (t.maxHp - 1) * pipGap;
      var px0 = cx - totalW / 2;
      for (var h = 0; h < t.maxHp; h++) {
        ctx.fillStyle = h < t.hp ? '#ffcd6b' : 'rgba(255,255,255,.18)';
        ctx.fillRect(px0 + h * (pipW + pipGap), cy - TANK / 2 - 12, pipW, 4);
      }
    }
    if (t.invuln > 0 && Math.floor(t.invuln * 8) % 2 === 0) {
      ctx.strokeStyle = 'rgba(140,220,255,.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, TANK / 2 + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  function drawBullet(b) {
    ctx.fillStyle = 'rgba(255,220,140,.22)';
    ctx.beginPath(); ctx.arc(b.x, b.y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = b.isPlayer ? '#eafff0' : '#ffd27a';
    ctx.fillRect(b.x - 4, b.y - 4, 8, 8);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(b.x - 2, b.y - 2, 4, 4);
  }
  function drawParticles() {
    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  function render(ts) {
    waterPhase = ts / 1000;
    drawGround();
    if (map) {
      for (var r = 0; r < ROWS; r++) {
        for (var c = 0; c < COLS; c++) {
          var t = map[r][c], x = c * TILE, y = r * TILE;
          if (t === BRICK) drawBrick(x, y);
          else if (t === STEEL) drawSteel(x, y);
          else if (t === WATER) drawWater(x, y);
        }
      }
    }
    if (baseAlive) drawBase(BASE_C * TILE, BASE_R * TILE);
    else drawBaseRuin(BASE_C * TILE, BASE_R * TILE);

    if (player && player.alive) drawTankObj(player);
    for (var i = 0; i < enemies.length; i++) if (enemies[i].alive) drawTankObj(enemies[i]);
    for (var j = 0; j < bullets.length; j++) if (bullets[j].alive) drawBullet(bullets[j]);

    if (map) {
      for (var r2 = 0; r2 < ROWS; r2++) {
        for (var c2 = 0; c2 < COLS; c2++) {
          if (map[r2][c2] === TREES) drawTree(c2 * TILE, r2 * TILE);
        }
      }
    }
    drawParticles();
  }

  /* ---------- Логика ---------- */
  function update(dt) {
    if (state === 'playing') {
      if (player && player.alive) {
        var d = dirStack[dirStack.length - 1];
        if (d) { player.dir = d; moveTank(player, dt); }
        player.fireCd = Math.max(0, player.fireCd - dt);
        player.invuln = Math.max(0, player.invuln - dt);
      }
      if (respawnTimer > 0) {
        respawnTimer -= dt;
        if (respawnTimer <= 0) { respawnTimer = 0; respawnPlayer(); }
      }
      spawnTick(dt);
      for (var i = 0; i < enemies.length; i++) updateEnemy(enemies[i], dt);
      enemies = enemies.filter(function (e) { return e.alive; });
      updateHud();
      updateBullets(dt);
      updateParticles(dt);
      var aliveCount = 0;
      for (var k = 0; k < enemies.length; k++) if (enemies[k].alive) aliveCount++;
      // На «боссовом» уровне последним выходит босс.
      if (levelConfig.boss && !bossSpawned && spawnRemaining <= 0 && aliveCount === 0) {
        if (spawnBoss()) aliveCount = 1;
      }
      if (state === 'playing' && spawnRemaining <= 0 && aliveCount === 0 &&
          (!levelConfig.boss || bossSpawned)) {
        state = 'levelclear';
        levelClearTimer = 1.3;
        banner('УРОВЕНЬ ПРОЙДЕН');
        sfx('level');
      }
    } else if (state === 'levelclear') {
      updateParticles(dt);
      levelClearTimer -= dt;
      if (levelClearTimer <= 0) {
        var next = levelIndex + 1;
        if (next >= LEVELS.length) winGame();
        else startLevel(next);
      }
    } else {
      updateParticles(dt);
    }
  }

  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.05) dt = 0.05;
    if (dt < 0) dt = 0;
    update(dt);
    render(ts);
    requestAnimationFrame(frame);
  }

  /* ---------- Ввод ---------- */
  function pressDir(d) {
    if (dirStack.indexOf(d) < 0) dirStack.push(d);
    if (state === 'playing' && player && player.alive) player.dir = d;
  }
  function releaseDir(d) {
    var i = dirStack.indexOf(d);
    if (i >= 0) dirStack.splice(i, 1);
  }

  document.addEventListener('keydown', function (e) {
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') {
      if (e.key === 'Enter') {
        if (state === 'ready' || state === 'over' || state === 'win') { if (ovBtn) ovBtn.click(); }
        else if (state === 'paused') { state = 'playing'; hideOverlay(); }
      }
      return;
    }
    var k = e.key;
    var dir = KEY_DIR[k];
    var gameKey = dir || k === ' ' || k === 'Enter' || k === 'p' || k === 'P' || k === 'r' || k === 'R';
    if (gameKey && state !== 'over' && state !== 'win') e.preventDefault();

    if (k === ' ' || k === 'Enter') {
      if (state === 'ready') { newGame(); return; }
      if (state === 'playing' && player && player.alive) { fire(player); return; }
    }
    if (k === 'p' || k === 'P') { togglePause(); return; }
    if (k === 'r' || k === 'R') { newGame(); return; }
    if (dir) {
      pressDir(dir);
      if (state === 'playing' && player && player.alive) player.dir = dir;
    }
  });
  document.addEventListener('keyup', function (e) {
    var dir = KEY_DIR[e.key];
    if (dir) releaseDir(dir);
  });
  window.addEventListener('blur', function () {
    dirStack.length = 0;
    if (state === 'playing') togglePause();
  });

  (function bindTouch() {
    var btns = document.querySelectorAll('[data-dir]');
    for (var i = 0; i < btns.length; i++) {
      (function (btn) {
        var d = btn.getAttribute('data-dir');
        function down(ev) { ev.preventDefault(); pressDir(d); }
        function up(ev) { ev.preventDefault(); releaseDir(d); }
        btn.addEventListener('pointerdown', down);
        btn.addEventListener('pointerup', up);
        btn.addEventListener('pointerleave', up);
        btn.addEventListener('pointercancel', up);
        btn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
      })(btns[i]);
    }
    var fireBtn = document.querySelector('[data-fire]');
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        if (state === 'playing' && player && player.alive) fire(player);
      });
      fireBtn.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
    }
  })();

  var pauseBtn = document.getElementById('pauseBtn');
  if (pauseBtn) pauseBtn.addEventListener('click', function () { togglePause(); });
  var restartBtn = document.getElementById('restartBtn');
  if (restartBtn) restartBtn.addEventListener('click', function () { newGame(); });
  var soundBtn = document.getElementById('soundBtn');
  if (soundBtn) {
    soundBtn.addEventListener('click', function () {
      soundOn = !soundOn;
      soundBtn.textContent = 'Звук: ' + (soundOn ? 'вкл' : 'выкл');
      soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
    });
  }

  /* ---------- Старт ---------- */
  function init() {
    best = 0;
    try { localStorage.removeItem('tankcity.best'); } catch (e) {}
    playerName = loadNick();
    map = parseMap(MAPS[0]);
    levelConfig = LEVELS[0];
    spawnRemaining = levelConfig.total;
    baseAlive = true;
    state = 'ready';
    serverOnline = false;
    serverPending = false;
    setText('year', new Date().getFullYear());
    showScoresLoading();
    currentScores = [];
    recalcBest();
    fetchServerScores();
    updateHud();
    showOverlay('Танчики', 'Введите никнейм: с ником результат попадёт в общую таблицу. Без ника сыграете как «Игрок» — результат останется только в этом браузере.', 'Играть', newGame, { nick: true });
    requestAnimationFrame(frame);
  }

  init();
})();
