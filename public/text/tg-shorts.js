/* StudyTok · tg-shorts.js — 진짜 쇼츠 프레임 + 커뮤 썰 반응 + 효과음 (12/9 owner: "진짜 유튜브 쇼츠 보는 느낌으로. 자극적으로.
 * 커뮤니티 썰 느낌으로. ㅋㅋ ㅇㅈ 이런거 넣은건 좋았다").
 *
 * Zero AI tokens. Everything is drawn from fields the deck already has:
 *   - 쇼츠 프레임: black band (hook white, title yellow), content panel, channel line '@{과목}썰 · 구독', red progress bar
 *     that fills while the 썰 목소리 reads and then stops (no auto-advance).
 *   - 커뮤 댓글: the short's own `cmts` (written by the make step, 2 per concept short) or, for older decks, comment
 *     templates filled with the concept name. They pop in one by one when the reading ends; tap ♥ to like.
 *   - 화면 흔들림(두둥), and free sound effects made with Web Audio (띠용 · 두둥 · 정답 딩 · 땡 · 넘기는 소리).
 *     (The double-tap heart left with the comment system, 12/9.)
 * Calm cards (tragedy cases) get the frame only: no comments, no sounds.
 * Text-type shorts (.rd-short, 12/9) get none of the frame: each scene is its own full design.
 * 보기 설정: '쇼츠 화면' (pref shorts) and '효과음' (pref sfx).
 */
(function () {
  "use strict";
  var W = window, D = document, ST = W.StudyTok;
  if (!ST) return;
  function pref(k) { try { return ST.pref ? ST.pref(k) : null; } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}|\$/g, "").replace(/\s+/g, " ").trim(); }
  function clip(s, n) { s = plain(s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function reduce() { try { return W.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function hash(s) { var h = 2166136261; s = String(s || ""); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function shortsOn() { return pref("shorts") !== false; }
  function sfxOn() { return pref("sfx") !== false; }
  function applyFrame() { D.documentElement.setAttribute("data-tgshorts", shortsOn() ? "on" : "off"); }
  applyFrame();
  /* text mode: the player's header 소리 button drives nothing here (the 썰 목소리 has its own rail button and 보기 설정) */
  try { if (!ST.textMode || ST.textMode()) D.documentElement.setAttribute("data-tgtext", "1"); } catch (e) {}

  /* ---------- 효과음: synthesized with Web Audio, no files, 0원 ---------- */
  var AC = null;
  function ac() {
    if (!AC) { try { var C = W.AudioContext || W.webkitAudioContext; if (!C) return null; AC = new C(); } catch (e) { return null; } }
    if (AC.state === "suspended") { try { AC.resume(); } catch (e) {} }
    return AC;
  }
  /* 12/11 owner: "볼륨 많이 낮춰서": every effect goes through one quiet bus, under the voice */
  var BUS = null, SFX_VOL = 0.3;
  function bus(a) { if (!BUS) { BUS = a.createGain(); BUS.gain.value = SFX_VOL; BUS.connect(a.destination); } return BUS; }
  var unlocked = false;
  function unlock() { if (unlocked) return; unlocked = true; ac(); }
  ["pointerdown", "keydown", "touchstart"].forEach(function (ev) { D.addEventListener(ev, unlock, { capture: true, passive: true, once: true }); });
  function tone(type, f0, f1, dur, vol, at) {
    var a = ac(); if (!a) return;
    var t = a.currentTime + (at || 0), o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus(a)); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, vol, f0, f1, at) {
    var a = ac(); if (!a) return;
    var t = a.currentTime + (at || 0), n = Math.floor(a.sampleRate * dur), b = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    var s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
    s.buffer = b; f.type = "bandpass"; f.Q.value = 0.9; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus(a)); s.start(t); s.stop(t + dur + 0.02);
  }
  var SND = {
    whoosh: function () { noise(0.22, 0.05, 600, 3200); },
    boing: function () { tone("sine", 220, 880, 0.16, 0.22); tone("sine", 880, 260, 0.28, 0.18, 0.15); },
    dudung: function () { tone("sine", 110, 48, 0.26, 0.55); noise(0.08, 0.05, 180, 90); tone("sine", 92, 40, 0.42, 0.6, 0.24); noise(0.1, 0.06, 150, 70, 0.24); },
    ding: function () { tone("sine", 1046, 1046, 0.14, 0.18); tone("sine", 1568, 1568, 0.34, 0.16, 0.1); },
    buzz: function () { tone("square", 150, 120, 0.32, 0.07); tone("square", 110, 95, 0.36, 0.06, 0.05); },
    pop: function () { tone("sine", 520, 1180, 0.07, 0.12); },
    heart: function () { tone("triangle", 880, 1320, 0.1, 0.14); tone("triangle", 1320, 1760, 0.14, 0.1, 0.08); },
    sub: function () { tone("sine", 660, 660, 0.08, 0.14); tone("sine", 990, 990, 0.18, 0.12, 0.08); },
    /* 12/11 the stock sounds of shorts editing, synthesized (no files): the deep reveal hit, cut swish, typing tick,
       camera shutter, record scratch, riser, cash register, ta-da */
    boom: function () { tone("sine", 160, 36, 0.75, 0.95); tone("sine", 80, 30, 0.9, 0.6, 0.02); noise(0.06, 0.25, 220, 60); },
    swish: function () { noise(0.16, 0.09, 3200, 500); },
    tick: function () { tone("square", 1900, 1500, 0.025, 0.05); },
    shutter: function () { noise(0.035, 0.16, 5200, 2600); noise(0.06, 0.12, 3000, 1400, 0.07); },
    scratch: function () { noise(0.1, 0.14, 700, 2600); noise(0.12, 0.12, 2600, 600, 0.09); },
    riser: function () { tone("sawtooth", 180, 1100, 0.55, 0.045); noise(0.55, 0.05, 500, 5200); },
    cash: function () { noise(0.03, 0.12, 4200, 3000); tone("sine", 1318, 1318, 0.12, 0.16, 0.03); tone("sine", 1760, 1760, 0.14, 0.15, 0.09); tone("sine", 2637, 2637, 0.4, 0.13, 0.15); },
    tada: function () { tone("triangle", 523, 523, 0.1, 0.14); tone("triangle", 659, 659, 0.1, 0.14, 0.09); tone("triangle", 784, 784, 0.1, 0.14, 0.18); tone("triangle", 1046, 1046, 0.42, 0.16, 0.27); }
  };
  function play(name) { if (!sfxOn() || !unlocked) return; try { var f = SND[name]; if (f) f(); } catch (e) {} }
  /* tg-fun's caption sfx ("띠용?", "두둥", quiz pops) call this */
  ST.sound = function (text, cls) {
    var t = String(text || "");
    if (/띠용/.test(t)) play("boing");
    else if (/두둥/.test(t)) { play("dudung"); shake(); }
    else if (/\bok\b/.test(cls || "")) play("ding");
    else if (/\bno\b/.test(cls || "")) play("buzz");
  };
  ST.sfx = play;
  ST.sfxNames = function () { return Object.keys(SND); };

  var cur = null;
  function keyOf(i) { return i ? [i.sid, i.k, i.kind, i.ci].join(":") : ""; }
  function same(i) { return cur && keyOf(cur) === keyOf(i); }
  function shortEl(info) { return info && info.el ? info.el.querySelector(".tge .short") : null; }
  function calm(info) { return !!(info && info.card && info.card.tge && info.card.tge.calm); }
  function shake() {
    var s = shortEl(cur); if (!s || reduce() || !shortsOn()) return;
    s.classList.remove("tgshake"); void s.offsetWidth; s.classList.add("tgshake");
    setTimeout(function () { s.classList.remove("tgshake"); }, 450);
  }

  /* ---------- channel line ---------- */
  function boardOf(info) {
    var d = info.deck || {}, h0 = (d.cards || [])[0] || {};
    var b = plain(h0.board || "") || plain(String(d.title || "").split(/[·:\-]/)[0]);
    b = b.replace(/\s*\d+\s*(강|장|주차|회).*$/, "").replace(/\s+/g, "");
    return b.slice(0, 8) || "공부";
  }
  var SUBK = "st.tgsub";
  function subs() { try { return JSON.parse(localStorage.getItem(SUBK) || "{}") || {}; } catch (e) { return {}; } }
  function setSub(b, v) { try { var s = subs(); if (v) s[b] = 1; else delete s[b]; localStorage.setItem(SUBK, JSON.stringify(s)); } catch (e) {} }
  function channel(info, meta) {
    if (!meta || meta.querySelector(".tgch")) return;
    var b = boardOf(info), on = !!subs()[b];
    var n = D.createElement("span"); n.className = "tgch";
    n.innerHTML = '<span class="tgch-av" aria-hidden="true">🔥</span><span class="tgch-n">@' + esc(b) + '썰</span><button type="button" class="tgch-sub' + (on ? " on" : "") + '">' + (on ? "구독중" : "구독") + "</button>";
    var bt = n.querySelector("button");
    bt.addEventListener("click", function (e) {
      e.stopPropagation();
      var v = !bt.classList.contains("on"); setSub(b, v);
      D.querySelectorAll(".tgch-sub").forEach(function (x) { if (x.closest(".tgch") && x.closest(".tgch").querySelector(".tgch-n").textContent === "@" + b + "썰") { x.classList.toggle("on", v); x.textContent = v ? "구독중" : "구독"; } });
      if (v) play("sub");
    });
    ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { bt.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    meta.insertBefore(n, meta.firstChild);
  }

  /* ---------- hook sticker emoji (shorts headline feel) ---------- */
  function emoji(info, hk) {
    if (!hk || hk.querySelector(".tgemo") || calm(info)) return;
    var t = hk.textContent || "";
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t)) return;
    var e = /근데|반전|그런데|정반대/.test(t) ? "😱" : /POV/.test(t) ? "👀" : /\d/.test(t) ? "💸" : /\?$/.test(t.trim()) ? "🤔" : /함정|착각|틀/.test(t) ? "🚨" : "🔥";
    var n = D.createElement("span"); n.className = "tgemo"; n.textContent = " " + e; n.setAttribute("aria-hidden", "true");
    hk.appendChild(n);
  }

  /* ---------- community comments ---------- */
  var NICK = ["익명", "익명", "익명", "글쓴이 아님", "F 면제 기원", "벼락치기 장인", "과탑 지망생", "새내기"];
  function tmpl(info) {
    var t = (info.card && info.card.tge) || {}, cs = (info.deck && info.deck.tge && info.deck.tge.cs) || [];
    var c = null; for (var i = 0; i < cs.length; i++) if ((t.c || []).indexOf(cs[i].id) >= 0) { c = cs[i]; break; }
    var n = clip((c && c.name) || t.title || "", 12);
    var pool = [
      "아 " + n + " 이제야 이해됨ㅋㅋ",
      "ㄹㅇ 이거 시험에 그대로 나옴",
      "비유 미쳤다 저장 박고 감",
      "교수님 이렇게 설명해 주시지…",
      n + " 이 썰로 외우면 평생 안 까먹을 듯",
      "나만 지금 알았냐ㅋㅋㅋ",
      "와 이건 좀 소름 돋는데",
      "다음 편 빨리 올려 주세요 현기증 남"
    ];
    if (c && c.trap) pool.push("나 이거 시험에서 틀렸었음ㅠ 함정 조심");
    var h = hash(t.title || n), a = h % pool.length, b = (a + 1 + (h >> 8) % (pool.length - 1)) % pool.length;
    return [pool[a], pool[b]];
  }
  function likes(s) { var v = 120 + hash(s) % 2600; return v >= 1000 ? (Math.round(v / 100) / 10) + "천" : String(v); }
  function comments(info, body) {
    if (!body || calm(info)) return null;
    var old = body.querySelector(".tgcm"); if (old) return old;
    var t = (info.card && info.card.tge) || {};
    if (t.beats) return null; /* 12/9 story short: its own captions and play bar fill the bottom */
    var list = (Array.isArray(t.cmts) && t.cmts.length ? t.cmts : tmpl(info)).slice(0, 2).map(function (x) { return clip(x, 32); }).filter(Boolean);
    if (!list.length) return null;
    var box = D.createElement("div"); box.className = "tgcm";
    box.innerHTML = list.map(function (x, i) {
      var nk = NICK[(hash(x) + i) % NICK.length];
      return '<div class="tgcm-i"><span class="w"><span class="n">' + esc(nk) + (i === 0 ? "<em>베댓</em>" : "") + '</span><span class="t">' + esc(x) + '</span></span><button type="button" class="tgcm-lk" aria-label="좋아요"><b>♥</b><span>' + likes(x) + "</span></button></div>";
    }).join("") + '<button type="button" class="tgcm-chip" aria-label="댓글 다시 보기">💬 ' + likes((t.title || "") + "c") + "</button>";
    box.querySelectorAll(".tgcm-lk").forEach(function (bt) {
      bt.addEventListener("click", function (e) {
        e.stopPropagation();
        var on = !bt.classList.contains("on"); bt.classList.toggle("on", on);
        var sp = bt.querySelector("span"), raw = sp.textContent;
        if (/^\d+$/.test(raw)) sp.textContent = String(+raw + (on ? 1 : -1));
        if (on) play("heart");
      });
    });
    box.querySelector(".tgcm-chip").addEventListener("click", function (e) { e.stopPropagation(); box.dataset.in = ""; reveal(info); });
    box.querySelectorAll("button").forEach(function (bt) { ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { bt.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); }); });
    body.appendChild(box);
    return box;
  }
  /* one bubble at a time like a live chat, then a small 💬 chip that replays them */
  function reveal(info) {
    var s = shortEl(info); if (!s || !same(info)) return;
    var box = s.querySelector(".tgcm"); if (!box || box.dataset.in) return;
    if (s.closest(".tgsh-host") && s.closest(".tgsh-host").querySelector(".tgcmt")) { setTimeout(function () { reveal(info); }, 1500); return; } /* 베댓 투표 first */
    box.dataset.in = "1";
    var items = box.querySelectorAll(".tgcm-i"), chip = box.querySelector(".tgcm-chip"), STEP = 2600;
    chip.classList.remove("in");
    items.forEach(function (it, i) {
      it.classList.remove("in", "out");
      setTimeout(function () { if (!same(info)) return; it.classList.add("in"); play("pop"); }, 200 + i * STEP);
      setTimeout(function () { if (!same(info)) return; if (it.querySelector(".tgcm-lk.on") && i === items.length - 1) return; it.classList.add("out"); it.classList.remove("in"); }, 200 + (i + 1) * STEP - 250);
    });
    setTimeout(function () { if (same(info)) chip.classList.add("in"); }, 200 + items.length * STEP);
  }

  /* ---------- progress bar ---------- */
  var progT = 0;
  function prog(info, frac, done) {
    var s = shortEl(info); if (!s) return;
    var p = s.querySelector(".tgprog");
    if (!p) { p = D.createElement("div"); p.className = "tgprog"; p.innerHTML = "<i></i>"; (s.querySelector(".card") || s).appendChild(p); }
    p.classList.toggle("done", !!done);
    if (!done) p.firstChild.style.width = Math.max(0, Math.min(100, frac * 100)) + "%";
  }
  function finish(info) { if (!same(info)) return; prog(info, 1, true); reveal(info); }

  /* ---------- per page ---------- */
  function decorate(info, tries) {
    if (!same(info)) return;
    var s = shortEl(info);
    if (!s || !s.querySelector(".card")) { if ((tries || 0) < 12) setTimeout(function () { decorate(info, (tries || 0) + 1); }, 120); return; }
    /* 12/9 text-type short: the scene is its own full design, so the shorts frame, comments and bar stay off */
    if (s.classList.contains("rd-short")) { info.el.classList.add("tgrd-host"); return; }
    s.classList.add("tgsh"); info.el.classList.add("tgsh-host");
    channel(info, s.querySelector(".z-meta"));
    emoji(info, s.querySelector(".s-hook"));
    if (info.card && info.card.k === "concept") comments(info, s.querySelector(".z-body"));
    prog(info, 0, false);
    /* voice off: the bar runs at reading pace, then the card stops and the comments come in */
    clearTimeout(progT);
    if (voiced) return;
    /* no voice (off, or the device has none): the bar runs at reading pace, then the card stops and the comments come in.
       With the voice on, its own progress events take over as soon as the first phrase starts. */
    var t = info.card.tge || {};
    var txt = plain([t.hook, t.title || info.card.title].concat(t.lines || []).join(" "));
    var vo = ST.voice && ST.voice.on && ST.voice.on();
    var ms = Math.max(2200, Math.min(vo ? 12000 : 6500, txt.length * (vo ? 120 : 70)));
    requestAnimationFrame(function () {
      if (voiced) return;
      var p = s.querySelector(".tgprog i"); if (p) { p.style.transition = "width " + ms + "ms linear"; p.style.width = "100%"; }
    });
    progT = setTimeout(function () { if (!voiced) finish(info); }, ms);
  }
  var voiced = false;
  W.addEventListener("st-voice", function (e) {
    var d = e.detail || {}; if (!cur || cur.kind !== "card") return;
    if (!voiced) { voiced = true; clearTimeout(progT); }
    if (d.done) { clearTimeout(progT); progT = setTimeout(function () { finish(cur); }, 250); return; }
    if (d.n) { var s = shortEl(cur), p = s && s.querySelector(".tgprog i"); if (p) p.style.transition = "width .5s linear"; prog(cur, (d.i + 1) / d.n, false); }
  });
  var first = true;
  W.addEventListener("st-feed-page", function (e) {
    var info = e.detail || null;
    clearTimeout(progT);
    cur = info; voiced = false;
    if (!info) return;
    if (!first && !calm(info)) play("whoosh");
    first = false;
    if (info.kind === "card" && info.card && (info.card.k === "concept" || info.card.k === "quiz")) {
      try { decorate(info, 0); } catch (err) { console.warn("[tg-shorts]", err); }
    }
  });
  W.addEventListener("st-pref", function (e) { var d = e.detail || {}; if (d.k === "shorts") applyFrame(); });
})();
