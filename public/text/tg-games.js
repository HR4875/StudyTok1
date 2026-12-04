/* StudyTok 미니 게임 엔진 — 기다리는 동안 하는 개념 게임 4종
   window.StudyTokGame.mount(el, {game:'A'|'B'|'C'|'D', words, theme:'auto'|'light'|'dark', title, tabs})
   .switch(id) .addWords(list) .setWords(list) .clearWords() .pause() .resume() .setTheme(t) .destroy()
   단어는 '광합성' 같은 문자열이나 '광합성: 빛으로 양분을 만들어요', {w:'광합성', d:'뜻'} 모두 받아요. */
(function () {
  'use strict';

  var FB = '"Pretendard Variable", Pretendard, -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
  var FT = '"Wanted Sans Variable", "Wanted Sans", ' + FB;
  var PH = ['집중', '기억', '복습', '핵심'];
  var H = 300;
  var TAU = Math.PI * 2;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function rr(g, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }
  function fit(g, text, maxW) {
    if (g.measureText(text).width <= maxW) return text;
    var s = text;
    while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1);
    return s + '…';
  }
  function store(k, v) {
    try {
      if (v === undefined) return window.localStorage.getItem(k);
      window.localStorage.setItem(k, String(v));
    } catch (e) { /* 저장소를 못 쓰면 이번 판만 기억해요 */ }
    return null;
  }

  /* ---------- 단어 풀 ---------- */
  function norm(x) {
    if (x == null) return null;
    if (typeof x === 'object') {
      var w0 = String(x.w || x.word || x.term || '').trim();
      return w0 ? { w: w0.slice(0, 24), d: String(x.d || x.def || x.hint || '').trim().slice(0, 60) } : null;
    }
    var s = String(x).trim();
    if (!s) return null;
    var m = s.match(/^(.+?)\s*(?:[:：=]|\s-\s)\s*(.+)$/);
    if (m) return { w: m[1].trim().slice(0, 24), d: m[2].trim().slice(0, 60) };
    return { w: s.slice(0, 24), d: '' };
  }
  function Pool() { this.items = []; this.fresh = []; this.last = []; this.ver = 0; }
  Pool.prototype.add = function (list) {
    if (!Array.isArray(list)) list = [list];
    var added = [];
    for (var i = 0; i < list.length; i++) {
      var it = norm(list[i]);
      if (!it) continue;
      var dup = false;
      for (var j = 0; j < this.items.length; j++) if (this.items[j].w === it.w) { dup = true; if (it.d) this.items[j].d = it.d; break; }
      if (dup) continue;
      this.items.push(it); this.fresh.push(it); added.push(it);
    }
    if (added.length) this.ver++;
    return added;
  };
  Pool.prototype.set = function (list) { this.items = []; this.fresh = []; this.last = []; this.ver++; return this.add(list || []); };
  Pool.prototype.real = function () { return this.items.length > 0; };
  Pool.prototype.pick = function () {
    while (this.fresh.length) {
      var f = this.fresh.shift();
      if (this.items.indexOf(f) >= 0) { this.remember(f.w); return f; }
    }
    var src = this.items.length ? this.items : PH.map(function (w) { return { w: w, d: '', ph: true }; });
    var last = this.last;
    var c = src.filter(function (it) { return last.indexOf(it.w) < 0; });
    if (!c.length) c = src;
    var it2 = c[Math.floor(Math.random() * c.length)];
    this.remember(it2.w);
    return it2;
  };
  Pool.prototype.remember = function (w) {
    this.last.push(w);
    var keep = Math.min(3, Math.max(0, (this.items.length || PH.length) - 1));
    while (this.last.length > keep) this.last.shift();
  };
  Pool.prototype.other = function (w) {
    var c = this.items.filter(function (it) { return it.w !== w; });
    if (!c.length) return '';
    return c[Math.floor(Math.random() * c.length)].w;
  };

  /* ---------- 팔레트 ---------- */
  var PAL = {
    light: {
      card: '#E8F3FF', ink: '#191F28', sub: '#6B7684', blue: '#0A5FC4', blue2: '#3D82D6', pale: '#C9E2FF', soft: '#F2F7FE',
      sun: '#FFD43B', red: '#F04452', white: '#FFFFFF', line: '#D5E3F5',
      runSky: '#064489', runFar: 'rgba(255,255,255,0.09)', runRail: 'rgba(255,255,255,0.35)',
      towSky0: '#DCEBFF', towSky1: '#F7FBFF', towMark: '#9DB3CF',
      board: '#FFFFFF', cellA: '#F4F8FD', cellB: '#FFFFFF',
      airSky0: '#CFE4FF', airSky1: '#F4F9FF', cloud: 'rgba(255,255,255,0.9)', ground: '#B9D3F3',
      floors: [['#0A5FC4', '#FFFFFF'], ['#C9E2FF', '#191F28'], ['#3D82D6', '#FFFFFF'], ['#FFFFFF', '#0A5FC4']]
    },
    dark: {
      card: '#1B2A44', ink: '#F2F4F6', sub: '#B0B8C1', blue: '#4C8EF0', blue2: '#2F6BC4', pale: '#2B4A78', soft: '#16233A',
      sun: '#FFD43B', red: '#F66570', white: '#FFFFFF', line: '#2C3D5C',
      runSky: '#0B2A55', runFar: 'rgba(255,255,255,0.07)', runRail: 'rgba(255,255,255,0.3)',
      towSky0: '#0E1B31', towSky1: '#182A47', towMark: '#5C7497',
      board: '#13203A', cellA: '#172743', cellB: '#13203A',
      airSky0: '#0E1B31', airSky1: '#1D3152', cloud: 'rgba(255,255,255,0.08)', ground: '#2B4A78',
      floors: [['#2F6BC4', '#FFFFFF'], ['#E8F3FF', '#0A3E80'], ['#4C8EF0', '#0B1A30'], ['#21406E', '#FFFFFF']]
    }
  };

  /* ================= A. 개념 러너 ================= */
  function Runner(env) {
    var JH = 96, JT = 0.56, GR = 2 * JH / Math.pow(JT / 2, 2), V0 = GR * JT / 2;
    var DM = 64, RI = 26, UU = 32;
    var BOOK = ['#FFD43B', '#F2F7FE', '#C9E2FF', '#FFFFFF', '#5AA0F2'];
    var s;
    function la(i) { return i === 0 ? H - 26 : H - 108; }
    var self = {
      id: 'A', name: '개념 러너', rule: '책 더미를 넘고 개념을 주워요',
      hint: ['탭해서 점프 · 위아래로 밀어 줄을 바꿔요', '스페이스로 점프 · ↑↓로 줄을 바꿔요'],
      score: 0, over: false,
      reset: function () {
        s = { t: 0, dist: 0, lane: 0, y: la(0), jy: 0, vy: 0, lives: 3, coins: 0, inv: -1, shake: -1,
          nextB: 1.2, nextGate: 2.6, clue: null, clueEnd: -1, gate: null, quiet: -1, books: [], far: [], farN: 0 };
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if (k === 'tap' || (k === 'key' && d === ' ')) jump();
        else if (k === 'swipe' || k === 'dir') { if (d === 'up') lane(1); else if (d === 'down') lane(-1); }
      },
      peek: function () { return s; },
      update: update, draw: draw
    };
    function jump() { if (s.jy <= 0.5 && s.vy <= 0) s.vy = V0; }
    function lane(dd) { s.lane = clamp(s.lane + dd, 0, 1); }
    function speed() {
      var k = Math.min(1.5, Math.pow(1.04, Math.floor(s.t / 10)));
      var slow = (s.clue || (s.gate && !s.gate.done)) ? 0.62 : 1;
      return 300 * k * slow * env.pace;
    }
    function score() { return s.coins * 10 + Math.floor(s.dist / 100); }
    function chipW(text) { env.g.font = '700 15px ' + FB; return Math.min(env.W * 0.62, env.g.measureText(text).width + 28); }
    function newBooks(x, ln) {
      var n = Math.random() < 0.45 ? 3 : 2, b = [], h = 0, w = 0;
      for (var i = 0; i < n; i++) {
        var bh = Math.round(rnd(9, 14)), bw = Math.round(rnd(24, 34));
        b.push({ h: bh, w: bw, dx: Math.round(rnd(-3, 3)), c: BOOK[Math.floor(Math.random() * BOOK.length)] });
        h += bh; w = Math.max(w, bw);
      }
      return { x: x, lane: ln, w: w, h: h, books: b };
    }
    function update(dt) {
      var W = env.W;
      s.t += dt;
      var v = speed(), dx = v * dt;
      s.dist += dx;
      s.y += (la(s.lane) - s.y) * Math.min(1, dt * 14);
      if (Math.abs(la(s.lane) - s.y) < 0.5) s.y = la(s.lane);
      if (s.jy > 0 || s.vy > 0) { s.jy += s.vy * dt; s.vy -= GR * dt; if (s.jy <= 0) { s.jy = 0; s.vy = 0; } }
      var i;
      for (i = 0; i < s.far.length; i++) s.far[i].x -= dx * 0.18;
      while (s.far.length && s.far[0].x < -80) s.far.shift();
      var lastFar = s.far.length ? s.far[s.far.length - 1].x : -999;
      if (lastFar < W - 60) s.far.push({ x: Math.max(W + 10, lastFar + rnd(90, 150)), y: rnd(70, 110), r: rnd(-0.12, 0.12) });
      for (i = 0; i < s.books.length; i++) s.books[i].x -= dx;
      while (s.books.length && s.books[0].x < -60) s.books.shift();
      var calm = s.clue || s.gate || s.t < s.quiet;
      if (s.t >= s.nextB) {
        if (!calm) s.books.push(newBooks(W + 20, Math.random() < 0.7 ? s.lane : 1 - s.lane));
        s.nextB = s.t + rnd(1.1, 2.1);
      }
      if (!s.clue && !s.gate && s.t >= s.nextGate) {
        var it = env.pool.pick();
        var wrong = it.d ? env.pool.other(it.w) : '';
        s.clue = { right: it.w, wrong: wrong, d: wrong ? it.d : '' };
        s.clueEnd = s.t + 1.8;
      }
      if (s.clue && s.t >= s.clueEnd) {
        for (i = s.books.length - 1; i >= 0; i--) if (s.books[i].x > W - v) s.books.splice(i, 1);
        s.gate = { x: W + 40, c: s.clue, rightLane: Math.random() < 0.5 ? 0 : 1, wR: chipW(s.clue.right), wW: s.clue.wrong ? chipW(s.clue.wrong) : 0, done: '', fade: 1 };
        s.quiet = s.t + 0.6; s.clue = null;
      }
      if (s.gate) {
        var gt = s.gate;
        gt.x -= dx;
        if (!gt.done && gt.x <= DM) {
          var ok = s.lane === gt.rightLane;
          gt.done = ok ? 'ok' : 'no';
          var gy = la(gt.rightLane) - 20;
          if (ok) {
            var pts = gt.c.wrong ? 3 : 1;
            s.coins += pts;
            env.toast(gt.c.wrong ? '맞아요 +' + pts * 10 : '개념 하나 주웠어요 +10', 'ok');
            env.burst(gt.x, gy, 14);
          } else {
            env.toast(gt.c.wrong ? '정답은 ' + gt.c.right + '예요' : '다음 개념을 주워 봐요', gt.c.wrong ? 'no' : '');
          }
          s.nextGate = s.t + 5.2;
        }
        if (gt.done) gt.fade -= dt * 2.5;
        if (gt.x < -140 || (gt.done && gt.fade <= 0)) s.gate = null;
      }
      if (s.inv <= s.t) {
        for (i = 0; i < s.books.length; i++) {
          var b = s.books[i];
          if (b.lane !== s.lane || Math.abs(s.y - la(s.lane)) > 12) continue;
          if (DM + RI / 2 - 4 > b.x + 3 && DM - RI / 2 + 4 < b.x + b.w - 3 && s.jy < b.h - 4) {
            s.lives--; s.inv = s.t + 1.2; s.shake = s.t + 0.25;
            if (s.lives <= 0) { self.over = true; env.burst(DM, s.y - 20, 10); }
            break;
          }
        }
      }
      self.score = score();
    }
    function chip(g, x, y, w, text, st) {
      g.fillStyle = st === 'ok' ? env.pal.sun : '#FFFFFF';
      rr(g, x - w / 2, y - 32, w, 32, 16); g.fill();
      if (st !== 'no') { g.strokeStyle = env.pal.sun; g.lineWidth = 3; g.stroke(); }
      g.fillStyle = st === 'ok' ? '#191F28' : '#0A5FC4';
      g.font = '700 15px ' + FB; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(fit(g, text, w - 20), x, y - 15);
    }
    function hero(g, x, footY, ph, air, blink) {
      if (blink) g.globalAlpha = 0.35;
      var top = footY - UU - 6;
      g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
      if (air) { g.moveTo(x + 8, footY - 7); g.lineTo(x + 5, footY - 2); g.moveTo(x + 18, footY - 7); g.lineTo(x + 21, footY - 3); }
      else { var sw = Math.sin(ph) * 4; g.moveTo(x + 9, footY - 7); g.lineTo(x + 9 + sw, footY); g.moveTo(x + 17, footY - 7); g.lineTo(x + 17 - sw, footY); }
      g.stroke();
      g.fillStyle = '#FFFFFF'; g.beginPath();
      g.moveTo(x, top + 4); g.arcTo(x, top, x + 4, top, 4); g.lineTo(x + RI - 8, top); g.lineTo(x + RI, top + 8);
      g.lineTo(x + RI, top + UU - 4); g.arcTo(x + RI, top + UU, x + RI - 4, top + UU, 4); g.lineTo(x + 4, top + UU);
      g.arcTo(x, top + UU, x, top + UU - 4, 4); g.closePath(); g.fill();
      g.fillStyle = '#C9E2FF'; g.beginPath(); g.moveTo(x + RI - 8, top); g.lineTo(x + RI - 8, top + 8); g.lineTo(x + RI, top + 8); g.closePath(); g.fill();
      g.fillStyle = '#0A5FC4';
      g.fillRect(x + 5, top + 17, 16, 2.5); g.fillRect(x + 5, top + 22, 12, 2.5); g.fillRect(x + 5, top + 27, 14, 2.5);
      g.fillStyle = '#191F28'; g.beginPath(); g.arc(x + 15, top + 9, 2.4, 0, TAU); g.fill();
      g.globalAlpha = 1;
    }
    function draw(g) {
      var W = env.W, p = env.pal, i;
      if (!env.reduced && s.shake > s.t) g.translate(rnd(-3, 3), rnd(-2, 2));
      g.fillStyle = p.runSky; g.fillRect(-4, -4, W + 8, H + 8);
      for (i = 0; i < s.far.length; i++) {
        var f = s.far[i];
        g.save(); g.translate(f.x, f.y); g.rotate(f.r);
        g.fillStyle = p.runFar; rr(g, 0, 0, 54, 70, 6); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(9, 14, 30, 3); g.fillRect(9, 24, 36, 3); g.fillRect(9, 34, 24, 3);
        g.restore();
      }
      g.strokeStyle = p.runRail; g.lineWidth = 2; g.setLineDash([10, 10]); g.lineDashOffset = s.dist % 20;
      g.beginPath(); g.moveTo(0, la(1) + 1); g.lineTo(W, la(1) + 1); g.stroke(); g.setLineDash([]);
      g.fillStyle = '#FFFFFF'; g.fillRect(0, la(0), W, 3);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      for (var gx = -(s.dist % 46); gx < W; gx += 46) g.fillRect(gx, la(0) + 10, 14, 2);
      for (i = 0; i < s.books.length; i++) {
        var b = s.books[i], by = la(b.lane);
        for (var k = 0; k < b.books.length; k++) {
          var bk = b.books[k]; by -= bk.h;
          g.fillStyle = bk.c; rr(g, b.x + bk.dx, by, bk.w, bk.h - 1, 3); g.fill();
          g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(b.x + bk.dx + 4, by + 2, 3, bk.h - 5);
        }
      }
      if (s.gate) {
        var gt = s.gate;
        g.globalAlpha = gt.done ? Math.max(0, gt.fade) : 1;
        chip(g, gt.x, la(gt.rightLane) - 4, gt.wR, gt.c.right, gt.done === 'ok' ? 'ok' : '');
        if (gt.c.wrong && gt.done !== 'ok') chip(g, gt.x, la(1 - gt.rightLane) - 4, gt.wW, gt.c.wrong, gt.done === 'no' ? 'no' : '');
        g.globalAlpha = 1;
      }
      hero(g, DM - RI / 2, s.y - s.jy, s.dist / 14, s.jy > 1, s.inv > s.t && Math.floor(s.t * 10) % 2 === 0);
      for (i = 0; i < 3; i++) {
        g.fillStyle = i < s.lives ? '#FF6B76' : 'rgba(255,255,255,0.25)';
        g.beginPath(); g.arc(18 + i * 16, H - 12, 5.5, 0, TAU); g.fill();
      }
      if (s.clue) bubble(g, W, s.clue);
    }
    function bubble(g, W, c) {
      var maxW = W - 32, l1 = c.d ? '이런 뜻의 개념은?' : '이 개념을 주워요', l2 = c.d ? '“' + c.d + '”' : c.right;
      g.font = '800 15px ' + FB;
      var t2 = fit(g, l2, maxW - 28), w = Math.max(g.measureText(t2).width, 120) + 28;
      var by = env.toastOn && env.toastOn() ? 52 : 12; /* the HTML toast sits at the top: the clue steps below it */
      g.fillStyle = '#FFFFFF'; rr(g, W / 2 - w / 2, by, w, 52, 14); g.fill();
      g.fillStyle = '#6B7684'; g.font = '600 12px ' + FB; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(l1, W / 2, by + 17);
      g.fillStyle = '#0A5FC4'; g.font = '800 15px ' + FB; g.fillText(t2, W / 2, by + 36);
    }
    self.reset();
    return self;
  }

  /* ================= B. 개념 탑 ================= */
  function Tower(env) {
    var FH = 36, s;
    function baseW() { return Math.round(Math.min(220, env.W * 0.6)); }
    function groundY() { return H - 22; }
    function topY(i) { return groundY() - (i + 1) * FH; }
    var self = {
      id: 'B', name: '개념 탑', rule: '흔들리는 층을 딱 맞춰 쌓아요',
      hint: ['탭하면 층이 떨어져요 · 딱 맞추면 반짝여요', '스페이스나 클릭으로 층을 떨어뜨려요'],
      score: 0, over: false,
      reset: function () {
        var bw = baseW();
        s = { t: 0, floors: [{ x: env.W / 2 - bw / 2, w: bw, word: '시작', c: 0, glow: 0 }], cam: 0, mover: null, falling: null,
          debris: [], combo: 0, end: -1, wait: 0 };
        s.mover = newMover();
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if (k === 'down' || (k === 'key' && d === ' ') || (k === 'dir' && d === 'down')) drop();
      },
      peek: function () { return s; },
      update: update, draw: draw,
      idle: function (dt) { if (s.mover) s.mover.ph += s.mover.spd * dt * 0.5; },
      onSet: function () { if (s.mover) s.mover.word = env.pool.pick().w; }
    };
    function top() { return s.floors[s.floors.length - 1]; }
    function newMover() {
      var n = s.floors.length, it = env.pool.pick();
      return { w: top().w, word: it.w, c: n % 4, ph: Math.random() < 0.5 ? -Math.PI / 2 : Math.PI / 2,
        spd: Math.min(4.4, 1.9 + n * 0.09) * env.pace, born: s.t };
    }
    function moverX(m) {
      var amp = Math.max(10, (env.W - m.w) / 2 - 6);
      return env.W / 2 - m.w / 2 + amp * Math.sin(m.ph);
    }
    function moverY() { return topY(s.floors.length) - 64; }
    function drop() {
      if (!s.mover || s.falling || s.end > 0) return;
      var m = s.mover;
      s.falling = { x: moverX(m), w: m.w, word: m.word, c: m.c, y: moverY(), vy: 120 };
      s.mover = null;
    }
    function land(f) {
      var tp = top(), l = Math.max(f.x, tp.x), r = Math.min(f.x + f.w, tp.x + tp.w), ov = r - l;
      var y = topY(s.floors.length);
      if (ov <= 2) {
        s.debris.push({ x: f.x, y: y, w: f.w, c: f.c, word: f.word, vx: f.x < tp.x ? -60 : 60, vy: 0, a: 0, va: f.x < tp.x ? -2 : 2 });
        s.end = s.t + 0.7;
        env.toast('아쉬워요! ' + (s.floors.length - 1) + '층까지 쌓았어요', '');
        return;
      }
      var dx = f.x - tp.x, nf;
      if (Math.abs(dx) <= 5) {
        s.combo++;
        var w = tp.w, x = tp.x;
        if (s.combo >= 2 && w < baseW()) { var grow = Math.min(8, baseW() - w); x -= grow / 2; w += grow; }
        nf = { x: x, w: w, word: f.word, c: f.c, glow: 1 };
        self.score += 2;
        env.float(x + w / 2, y + s.cam - 8, s.combo >= 2 ? '딱 맞아요 ×' + s.combo : '딱 맞아요 +2', 'sun');
        env.burst(x + w / 2, y + s.cam + FH / 2, 12);
      } else {
        s.combo = 0;
        nf = { x: l, w: ov, word: f.word, c: f.c, glow: 0 };
        var cutX = f.x < l ? f.x : r, cutW = f.w - ov;
        s.debris.push({ x: cutX, y: y, w: cutW, c: f.c, word: '', vx: f.x < l ? -70 : 70, vy: -40, a: 0, va: f.x < l ? -2.5 : 2.5 });
        self.score += 1;
      }
      s.floors.push(nf);
      var n = s.floors.length - 1;
      if (n % 10 === 0) { env.toast(n + '층 올렸어요!', 'ok'); env.confetti(); }
      else if (n % 5 === 0) env.toast(n + '층이에요', '');
      s.wait = 0.12;
    }
    function update(dt) {
      s.t += dt;
      var i;
      if (s.mover) s.mover.ph += s.mover.spd * dt;
      if (s.falling) {
        var f = s.falling;
        f.vy += 2600 * dt; f.y += f.vy * dt;
        var ty = topY(s.floors.length);
        if (f.y >= ty) { f.y = ty; s.falling = null; land(f); }
      }
      if (!s.mover && !s.falling && s.end < 0) { s.wait -= dt; if (s.wait <= 0) s.mover = newMover(); }
      for (i = s.debris.length - 1; i >= 0; i--) {
        var d = s.debris[i];
        d.vy += 1400 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.a += d.va * dt;
        if (d.y + s.cam > H + 120) s.debris.splice(i, 1);
      }
      for (i = Math.max(0, s.floors.length - 4); i < s.floors.length; i++) if (s.floors[i].glow > 0) s.floors[i].glow = Math.max(0, s.floors[i].glow - dt * 1.6);
      var want = Math.max(0, s.floors.length * FH - H * 0.42);
      s.cam += (want - s.cam) * Math.min(1, dt * 6);
      if (s.end > 0 && s.t >= s.end) self.over = true;
    }
    function block(g, x, y, w, c, word, glow) {
      var p = env.pal, col = p.floors[c % 4];
      g.fillStyle = col[0]; rr(g, x, y, w, FH - 2, 7); g.fill();
      if (col[0] === '#FFFFFF' || col[0] === '#E8F3FF') { g.strokeStyle = p.line; g.lineWidth = 1.5; g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(x + 6, y + FH - 7, w - 12, 2);
      if (glow > 0) {
        g.globalAlpha = glow; g.strokeStyle = p.sun; g.lineWidth = 4; rr(g, x - 2, y - 2, w + 4, FH + 2, 9); g.stroke(); g.globalAlpha = 1;
      }
      if (!word) return;
      g.textBaseline = 'middle';
      var fs = 15; g.font = '800 15px ' + FB;
      var tw = g.measureText(word).width;
      if (tw > w - 14) { fs = 13; g.font = '800 13px ' + FB; tw = g.measureText(word).width; }
      if (tw <= w - 14) {
        g.fillStyle = col[1]; g.textAlign = 'center'; g.fillText(word, x + w / 2, y + FH / 2 - 1);
      } else {
        var left = x, right = env.W - (x + w);
        g.font = '700 13px ' + FB; g.fillStyle = p.sub;
        if (right >= left) { g.textAlign = 'left'; g.fillText(fit(g, word, right - 14), x + w + 8, y + FH / 2 - 1); }
        else { g.textAlign = 'right'; g.fillText(fit(g, word, left - 14), x - 8, y + FH / 2 - 1); }
      }
    }
    function draw(g) {
      var W = env.W, p = env.pal, cam = s.cam, i;
      var gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, p.towSky0); gr.addColorStop(1, p.towSky1);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      g.font = '700 12px ' + FB; g.textAlign = 'left'; g.textBaseline = 'bottom';
      for (var m = 5; m < s.floors.length + 12; m += 5) {
        var my = topY(m) + FH + cam;
        if (my < -10 || my > H + 10) continue;
        g.strokeStyle = p.towMark; g.globalAlpha = 0.5; g.lineWidth = 1; g.setLineDash([4, 6]);
        g.beginPath(); g.moveTo(0, my); g.lineTo(W, my); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.fillStyle = p.towMark; g.fillText(m + '층', 8, my - 3);
      }
      var gy = groundY() + cam;
      if (gy < H) { g.fillStyle = p.pale; g.fillRect(0, gy, W, H - gy); g.fillStyle = p.blue; g.fillRect(0, gy, W, 3); }
      for (i = 0; i < s.floors.length; i++) {
        var y = topY(i) + cam;
        if (y > H || y < -FH) continue;
        var f = s.floors[i];
        block(g, f.x, y, f.w, f.c, f.word, f.glow);
      }
      for (i = 0; i < s.debris.length; i++) {
        var d = s.debris[i];
        g.save(); g.translate(d.x + d.w / 2, d.y + cam + FH / 2); g.rotate(d.a); g.globalAlpha = 0.85;
        block(g, -d.w / 2, -FH / 2, d.w, d.c, '', 0); g.restore();
      }
      var mv = s.mover, fl = s.falling;
      if (mv || fl) {
        var bx = mv ? moverX(mv) : fl.x, bw = mv ? mv.w : fl.w, by = (mv ? moverY() : fl.y) + cam;
        if (mv) {
          g.strokeStyle = p.sub; g.lineWidth = 2; g.beginPath(); g.moveTo(W / 2, -4); g.lineTo(bx + bw / 2, by); g.stroke();
          g.fillStyle = p.sub; g.beginPath(); g.arc(bx + bw / 2, by, 3.5, 0, TAU); g.fill();
          var ty = topY(s.floors.length) + cam;
          g.globalAlpha = 0.18; g.fillStyle = p.blue; g.fillRect(bx, ty, bw, FH - 2); g.globalAlpha = 1;
        }
        block(g, bx, by, bw, mv ? mv.c : fl.c, mv ? mv.word : fl.word, 0);
      }
    }
    self.reset();
    return self;
  }

  /* ================= C. 단어 뱀 ================= */
  function Snake(env) {
    var s;
    var D = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
    function chunks(word) {
      var t = word.replace(/\s+/g, '');
      var n = t.length;
      if (n <= 4) return t.split('');
      var size = Math.max(1, Math.min(2, Math.ceil(n / 4))), out = []; /* at most 2 letters fit one cell at 12px */
      for (var i = 0; i < n; i += size) out.push(t.slice(i, i + size));
      out = out.slice(0, 6);
      if (n > 12) out[5] = out[5].slice(0, 1) + '…';
      return out;
    }
    var self = {
      id: 'C', name: '단어 뱀', rule: '개념을 먹고 길어져요. 내 꼬리는 피해요',
      hint: ['밀어서 방향을 바꿔요 · 왼쪽·오른쪽 탭으로도 돌아요', '화살표나 WASD로 방향을 바꿔요'],
      score: 0, over: false, fwdStart: true,
      reset: function () {
        var cols = Math.max(9, Math.floor(env.W / 30)), rows = Math.max(8, Math.floor(H / 30));
        var my = Math.floor(rows / 2);
        s = { t: 0, cols: cols, rows: rows, pos: [[3, my], [2, my], [1, my]], prev: null, lab: ['', '', ''],
          dir: [1, 0], q: [], acc: 0, iv: 0.2, grow: [], foods: [], eaten: 0, end: -1, bite: null };
        s.prev = s.pos.map(function (p) { return p.slice(); });
        spawn(); spawn();
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if ((k === 'swipe' || k === 'dir') && D[d]) turnTo(D[d]);
        else if (k === 'tap') {
          var base = s.q.length ? s.q[s.q.length - 1] : s.dir;
          turnTo(d && d.x < env.W / 2 ? [base[1], -base[0]] : [-base[1], base[0]]);
        }
      },
      onWords: function (added) {
        if (!added.length || self.over) return;
        if (s.foods.length >= 3) s.foods.shift();
        var it = added[added.length - 1], k = env.pool.fresh.indexOf(it);
        if (k >= 0) env.pool.fresh.splice(k, 1);
        spawn(it);
      },
      onSet: function () { for (var i = 0; i < s.foods.length; i++) s.foods[i].it = env.pool.pick(); },
      peek: function () { return s; },
      update: update, draw: draw
    };
    function turnTo(v) {
      var base = s.q.length ? s.q[s.q.length - 1] : s.dir;
      if (v[0] === -base[0] && v[1] === -base[1]) return;
      if (v[0] === base[0] && v[1] === base[1]) return;
      if (s.q.length < 3) s.q.push(v);
    }
    function occupied(x, y) {
      for (var i = 0; i < s.pos.length; i++) if (s.pos[i][0] === x && s.pos[i][1] === y) return true;
      for (var j = 0; j < s.foods.length; j++) if (s.foods[j].x === x && s.foods[j].y === y) return true;
      return false;
    }
    function spawn(item) {
      var it = item || env.pool.pick(), hx = s.pos[0][0], hy = s.pos[0][1];
      for (var tries = 0; tries < 200; tries++) {
        var x = Math.floor(Math.random() * s.cols), y = Math.floor(Math.random() * s.rows);
        if (occupied(x, y)) continue;
        if (Math.abs(x - hx) + Math.abs(y - hy) < 3) continue;
        if (y === 0 && tries < 120) continue;
        s.foods.push({ x: x, y: y, it: it, born: s.t });
        return;
      }
    }
    function step() {
      if (s.q.length) s.dir = s.q.shift();
      var hx = (s.pos[0][0] + s.dir[0] + s.cols) % s.cols, hy = (s.pos[0][1] + s.dir[1] + s.rows) % s.rows;
      var growing = s.grow.length > 0;
      var upto = growing ? s.pos.length : s.pos.length - 1;
      for (var i = 0; i < upto; i++) if (s.pos[i][0] === hx && s.pos[i][1] === hy) {
        s.end = s.t + 0.6; s.bite = [hx, hy];
        env.toast('앗, 꼬리를 물었어요', 'no');
        return;
      }
      s.prev = s.pos.map(function (p) { return p.slice(); });
      s.pos.unshift([hx, hy]);
      if (growing) { s.lab.push(s.grow.shift()); s.prev.push(s.prev[s.prev.length - 1].slice()); }
      else s.pos.pop();
      for (var j = 0; j < s.foods.length; j++) {
        var f = s.foods[j];
        if (f.x === hx && f.y === hy) {
          s.foods.splice(j, 1);
          var parts = chunks(f.it.w);
          for (var k = 0; k < parts.length; k++) s.grow.push(parts[k]);
          s.eaten++; self.score += 10;
          s.iv = Math.max(0.105, 0.2 - s.eaten * 0.006);
          var c = cellXY(hx, hy);
          env.float(c[0], c[1] - 10, f.it.w + ' +10', 'blue');
          env.burst(c[0], c[1], 10);
          if (s.eaten % 5 === 0) { env.toast('단어 ' + s.eaten + '개 먹었어요!', 'ok'); env.confetti(); }
          spawn();
          if (s.foods.length < 2) spawn();
          break;
        }
      }
    }
    function geom() {
      var cs = Math.floor(Math.min(env.W / s.cols, H / s.rows));
      return { cs: cs, ox: Math.floor((env.W - cs * s.cols) / 2), oy: Math.floor((H - cs * s.rows) / 2) };
    }
    function cellXY(x, y) { var q = geom(); return [q.ox + (x + 0.5) * q.cs, q.oy + (y + 0.5) * q.cs]; }
    function update(dt) {
      s.t += dt;
      if (s.end > 0) { if (s.t >= s.end) self.over = true; return; }
      s.acc += dt;
      var iv = s.iv / env.pace;
      while (s.acc >= iv) { s.acc -= iv; step(); if (s.end > 0) break; }
    }
    function draw(g) {
      var W = env.W, p = env.pal, q = geom(), cs = q.cs, i;
      g.fillStyle = p.board; g.fillRect(0, 0, W, H);
      for (var y = 0; y < s.rows; y++) for (var x = 0; x < s.cols; x++) {
        g.fillStyle = (x + y) % 2 ? p.cellA : p.cellB; g.fillRect(q.ox + x * cs, q.oy + y * cs, cs, cs);
      }
      var a = s.end > 0 ? 1 : clamp(s.acc / (s.iv / env.pace), 0, 1);
      for (i = s.pos.length - 1; i >= 0; i--) {
        var cp = s.pos[i], pp = s.prev[i] || cp;
        var px = cp[0], py = cp[1];
        if (Math.abs(cp[0] - pp[0]) <= 1 && Math.abs(cp[1] - pp[1]) <= 1) { px = pp[0] + (cp[0] - pp[0]) * a; py = pp[1] + (cp[1] - pp[1]) * a; }
        var sx = q.ox + px * cs, sy = q.oy + py * cs, lab = s.lab[i];
        g.fillStyle = i === 0 ? p.blue : lab ? p.blue2 : p.pale;
        rr(g, sx + 1.5, sy + 1.5, cs - 3, cs - 3, i === 0 ? 9 : 7); g.fill();
        if (lab) {
          g.fillStyle = '#FFFFFF'; g.font = '800 ' + (lab.length > 1 ? 12 : 15) + 'px ' + FB;
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(fit(g, lab, cs - 2), sx + cs / 2, sy + cs / 2 + 1);
        }
        if (i === 0) {
          var d = s.q.length && s.end < 0 ? s.dir : s.dir, cx = sx + cs / 2, cy = sy + cs / 2;
          var ex = d[0] * 5, ey = d[1] * 5, nx = -d[1] * 5, ny = d[0] * 5;
          g.fillStyle = '#FFFFFF';
          g.beginPath(); g.arc(cx + ex + nx, cy + ey + ny, 3.2, 0, TAU); g.arc(cx + ex - nx, cy + ey - ny, 3.2, 0, TAU); g.fill();
          g.fillStyle = '#191F28';
          g.beginPath(); g.arc(cx + ex * 1.2 + nx, cy + ey * 1.2 + ny, 1.6, 0, TAU); g.arc(cx + ex * 1.2 - nx, cy + ey * 1.2 - ny, 1.6, 0, TAU); g.fill();
        }
      }
      if (s.bite) {
        var bc = cellXY(s.bite[0], s.bite[1]);
        g.strokeStyle = p.red; g.lineWidth = 3; g.beginPath(); g.arc(bc[0], bc[1], cs * 0.62, 0, TAU); g.stroke();
      }
      for (i = 0; i < s.foods.length; i++) {
        var f = s.foods[i], c = cellXY(f.x, f.y), age = s.t - f.born;
        var pop = env.reduced ? 1 : Math.min(1, age * 4), pulse = env.reduced ? 0 : Math.sin(s.t * 5 + i) * 1.2;
        g.fillStyle = p.sun; g.beginPath(); g.arc(c[0], c[1], (cs * 0.34 + pulse) * pop, 0, TAU); g.fill();
        g.strokeStyle = '#E0B000'; g.lineWidth = 2; g.stroke();
        g.font = '800 13px ' + FB;
        var txt = fit(g, f.it.w, 120), tw = g.measureText(txt).width + 16, th = 22;
        var lx = clamp(c[0] - tw / 2, 4, W - tw - 4), ly = f.y === 0 ? c[1] + cs * 0.5 + 3 : c[1] - cs * 0.5 - th - 3;
        g.globalAlpha = pop;
        g.fillStyle = p.ink; rr(g, lx, ly, tw, th, 11); g.fill();
        g.fillStyle = p.board; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, lx + tw / 2, ly + th / 2 + 1);
        g.globalAlpha = 1;
      }
    }
    self.reset();
    return self;
  }

  /* ================= D. 종이비행기 ================= */
  function Plane(env) {
    var GRAV = 820, THR = 1950, IMP = -230, VMAX = 380, PW = 46, PX = 0.3;
    var s;
    var self = {
      id: 'D', name: '종이비행기', rule: '연필 사이로 날고 개념 별을 모아요',
      hint: ['누르고 있으면 올라가요 · 떼면 내려가요', '스페이스나 ↑를 누르고 있으면 올라가요'],
      score: 0, over: false, fwdStart: true,
      reset: function () {
        s = { t: 0, y: H * 0.42, vy: 0, hold: false, pil: [], stars: [], passed: 0, trail: [], clouds: [], end: -1, lastGap: H * 0.45, dist: 0 };
        for (var i = 0; i < 4; i++) s.clouds.push({ x: rnd(0, env.W), y: rnd(20, H - 90), w: rnd(50, 90) });
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if (k === 'down' || (k === 'key' && d === ' ') || (k === 'keydir' && d === 'up')) { s.hold = true; s.vy = Math.min(s.vy, IMP); }
        else if (k === 'up' || (k === 'keyup' && (d === ' ' || d === 'up'))) s.hold = false;
      },
      onWords: function () {},
      peek: function () { return s; },
      update: update, draw: draw,
      idle: function (dt) { s.t += dt; }
    };
    function speed() { return (130 + Math.min(70, s.passed * 3)) * env.pace; }
    function gapH() { return Math.max(118, 156 - s.passed * 2); }
    function spawnPillar(x) {
      var gh = gapH(), lo = 34 + gh / 2, hi = H - 36 - gh / 2;
      var gy = clamp(s.lastGap + rnd(-110, 110), lo, hi);
      s.lastGap = gy;
      s.pil.push({ x: x, gy: gy, gh: gh, word: env.pool.pick().w, done: false });
      if (Math.random() < 0.6) {
        var it = env.pool.pick();
        s.stars.push({ x: x + PW + 100, y: clamp(gy + rnd(-60, 60), 40, H - 60), word: it.w, got: false, ph: rnd(0, 6) });
      }
    }
    function hitRect(cx, cy, r, x, y, w, h) {
      var nx = clamp(cx, x, x + w), ny = clamp(cy, y, y + h);
      return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) < r * r;
    }
    function update(dt) {
      var W = env.W, i;
      s.t += dt;
      if (s.end > 0) {
        s.vy = Math.min(VMAX * 1.5, s.vy + GRAV * 1.4 * dt); s.y = Math.min(H - 20, s.y + s.vy * dt);
        if (s.t >= s.end) self.over = true;
        return;
      }
      s.vy += (GRAV - (s.hold ? THR : 0)) * dt;
      s.vy = clamp(s.vy, -VMAX, VMAX);
      s.y += s.vy * dt;
      if (s.y < 16) { s.y = 16; s.vy = Math.max(0, s.vy); }
      var v = speed(), dx = v * dt, px = W * PX;
      s.dist += dx;
      for (i = 0; i < s.clouds.length; i++) { var c = s.clouds[i]; c.x -= dx * 0.3; if (c.x + c.w < 0) { c.x = W + rnd(10, 80); c.y = rnd(20, H - 90); } }
      s.trail.push([px - 12, s.y + 3]);
      if (s.trail.length > 14) s.trail.shift();
      for (i = 0; i < s.trail.length; i++) s.trail[i][0] -= dx;
      for (i = 0; i < s.pil.length; i++) s.pil[i].x -= dx;
      for (i = 0; i < s.stars.length; i++) s.stars[i].x -= dx;
      while (s.pil.length && s.pil[0].x < -PW - 10) s.pil.shift();
      while (s.stars.length && s.stars[0].x < -60) s.stars.shift();
      var last = s.pil.length ? s.pil[s.pil.length - 1].x : -999;
      if (last < W - 210) spawnPillar(Math.max(W + 20, last + 210));
      if (s.dist < 120 && !s.pil.length) { /* 처음엔 잠깐 비워 둬요 */ }
      var crash = s.y > H - 22;
      for (i = 0; i < s.pil.length; i++) {
        var p = s.pil[i], top = p.gy - p.gh / 2, bot = p.gy + p.gh / 2;
        if (!p.done && p.x + PW < px - 10) {
          p.done = true; s.passed++; self.score += 1;
          if (s.passed % 10 === 0) { env.toast(s.passed + '개 통과했어요!', 'ok'); env.confetti(); }
        }
        if (hitRect(px, s.y, 9, p.x, -10, PW, top - 18 + 10) || hitRect(px, s.y, 9, p.x + PW * 0.3, top - 18, PW * 0.4, 18) ||
            hitRect(px, s.y, 9, p.x, bot + 18, PW, H) || hitRect(px, s.y, 9, p.x + PW * 0.3, bot, PW * 0.4, 18)) crash = true;
      }
      for (i = 0; i < s.stars.length; i++) {
        var st = s.stars[i];
        if (!st.got && Math.abs(st.x - px) < 22 && Math.abs(st.y - s.y) < 24) {
          st.got = true; self.score += 3;
          env.float(st.x, st.y - 18, st.word + ' +3', 'sun');
          env.burst(st.x, st.y, 12);
        }
      }
      if (crash) { s.end = s.t + 0.7; s.hold = false; env.burst(px, s.y, 10); env.toast('쿵! ' + s.passed + '개 통과했어요', ''); }
    }
    function pencil(g, x, y0, y1, tipDown, word) {
      var p = env.pal, len = Math.abs(y1 - y0), tip = 18;
      var bodyTop = tipDown ? y0 : y0 + tip, bodyH = len - tip;
      g.fillStyle = p.blue; g.fillRect(x, bodyTop, PW, bodyH);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + PW * 0.36, bodyTop, PW * 0.28, bodyH);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + PW - 6, bodyTop, 6, bodyH);
      g.fillStyle = '#F3D9AE'; g.beginPath();
      if (tipDown) { g.moveTo(x, y1 - tip); g.lineTo(x + PW, y1 - tip); g.lineTo(x + PW / 2, y1); }
      else { g.moveTo(x, y0 + tip); g.lineTo(x + PW, y0 + tip); g.lineTo(x + PW / 2, y0); }
      g.closePath(); g.fill();
      g.fillStyle = '#191F28'; g.beginPath();
      if (tipDown) { g.moveTo(x + PW / 2 - 6, y1 - 6); g.lineTo(x + PW / 2 + 6, y1 - 6); g.lineTo(x + PW / 2, y1); }
      else { g.moveTo(x + PW / 2 - 6, y0 + 6); g.lineTo(x + PW / 2 + 6, y0 + 6); g.lineTo(x + PW / 2, y0); }
      g.closePath(); g.fill();
      if (word && bodyH > 34) {
        g.font = '800 13px ' + FB;
        var t = fit(g, word, 110), tw = g.measureText(t).width + 16, ty = tipDown ? bodyTop + bodyH - 34 : bodyTop + 10;
        var tx = clamp(x + PW / 2 - tw / 2, 4, env.W - tw - 4);
        g.fillStyle = p.ink; rr(g, tx, ty, tw, 22, 11); g.fill();
        g.fillStyle = p.board; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, tx + tw / 2, ty + 12);
      }
    }
    function star(g, x, y, r) {
      g.beginPath();
      for (var i = 0; i < 10; i++) {
        var rr2 = i % 2 ? r * 0.48 : r, a = -Math.PI / 2 + i * Math.PI / 5;
        g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2);
      }
      g.closePath();
    }
    function draw(g) {
      var W = env.W, p = env.pal, i, px = W * PX;
      var gr = g.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, p.airSky0); gr.addColorStop(1, p.airSky1);
      g.fillStyle = gr; g.fillRect(0, 0, W, H);
      for (i = 0; i < s.clouds.length; i++) {
        var c = s.clouds[i];
        g.fillStyle = p.cloud; rr(g, c.x, c.y, c.w, 22, 11); g.fill(); rr(g, c.x + c.w * 0.2, c.y - 10, c.w * 0.45, 22, 11); g.fill();
      }
      g.fillStyle = p.ground; g.fillRect(0, H - 14, W, 14);
      g.fillStyle = 'rgba(255,255,255,0.35)';
      for (var gx = -(s.dist % 30); gx < W; gx += 30) g.fillRect(gx, H - 8, 12, 2);
      for (i = 0; i < s.pil.length; i++) {
        var pl = s.pil[i], top = pl.gy - pl.gh / 2, bot = pl.gy + pl.gh / 2;
        pencil(g, pl.x, -4, top, true, '');
        pencil(g, pl.x, bot, H - 14, false, pl.word);
      }
      for (i = 0; i < s.stars.length; i++) {
        var st = s.stars[i];
        if (st.got) continue;
        var bob = env.reduced ? 0 : Math.sin(s.t * 3 + st.ph) * 3;
        g.fillStyle = p.sun; star(g, st.x, st.y + bob, 12); g.fill();
        g.strokeStyle = '#E0B000'; g.lineWidth = 1.5; g.stroke();
        g.font = '800 13px ' + FB; var tw = g.measureText(st.word).width + 14;
        g.fillStyle = p.ink; rr(g, st.x - tw / 2, st.y + bob + 16, tw, 20, 10); g.fill();
        g.fillStyle = p.board; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(st.word, st.x, st.y + bob + 27);
      }
      g.fillStyle = p.blue; g.globalAlpha = 0.35;
      for (i = 0; i < s.trail.length; i += 2) { g.beginPath(); g.arc(s.trail[i][0], s.trail[i][1], 1.6, 0, TAU); g.fill(); }
      g.globalAlpha = 1;
      var ang = s.end > 0 ? Math.min(1.2, (s.t - s.end + 0.7) * 3) : clamp(s.vy / 520, -0.5, 0.6);
      if (!s.hold && s.end < 0 && !env.reduced && Math.abs(s.vy) < 40) ang += Math.sin(s.t * 4) * 0.04;
      g.save(); g.translate(px, s.y); g.rotate(ang);
      g.fillStyle = '#FFFFFF'; g.strokeStyle = '#0A5FC4'; g.lineWidth = 2; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(18, 0); g.lineTo(-16, -11); g.lineTo(-8, 0); g.lineTo(-16, 9); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#C9E2FF'; g.beginPath(); g.moveTo(18, 0); g.lineTo(-8, 0); g.lineTo(-16, 9); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    self.reset();
    return self;
  }

  var MAKERS = { A: Runner, B: Tower, C: Snake, D: Plane };
  var ORDER = ['A', 'B', 'C', 'D'];
  var NAMES = { A: '개념 러너', B: '개념 탑', C: '단어 뱀', D: '종이비행기' };

  /* ---------- 인스턴스 ---------- */
  var registry = [], current = null;

  function Inst(el, opts) {
    var me = this;
    this.el = el;
    this.opts = opts || {};
    this.pool = new Pool();
    if (this.opts.words) this.pool.set(this.opts.words);
    this.reduced = false;
    try { this.mqReduce = window.matchMedia('(prefers-reduced-motion: reduce)'); this.reduced = this.mqReduce.matches; } catch (e) { this.mqReduce = null; }
    try { this.coarse = window.matchMedia('(pointer: coarse)').matches; } catch (e2) { this.coarse = false; }
    try { this.mqDark = window.matchMedia('(prefers-color-scheme: dark)'); } catch (e3) { this.mqDark = null; }
    this.theme = this.opts.theme || 'auto';
    this.recs = {};
    this.fx = { parts: [], floats: [] };
    this.W = 340; this.dpr = 1;
    this.alive = true;

    var root = document.createElement('div');
    root.className = 'stg';
    root.innerHTML =
      (this.opts.title === false ? '' : '<p class="stg-title">' + esc(this.opts.title || '기다리는 동안 한 판 해볼까요?') + '</p>') +
      (this.opts.tabs === false ? '' : '<div class="stg-tabs" role="tablist" aria-label="게임 고르기">' + ORDER.map(function (id) {
        return '<button type="button" role="tab" class="stg-tab" data-g="' + id + '" aria-selected="false"><b>' + id + '</b><span>' + NAMES[id] + '</span></button>';
      }).join('') + '</div>') +
      '<div class="stg-hud"><span class="stg-name"></span><span class="stg-stat">점수 <b class="stg-score">0</b></span>' +
      '<span class="stg-stat dim">최고 <b class="stg-best">0</b></span><button type="button" class="stg-rest" aria-pressed="false">쉬기</button></div>' +
      '<div class="stg-stage"><canvas class="stg-cv" tabindex="0"></canvas>' +
      '<div class="stg-veil"><div class="stg-vc"><b class="stg-vt"></b><span class="stg-vs"></span><button type="button" class="stg-btn"></button></div></div>' +
      '<div class="stg-toast" aria-live="polite"></div></div>' +
      '<p class="stg-hint"></p>';
    el.appendChild(root);
    this.root = root;
    this.cv = root.querySelector('.stg-cv');
    this.g = this.cv.getContext('2d');
    this.$ = function (q) { return root.querySelector(q); };
    this.applyTheme();

    this.env = {
      g: this.g, W: this.W, pool: this.pool, pal: this.pal, reduced: this.reduced, pace: this.reduced ? 0.85 : 1,
      toast: function (t, k) { me.toast(t, k); },
      burst: function (x, y, n) { me.burst(x, y, n); },
      float: function (x, y, t, c) { me.float(x, y, t, c); },
      confetti: function () { me.confetti(); },
      toastOn: function () { return performance.now() < (me.toastUntil || 0); }
    };

    var saved = store('studytok.game.last');
    var first = this.opts.game || (ORDER.indexOf(saved) >= 0 ? saved : 'A');
    this.active = null;

    // 입력
    var ptr = null;
    function pos(e) { var r = me.cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (me.W / r.width), y: (e.clientY - r.top) * (H / r.height) }; }
    this.on(this.cv, 'pointerdown', function (e) {
      current = me;
      if (e.button != null && e.button > 0) return;
      try { me.cv.focus({ preventScroll: true }); } catch (x0) { /* 무시 */ }
      try { me.cv.setPointerCapture(e.pointerId); } catch (x) { /* 무시 */ }
      ptr = { id: e.pointerId, x: e.clientX, y: e.clientY, used: false };
      var rec = me.rec();
      if (rec.st !== 'play') {
        if (me.tryStart(rec) && rec.g.fwdStart) rec.g.press('down', pos(e));
        ptr.used = true;
        e.preventDefault();
        return;
      }
      rec.g.press('down', pos(e));
      e.preventDefault();
    });
    this.on(this.cv, 'pointermove', function (e) {
      if (!ptr || ptr.id !== e.pointerId || ptr.used) return;
      var dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) > 24) {
        ptr.used = true;
        var rec = me.rec();
        if (rec.st === 'play') rec.g.press('swipe', Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      }
    });
    function up(e) {
      var rec = me.rec();
      if (ptr && ptr.id === e.pointerId && !ptr.used && rec.st === 'play') rec.g.press('tap', pos(e));
      if (rec.st === 'play' || rec.g.fwdStart) rec.g.press('up');
      ptr = null;
    }
    this.on(this.cv, 'pointerup', up);
    this.on(this.cv, 'pointercancel', function () { ptr = null; me.rec().g.press('up'); });
    this.on(this.cv, 'contextmenu', function (e) { e.preventDefault(); });
    this.on(root, 'pointerdown', function () { current = me; });
    /* a tap anywhere outside the game hands the keyboard back to the page */
    this.on(document, 'pointerdown', function (e) { if (current === me && !root.contains(e.target)) current = null; }, true);
    /* finger taps act on pointerup (a tap right after a canvas swipe sometimes gets no click); click stays for mouse and keyboard */
    function tapOrClick(node, fn) {
      var tapT = 0, downAt = null;
      me.on(node, 'pointerdown', function (e) { downAt = e.pointerType !== 'mouse' ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null; });
      me.on(node, 'pointerup', function (e) {
        if (!downAt || downAt.id !== e.pointerId || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12) { downAt = null; return; }
        downAt = null; tapT = performance.now(); fn(e);
      });
      me.on(node, 'click', function (e) { if (performance.now() - tapT < 400) return; fn(e); });
    }
    tapOrClick(this.$('.stg-btn'), function () { me.tryStart(me.rec(), true); try { me.cv.focus({ preventScroll: true }); } catch (x) { /* 무시 */ } });
    tapOrClick(this.$('.stg-rest'), function () {
      var rec = me.rec();
      if (rec.st === 'play') me.pause(); else if (rec.st === 'pause') me.resume();
    });
    if (this.opts.tabs !== false) tapOrClick(this.$('.stg-tabs'), function (e) {
      var b = e.target.closest && e.target.closest('.stg-tab');
      if (b) { me.switchTo(b.getAttribute('data-g')); current = me; try { me.cv.focus({ preventScroll: true }); } catch (x) { /* 무시 */ } }
    });
    var KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    this.on(window, 'keydown', function (e) {
      if (e.defaultPrevented || current !== me || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!me.shown()) return; /* covered (e.g. by the feed) or off screen: the keys belong to the page */
      var t = e.target;
      if (t && t !== document.body && t !== me.cv && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName)) return;
      if (t && t.isContentEditable) return;
      var rec = me.rec(), k = e.key === ' ' || e.code === 'Space' ? ' ' : KEYS[e.key];
      if (!k) return;
      if (rec.st !== 'play') {
        if (k === ' ' || rec.g.fwdStart) {
          e.preventDefault();
          if (e.repeat) return;
          if (me.tryStart(rec) && rec.g.fwdStart) rec.g.press(k === ' ' ? 'key' : 'keydir', k === ' ' ? ' ' : k), rec.g.press('dir', k);
        }
        return;
      }
      e.preventDefault();
      if (e.repeat) return;
      if (k === ' ') rec.g.press('key', ' ');
      else { rec.g.press('dir', k); rec.g.press('keydir', k); }
    });
    this.on(window, 'keyup', function (e) {
      if (current !== me) return;
      var k = e.key === ' ' || e.code === 'Space' ? ' ' : KEYS[e.key];
      if (k) me.rec().g.press('keyup', k);
    });
    this.on(document, 'visibilitychange', function () {
      if (document.visibilityState === 'hidden') { if (me.rec().st === 'play') me.pause(true); }
      me.last = 0;
    });
    if (this.mqDark) this.onMQ(this.mqDark, function () { if (me.theme === 'auto') me.applyTheme(); });
    if (this.mqReduce) this.onMQ(this.mqReduce, function () { me.reduced = me.env.reduced = me.mqReduce.matches; me.env.pace = me.reduced ? 0.85 : 1; });
    if (typeof ResizeObserver !== 'undefined') { this.ro = new ResizeObserver(function () { me.resize(); }); this.ro.observe(this.cv); }
    else this.on(window, 'resize', function () { me.resize(); });
    if (typeof IntersectionObserver !== 'undefined') {
      this.io = new IntersectionObserver(function (en) { me.visible = en[0].isIntersecting; if (!me.visible && me.rec().st === 'play') me.pause(true); }, { threshold: 0.2 });
      this.io.observe(this.cv);
    }
    try { if (document.fonts && document.fonts.load) { document.fonts.load('800 15px "Pretendard Variable"', '개념'); document.fonts.load('800 16px "Wanted Sans Variable"', '점수'); } } catch (e4) { /* 무시 */ }

    this.resize();
    this.switchTo(first);
    this.last = 0;
    this.frame = requestAnimationFrame(function loop(ts) { if (!me.alive) return; me.tick(ts); me.frame = requestAnimationFrame(loop); });
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  Inst.prototype.on = function (t, ev, fn, o) { t.addEventListener(ev, fn, o); (this.offs || (this.offs = [])).push(function () { t.removeEventListener(ev, fn, o); }); };
  Inst.prototype.onMQ = function (mq, fn) {
    if (mq.addEventListener) { mq.addEventListener('change', fn); (this.offs || (this.offs = [])).push(function () { mq.removeEventListener('change', fn); }); }
  };
  Inst.prototype.rec = function () { return this.recs[this.active]; };
  /* is the canvas really on screen and not covered by something else (checked at most every 400 ms) */
  Inst.prototype.shown = function () {
    var now = performance.now();
    if (this._shownAt && now - this._shownAt < 400) return this._shown;
    this._shownAt = now;
    var ok = false;
    if (this.root.isConnected && this.root.offsetParent !== null && this.visible !== false && document.visibilityState !== 'hidden') {
      var r = this.cv.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
      var x0 = Math.max(0, r.left), x1 = Math.min(vw, r.right), y0 = Math.max(0, r.top), y1 = Math.min(vh, r.bottom);
      if (x1 - x0 > 8 && y1 - y0 > 8) {
        var hit = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
        ok = !!hit && this.root.contains(hit);
      }
    }
    this._shown = ok;
    return ok;
  };
  Inst.prototype.applyTheme = function () {
    var dark = this.theme === 'dark' || (this.theme === 'auto' && this.mqDark && this.mqDark.matches);
    this.pal = dark ? PAL.dark : PAL.light;
    this.root.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (this.env) this.env.pal = this.pal;
    this.dirty = true;
  };
  Inst.prototype.resize = function () {
    var r = this.cv.getBoundingClientRect();
    var w = Math.max(260, Math.round(r.width || 340));
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    if (w === this.W && dpr === this.dpr && this.cv.width) return;
    this.W = w; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(H * dpr);
    if (this.env) this.env.W = w;
    this.dirty = true;
  };
  Inst.prototype.switchTo = function (id) {
    if (!MAKERS[id]) return;
    if (this.active === id) return;
    var old = this.active && this.rec();
    if (old && old.st === 'play') { old.st = 'pause'; old.g.press('up'); }
    this.active = id;
    if (!this.recs[id]) {
      var best = parseInt(store('studytok.game.best.' + id), 10) || 0;
      this.recs[id] = { g: MAKERS[id](this.env), st: 'ready', best: best, overAt: 0 };
    }
    this.fx.parts.length = 0; this.fx.floats.length = 0;
    store('studytok.game.last', id);
    var tabs = this.root.querySelectorAll('.stg-tab');
    for (var i = 0; i < tabs.length; i++) {
      var on = tabs[i].getAttribute('data-g') === id;
      tabs[i].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[i].tabIndex = on ? 0 : -1;
    }
    this.$('.stg-toast').className = 'stg-toast';
    this.cv.setAttribute('aria-label', NAMES[id] + ' 게임. ' + this.rec().g.rule);
    this.ui();
    if (this.opts.onEvent) this.opts.onEvent({ type: 'switch', game: id });
  };
  Inst.prototype.tryStart = function (rec, viaButton) {
    if (rec.st === 'play') return false;
    if (rec.st === 'pause') { rec.st = 'play'; this.ui(); return false; }
    if (rec.st === 'over' && !viaButton && performance.now() - rec.overAt < 450) return false;
    rec.g.reset();
    rec.st = 'play';
    this.fx.parts.length = 0; this.fx.floats.length = 0;
    this.ui();
    if (this.opts.onEvent) this.opts.onEvent({ type: 'start', game: this.active });
    return true;
  };
  Inst.prototype.pause = function (auto) {
    var rec = this.rec();
    if (rec.st !== 'play') return;
    rec.st = 'pause'; rec.g.press('up'); this.ui(auto);
  };
  Inst.prototype.resume = function () {
    var rec = this.rec();
    if (rec.st === 'pause') { rec.st = 'play'; this.last = 0; this.ui(); }
  };
  Inst.prototype.ui = function () {
    var rec = this.rec(), g = rec.g, st = rec.st;
    this.dirty = true; this.settleUntil = performance.now() + 1500; /* let end-of-state motion (crash, debris) finish drawing */
    this.$('.stg-name').textContent = g.name;
    this.$('.stg-score').textContent = g.score;
    this.$('.stg-best').textContent = rec.best;
    this.shownScore = g.score;
    var rest = this.$('.stg-rest');
    rest.hidden = !(st === 'play' || st === 'pause');
    rest.textContent = st === 'pause' ? '계속' : '쉬기';
    rest.setAttribute('aria-pressed', st === 'pause' ? 'true' : 'false');
    this.$('.stg-hint').textContent = g.hint[this.coarse ? 0 : 1];
    var veil = this.$('.stg-veil'), vt = this.$('.stg-vt'), vs = this.$('.stg-vs'), vb = this.$('.stg-btn');
    veil.className = 'stg-veil' + (st === 'play' ? ' off' : ' on') + (st === 'over' ? ' over' : '');
    if (st === 'ready') { vt.textContent = g.name; vs.textContent = g.rule; vb.textContent = this.coarse ? '탭해서 시작' : '시작하기'; }
    else if (st === 'pause') { vt.textContent = '잠깐 쉬고 있어요'; vs.textContent = '이어서 하려면 눌러 주세요'; vb.textContent = '계속하기'; }
    else if (st === 'over') {
      vt.textContent = '괜찮아요! 점수 ' + g.score;
      vs.textContent = rec.newBest ? '최고 점수예요' : '최고 점수 ' + rec.best;
      vb.textContent = '다시 하기';
    }
  };
  Inst.prototype.tick = function (ts) {
    var dt = this.last ? Math.min(0.05, (ts - this.last) / 1000) : 0;
    this.last = ts;
    if (!this.W) return;
    var rec = this.rec(), g = rec.g;
    /* hidden or covered: no work at all (a running game pauses itself) */
    if (!this.shown()) { if (rec.st === 'play') this.pause(true); this.last = 0; return; }
    /* idle (ready / pause / over with nothing moving): draw once, then stop redrawing until something changes */
    var busy = rec.st === 'play' || this.fx.parts.length || this.fx.floats.length || (rec.st === 'ready' && g.idle && !this.reduced) || ts < (this.settleUntil || 0) || this.toastOn();
    if (!busy && !this.dirty) return;
    this.dirty = false;
    if (rec.st === 'play' && dt > 0) {
      g.update(dt);
      if (g.score !== this.shownScore) { this.shownScore = g.score; this.$('.stg-score').textContent = g.score; }
      if (g.over) this.finish(rec);
    } else if (rec.st === 'ready' && g.idle && dt > 0 && !this.reduced) g.idle(dt);
    this.stepFx(dt);
    var c = this.g;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.save(); g.draw(c); c.restore();
    this.drawFx(c);
  };
  Inst.prototype.finish = function (rec) {
    rec.st = 'over'; rec.overAt = performance.now();
    rec.newBest = rec.g.score > rec.best && rec.g.score > 0;
    if (rec.newBest) { rec.best = rec.g.score; store('studytok.game.best.' + this.active, rec.best); this.confetti(); }
    this.ui();
    if (this.opts.onEvent) this.opts.onEvent({ type: 'over', game: this.active, score: rec.g.score, best: rec.best });
  };
  /* 효과 */
  Inst.prototype.burst = function (x, y, n) {
    if (this.reduced) n = Math.min(4, n);
    var cols = ['#FFD43B', '#0A5FC4', '#4C8EF0', '#FFFFFF', '#C9E2FF'];
    for (var i = 0; i < n; i++) {
      var a = rnd(0, TAU), v = rnd(60, 200);
      this.fx.parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: rnd(0.4, 0.8), t: 0, c: cols[i % cols.length], s: rnd(3, 6) });
    }
  };
  Inst.prototype.confetti = function () {
    if (this.reduced) return;
    var cols = ['#FFD43B', '#0A5FC4', '#4C8EF0', '#C9E2FF'];
    for (var i = 0; i < 26; i++) this.fx.parts.push({ x: rnd(0, this.W), y: rnd(-30, -4), vx: rnd(-30, 30), vy: rnd(60, 160), life: rnd(1.1, 1.8), t: 0, c: cols[i % 4], s: rnd(4, 7), spin: rnd(0, 6) });
  };
  Inst.prototype.float = function (x, y, text, c) {
    this.fx.floats.push({ x: x, y: y, text: text, c: c, t: 0, life: 0.9 });
  };
  Inst.prototype.stepFx = function (dt) {
    var i, ps = this.fx.parts, fs = this.fx.floats;
    for (i = ps.length - 1; i >= 0; i--) {
      var p = ps[i]; p.t += dt; p.vy += 300 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.t >= p.life) ps.splice(i, 1);
    }
    for (i = fs.length - 1; i >= 0; i--) { fs[i].t += dt; if (fs[i].t >= fs[i].life) fs.splice(i, 1); }
  };
  Inst.prototype.drawFx = function (g) {
    var i, ps = this.fx.parts, fs = this.fx.floats, p;
    for (i = 0; i < ps.length; i++) {
      p = ps[i]; g.globalAlpha = Math.max(0, 1 - p.t / p.life); g.fillStyle = p.c;
      if (p.spin != null) { g.save(); g.translate(p.x, p.y); g.rotate(p.spin + p.t * 6); g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); }
      else g.fillRect(p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
    }
    g.globalAlpha = 1;
    for (i = 0; i < fs.length; i++) {
      var f = fs[i], k = f.t / f.life, y = f.y - (this.reduced ? 0 : k * 26);
      g.globalAlpha = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
      g.font = '800 14px ' + FT; g.textAlign = 'center'; g.textBaseline = 'middle';
      var tw = g.measureText(f.text).width + 18, x = clamp(f.x, tw / 2 + 4, this.W - tw / 2 - 4);
      g.fillStyle = f.c === 'sun' ? '#FFD43B' : '#0A5FC4'; rr(g, x - tw / 2, y - 12, tw, 24, 12); g.fill();
      g.fillStyle = f.c === 'sun' ? '#191F28' : '#FFFFFF'; g.fillText(f.text, x, y + 1);
    }
    g.globalAlpha = 1;
  };
  Inst.prototype.toastOn = function () { return performance.now() < (this.toastUntil || 0); };
  Inst.prototype.toast = function (text, kind) {
    var t = this.$('.stg-toast');
    t.textContent = text;
    t.className = 'stg-toast show' + (kind ? ' ' + kind : '');
    clearTimeout(this.toastT);
    var me = this;
    this.toastUntil = performance.now() + 1400; this.dirty = true;
    this.toastT = setTimeout(function () { t.className = 'stg-toast' + (kind ? ' ' + kind : ''); me.dirty = true; }, 1400);
  };
  /* 단어 */
  Inst.prototype.addWords = function (list) {
    var added = this.pool.add(list);
    if (!added.length) return added;
    this.dirty = true;
    for (var id in this.recs) if (this.recs[id].g.onWords) this.recs[id].g.onWords(id === this.active ? added : []);
    this.toast('새 개념 도착 · ' + added.map(function (a) { return a.w; }).join(', '), 'new');
    if (this.opts.onEvent) this.opts.onEvent({ type: 'words', added: added.map(function (a) { return a.w; }), count: this.pool.items.length });
    return added;
  };
  Inst.prototype.setWords = function (list) {
    this.pool.set(list);
    this.dirty = true;
    for (var id in this.recs) if (this.recs[id].g.onSet) this.recs[id].g.onSet();
  };
  Inst.prototype.destroy = function () {
    this.alive = false;
    cancelAnimationFrame(this.frame);
    clearTimeout(this.toastT);
    (this.offs || []).forEach(function (f) { f(); });
    if (this.ro) this.ro.disconnect();
    if (this.io) this.io.disconnect();
    if (this.root.parentNode) this.root.parentNode.removeChild(this.root);
    var i = registry.indexOf(this);
    if (i >= 0) registry.splice(i, 1);
    if (current === this) current = registry[registry.length - 1] || null;
  };

  function api(inst) {
    return {
      switch: function (id) { inst.switchTo(String(id).toUpperCase()); },
      addWords: function (l) { return inst.addWords(l).map(function (a) { return a.w; }); },
      setWords: function (l) { inst.setWords(l); },
      clearWords: function () { inst.setWords([]); },
      pause: function () { inst.pause(); },
      resume: function () { inst.resume(); },
      setTheme: function (t) { inst.theme = t || 'auto'; inst.applyTheme(); },
      destroy: function () { inst.destroy(); },
      get game() { return inst.active; },
      _peek: function () { return inst.rec().g.peek(); },
      get state() { var r = inst.rec(); return { game: inst.active, st: r.st, score: r.g.score, best: r.best, words: inst.pool.items.map(function (a) { return a.w; }) }; }
    };
  }
  function cur() { return current || registry[registry.length - 1] || null; }
  function each(fn) { registry.slice().forEach(fn); }

  window.StudyTokArcade = {
    mount: function (el, opts) {
      if (typeof el === 'string') el = document.querySelector(el);
      var inst = new Inst(el, opts);
      registry.push(inst); current = inst;
      inst.api = api(inst);
      return inst.api;
    },
    switch: function (id) { var c = cur(); if (c) c.api.switch(id); },
    addWords: function (list) { var out = []; each(function (i) { out = i.api.addWords(list); }); return out; },
    setWords: function (list) { each(function (i) { i.setWords(list); }); },
    clearWords: function () { each(function (i) { i.setWords([]); }); },
    pause: function () { var c = cur(); if (c) c.pause(); },
    resume: function () { var c = cur(); if (c) c.resume(); },
    setTheme: function (t) { each(function (i) { i.api.setTheme(t); }); },
    destroy: function () { each(function (i) { i.destroy(); }); },
    get state() { var c = cur(); return c ? c.api.state : null; },
    _peek: function () { var c = cur(); return c ? c.api._peek() : null; },
    games: NAMES
  };
})();
