/* StudyTok 미니 게임 엔진 — 기다리는 동안 하는 개념 게임 5종
   window.StudyTokArcade.mount(el, {game:'A'|'B'|'C'|'D'|'E', words, theme:'auto'|'light'|'dark', title, tabs})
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

  /* ---------- A·E 공용: 아이템 · 퀴즈 · 글 상자 ---------- */
  var ITEMS = {
    shield: { t: '방패', c: '#FFD43B', ink: '#191F28', msg: '방패! 4초 동안 안 다쳐요', dur: 4 },
    slow: { t: '천천히', c: '#C9E2FF', ink: '#0A5FC4', msg: '4초 동안 천천히 가요', dur: 4 },
    heart: { t: '목숨+1', c: '#FF6B76', ink: '#FFFFFF', msg: '목숨 하나 더!', dur: 0 },
    x2: { t: '점수×2', c: '#FFFFFF', ink: '#0A5FC4', msg: '8초 동안 점수 두 배', dur: 8 }
  };
  var BOOK = ['#FFD43B', '#F2F7FE', '#C9E2FF', '#FFFFFF', '#5AA0F2', '#FF8A93'];
  function eyo(w) { var c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이에요' : '예요'; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  /* 정답 하나 + 헷갈리는 보기 (n개까지). 뜻(d)이 있는 개념을 먼저 골라요 */
  function quizSet(pool, n) {
    var it = pool.pick();
    var hasD = pool.items.some(function (x) { return x.d; });
    for (var k = 0; k < 4 && hasD && !it.d; k++) it = pool.pick();
    var src = pool.items.length >= 2 ? pool.items : PH.map(function (w) { return { w: w, d: '' }; });
    var seen = {}; seen[it.w] = 1;
    var wr = shuffle(src.filter(function (x) { if (seen[x.w]) return false; seen[x.w] = 1; return true; }))
      .slice(0, n - 1).map(function (x) { return x.w; });
    return { right: it.w, d: it.d || '', wrong: wr };
  }
  function itemOn(s, k) { return s.fx[k] > s.t; }
  function takeItem(note, s, k) {
    var info = ITEMS[k];
    if (k === 'heart') s.lives = Math.min(3, s.lives + 1);
    else s.fx[k] = s.t + info.dur;
    note(info.msg, 'ok');
  }
  /* 위쪽에 문제 카드가 떠 있으면 토스트 대신 가운데 말풍선으로 알려요 (겹치지 않게) */
  function noter(env, s) {
    return function (text, kind) {
      if (s.clue || (s.say && s.say.until > s.t)) env.float(env.W / 2, 160, text, kind === 'ok' ? 'sun' : 'blue');
      else env.toast(text, kind);
    };
  }
  /* 글을 maxW 안에 줄바꿈해요 (띄어쓰기 우선, 긴 낱말은 글자 단위) */
  function wrap(g, text, maxW, maxLines) {
    var words = String(text).split(/\s+/), out = [], line = '';
    for (var i = 0; i < words.length; i++) {
      var w = words[i], test = line ? line + ' ' + w : w;
      if (g.measureText(test).width <= maxW) { line = test; continue; }
      if (line) out.push(line);
      line = '';
      while (w.length > 1 && g.measureText(w).width > maxW) {
        var cut = w.length - 1;
        while (cut > 1 && g.measureText(w.slice(0, cut)).width > maxW) cut--;
        out.push(w.slice(0, cut)); w = w.slice(cut);
      }
      line = w;
    }
    if (line) out.push(line);
    if (out.length > maxLines) {
      out = out.slice(0, maxLines);
      var last = out[maxLines - 1];
      while (last.length > 1 && g.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      out[maxLines - 1] = last + '…';
    }
    return out;
  }
  /* 가장 크게 들어가는 글자 크기 (두 줄까지) */
  function fitWord(g, word, maxW, fmin, fmax) {
    for (var fs = Math.round(fmax); fs > fmin; fs -= 2) {
      g.font = '800 ' + fs + 'px ' + FB;
      if (g.measureText(word).width <= maxW) return { fs: fs, lines: [word] };
    }
    for (fs = Math.round(fmax); fs >= fmin; fs -= 2) {
      g.font = '800 ' + fs + 'px ' + FB;
      var l2 = wrap(g, word, maxW, 3);
      if (l2.length <= 2) return { fs: fs, lines: l2 };
    }
    g.font = '800 ' + fmin + 'px ' + FB;
    return { fs: fmin, lines: wrap(g, word, maxW, 2) };
  }
  /* 위쪽 문제 카드: lead(작은 안내) + body(뜻 또는 개념). st: '' | 'ok' | 'no' */
  function banner(g, W, y, lead, body, big, st) {
    var x = 8, w = W - 16, pad = 12, fs = big ? 24 : 18;
    g.font = '800 ' + fs + 'px ' + FB;
    var lines = wrap(g, body, w - pad * 2, big ? 1 : 3);
    if (lines.length > 2 && !big) { fs = 16; g.font = '800 16px ' + FB; lines = wrap(g, body, w - pad * 2, 3); }
    var lh = Math.round(fs * 1.26), h = 8 + 18 + lines.length * lh + 8;
    g.fillStyle = st === 'ok' ? '#FFD43B' : '#FFFFFF'; rr(g, x, y, w, h, 14); g.fill();
    if (st === 'no') { g.strokeStyle = '#F04452'; g.lineWidth = 3; g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = st === 'ok' ? '#191F28' : '#6B7684'; g.font = '700 14px ' + FB;
    g.fillText(fit(g, lead, w - pad * 2), W / 2, y + 8 + 9);
    g.fillStyle = st === 'ok' ? '#191F28' : st === 'no' ? '#191F28' : '#0A5FC4'; g.font = '800 ' + fs + 'px ' + FB;
    for (var i = 0; i < lines.length; i++) g.fillText(lines[i], W / 2, y + 8 + 18 + lh * i + lh / 2 + 1);
    return h;
  }
  function heart(g, x, y, r, on) {
    g.fillStyle = on ? '#FF6B76' : 'rgba(255,255,255,0.22)';
    g.beginPath(); g.moveTo(x, y + r * 0.95);
    g.bezierCurveTo(x - r * 1.7, y - r * 0.15, x - r * 0.7, y - r * 1.35, x, y - r * 0.42);
    g.bezierCurveTo(x + r * 0.7, y - r * 1.35, x + r * 1.7, y - r * 0.15, x, y + r * 0.95);
    g.fill();
  }
  function pill(g, x, y, k, scale) {
    var info = ITEMS[k], sc0 = scale || 1, fs = Math.max(13, Math.round(15 * sc0));
    g.font = '800 ' + fs + 'px ' + FB;
    var w = g.measureText(info.t).width + 22 * sc0, h = Math.max(24, 30 * sc0);
    g.fillStyle = info.c; rr(g, x - w / 2, y - h / 2, w, h, h / 2); g.fill();
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = info.ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(info.t, x, y + 1);
    return w;
  }
  /* 아래쪽 상태줄: 목숨 하트 + 켜진 아이템 */
  function status(g, W, y, s) {
    for (var i = 0; i < 3; i++) heart(g, W - 18 - i * 22, y, 7, i < s.lives);
    var tags = [];
    if (itemOn(s, 'shield')) tags.push('방패 ' + Math.ceil(s.fx.shield - s.t));
    if (itemOn(s, 'slow')) tags.push('천천히 ' + Math.ceil(s.fx.slow - s.t));
    if (itemOn(s, 'x2')) tags.push('×2 ' + Math.ceil(s.fx.x2 - s.t));
    if (tags.length) {
      g.font = '800 13px ' + FB; g.textAlign = 'left'; g.textBaseline = 'middle';
      var tx = 10;
      for (var j = 0; j < tags.length; j++) {
        var tw = g.measureText(tags[j]).width + 16;
        g.fillStyle = '#FFD43B'; rr(g, tx, y - 11, tw, 22, 11); g.fill();
        g.fillStyle = '#191F28'; g.fillText(tags[j], tx + 8, y + 1);
        tx += tw + 6;
      }
    }
  }
  /* 종이 캐릭터 (옆모습). mode: run | air | duck | dead */
  function paperHero(g, x, footY, mode, ph, blink, shield, ang) {
    var RI = 26, UU = 32;
    if (blink) g.globalAlpha = 0.35;
    g.save();
    if (ang) { g.translate(x + RI / 2, footY - 18); g.rotate(ang); g.translate(-(x + RI / 2), -(footY - 18)); }
    var duck = mode === 'duck', bw = duck ? 36 : RI, bh = duck ? 16 : UU, bx = duck ? x - 6 : x, top = footY - bh - (duck ? 3 : 6);
    if (shield) {
      g.strokeStyle = '#FFD43B'; g.lineWidth = 3; g.globalAlpha = blink ? 0.35 : 0.95;
      g.beginPath(); g.ellipse(bx + bw / 2, top + bh / 2 + 1, bw / 2 + 11, bh / 2 + 12, 0, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,212,59,0.16)'; g.fill(); g.globalAlpha = blink ? 0.35 : 1;
    }
    g.strokeStyle = '#FFFFFF'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath();
    if (mode === 'air') { g.moveTo(x + 8, footY - 7); g.lineTo(x + 4, footY - 2); g.moveTo(x + 18, footY - 7); g.lineTo(x + 21, footY - 3); }
    else if (duck) { var sd = Math.sin(ph * 1.4) * 4; g.moveTo(bx + 10, footY - 3); g.lineTo(bx + 10 + sd, footY); g.moveTo(bx + 24, footY - 3); g.lineTo(bx + 24 - sd, footY); }
    else if (mode !== 'dead') { var sw = Math.sin(ph) * 4; g.moveTo(x + 9, footY - 7); g.lineTo(x + 9 + sw, footY); g.moveTo(x + 17, footY - 7); g.lineTo(x + 17 - sw, footY); }
    g.stroke();
    g.fillStyle = '#FFFFFF'; g.beginPath();
    g.moveTo(bx, top + 4); g.arcTo(bx, top, bx + 4, top, 4); g.lineTo(bx + bw - 8, top); g.lineTo(bx + bw, top + 8);
    g.lineTo(bx + bw, top + bh - 4); g.arcTo(bx + bw, top + bh, bx + bw - 4, top + bh, 4); g.lineTo(bx + 4, top + bh);
    g.arcTo(bx, top + bh, bx, top + bh - 4, 4); g.closePath(); g.fill();
    g.fillStyle = '#C9E2FF'; g.beginPath(); g.moveTo(bx + bw - 8, top); g.lineTo(bx + bw - 8, top + 8); g.lineTo(bx + bw, top + 8); g.closePath(); g.fill();
    g.fillStyle = '#0A5FC4';
    if (duck) { g.fillRect(bx + 5, top + 8, 20, 2.5); g.fillRect(bx + 5, top + 12, 14, 2); }
    else { g.fillRect(x + 5, top + 17, 16, 2.5); g.fillRect(x + 5, top + 22, 12, 2.5); g.fillRect(x + 5, top + 27, 14, 2.5); }
    g.fillStyle = '#191F28';
    if (mode === 'dead') { g.font = '900 10px ' + FB; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('×', bx + bw - 11, top + 10); }
    else { g.beginPath(); g.arc(bx + bw - 11, top + (duck ? 5 : 9), 2.4, 0, TAU); g.fill(); }
    g.restore();
    g.globalAlpha = 1;
  }

  /* ================= A. 개념 러너 (공룡 달리기처럼: 점프가 핵심) ================= */
  function Runner(env) {
    var GY = H - 34, HW = 26, HT = 38, DT = 19;
    var V0 = 680, G = 2900, GH = 1500, HOLD = 0.2;
    var BAND = [GY - 22, GY - 92, GY - 146]; /* 퀴즈 칩 높이: 땅 · 낮은 공중 · 높은 공중 */
    var s;
    function hx() { return clamp(Math.round(env.W * 0.12), 34, 56); }
    var self = {
      id: 'A', name: '개념 러너', rule: '책을 넘고, 날아오는 걸 피해요. 점점 빨라져요',
      hint: ['탭하면 점프, 공중에서 한 번 더 탭하면 이단 점프 · 공중에서 아래로 밀면 내려찍기', '스페이스·↑ 점프, 공중에서 한 번 더 이단 점프 · 공중에서 ↓ 내려찍기'],
      score: 0, over: false,
      reset: function () {
        s = { t: 0, dist: 0, jy: 0, vy: 0, air: false, hold: false, fast: false, jumpAt: -9, jumpBy: '', buf: -1,
          duckKey: false, duckPtr: false, duckUntil: -1, lives: 3, bonus: 0, inv: -1, fx: {}, shake: -1, flash: -1, end: -1, ang: 0,
          gap: 0, obs: [], coins: [], items: [], far: [], wantItem: false, nextItem: 12, nextQuiz: Infinity, clue: null, clueAt: 0, dj: false, slam: false,
          gate: null, say: null, combo: 0 };
        s.gap = (170 + 0.12 * env.W) * 1.2;
        for (var i = 0; i < 4; i++) addShelf(i === 0 ? rnd(0, 40) : s.far[s.far.length - 1].x + s.far[s.far.length - 1].w + rnd(30, 100));
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if (!s || s.end > 0) return;
        if (k === 'down') { s.hold = true; jump('ptr'); }
        else if (k === 'up') { s.hold = false; s.duckPtr = false; }
        else if (k === 'key' && d === ' ') { s.hold = true; jump('key'); }
        else if (k === 'dir' && d === 'up') { s.hold = true; jump('key'); }
        else if (k === 'dir' && d === 'down') duck('key');
        else if (k === 'swipe' && d === 'down') duck('ptr');
        else if (k === 'keyup' && (d === ' ' || d === 'up')) s.hold = false;
        else if (k === 'keyup' && d === 'down') s.duckKey = false;
      },
      peek: function () { return s; },
      update: update, draw: draw
    };
    function jump(by) {
      if (s.air) {
        /* 12/18 owner: 이단 점프. 공중에서 한 번 더 누르면 한 번 더 뛰어요 (땅 바로 위에서 내려오는 중이면 착지 뒤 점프로 받아 둬요) */
        if (!s.dj && !(s.vy < 0 && s.jy < 30)) { s.dj = true; s.vy = V0 * 0.88; s.jumpAt = s.t; s.fast = false; s.slam = false; env.burst(hx() + HW / 2, GY - s.jy, 6); return; }
        if (s.vy < 0 && s.jy < 30) { s.buf = s.t + 0.15; s.jumpBy = by; }
        return;
      }
      s.air = true; s.vy = V0; s.jumpAt = s.t; s.jumpBy = by; s.fast = false; s.duckUntil = -1; s.duckPtr = false; s.duckKey = false;
    }
    function duck(src) {
      s.buf = -1;
      if (s.air) {
        /* 손가락으로 아래로 민 거라면 방금 누른 점프는 취소해요 */
        if (src === 'ptr' && s.jumpBy === 'ptr' && s.t - s.jumpAt < 0.2) { s.jy = 0; s.vy = 0; s.air = false; }
        else { s.fast = true; s.slam = true; s.hold = false; s.vy = Math.min(s.vy, -1100); }
      }
      if (src === 'key') s.duckKey = true;
      else { s.duckPtr = true; s.duckUntil = s.t + 0.5; }
    }
    function ducking() { return !s.air && (s.duckKey || s.duckPtr || s.t < s.duckUntil); }
    function heroBox() {
      var x = hx();
      if (ducking()) return { x: x - 4, y: GY - DT + 3, w: 32, h: DT - 3 };
      return { x: x + 4, y: GY - s.jy - HT + 4, w: HW - 8, h: HT - 6 };
    }
    function hit2(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }
    function speed() {
      /* 12/18 owner: 구글 공룡처럼 점점 빨라져요 (2분쯤에 두 배 반까지) */
      var k = 1 + Math.min(1.5, s.t / 80);
      if (s.clue || (s.gate && !s.gate.done)) k *= 0.85;
      if (itemOn(s, 'slow')) k *= 0.65;
      return (170 + 0.12 * env.W) * k * env.pace;
    }
    function mult() { return itemOn(s, 'x2') ? 2 : 1; }
    function addShelf(x) {
      var w = Math.round(rnd(54, 110)), h = Math.round(rnd(70, 150)), rows = [];
      for (var y = 10; y < h - 18; y += 28) {
        var sp = [], bx = 5;
        while (bx < w - 10) { var bw = rnd(4, 9); sp.push([bx, bw, rnd(12, 22)]); bx += bw + rnd(1, 3); }
        rows.push({ y: y, sp: sp });
      }
      s.far.push({ x: x, w: w, h: h, rows: rows });
    }
    function stack(x, kind, wide) {
      var target = kind === 'low' ? rnd(18, 28) : kind === 'tall' ? rnd(44, 54) : rnd(28, 40);
      wide = wide || (kind === 'tall' ? rnd(22, 30) : rnd(26, 42));
      var n = Math.max(2, Math.round(target / 12)), b = [], h = 0, w = 0;
      for (var i = 0; i < n; i++) {
        var bh = Math.round(target / n + rnd(-1.5, 1.5)), bw = Math.round(wide + rnd(-5, 3));
        b.push({ h: bh, w: bw, dx: Math.round(rnd(-2, 2)), c: BOOK[Math.floor(Math.random() * BOOK.length)] });
        h += bh; w = Math.max(w, bw + 2);
      }
      var o = { kind: 'stack', x: x, y: GY - h, w: w, h: h, books: b };
      s.obs.push(o);
      return o;
    }
    function flyer(x) {
      var r = Math.random(), band = s.t > 20 && r < 0.2 ? 'high' : r < 0.62 ? 'head' : 'low';
      var kind = Math.random() < 0.5 ? 'plane' : 'pencil', w = kind === 'plane' ? 40 : 54, h = kind === 'plane' ? 20 : 14;
      var bottom = band === 'head' ? GY - 24 : band === 'low' ? GY - 6 : GY - 74;
      s.obs.push({ kind: kind, x: x, y: bottom - h, w: w, h: h, vx: kind === 'pencil' ? rnd(60, 140) : 34, band: band, ph: rnd(0, 6) });
      return w;
    }
    function chipW(text) { env.g.font = '800 17px ' + FB; return Math.min(env.W * 0.5, env.g.measureText(text).width + 28); }
    function coin(x, y) { var it = env.pool.pick(); s.coins.push({ x: x, y: y, w: chipW(it.w), word: it.w, got: false, ph: rnd(0, 6) }); }
    function spawn(W, v) {
      var x0 = W + 12, r = Math.random(), width;
      if (s.t > 4 && r < 0.27 + Math.min(0.15, s.t / 400)) width = flyer(x0);
      else if (s.t > 14 && r < 0.42 && v * 0.36 - 12 > 60) {
        /* 붙어 있는 두 더미: 한 번에 넘을 수 있는 너비만 (꾹 누르면 더 여유 있게) */
        var span = v * 0.36 - 12, a = stack(x0, 'low', rnd(22, 28)), gp = clamp(span - a.w - 26, 14, 40), b = stack(x0 + a.w + gp, 'low', rnd(22, 26));
        width = a.w + gp + b.w;
        if (Math.random() < 0.5) coin(x0 + width / 2, GY - Math.max(a.h, b.h) - 52);
      } else {
        var o = stack(x0, s.t > 8 && Math.random() < 0.35 ? 'tall' : Math.random() < 0.4 ? 'low' : 'mid');
        width = o.w;
        if (Math.random() < 0.4) coin(o.x + o.w / 2, o.y - 48);
      }
      var gapT = rnd(0.9, 1.6) * Math.max(0.8, 1 - s.t / 240), gapPx = v * gapT;
      if (s.wantItem) {
        var keys = Object.keys(ITEMS).filter(function (k) { return k !== 'heart' || s.lives < 3; });
        s.items.push({ x: x0 + width + gapPx * 0.5, y: GY - 70, k: keys[Math.floor(Math.random() * keys.length)], got: false, ph: rnd(0, 6) });
        s.wantItem = false;
      } else if (Math.random() < 0.4) coin(x0 + width + gapPx * 0.5, Math.random() < 0.35 ? GY - 22 : GY - 80);
      return width + gapPx;
    }
    function knock(o) { o.hit = true; o.kx = 140; o.ky = -280; o.rot = 0; o.alpha = 1; }
    function say(text, ok, dur) { s.say = { text: text, ok: ok, until: s.t + (dur || 1.4) }; }
    function update(dt) {
      var W = env.W, i, X = hx();
      s.t += dt;
      if (s.end > 0) {
        s.vy -= G * dt; s.jy = Math.max(0, s.jy + s.vy * dt); s.ang = Math.max(-Math.PI / 2, s.ang - dt * 7);
        for (i = 0; i < s.obs.length; i++) if (s.obs[i].hit) moveKnocked(s.obs[i], dt);
        if (s.t >= s.end) self.over = true;
        return;
      }
      var v = speed(), dx = v * dt;
      s.dist += dx;
      /* 점프 */
      if (s.air) {
        var gr = s.fast ? G * 2.2 : (s.hold && s.vy > 0 && s.t - s.jumpAt < HOLD) ? GH : G;
        s.vy -= gr * dt; s.jy += s.vy * dt;
        if (s.jy <= 0) {
          if (s.slam) { s.shake = s.t + 0.18; env.burst(X + HW / 2, GY, 10); }
          s.jy = 0; s.vy = 0; s.air = false; s.fast = false; s.dj = false; s.slam = false;
          if (s.buf > s.t) { s.buf = -1; jump(s.jumpBy); }
        }
      }
      /* 배경 책장 */
      for (i = 0; i < s.far.length; i++) s.far[i].x -= dx * 0.2;
      while (s.far.length && s.far[0].x + s.far[0].w < -10) s.far.shift();
      var lf = s.far[s.far.length - 1];
      if (!lf || lf.x + lf.w < W + 20) addShelf((lf ? lf.x + lf.w : W) + rnd(24, 110));
      /* 장애물 · 코인 · 아이템 이동 */
      for (i = 0; i < s.obs.length; i++) {
        var o = s.obs[i];
        if (o.hit) { o.x -= dx; moveKnocked(o, dt); continue; }
        o.x -= dx + (o.vx || 0) * dt;
        if (o.vx) o.ph += dt * 6;
      }
      while (s.obs.length && (s.obs[0].x + s.obs[0].w < -20 || s.obs[0].alpha <= 0)) s.obs.shift();
      for (i = 0; i < s.coins.length; i++) { s.coins[i].x -= dx; s.coins[i].ph += dt * 4; }
      while (s.coins.length && s.coins[0].x < -120) s.coins.shift();
      for (i = 0; i < s.items.length; i++) { s.items[i].x -= dx; s.items[i].ph += dt * 4; }
      while (s.items.length && s.items[0].x < -60) s.items.shift();
      /* 새로 놓기 */
      if (s.t >= s.nextItem) { s.wantItem = true; s.nextItem = s.t + rnd(12, 18); }
      s.gap -= dx;
      if (s.gap <= 0) s.gap = (s.clue || s.gate) ? 30 : spawn(W, v);
      /* 퀴즈: 위에 뜻이 뜨고, 잠시 뒤 보기 칩이 세 높이로 와요 */
      if (!s.clue && !s.gate && s.t >= s.nextQuiz) {
        var q = quizSet(env.pool, 3);
        if (q.wrong.length) { s.clue = q; s.clueAt = s.t; s.say = null; } else s.nextQuiz = s.t + 4;
      }
      if (s.clue && !s.gate && s.t - s.clueAt > 1.4) {
        var clear = true;
        for (i = 0; i < s.obs.length; i++) if (!s.obs[i].hit && s.obs[i].x + s.obs[i].w > W - 150) clear = false;
        for (i = 0; i < s.coins.length; i++) if (s.coins[i].x > W - 120) s.coins[i].got = true;
        if (clear) {
          var c = s.clue, opts = [{ w: c.right, ok: true }].concat(c.wrong.map(function (w) { return { w: w, ok: false }; }));
          var bands = shuffle([0, 1, 2]);
          for (i = 0; i < opts.length; i++) { opts[i].band = bands[i]; opts[i].cw = chipW(opts[i].w); }
          s.gate = { x: W + 40, chips: opts, done: '', pick: null, fade: 1 };
        }
      }
      if (s.gate) {
        var gt = s.gate;
        gt.x -= dx;
        if (!gt.done && gt.x <= X + HW / 2) {
          var hc = GY - s.jy - (ducking() ? DT / 2 : HT / 2), best = null, bd = 1e9;
          for (i = 0; i < gt.chips.length; i++) { var dd = Math.abs(BAND[gt.chips[i].band] - hc); if (dd < bd) { bd = dd; best = gt.chips[i]; } }
          gt.pick = best;
          var right = gt.chips[0];
          if (best.ok) {
            gt.done = 'ok'; s.combo++;
            var pts = 30 * mult(); s.bonus += pts;
            env.float(X + 40, BAND[best.band] - 26, '맞아요 +' + pts, 'sun');
            env.burst(gt.x, BAND[best.band], 16);
            say(s.combo >= 2 ? s.combo + '연속 정답! ' + right.w : '맞아요! ' + right.w, true);
          } else {
            gt.done = 'no'; s.combo = 0;
            say('정답은 ' + right.w + eyo(right.w), false, 1.8);
          }
          s.clue = null;
          s.nextQuiz = s.t + rnd(10, 14);
        }
        if (gt.done) gt.fade -= dt * 1.1;
        if (gt.x < -160 || (gt.done && gt.fade <= 0)) s.gate = null;
      }
      var hb = heroBox();
      /* 코인 · 아이템 줍기 */
      for (i = 0; i < s.coins.length; i++) {
        var cn = s.coins[i];
        if (!cn.got && hit2(hb, { x: cn.x - cn.w / 2, y: cn.y - 15, w: cn.w, h: 30 })) {
          cn.got = true; var p2 = 10 * mult(); s.bonus += p2;
          env.float(cn.x, cn.y - 24, cn.word + ' +' + p2, 'sun'); env.burst(cn.x, cn.y, 8);
        }
      }
      for (i = 0; i < s.items.length; i++) {
        var itm = s.items[i];
        if (!itm.got && hit2(hb, { x: itm.x - 26, y: itm.y - 15, w: 52, h: 30 })) {
          itm.got = true; takeItem(noter(env, s), s, itm.k); env.burst(itm.x, itm.y, 10);
        }
      }
      /* 부딪힘 */
      if (s.inv <= s.t) {
        for (i = 0; i < s.obs.length; i++) {
          var ob = s.obs[i];
          if (ob.hit) continue;
          var shrink = ob.kind === 'stack' ? 3 : 4;
          if (!hit2(hb, { x: ob.x + shrink, y: ob.y + 3, w: ob.w - shrink * 2, h: ob.h - 4 })) continue;
          knock(ob);
          /* 내려찍기로 책 더미 위를 찍으면 부서지고 점수, 다시 튀어 올라요 */
          if (s.slam && ob.kind === 'stack' && hb.y + hb.h <= ob.y + 16) {
            var sp = 20 * mult(); s.bonus += sp; s.slam = false; s.fast = false; s.vy = V0 * 0.7; s.dj = false;
            env.burst(ob.x + ob.w / 2, ob.y, 14); env.float(ob.x + ob.w / 2, ob.y - 20, '쾅! +' + sp, 'sun'); s.shake = s.t + 0.15;
            continue;
          }
          if (itemOn(s, 'shield')) { env.burst(ob.x, ob.y + ob.h / 2, 10); env.float(X + 20, hb.y - 16, '방패로 막았어요', 'blue'); continue; }
          s.lives--; s.inv = s.t + 1.4; s.shake = s.t + 0.3; s.flash = s.t + 0.25; s.combo = 0;
          env.burst(X + HW / 2, hb.y + hb.h / 2, 12);
          if (s.lives <= 0) { s.end = s.t + 0.9; s.air = true; s.vy = 420; s.hold = false; }
          else noter(env, s)('쿵! 목숨 ' + s.lives + '개 남았어요', 'no');
          break;
        }
      }
      self.score = Math.floor(s.dist / 60) + s.bonus;
    }
    function moveKnocked(o, dt) { o.x += o.kx * dt; o.y += o.ky * dt; o.ky += 1300 * dt; o.rot += dt * 7; o.alpha = Math.max(0, (o.alpha == null ? 1 : o.alpha) - dt * 1.6); }
    function drawStack(g, o) {
      var by = o.y + o.h;
      for (var k = 0; k < o.books.length; k++) {
        var bk = o.books[k]; by -= bk.h;
        var bx = o.x + bk.dx, bw = bk.w, bh = bk.h - 1;
        /* 표지 · 책등 띠 · 종이 단면 · 그림자: 책 더미처럼 보이게 */
        g.fillStyle = 'rgba(0,0,0,0.18)'; rr(g, bx + 2, by + 2, bw, bh, 3); g.fill();
        g.fillStyle = bk.c; rr(g, bx, by, bw, bh, 3); g.fill();
        g.fillStyle = '#FFF8E7'; g.fillRect(bx + bw - 7, by + 2, 5, bh - 4);
        g.strokeStyle = 'rgba(160,140,110,0.6)'; g.lineWidth = 1; g.beginPath();
        for (var pl = by + 4; pl < by + bh - 2; pl += 2.5) { g.moveTo(bx + bw - 7, pl); g.lineTo(bx + bw - 2, pl); }
        g.stroke();
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(bx + 3, by + 2, bw - 12, 2);
        if (bh >= 9) { g.fillStyle = 'rgba(255,215,0,0.85)'; g.fillRect(bx + 6, by + bh / 2 - 1.5, Math.max(6, bw * 0.35), 3); }
        g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(bx, by + bh - 2, bw - 7, 2);
      }
    }
    function drawPlane(g, o) {
      var x = o.x, y = o.y + o.h / 2 + (env.reduced ? 0 : Math.sin(o.ph) * 1.5);
      g.fillStyle = '#FFFFFF'; g.strokeStyle = '#0A5FC4'; g.lineWidth = 2; g.lineJoin = 'round';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40, y - 10); g.lineTo(x + 31, y); g.lineTo(x + 40, y + 9); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#C9E2FF'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 31, y); g.lineTo(x + 40, y + 9); g.closePath(); g.fill(); g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + 46, y - 4); g.lineTo(x + 58, y - 4); g.moveTo(x + 46, y + 4); g.lineTo(x + 54, y + 4); g.stroke();
    }
    function drawPencil(g, o) {
      var x = o.x, y = o.y, h = o.h;
      g.fillStyle = '#F3D9AE'; g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + 13, y); g.lineTo(x + 13, y + h); g.closePath(); g.fill();
      g.fillStyle = '#191F28'; g.beginPath(); g.moveTo(x, y + h / 2); g.lineTo(x + 5, y + h / 2 - 2.6); g.lineTo(x + 5, y + h / 2 + 2.6); g.closePath(); g.fill();
      g.fillStyle = '#FFD43B'; g.fillRect(x + 13, y, o.w - 22, h);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x + 13, y + h - 4, o.w - 22, 4);
      g.fillStyle = '#B0B8C1'; g.fillRect(x + o.w - 9, y, 3, h);
      g.fillStyle = '#FF8A93'; rr(g, x + o.w - 6, y, 6, h, 2); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(x + o.w + 5, y + 3); g.lineTo(x + o.w + 16, y + 3); g.moveTo(x + o.w + 5, y + h - 3); g.lineTo(x + o.w + 12, y + h - 3); g.stroke();
    }
    function chip(g, x, y, w, text, st) {
      g.fillStyle = st === 'ok' ? '#FFD43B' : st === 'dim' ? 'rgba(255,255,255,0.5)' : '#FFFFFF';
      rr(g, x - w / 2, y - 16, w, 32, 16); g.fill();
      if (st === 'no') { g.strokeStyle = '#F04452'; g.lineWidth = 3; g.stroke(); }
      else if (!st) { g.strokeStyle = '#FFD43B'; g.lineWidth = 3; g.stroke(); }
      g.fillStyle = st === 'ok' || st === 'no' ? '#191F28' : '#0A5FC4';
      g.font = '800 17px ' + FB; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(fit(g, text, w - 20), x, y + 1);
    }
    function draw(g) {
      var W = env.W, p = env.pal, i, X = hx();
      if (!env.reduced && s.shake > s.t) g.translate(rnd(-4, 4), rnd(-3, 3));
      g.fillStyle = p.runSky; g.fillRect(-6, -6, W + 12, H + 12);
      /* 먼 책장 */
      for (i = 0; i < s.far.length; i++) {
        var f = s.far[i];
        g.fillStyle = p.runFar; rr(g, f.x, GY - f.h, f.w, f.h, 5); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.07)';
        for (var r = 0; r < f.rows.length; r++) {
          var row = f.rows[r], base = GY - f.h + row.y + 24;
          for (var q = 0; q < row.sp.length; q++) g.fillRect(f.x + row.sp[q][0], base - row.sp[q][2], row.sp[q][1], row.sp[q][2]);
          g.fillRect(f.x + 3, base, f.w - 6, 2);
        }
      }
      /* 땅 */
      g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, GY, W, H - GY);
      g.fillStyle = '#FFFFFF'; g.fillRect(0, GY, W, 3);
      g.fillStyle = 'rgba(255,255,255,0.28)';
      for (var gx = -(s.dist % 46); gx < W; gx += 46) g.fillRect(gx, GY + 9, 14, 2);
      /* 퀴즈 높이 안내선 */
      if (s.gate && !s.gate.done) {
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.setLineDash([4, 8]);
        g.beginPath(); g.moveTo(s.gate.x, BAND[2] - 18); g.lineTo(s.gate.x, GY); g.stroke(); g.setLineDash([]);
      }
      /* 코인 · 아이템 */
      for (i = 0; i < s.coins.length; i++) {
        var cn = s.coins[i];
        if (cn.got) continue;
        chip(g, cn.x, cn.y + (env.reduced ? 0 : Math.sin(cn.ph) * 2), cn.w, cn.word, '');
      }
      for (i = 0; i < s.items.length; i++) if (!s.items[i].got) pill(g, s.items[i].x, s.items[i].y + (env.reduced ? 0 : Math.sin(s.items[i].ph) * 3), s.items[i].k, 1);
      /* 장애물 */
      for (i = 0; i < s.obs.length; i++) {
        var o = s.obs[i];
        g.save();
        if (o.hit) { g.globalAlpha = Math.max(0, o.alpha); g.translate(o.x + o.w / 2, o.y + o.h / 2); g.rotate(o.rot); g.translate(-(o.x + o.w / 2), -(o.y + o.h / 2)); }
        if (o.kind === 'stack') drawStack(g, o); else if (o.kind === 'plane') drawPlane(g, o); else drawPencil(g, o);
        g.restore();
      }
      /* 퀴즈 칩 */
      if (s.gate) {
        var gt = s.gate;
        g.globalAlpha = gt.done ? clamp(gt.fade, 0, 1) : 1;
        for (i = 0; i < gt.chips.length; i++) {
          var c = gt.chips[i], st = '';
          if (gt.done) st = c.ok ? 'ok' : c === gt.pick ? 'no' : 'dim';
          chip(g, gt.x, BAND[c.band], c.cw, c.w, st);
        }
        g.globalAlpha = 1;
      }
      /* 그림자 · 주인공 */
      g.fillStyle = 'rgba(0,0,0,0.22)';
      var shw = Math.max(8, 15 - s.jy * 0.06);
      g.beginPath(); g.ellipse(X + HW / 2, GY + 2, shw, 3, 0, 0, TAU); g.fill();
      var mode = s.end > 0 ? 'dead' : ducking() ? 'duck' : s.air ? 'air' : 'run';
      paperHero(g, X, GY - s.jy, mode, s.dist / 14, s.end < 0 && s.inv > s.t && Math.floor(s.t * 12) % 2 === 0, itemOn(s, 'shield'), s.ang);
      if (s.flash > s.t) { g.fillStyle = 'rgba(240,68,82,' + (env.reduced ? 0.12 : 0.22) + ')'; g.fillRect(-6, -6, W + 12, H + 12); }
      status(g, W, GY + 18, s);
      /* 위쪽 문제 카드 */
      if (s.clue) banner(g, W, 6, s.clue.d ? '뜻에 맞는 개념을 잡아요' : '이 개념을 잡아요', s.clue.d || s.clue.right, !s.clue.d, '');
      else if (s.say && s.say.until > s.t) banner(g, W, 6, s.say.ok ? '정답이에요' : '아쉬워요', s.say.text, false, s.say.ok ? 'ok' : 'no');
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
    var GRAV = 560, THR = 1280, IMP = -140, VMAX = 260, PW = 44, PX = 0.3; /* 12/9: 민감도 낮춤 (예전 820·1950·-230·380) */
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
    function speed() { return (112 + Math.min(48, s.passed * 2)) * env.pace; }
    function gapH() { return Math.max(146, 182 - s.passed * 1.5); }
    function spawnPillar(x) {
      var gh = gapH(), lo = 34 + gh / 2, hi = H - 36 - gh / 2;
      var gy = clamp(s.lastGap + rnd(-75, 75), lo, hi);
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
      if (last < W - 230) spawnPillar(Math.max(W + 20, last + 230));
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

  /* ================= E. 개념 질주 (뒤에서 보는 3줄 도서관 복도) ================= */
  function Dash(env) {
    var HZ = 104, D = 9, PZ = 1.6, ZF = 62, ZG = 30, SEG = 2.5;
    var WALL = { light: ['#0B3E7A', '#0D4687'], dark: ['#0C1A30', '#0F2039'] };
    var FLOOR = { light: ['#F4F9FF', '#C9DDF5', 'rgba(10,95,196,0.13)'], dark: ['#15243D', '#2B4A78', 'rgba(255,255,255,0.08)'] };
    var s;
    function sc(z) { return D / (D + Math.max(z, -D * 0.7)); }
    function yz(z) { return HZ + (H - HZ) * sc(z); }
    function lw() { return env.W * 0.34; }
    function xz(l, z) { return env.W / 2 + l * lw() * sc(z); }
    var self = {
      id: 'E', name: '개념 질주', rule: '줄을 바꿔 피하고, 맞는 개념 줄로 달려요',
      hint: ['탭하거나 밀어서 줄을 바꿔요 · 위로 밀면 점프', '←→로 줄을 바꾸고 ↑·스페이스로 점프해요'],
      score: 0, over: false,
      reset: function () {
        s = { t: 0, dist: 0, lane: 0, lp: 0, jy: 0, jt: -1, lives: 3, bonus: 0, inv: -1, fx: {}, shake: -1, flash: -1, end: -1,
          objs: [], toRow: 14, nextQuiz: 6, nextItem: 10, wantItem: false, clue: null, clueAt: 0, gate: null, say: null, combo: 0, run: 0 };
        for (var i = 0; i < 4; i++) s.objs.push({ kind: 'star', lane: 0, z: 10 + i * 2.6 });
        row(36);
        self.score = 0; self.over = false;
      },
      press: function (k, d) {
        if (!s || s.end > 0) return;
        if (k === 'tap' && d && typeof d.x === 'number') {
          /* 캐릭터를 누르면 점프, 그 밖은 누른 쪽으로 줄을 바꿔요 (가운데 죽은 칸 없음) */
          var pb = playerBox();
          if (Math.abs(d.x - pb.x) <= pb.w * 0.75 + 4 && d.y >= pb.top - 14) jump();
          else move(d.x < env.W / 2 ? -1 : 1);
        } else if (k === 'swipe' || k === 'dir') {
          if (d === 'left') move(-1); else if (d === 'right') move(1); else if (d === 'up') jump(); else if (d === 'down') drop();
        } else if (k === 'key' && d === ' ') jump();
      },
      peek: function () { return s; },
      update: update, draw: draw
    };
    function move(d) { s.lane = clamp(s.lane + d, -1, 1); }
    function jump() { if (s.jt < 0) s.jt = 0; }
    function drop() { if (s.jt >= 0) s.jt = Math.max(s.jt, 0.5); }
    var JT = 0.62;
    function playerBox() {
      var u = lw() * sc(PZ), w = u * 0.42, h = u * 0.54;
      var x = env.W / 2 + s.lp * u, foot = yz(PZ) - s.jy * u * 0.9;
      return { x: x, w: w, h: h, foot: foot, top: foot - h - u * 0.12, u: u };
    }
    function speed() {
      var k = (14 + Math.min(14, s.t * 0.12)) * env.pace;
      if (s.clue || (s.gate && !s.gate.done)) k *= 0.72;
      if (itemOn(s, 'slow')) k *= 0.65;
      return k;
    }
    function mult() { return itemOn(s, 'x2') ? 2 : 1; }
    function say(text, ok, dur) { s.say = { text: text, ok: ok, until: s.t + (dur || 1.4) }; }
    function row(z) {
      var lanes = shuffle([-1, 0, 1]), r = Math.random();
      if (s.t < 8 || r < 0.38) s.objs.push({ kind: 'cart', lane: lanes[0], z: z });
      else if (r < 0.62) { s.objs.push({ kind: 'cart', lane: lanes[0], z: z }); s.objs.push({ kind: 'cart', lane: lanes[1], z: z }); }
      else if (r < 0.84 || s.t < 22) { s.objs.push({ kind: 'stack', lane: lanes[0], z: z }); s.objs.push({ kind: 'cart', lane: lanes[1], z: z }); }
      else { for (var i = 0; i < 3; i++) s.objs.push({ kind: 'stack', lane: lanes[i], z: z }); }
      var free = lanes[2];
      if (s.wantItem) {
        var keys = Object.keys(ITEMS).filter(function (k) { return k !== 'heart' || s.lives < 3; });
        s.objs.push({ kind: 'item', lane: free, z: z + 5, k: keys[Math.floor(Math.random() * keys.length)] });
        s.wantItem = false;
      } else if (Math.random() < 0.14) {
        s.objs.push({ kind: 'word', lane: free, z: z + 5, word: env.pool.pick().w });
      } else if (Math.random() < 0.6) {
        for (var j = 0; j < 4; j++) s.objs.push({ kind: 'star', lane: free, z: z + 2 + j * 2.4 });
      }
    }
    function update(dt) {
      var i, o;
      s.t += dt;
      if (s.end > 0) {
        for (i = 0; i < s.objs.length; i++) if (s.objs[i].hit) knockStep(s.objs[i], dt);
        if (s.t >= s.end) self.over = true;
        return;
      }
      var v = speed(), dz = v * dt;
      s.dist += dz; s.run += dt * (6 + v * 0.35);
      /* 줄 바꾸기 · 점프 */
      var dl = s.lane - s.lp, stp = dt * 9;
      s.lp = Math.abs(dl) <= stp ? s.lane : s.lp + (dl > 0 ? stp : -stp);
      if (s.jt >= 0) { s.jt += dt / JT; s.jy = Math.max(0, Math.sin(Math.min(1, s.jt) * Math.PI)); if (s.jt >= 1) { s.jt = -1; s.jy = 0; } }
      for (i = 0; i < s.objs.length; i++) { o = s.objs[i]; o.z -= dz; if (o.hit) knockStep(o, dt); }
      for (i = s.objs.length - 1; i >= 0; i--) if (s.objs[i].z < -2 || s.objs[i].gone) s.objs.splice(i, 1);
      /* 새 줄 */
      if (s.t >= s.nextItem) { s.wantItem = true; s.nextItem = s.t + rnd(12, 18); }
      s.toRow -= dz;
      if (s.toRow <= 0) {
        if (s.gate ? s.gate.z < 14 : !s.clue) row(ZF);
        s.toRow = v * rnd(0.85, 1.25) * Math.max(0.72, 1 - s.t / 260);
      }
      /* 개념 관문 */
      if (!s.clue && !s.gate && s.t >= s.nextQuiz) {
        var q = quizSet(env.pool, 3);
        if (q.wrong.length) { s.clue = q; s.clueAt = s.t; s.say = null; } else s.nextQuiz = s.t + 4;
      }
      if (s.clue && !s.gate && s.t - s.clueAt > 0.9) {
        for (i = 0; i < s.objs.length; i++) if (s.objs[i].z > ZG - 7 || s.objs[i].kind === 'word') s.objs[i].fade = 1;
        var c = s.clue, opts = [{ w: c.right, ok: true }].concat(c.wrong.map(function (w) { return { w: w, ok: false }; }));
        var ls = shuffle([-1, 0, 1]);
        for (i = 0; i < opts.length; i++) opts[i].lane = ls[i];
        s.gate = { z: ZG, opts: opts, done: '', pick: null, age: 0, fade: 1 };
      }
      for (i = 0; i < s.objs.length; i++) if (s.objs[i].fade) { s.objs[i].fade -= dt * 3; if (s.objs[i].fade <= 0) s.objs[i].gone = true; }
      if (s.gate) {
        var gt = s.gate;
        gt.z -= dz; gt.age += dt;
        if (!gt.done && gt.z <= PZ + 0.3) {
          var ln = Math.round(s.lp), pick = null;
          for (i = 0; i < gt.opts.length; i++) if (gt.opts[i].lane === ln) pick = gt.opts[i];
          gt.pick = pick;
          var right = gt.opts[0];
          if (pick && pick.ok) {
            gt.done = 'ok'; s.combo++;
            var pts = 30 * mult(); s.bonus += pts;
            var pb = playerBox();
            env.float(pb.x, pb.top - 20, '맞아요 +' + pts, 'sun'); env.burst(pb.x, pb.top - 30, 18);
            if (s.combo >= 3) env.confetti();
            say(s.combo >= 2 ? s.combo + '연속 정답! ' + right.w : '맞아요! ' + right.w, true);
          } else {
            gt.done = 'no'; s.combo = 0;
            say('정답은 ' + right.w + eyo(right.w), false, 1.8);
          }
          s.clue = null;
          s.nextQuiz = s.t + rnd(9, 13);
          s.toRow = Math.min(s.toRow, v * 0.4);
        }
        if (gt.done) gt.fade -= dt * 2;
        if (gt.z < -2 || (gt.done && gt.fade <= 0)) s.gate = null;
      }
      /* 부딪힘 · 줍기: 내 위치(z)를 지나갈 때 한 번 판정해요 */
      var pb2 = playerBox();
      for (i = 0; i < s.objs.length; i++) {
        o = s.objs[i];
        if (o.done || o.fade || o.z > PZ + 0.3) continue;
        o.done = true;
        if (Math.abs(s.lp - o.lane) >= 0.6) continue;
        if (o.kind === 'star') { o.got = true; s.bonus += 3 * mult(); env.burst(pb2.x, pb2.top - 6, 5); }
        else if (o.kind === 'word') { o.got = true; var p2 = 10 * mult(); s.bonus += p2; env.float(pb2.x, pb2.top - 18, o.word + ' +' + p2, 'sun'); env.burst(pb2.x, pb2.top - 10, 10); }
        else if (o.kind === 'item') { o.got = true; takeItem(noter(env, s), s, o.k); env.burst(pb2.x, pb2.top - 10, 10); }
        else if (o.kind === 'stack' && s.jy > 0.32) { /* 넘었어요 */ }
        else if (s.inv <= s.t) {
          knock(o);
          if (itemOn(s, 'shield')) { env.burst(pb2.x, pb2.top, 10); env.float(pb2.x, pb2.top - 18, '방패로 막았어요', 'blue'); continue; }
          s.lives--; s.inv = s.t + 1.5; s.shake = s.t + 0.3; s.flash = s.t + 0.25; s.combo = 0;
          env.burst(pb2.x, pb2.top + 10, 12);
          if (s.lives <= 0) s.end = s.t + 0.9;
          else noter(env, s)('쿵! 목숨 ' + s.lives + '개 남았어요', 'no');
        }
      }
      self.score = Math.floor(s.dist / 3.5) + s.bonus;
    }
    function knock(o) { o.hit = true; o.kx = (o.lane <= 0 ? -1 : 1) * (o.lane === 0 ? (Math.random() < 0.5 ? -1 : 1) : 1); o.ka = 0; o.ky = 0; o.kv = -2.4; o.alpha = 1; }
    function knockStep(o, dt) { o.ka += dt * 6; o.kv += 9 * dt; o.ky += o.kv * dt; o.alpha = Math.max(0, o.alpha - dt * 1.8); }
    function quad(g, ax, ay, bx, by, cx, cy, dx2, dy) { g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.lineTo(dx2, dy); g.closePath(); g.fill(); }
    function drawWorld(g, dark) {
      var W = env.W, p = env.pal, cx = W / 2, i, wall = WALL[dark ? 'dark' : 'light'], fl = FLOOR[dark ? 'dark' : 'light'];
      var gr = g.createLinearGradient(0, 0, 0, HZ + 10);
      gr.addColorStop(0, p.runSky); gr.addColorStop(1, dark ? '#16325E' : '#2A74C9');
      g.fillStyle = gr; g.fillRect(-6, -6, W + 12, HZ + 16);
      /* 복도 끝 빛 */
      g.fillStyle = dark ? 'rgba(255,212,59,0.25)' : 'rgba(255,255,255,0.75)';
      rr(g, cx - W * 0.035, HZ - 22, W * 0.07, 24, 4); g.fill();
      /* 바닥 (공책) */
      var edge = 1.5 * lw();
      g.fillStyle = fl[0];
      quad(g, cx - edge * sc(-0.6), H + 6, cx + edge * sc(-0.6), H + 6, cx + 1, HZ, cx - 1, HZ);
      var off = s.dist % SEG;
      g.strokeStyle = fl[2]; g.lineWidth = 1.5;
      for (var z = SEG - off; z < ZF; z += SEG) {
        var y = yz(z), e = edge * sc(z);
        g.beginPath(); g.moveTo(cx - e, y); g.lineTo(cx + e, y); g.stroke();
      }
      /* 공책 여백선 · 줄 나눔 */
      g.strokeStyle = 'rgba(240,68,82,0.45)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(cx - 1.3 * lw() * sc(-0.6), H + 6); g.lineTo(cx, HZ); g.stroke();
      g.strokeStyle = fl[1]; g.lineWidth = 3;
      for (var d0 = -(s.dist % 4); d0 < ZF; d0 += 4) {
        var za = Math.max(-0.6, d0), zb = d0 + 2;
        if (zb <= -0.6) continue;
        for (var sd = -1; sd <= 1; sd += 2) {
          g.lineWidth = Math.max(1, 4 * sc(za));
          g.beginPath(); g.moveTo(xz(sd * 0.5, za), yz(za)); g.lineTo(xz(sd * 0.5, zb), yz(zb)); g.stroke();
        }
      }
      /* 양쪽 책장 벽 */
      var WH = H * 1.3, base = Math.floor(s.dist / SEG);
      for (i = Math.ceil(ZF / SEG); i >= 0; i--) {
        var z0 = Math.max(-0.6, i * SEG - off), z1 = i * SEG - off + SEG;
        if (z1 <= -0.6) continue;
        var s0 = sc(z0), s1 = sc(z1), y0 = yz(z0), y1 = yz(z1), id = i + base;
        for (var side = -1; side <= 1; side += 2) {
          var x0 = cx + side * edge * s0, x1 = cx + side * edge * s1;
          g.fillStyle = wall[(id & 1)];
          quad(g, x0, y0, x1, y1, x1, y1 - WH * s1, x0, y0 - WH * s0);
          for (var r = 0; r < 4; r++) {
            var h0 = 0.06 + r * 0.24, h1 = h0 + 0.17, hash = (id * 7 + r * 3 + (side > 0 ? 5 : 0)) % BOOK.length;
            g.fillStyle = BOOK[(hash + BOOK.length) % BOOK.length];
            g.globalAlpha = dark ? 0.32 : 0.5;
            var xm = (x0 + x1) / 2, ym0 = (y0 + y1) / 2, sm = (s0 + s1) / 2;
            quad(g, x0, y0 - WH * s0 * h0, xm, ym0 - WH * sm * h0, xm, ym0 - WH * sm * (h1 - (id % 3) * 0.03), x0, y0 - WH * s0 * (h1 - (id % 3) * 0.03));
            g.fillStyle = BOOK[(hash + 2) % BOOK.length];
            quad(g, xm, ym0 - WH * sm * h0, x1, y1 - WH * s1 * h0, x1, y1 - WH * s1 * (h1 - 0.02), xm, ym0 - WH * sm * (h1 - 0.02));
            g.globalAlpha = 1;
          }
        }
        /* 천장 등 */
        if ((id % 3) === 0 && z0 > 0.5) {
          var ly = y0 - WH * s0 * 1.02;
          if (ly > -10) { g.fillStyle = dark ? 'rgba(255,212,59,0.35)' : 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(cx, ly, 26 * s0 * W / 360 + 2, 5 * s0 + 1, 0, 0, TAU); g.fill(); }
        }
      }
      /* 먼 곳 안개 */
      var fog = g.createLinearGradient(0, HZ - 30, 0, HZ + 46);
      var fc = dark ? '22,50,94' : '42,116,201';
      fog.addColorStop(0, 'rgba(' + fc + ',0)'); fog.addColorStop(0.42, 'rgba(' + fc + ',0.85)'); fog.addColorStop(1, 'rgba(' + fc + ',0)');
      g.fillStyle = fog; g.fillRect(0, HZ - 30, W, 76);
    }
    function alphaOf(o) {
      var a = clamp((ZF - o.z) / 8, 0, 1);
      if (o.z < PZ) a *= clamp((o.z - (PZ - 1.4)) / 1.4, 0, 1);
      if (o.fade) a *= clamp(o.fade, 0, 1);
      if (o.hit) a *= o.alpha;
      return a;
    }
    function shadow(g, x, y, rx, a) { g.fillStyle = 'rgba(0,0,0,' + (0.16 * a) + ')'; g.beginPath(); g.ellipse(x, y, rx, rx * 0.22, 0, 0, TAU); g.fill(); }
    function drawCart(g, o, x, y, u) {
      var w = u * 0.74, h = u * 0.66, l = x - w / 2, top = y - h - u * 0.1;
      shadow(g, x, y, w * 0.6, 1);
      g.fillStyle = '#5B6472'; g.beginPath(); g.arc(l + w * 0.18, y - u * 0.05, u * 0.06, 0, TAU); g.arc(l + w * 0.82, y - u * 0.05, u * 0.06, 0, TAU); g.fill();
      g.fillStyle = '#0A5FC4'; rr(g, l, top, w, h, u * 0.05); g.fill();
      g.fillStyle = '#3D82D6'; g.fillRect(l + w * 0.06, top + h * 0.47, w * 0.88, h * 0.06);
      for (var r = 0; r < 2; r++) {
        var by = top + h * (r === 0 ? 0.1 : 0.58), bh = h * 0.34, bx = l + w * 0.08;
        for (var k = 0; k < 5; k++) {
          var bw = w * 0.15;
          g.fillStyle = BOOK[(k + r * 2 + (o.lane + 1)) % BOOK.length];
          g.fillRect(bx, by + bh * (k % 2 ? 0.12 : 0), bw * 0.9, bh * (k % 2 ? 0.88 : 1));
          bx += bw + w * 0.01;
        }
      }
      g.fillStyle = '#FFD43B'; rr(g, l + w * 0.2, top - u * 0.1, w * 0.6, u * 0.1, u * 0.02); g.fill();
    }
    function drawStack(g, o, x, y, u) {
      var w = u * 0.72, layers = 3, lh = u * 0.09;
      shadow(g, x, y, w * 0.6, 1);
      for (var k = 0; k < layers; k++) {
        var bw = w * (1 - k * 0.08), yy = y - (k + 1) * lh;
        g.fillStyle = BOOK[(k * 2 + o.lane + 3) % BOOK.length]; rr(g, x - bw / 2 + (k % 2 ? u * 0.02 : -u * 0.02), yy, bw, lh - 1, 2); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.15)'; g.fillRect(x - bw / 2 + 3, yy + lh - 3, bw - 6, 2);
      }
      g.fillStyle = '#F04452'; rr(g, x - w * 0.5, y - layers * lh - u * 0.06, w, u * 0.05, 2); g.fill();
    }
    function drawStar(g, x, y, r) {
      g.fillStyle = '#FFD43B'; g.beginPath();
      for (var i = 0; i < 10; i++) { var rr2 = i % 2 ? r * 0.48 : r, a = -Math.PI / 2 + i * Math.PI / 5 + s.t * 1.5; g.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
      g.closePath(); g.fill(); g.strokeStyle = '#E0B000'; g.lineWidth = 1.5; g.stroke();
    }
    /* 개념 표지판: 멀어도 16px 이상, 다가올수록 커져요 */
    function card(g, word, lane, z, kind, st, a) {
      var W = env.W, s0 = sc(z), slot = W * 0.3, k = clamp((ZG - z) / (ZG - PZ), 0, 1);
      var maxW = slot - 22, fsMax = 18 + 10 * k, f = fitWord(g, word, maxW, 16, fsMax);
      g.font = '800 ' + f.fs + 'px ' + FB;
      var tw = 0; for (var i = 0; i < f.lines.length; i++) tw = Math.max(tw, g.measureText(f.lines[i]).width);
      var lh = Math.round(f.fs * 1.18), cw = Math.min(slot - 6, Math.max(tw + 22, 58 + 20 * k)), ch = f.lines.length * lh + 16 + 4 * k;
      var gx = xz(lane, z), gy = yz(z), x = W / 2 + lane * slot, bottom = gy - 8 - 30 * s0 - (env.reduced ? 0 : Math.sin(s.t * 3 + lane) * 2);
      var mine = kind === 'gate' && !st && Math.round(s.lp) === lane;
      g.globalAlpha = a;
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(gx, gy, lw() * s0 * 0.3 + 2, lw() * s0 * 0.07 + 1, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2; g.setLineDash([3, 4]);
      g.beginPath(); g.moveTo(x, bottom); g.lineTo(gx, gy); g.stroke(); g.setLineDash([]);
      var fill = kind === 'word' ? '#FFD43B' : st === 'ok' ? '#FFD43B' : st === 'dim' ? 'rgba(255,255,255,0.55)' : '#FFFFFF';
      g.fillStyle = fill; rr(g, x - cw / 2, bottom - ch, cw, ch, kind === 'word' ? ch / 2 : 12); g.fill();
      g.lineWidth = mine ? 4 : 3;
      g.strokeStyle = st === 'no' ? '#F04452' : mine ? '#0A5FC4' : kind === 'word' ? '#FFFFFF' : '#FFD43B';
      if (st !== 'dim') g.stroke();
      g.fillStyle = kind === 'word' || st === 'ok' || st === 'no' ? '#191F28' : '#0A5FC4';
      g.font = '800 ' + f.fs + 'px ' + FB; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (i = 0; i < f.lines.length; i++) g.fillText(f.lines[i], x, bottom - ch + 8 + 2 * k + lh * i + lh / 2 + 1);
      if (mine) { g.fillStyle = '#0A5FC4'; g.beginPath(); g.moveTo(x - 7, bottom + 3); g.lineTo(x + 7, bottom + 3); g.lineTo(x, bottom + 10); g.closePath(); g.fill(); }
      g.globalAlpha = 1;
    }
    function drawPlayer(g) {
      var pb = playerBox(), u = pb.u, x = pb.x, foot = pb.foot, w = pb.w, h = pb.h, ground = yz(PZ);
      var blink = s.end < 0 && s.inv > s.t && Math.floor(s.t * 12) % 2 === 0;
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(x, ground, w * (0.62 - s.jy * 0.2), w * 0.14, 0, 0, TAU); g.fill();
      if (blink) g.globalAlpha = 0.35;
      g.save();
      var tilt = s.end > 0 ? Math.min(1.3, (s.t - s.end + 0.9) * 3) : (s.lane - s.lp) * 0.22;
      g.translate(x, foot); g.rotate(tilt);
      if (itemOn(s, 'shield')) {
        g.strokeStyle = '#FFD43B'; g.lineWidth = 3; g.fillStyle = 'rgba(255,212,59,0.16)';
        g.beginPath(); g.ellipse(0, -h * 0.62, w * 0.95, h * 0.85, 0, 0, TAU); g.fill(); g.stroke();
      }
      var leg = u * 0.12, sw = s.jt >= 0 || s.end > 0 ? 0 : Math.sin(s.run) * leg * 0.55;
      g.strokeStyle = '#0A5FC4'; g.lineWidth = Math.max(3, u * 0.05); g.lineCap = 'round';
      g.beginPath(); g.moveTo(-w * 0.22, -leg); g.lineTo(-w * 0.22, -Math.max(0, sw)); g.moveTo(w * 0.22, -leg); g.lineTo(w * 0.22, -Math.max(0, -sw)); g.stroke();
      var top = -leg - h, fold = w * 0.3;
      g.fillStyle = '#FFFFFF'; g.beginPath();
      g.moveTo(-w / 2, top + 5); g.arcTo(-w / 2, top, -w / 2 + 5, top, 5); g.lineTo(w / 2 - fold, top); g.lineTo(w / 2, top + fold);
      g.lineTo(w / 2, -leg - 5); g.arcTo(w / 2, -leg, w / 2 - 5, -leg, 5); g.lineTo(-w / 2 + 5, -leg); g.arcTo(-w / 2, -leg, -w / 2, -leg - 5, 5); g.closePath(); g.fill();
      g.strokeStyle = '#0A5FC4'; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke();
      g.fillStyle = '#C9E2FF'; g.beginPath(); g.moveTo(w / 2 - fold, top); g.lineTo(w / 2 - fold, top + fold); g.lineTo(w / 2, top + fold); g.closePath(); g.fill();
      /* 등에 달린 책갈피 끈 */
      g.fillStyle = '#0A5FC4'; g.beginPath();
      g.moveTo(-w * 0.12, top); g.lineTo(w * 0.06, top); g.lineTo(w * 0.06, top + h * 0.72); g.lineTo(-w * 0.03, top + h * 0.62); g.lineTo(-w * 0.12, top + h * 0.72); g.closePath(); g.fill();
      g.restore();
      g.globalAlpha = 1;
    }
    function draw(g) {
      var W = env.W, i, dark = env.pal === PAL.dark;
      if (!env.reduced && s.shake > s.t) g.translate(rnd(-4, 4), rnd(-3, 3));
      drawWorld(g, dark);
      /* 관문 줄 (바닥 띠) */
      if (s.gate && s.gate.z > -1) {
        var gz = Math.max(s.gate.z, -0.5), gy = yz(gz), ge = 1.5 * lw() * sc(gz), ga = s.gate.done ? clamp(s.gate.fade, 0, 1) : 1;
        g.globalAlpha = ga * 0.85; g.fillStyle = '#FFD43B';
        g.fillRect(W / 2 - ge, gy - Math.max(2, 7 * sc(gz)), ge * 2, Math.max(2, 7 * sc(gz)));
        g.globalAlpha = 1;
      }
      /* 먼 것부터 그려요 */
      var list = s.objs.slice().sort(function (a, b) { return b.z - a.z; }), drewMe = false;
      for (i = 0; i < list.length; i++) {
        var o = list[i];
        if (!drewMe && o.z < PZ) { drawPlayer(g); drewMe = true; }
        if (o.got || o.z > ZF) continue;
        var a = alphaOf(o);
        if (a <= 0.01) continue;
        var s0 = sc(o.z), u = lw() * s0, x = xz(o.lane, o.z), y = yz(o.z);
        g.save(); g.globalAlpha = a;
        if (o.hit) { x += o.kx * o.ka * u * 0.4; y += o.ky * u; g.translate(x, y); g.rotate(o.kx * o.ka * 0.5); g.translate(-x, -y); }
        if (o.kind === 'cart') drawCart(g, o, x, y, u);
        else if (o.kind === 'stack') drawStack(g, o, x, y, u);
        else if (o.kind === 'star') drawStar(g, x, y - u * 0.34 + (env.reduced ? 0 : Math.sin(s.t * 4 + o.z) * u * 0.03), Math.max(3, u * 0.12));
        else if (o.kind === 'item') { shadow(g, x, y, u * 0.25, 1); pill(g, x, y - u * 0.42, o.k, clamp(s0 * 1.6, 0.75, 1.15)); }
        g.restore();
        if (o.kind === 'word') card(g, o.word, o.lane, o.z, 'word', '', a);
      }
      if (!drewMe) drawPlayer(g);
      /* 관문 표지판은 맨 위에 (읽기 쉽게) */
      if (s.gate && s.gate.z <= ZG + 0.1) {
        var gt = s.gate, ga2 = clamp(gt.age / 0.3, 0, 1) * (gt.done ? clamp(gt.fade, 0, 1) : 1);
        for (i = gt.opts.length - 1; i >= 0; i--) {
          var op = gt.opts[i], st = '';
          if (gt.done) { st = op.ok ? 'ok' : op === gt.pick ? 'no' : 'dim'; if (gt.done === 'ok' && !op.ok) continue; }
          card(g, op.w, op.lane, Math.max(gt.z, PZ + 0.3), 'gate', st, ga2);
        }
      }
      if (s.flash > s.t) { g.fillStyle = 'rgba(240,68,82,' + (env.reduced ? 0.12 : 0.22) + ')'; g.fillRect(-6, -6, W + 12, H + 12); }
      status(g, W, H - 16, s);
      if (s.clue) banner(g, W, 6, s.clue.d ? '뜻에 맞는 개념 줄로 달려요' : '이 개념 줄로 달려요', s.clue.d || s.clue.right, !s.clue.d, '');
      else if (s.say && s.say.until > s.t) banner(g, W, 6, s.say.ok ? '정답이에요' : '아쉬워요', s.say.text, false, s.say.ok ? 'ok' : 'no');
    }
    self.reset();
    return self;
  }

  var MAKERS = { A: Runner, B: Tower, C: Snake, D: Plane, E: Dash };
  var ORDER = ['A', 'B', 'C', 'D', 'E'];
  var NAMES = { A: '개념 러너', B: '개념 탑', C: '단어 뱀', D: '종이비행기', E: '개념 질주' };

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
      '<div class="stg-head">' +
      (this.opts.title === false ? '' : '<p class="stg-title">' + esc(this.opts.title || '기다리는 동안 한 판 해볼까요?') + '</p>') +
      (this.opts.tabs === false ? '' : '<div class="stg-tabs" role="tablist" aria-label="게임 고르기">' + ORDER.map(function (id) {
        return '<button type="button" role="tab" class="stg-tab" data-g="' + id + '" aria-selected="false" aria-label="' + NAMES[id] + '" title="' + NAMES[id] + '"><b>' + id + '</b></button>';
      }).join('') + '</div>') + '</div>' +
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
    var first = MAKERS[this.opts.game] ? this.opts.game : (ORDER.indexOf(saved) >= 0 ? saved : 'A');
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
      var t = e.target, arrow = /^Arrow/.test(e.key);
      if (t && t !== document.body && t !== me.cv && /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName)) {
        /* a focused button in the game card: Space/Enter press it, arrows never scroll the page */
        if (!(arrow && t.tagName === 'BUTTON' && root.contains(t))) return;
        if (t.classList.contains('stg-tab')) {
          e.preventDefault();
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          var at = ORDER.indexOf(me.active), nx = ORDER[(at + (e.key === 'ArrowLeft' ? ORDER.length - 1 : 1)) % ORDER.length];
          me.switchTo(nx);
          var nb = root.querySelector('.stg-tab[data-g="' + nx + '"]');
          try { if (nb) nb.focus(); } catch (x1) { /* 무시 */ }
          return;
        }
      }
      if (t && t.isContentEditable) return;
      var rec = me.rec(), k = e.key === ' ' || e.code === 'Space' ? ' ' : KEYS[e.key];
      if (!k) return;
      /* the game owns Space and the arrows while it is on screen, in every state (ready, pause, over): no page scroll */
      if (k === ' ' || arrow) e.preventDefault();
      if (rec.st !== 'play') {
        if (k === ' ' || arrow || rec.g.fwdStart) {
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
