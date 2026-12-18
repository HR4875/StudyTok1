/* StudyTok TEXT 최신 — 12/4 피드 개편 (owner 이루매).
 *
 * The text-graphic shorts are not videos any more: no timeline, no clock, no auto-advance, no playback speed.
 *   - Every card is its own full-height page in ONE vertical pager (Reels / Shorts): the page follows the finger,
 *     snaps at 18 % of the height or on a fast flick, rubber-bands at the ends, one page per wheel flick, ↑↓ / PageUp /
 *     PageDown / Space / j k on the keyboard.
 *   - A card plays its entrance on the first visit, then HOLDS until the reader swipes. A card you come back to is
 *     already complete (design #43). Double-tap replays the entrance.
 *   - Horizontal swipe pulls a memo note out, slightly tilted: finger → opens 「왜? 노트」 (from the left edge),
 *     finger ← opens 「원문 노트」 (from the right edge). MEMO_SIDES flips this in one place.
 *   - A shorts-style action rail on the right (원문 · 왜? · 저장 · 공유 · 오답 n) opens the same notes.
 *   - 보기 설정 / 디버그: 「추가 정보 여는 법」 둘 다 · 기본 / 스와이프만 / 버튼만, plus local counters (never sent).
 *
 * Load order: tg-shell.js → tg-feed.js → engine files → tg-bridge.js → app.js.
 * Bundle wiring (build/build.mjs): the feed `Cw` lists one item per card ({kind:"card"}), renders <TgCardPage>
 * (→ ST.mountCardPage) and calls ST.attachPager(.fscroll) once; its go-to function calls pager.to(i).
 */
(function () {
  "use strict";
  var W = window, ST = W.StudyTok;
  if (!ST) return;
  var qs = (function () { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(""); } })();

  /* finger direction → which note. The coach mark reads '← 원문 · 왜? →' (arrows = finger direction). */
  var MEMO_SIDES = { right: "map", left: "src" };   /* 12/11 owner: "오른쪽으로 슬라이드 하면 … 수직 창 … 개념맵" */
  ST.MEMO_SIDES = MEMO_SIDES;

  /* ---------------- helpers ---------------- */
  function ls(k, v) {
    try {
      if (arguments.length === 1) { var s = localStorage.getItem(k); return s == null ? null : JSON.parse(s); }
      if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) { return arguments.length === 1 ? null : false; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}/g, "").replace(/\[\[(.+?)\]\]/g, "$1").replace(/\s+/g, " ").trim(); }
  function rich(s) { return ST.rich ? ST.rich(String(s == null ? "" : s).replace(/\[\[(.+?)\]\]/g, "$1")) : esc(s); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  var reduce = function () { return ST.reduce ? ST.reduce() : false; };
  function emit(name, detail) { try { W.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }

  function memoMode() { var m = ST.pref("memo"); return m === "swipe" || m === "button" ? m : "both"; }
  function devOn() { return ST.pref("dev") === true || qs.get("debug") === "1"; }
  function snapAt() { var v = +ST.pref("snap"); return v === 0.12 || v === 0.25 ? v : 0.18; }
  /* 12/10 owner ("스크롤하면 다음 개념 이런건가?" → 둘 다 써 보고 고르기): what a vertical swipe / wheel turns.
     "scene" (default, 12/9 "스크롤 하면 다음 설명으로") = the next scene; "concept" = the first scene of the next concept, with the
     scenes and the quiz inside one concept turned by taps. Kept in memory too: storage can be blocked where this runs. */
  var scrollPick = null;
  function scrollMode() { var m = scrollPick || ST.pref("scroll"); return m === "scene" ? "scene" : "concept"; }   /* 12/10 owner: scroll = next concept is the default */
  function setScrollMode(m) { scrollPick = m === "scene" ? "scene" : "concept"; ST.pref("scroll", scrollPick); }
  function scrollSwitchOn() { return !!(W.TG_TEST && W.TG_TEST.scrollSwitch) || ST.pref("scrollsw") === true; }
  ST.scrollMode = scrollMode;
  ST.memoMode = memoMode;

  /* experiment counters (this device only, never sent): how notes were opened, pages moved */
  var EXK = "st.tg.exp";
  function expGet() { var e = ls(EXK) || {}; return { src: e.src || { swipe: 0, btn: 0, key: 0 }, why: e.why || { swipe: 0, btn: 0, key: 0 }, pages: e.pages || 0 }; }
  function expAdd(kind, how) {
    var e = expGet();
    if (kind === "pages") e.pages++; else { e[kind] = e[kind] || {}; e[kind][how] = (e[kind][how] || 0) + 1; }
    ls(EXK, e); emit("st-exp", e);
  }
  ST.expStats = expGet;

  /* reached cards: first visit plays the entrance, a returning visit shows the final state (design #43) */
  var RK = "st.tg.reach";
  var reachMem = ls(RK) || {};
  function reached(sid, k, ci) { var a = reachMem[sid + ":" + k]; return !!a && a.indexOf(ci) >= 0; }
  function markReach(sid, k, ci) {
    var key = sid + ":" + k, a = reachMem[key] || (reachMem[key] = []);
    if (a.indexOf(ci) < 0) { a.push(ci); ls(RK, reachMem); }
  }
  /* a page that was visited while its scene was still being written: the scene's first real visit plays its entrance */
  function unReach(sid, k, ci) {
    var a = reachMem[sid + ":" + k], i = a ? a.indexOf(ci) : -1;
    if (i >= 0) { a.splice(i, 1); ls(RK, reachMem); }
  }
  ST.reachedCards = function (sid, k) { return (reachMem[sid + ":" + k] || []).slice(); };

  /* saved cards (저장) */
  var SVK = "st.tg.saved";
  function savedList() { return ls(SVK) || []; }
  ST.isSaved = function (sid, k, ci) { return isSaved(sid, k, ci); };
  ST.toggleSaved = function (info) { return toggleSaved(info); };
  function isSaved(sid, k, ci) { return savedList().some(function (x) { return x.sid === sid && x.k === k && x.ci === ci; }); }
  function toggleSaved(info) {
    var L = savedList(), i = -1;
    L.forEach(function (x, j) { if (x.sid === info.sid && x.k === info.k && x.ci === info.ci) i = j; });
    if (i >= 0) { L.splice(i, 1); ls(SVK, L); return false; }
    L.push({ sid: info.sid, k: info.k, ci: info.ci, title: plain(info.card && info.card.title || ""), p: info.card && info.card.p, at: Date.now() });
    ls(SVK, L.slice(-200));
    return true;
  }
  ST.savedCards = savedList;

  /* decks are normalized once per stored object */
  var normCache = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  /* 12/10 쓰는 대로 채우기: a deck that was handed over while its story was still being written (deck.tge.fill) joins
     its fill here, so the scenes that arrive are written into this very object (tg-bridge.js: TG.bindFill). Each change
     is announced with 'st-fill': the normalized copy is dropped, and the mounted pages of that deck read it again. */
  function bindFill(raw) { try { if (raw && raw.tge && raw.tge.fill && W.TG && W.TG.bindFill) W.TG.bindFill(raw); } catch (e) {} }
  W.addEventListener("st-fill", function (e) {
    var os = (e.detail && e.detail.objs) || [];
    if (normCache) os.forEach(function (o) { try { normCache.delete(o); } catch (x) {} });
  });
  function deckOf(raw, sid, k) {
    if (!raw) return null;
    bindFill(raw);
    if (normCache && normCache.has(raw)) return normCache.get(raw);
    var d = ST.normalizeDeck(raw, raw.pages || []);
    if (!d.cards.length) d.cards = [{ k: "hook", title: d.title || "빈 카드", lines: ["이 편은 카드가 없어요."] }];
    try { Object.defineProperty(d, "_at", { value: { sid: sid, k: k }, configurable: true }); } catch (e) {}
    if (normCache) normCache.set(raw, d);
    return d;
  }
  ST.feedDeck = function (sid, k) { return ST.deckOf ? deckOf(ST.deckOf(sid, k), sid, k) : null; };
  /* 12/9 owner: "목차·표지는 넘어가도 돼". A page its writer skipped (cover, contents, empty answer sheet) has a deck (so
     the series keeps its numbering) but no page in the feed: the reader goes straight to the next real card. */
  function skipDeckRaw(raw) { return !!(raw && raw.skip && Array.isArray(raw.cards) && raw.cards[0] && raw.cards[0].skipPage); }
  ST.cardCount = function (raw) { if (skipDeckRaw(raw)) return 0; bindFill(raw); return raw && Array.isArray(raw.cards) && raw.cards.length ? raw.cards.length : 1; };

  /* ---------------- geometry: card + rail column ---------------- */
  var BAR = 56, RAILW = 44;
  function railOn() { return memoMode() !== "swipe"; }
  /* 12/9 owner: reels feel. On a phone the card fills the whole page (edge to edge, top to bottom), so the next card is
     glued to this one while you drag; the header floats over its top and the tools sit in a bar over its bottom.
     Wider screens keep a 9:16 card with the same bar under it. g.pad = the card's own safe area (header / bar). */
  var BB = 64, BBF = 0, YTGUT = 0;   /* 12/18 owner: "실제 유튜브 처럼 전체화면" — on a phone the short fills the screen, no strip under it */
  function geom(Wd, Hd) {
    var rail = railOn(), bb = rail ? (Wd <= 600 && Hd >= Wd * 1.45 ? BBF : BB) : 0;
    /* 12/10 owner: "길쭉한 폰에서 봐도, 심지어 비율이 1:1인 폰에서 봐도 어색함이 없게". A portrait phone (any length) is
       edge to edge. Anything squarer or wider gets a card as big as the space allows, its shape kept between 9:16
       (tall) and 3:4 (squat): a square phone is no longer a thin 9:16 strip in the middle of the screen. */
    if (Wd <= 600 && Hd >= Wd * 1.45) {
      return { w: Wd, h: Hd, left: 0, top: 0, rail: rail, full: true, pt: BAR, pb: bb + 6, railX: 0, railY: Hd - bb, railW: Wd };
    }
    var areaTop = BAR + 4, areaH = Math.max(160, Hd - areaTop - 10 - bb);
    var w = Math.max(160, Math.min(Wd - 16, (areaH * 3) / 4));
    var hh = Math.min(areaH, (w * 16) / 9);
    var left = (Wd - w) / 2, top = areaTop + Math.max(0, (areaH - hh) / 2);
    return { w: w, h: hh, left: left, top: top, rail: rail, full: false, pt: 0, pb: 0, railX: left, railY: top + hh + 4, railW: w };
  }
  ST.feedGeom = geom;

  /* ======================= one card page ======================= */
  ST.mountCardPage = function (el, o) {
    var sid = o.sid, k = +o.k, ci = +o.ci || 0;
    var deck = deckOf(o.deck, sid, k);
    if (!deck) return { activate: function () {}, deactivate: function () {}, replay: function () {}, destroy: function () {} };
    ci = clamp(ci, 0, deck.cards.length - 1);
    var card = deck.cards[ci], n = deck.cards.length;
    var H = o.hooks || {};
    el.innerHTML = "";
    el.classList.add("tgpage-on");
    var box = h("div", "tgcbox");
    var root = h("div", "tgstage ts-" + (ST.pref("tsize") || "m"));
    box.appendChild(root); el.appendChild(box);
    var b = ST.buildCard(card, deck, ci, n);
    root.appendChild(b.node);
    var ext = b.ext;
    var timers = [], active = false, wasActive = false, alive = true;
    function clearT() { timers.forEach(clearTimeout); timers = []; }
    function allOn(instant) {
      if (instant) b.node.classList.add("now");
      b.items.forEach(function (it) { it.classList.add("on"); });
      b.marks.forEach(function (m) { m.classList.add("on"); });
      if (instant) { void b.node.offsetWidth; b.node.classList.remove("now"); }
    }
    function allOff() {
      b.node.classList.add("now");
      b.items.forEach(function (it) { it.classList.remove("on"); });
      b.marks.forEach(function (m) { m.classList.remove("on"); });
      void b.node.offsetWidth; b.node.classList.remove("now");
    }
    function stagger() {
      clearT(); allOff();
      b.items.forEach(function (it) { timers.push(setTimeout(function () { it.classList.add("on"); }, it._at * 1000)); });
      b.marks.forEach(function (m) { timers.push(setTimeout(function () { m.classList.add("on"); }, m._at * 1000)); });
    }
    function layout() {
      if (!alive) return;
      var Wd = el.clientWidth, Hd = el.clientHeight;
      if (!Wd || !Hd) return;
      var g = geom(Wd, Hd);
      /* 12/10 owner ("맨 위 하얀색 배경이 보이는게 어색해"): edge to edge, the card starts right under the header bar as
         it really is (its height changes with the window and the zoom), so no strip of the box shows between them */
      if (g.full) { try { var fb = el.closest(".watch") && el.closest(".watch").querySelector(".fbar"); if (fb && fb.offsetHeight) { var gap = fb.getBoundingClientRect().bottom - el.getBoundingClientRect().top; if (gap > 0 && gap < 140) g.pt = Math.round(gap); } } catch (e) {} }
      /* 12/11 모바일: the original PDF page sits under the header (tg-pc.js); the card works in the room below it */
      if (g.full && ST.topH > 0) g.pt += ST.topH;
      box.style.left = g.left.toFixed(1) + "px"; box.style.top = g.top.toFixed(1) + "px";
      box.style.width = g.w.toFixed(1) + "px"; box.style.height = g.h.toFixed(1) + "px";
      box.classList.toggle("full", !!g.full);
      root.style.top = g.pt + "px"; root.style.bottom = g.pb + "px";
      /* 12/18 owner ("유튜브 쇼츠 같게"): on a phone the right-hand action column gets its own black lane, so it never sits on the short's words */
      var gut = g.full && g.rail ? YTGUT : 0;
      root.style.right = gut + "px";
      /* 12/10 owner (any screen shape): an engine card is drawn 360 wide and as tall as the screen's shape asks
         (--ch, 480~860 instead of a fixed 640), then scaled by --u. A tall phone gets a taller card, not empty bands;
         a square screen a squatter one. Past those limits the card is centred in its box (--cx, --cy). */
      var aw = g.w - gut, ah = Math.max(1, g.h - g.pt - g.pb), u = aw / 360, ch = ah / u;
      var chMin = g.full && ST.topH > 0 ? 420 : 480;   /* under the original page the card may be a little squatter before it narrows */
      if (ch < chMin) { ch = chMin; u = ah / chMin; } else if (ch > 860) ch = 860;
      root.style.setProperty("--ue", u.toFixed(4));
      root.style.setProperty("--u", Math.min(aw / 360, ah / 640).toFixed(4));   /* the app's own cards keep their 360 x 640 rule */
      root.style.setProperty("--ch", ch.toFixed(1) + "px");
      root.style.setProperty("--cx", ((aw - 360 * u) / 2).toFixed(1) + "px");
      root.style.setProperty("--cy", ((ah - ch * u) / 2).toFixed(1) + "px");
      ST.fit(b.node);
      if (ext && ext.refit) ext.refit();
    }
    /* 원문 chip on the card → 원문 노트 */
    function chipClick(ev) { ev.stopPropagation(); var pg = pagerOf(); if (pg) pg.openMemo("src", "chip", b.chip); }
    if (b.chip) b.chip.addEventListener("click", chipClick);
    root.addEventListener("tg-next", function () { var pg = pagerOf(); if (pg) pg.next(); });
    function pagerOf() { var sc = el.closest(".fscroll"); return sc && sc.__pager; }
    layout();
    var first0 = true /* 12/10 owner: the pop-in plays every time a card is opened, not only the first time */;
    if (ext && ext.prepare) ext.prepare(first0);
    else if (first0 && !reduce()) allOff(); else allOn(true);
    var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(layout) : null;
    if (ro) ro.observe(el);
    function onPref(e) {
      var d = e.detail || {};
      if (d.k === "tsize") { root.classList.remove("ts-s", "ts-m", "ts-l"); root.classList.add("ts-" + d.v); layout(); }
      if (d.k === "memo" || d.k === "toph") layout();
    }
    W.addEventListener("st-pref", onPref);
    /* 12/10 쓰는 대로 채우기: this deck's story is still being written. When a scene arrives the card of this page is read
       again: a page that showed "쓰는 중" plays the new scene's entrance (now when it is on screen, else on its first
       visit), a page whose details changed is redrawn as it stands. The page and its place in the feed stay. */
    var fillId = o.deck && o.deck.tge && o.deck.tge.fill ? String(o.deck.tge.fill.id || "") : "";
    function rebuild(fresh) {
      clearT();
      if (ext && ext.destroy) { try { ext.destroy(); } catch (x) {} }
      var nb = ST.buildCard(card, deck, ci, n);
      if (b.node.parentNode === root) root.replaceChild(nb.node, b.node); else root.appendChild(nb.node);
      b = nb; ext = b.ext;
      ctrl.text = b.text; ctrl.isQuiz = card.k === "quiz";
      if (b.chip) b.chip.addEventListener("click", chipClick);
      layout();
      if (active) {
        if (ext && ext.activate) ext.activate(fresh);
        else if (fresh && !reduce()) stagger(); else allOn(true);
        if (fresh) ST.speak(b.text, 1);
      } else {
        if (fresh) unReach(sid, k, ci);
        var f0 = true /* 12/10 owner: the pop-in plays every time a card is opened, not only the first time */;
        if (ext && ext.prepare) ext.prepare(f0);
        else if (f0 && !reduce()) allOff(); else allOn(true);
      }
    }
    function onFill(e) {
      var d = e.detail || {};
      if (!alive || d.id !== fillId) return;
      var nd = deckOf(o.deck, sid, k);
      if (!nd) return;
      var nc = nd.cards[clamp(ci, 0, nd.cards.length - 1)], was = card;
      deck = nd; n = nd.cards.length; ctrl.deck = nd; ctrl.n = n;
      if (!nc || nc === was) return;
      var same = false;
      try { same = JSON.stringify(nc) === JSON.stringify(was); } catch (x) {}
      card = nc; ctrl.card = nc;
      if (!same) rebuild(!!was.pend && !nc.pend);
    }
    if (fillId) {
      W.addEventListener("st-fill", onFill);
      /* nobody is writing it any more (a reload, a stopped run): the story is taken up again while its page is near */
      setTimeout(function () { try { if (alive && W.TG && W.TG.fillWant) W.TG.fillWant(o.deck); } catch (x) {} }, 0);
    }

    var ctrl = {
      sid: sid, k: k, ci: ci, deck: deck, card: card, n: n,
      isQuiz: card.k === "quiz",
      answered: function () { return !!(ext && ext.answered && ext.answered()); },
      pick: function () { var w = b.node.querySelector(".qz-opt.wrong"); return w ? +w.getAttribute("data-i") : null; },
      text: b.text,
      activate: function () {
        if (!alive || active) return;
        active = true; wasActive = true;
        var first = true /* 12/10 owner: the pop-in plays every time a card is opened, not only the first time */;
        markReach(sid, k, ci);
        layout();
        if (ext && ext.activate) ext.activate(first);
        else if (first && !reduce()) stagger(); else allOn(true);
        /* position memory + seen: the episode counts as seen when its last card is reached */
        try {
          if (ci >= n - 1) {
            ST.savePos(sid, k, null); H.ba && H.ba(sid, k, { done: true, at: Date.now() });
            /* the skipped pages right after this episode have no card of their own: they are seen with it */
            if (ST.deckOf && H.ba) for (var kk = k + 1; kk < k + 12 && skipDeckRaw(ST.deckOf(sid, kk)); kk++) H.ba(sid, kk, { done: true, at: Date.now() });
            /* the reader is at the end of this story: the next one, if it is still being written, is handed over from its first scene */
            emit("st-reader", { sid: sid, k: k, end: true });
          }
          else ST.savePos(sid, k, ci);
        } catch (e) {}
        ST.speak(b.text, 1);
      },
      deactivate: function () {
        if (!active) return;
        active = false;
        clearT(); if (!ext) allOn(false);
        if (ext && ext.deactivate) ext.deactivate();
        ST.hush();
        if (ctrl.isQuiz && wasActive && !ctrl.answered() && ST.quizSkip) ST.quizSkip({ sid: sid, k: k, ci: ci });
      },
      replay: function () {
        if (!active) return false;
        var ok = ext && ext.replay ? ext.replay() : (reduce() ? false : (stagger(), true));
        if (ok !== false) { var f = h("div", "tgflash", "↺"); f.setAttribute("aria-hidden", "true"); box.appendChild(f); setTimeout(function () { f.remove(); }, 700); }
        return ok;
      },
      box: box,
      destroy: function () {
        if (active) ctrl.deactivate();
        alive = false; clearT(); if (ro) ro.disconnect(); W.removeEventListener("st-pref", onPref);
        if (fillId) W.removeEventListener("st-fill", onFill);
        if (ext && ext.destroy) try { ext.destroy(); } catch (e) {}
        el.innerHTML = "";
        var s = el.closest(".fitem"); if (s && s.__tgpage === ctrl) s.__tgpage = null;
      }
    };
    var sec = el.closest(".fitem"); if (sec) sec.__tgpage = ctrl;
    return ctrl;
  };

  /* ======================= 개념 체크 (12/9 운영) =======================
     카드를 지나가면 '봤어요', 카드 안 문제나 편 끝 문제를 맞히면 '맞혔어요', 틀리면 '다시 볼 것'으로 이 기기에 남겨요.
     원문 노트(왼쪽으로 밀기) 아래에 시리즈 전체 개념을 칸으로 보여 주고, 지금 보는 쪽의 개념에는 테두리를 둘러요. */
  var CCK = "st.tg.ccheck";
  function ccAll() { return ls(CCK) || {}; }
  function ccMark(sid, names, f) {
    if (!sid || !names || !names.length) return;
    var A = ccAll(), S = A[sid] || (A[sid] = {}), ch = false;
    names.forEach(function (n) { n = plain(n); if (!n) return; var r = S[n] || (S[n] = {}); var o = JSON.stringify(r); f(r); if (JSON.stringify(r) !== o) ch = true; });
    if (ch) { var ks = Object.keys(A); if (ks.length > 40) delete A[ks[0]]; ls(CCK, A); }
  }
  function cardConcepts(deck, card) {
    var cs = deck && deck.tge && deck.tge.cs ? deck.tge.cs : [], ids = card && card.tge && card.tge.c ? card.tge.c : [];
    return cs.filter(function (c) { return ids.indexOf(c.id) >= 0; }).map(function (c) { return c.name; });
  }
  ST.ccSeen = function (sid, deck, card) { if (card && card.k !== "hook") ccMark(sid, cardConcepts(deck, card), function (r) { r.s = 1; }); };
  (function () {
    var qa = ST.quizAnswer;
    if (!qa) return;
    var inQA = false;
    ST.quizAnswer = function (o) {
      try { var at = o && o.deck && o.deck._at; if (at) ccMark(at.sid, cardConcepts(o.deck, o.card), function (r) { r.s = 1; if (o.ok) { r.ok = 1; r.no = 0; } else r.no = 1; }); } catch (e) {}
      inQA = true;
      try { return qa.apply(this, arguments); } finally { inQA = false; }
    };
    /* red team #3: the episode-end quiz page calls ST.quizHit straight from the bundle: mark that episode's concepts */
    var qh = ST.quizHit;
    if (qh) ST.quizHit = function (ok) {
      try {
        var cur = ST._feedCur;
        if (!inQA && cur && cur.kind === "quiz" && cur.sid) {
          var dk = ST.feedDeck(cur.sid, cur.k);
          var names = (dk && dk.tge && dk.tge.cs || []).map(function (c) { return c.name; });
          ccMark(cur.sid, names, function (r) { r.s = 1; if (ok) { r.ok = 1; r.no = 0; } else r.no = 1; });
        }
      } catch (e) {}
      return qh.apply(this, arguments);
    };
  })();
  function seriesConcepts(sid) {
    var out = [], seen = {};
    for (var k = 1; k <= 40; k++) {
      var d = null; try { d = ST.feedDeck(sid, k); } catch (e) { d = null; }
      if (!d) { if (k > 1) break; else continue; }
      (d.tge && d.tge.cs || []).forEach(function (c) { var n = plain(c.name); if (n && !seen[n]) { seen[n] = 1; out.push({ n: n, w: +c.w || +c.weight || 0, p: c.pages || [], k: k }); } });
    }
    return out;
  }
  function ccMapHTML(sid, p, hereNames) {
    var cs = seriesConcepts(sid);
    if (!cs.length) return "";
    var S = ccAll()[sid] || {}, here = (hereNames || []).map(plain), ok = 0, seenN = 0;
    var cells = cs.map(function (c) {
      var r = S[c.n] || {}, st = r.no ? "no" : r.ok ? "ok" : r.s ? "seen" : "todo";
      if (r.s || r.ok) seenN++; if (r.ok && !r.no) ok++;
      var on = here.indexOf(c.n) >= 0 || (p != null && c.p.indexOf(+p) >= 0);
      var lab = st === "ok" ? "맞혔어요" : st === "no" ? "다시 볼 것" : st === "seen" ? "봤어요" : "아직";
      return '<li class="cc-' + st + (on ? " here" : "") + '" title="' + esc(c.n + " · " + lab) + '"><i aria-hidden="true"></i><b>' + (c.w >= 3 ? "★" : "") + esc(c.n) + "</b><small>" + c.k + "편 · " + lab + "</small></li>";
    }).join("");
    var pct = Math.round(seenN / cs.length * 100);
    return '<section class="tgcc" aria-label="개념 체크"><div class="tgcc-h"><b>개념 체크</b><span>' + seenN + " / " + cs.length + " 확인 · 맞힌 개념 " + ok + '</span></div><div class="tgcc-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></div><ol class="tgcc-g">' + cells + '</ol><p class="tgcc-k"><span class="k ok"></span>맞혔어요 <span class="k seen"></span>봤어요 <span class="k no"></span>다시 볼 것 <span class="k todo"></span>아직 · 테두리는 이 쪽 개념</p></section>';
  }
  ST.ccMapHTML = ccMapHTML;
  /* 원문 그림 확대: 두 손가락으로 벌리기, 두 번 탭, +/- 버튼. 확대한 동안에는 손가락이 그림을 옮기고 노트를 닫지 않아요. */
  function zoomable(pimg) {
    var im = pimg.querySelector("img"); if (!im) return;
    var inn = pimg.querySelector(".tgz-in") || im; /* the image and its yellow marker zoom together (red team #4) */
    var z = 1, pts = {}, d0 = 0, z0 = 1, lastTap = 0;
    var wrap = h("div", "tgz"); pimg.parentNode.insertBefore(wrap, pimg); wrap.appendChild(pimg);
    var bar = h("div", "tgz-bar", '<button type="button" data-z="-1" aria-label="작게">−</button><span class="tgz-v">100%</span><button type="button" data-z="1" aria-label="크게">+</button><button type="button" data-z="0" class="tgz-fit">맞춤</button>');
    wrap.insertBefore(bar, pimg);
    function set(nz, cx, cy) {
      nz = clamp(nz, 1, 4);
      var r = pimg.getBoundingClientRect();
      if (cx == null) { cx = z <= 1.01 ? r.left + 8 : r.left + pimg.clientWidth / 2; cy = z <= 1.01 ? r.top + 8 : r.top + pimg.clientHeight / 3; }
      var fx = cx == null ? 0.5 : (cx - r.left + pimg.scrollLeft) / (pimg.scrollWidth || 1), fy = cy == null ? 0.3 : (cy - r.top + pimg.scrollTop) / (pimg.scrollHeight || 1);
      z = nz; inn.style.width = (z * 100) + "%"; pimg.classList.toggle("zoomed", z > 1.01);
      bar.querySelector(".tgz-v").textContent = Math.round(z * 100) + "%";
      pimg.scrollLeft = fx * pimg.scrollWidth - (cx == null ? pimg.clientWidth / 2 : cx - r.left);
      pimg.scrollTop = fy * pimg.scrollHeight - (cy == null ? pimg.clientHeight / 3 : cy - r.top);
    }
    bar.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; var v = +b.dataset.z; set(v === 0 ? 1 : z * (v > 0 ? 1.5 : 1 / 1.5)); });
    function stop(e) { if (z > 1.01 || Object.keys(pts).length > 1) e.stopPropagation(); }
    pimg.addEventListener("pointerdown", function (e) {
      pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2) { var a = pts[ids[0]], b = pts[ids[1]]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = z; }
      if (ids.length === 1) { var now = e.timeStamp; if (now - lastTap < 300) { set(z > 1.01 ? 1 : 2.2, e.clientX, e.clientY); lastTap = 0; } else lastTap = now; }
      stop(e);
    });
    pimg.addEventListener("pointermove", function (e) {
      if (!pts[e.pointerId]) return;
      var prev = pts[e.pointerId]; pts[e.pointerId] = [e.clientX, e.clientY];
      var ids = Object.keys(pts);
      if (ids.length === 2 && d0) { var a = pts[ids[0]], b = pts[ids[1]]; set(z0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); e.preventDefault(); }
      else if (z > 1.01) { pimg.scrollLeft -= e.clientX - prev[0]; pimg.scrollTop -= e.clientY - prev[1]; e.preventDefault(); }
      stop(e);
    });
    function end(e) { delete pts[e.pointerId]; if (Object.keys(pts).length < 2) d0 = 0; stop(e); }
    pimg.addEventListener("pointerup", end); pimg.addEventListener("pointercancel", end);
    pimg.addEventListener("wheel", function (e) { if (!e.ctrlKey) return; e.preventDefault(); set(z * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX, e.clientY); }, { passive: false });
  }

  /* ======================= memo notes ======================= */
  function sect(label, html, cls) { return html ? '<section class="tgm-sec' + (cls ? " " + cls : "") + '"><h4>' + esc(label) + "</h4>" + html + "</section>" : ""; }
  function para(t) { return t ? "<p>" + rich(t) + "</p>" : ""; }
  function conceptOf(deck, card) {
    var cs = deck && deck.tge && deck.tge.cs ? deck.tge.cs : [];
    var ids = card && card.tge && card.tge.c ? card.tge.c : [];
    return cs.filter(function (c) { return ids.indexOf(c.id) >= 0; })[0] || (card && card.k === "concept" ? cs[0] : null) || null;
  }
  function quizAnswerText(v) {
    if (!v) return "";
    if (v.type === "mcq") return plain((v.opts || [])[v.a]);
    if (v.type === "ox") return v.a ? "O (맞아요)" : "X (틀려요)";
    if (v.type === "blank") return plain(((String(v.t || "").match(/\[\[(.+?)\]\]/g) || []).map(function (x) { return x.slice(2, -2); })).join(", "));
    if (v.type === "order") return (v.items || []).map(plain).join(" → ");
    if (v.type === "match") return (v.pairs || []).map(function (p) { return plain(p[0]) + " → " + plain(p[1]); }).join(" · ");
    return "";
  }
  /* 왜? 노트: plain explanation, keep, analogy + limits, out-of-material, why it is an exam point, why it was drawn this
     way, the exact definition. Quizzes never spoil the answer before it is answered. */
  function whyHTML(info) {
    var out = "", title = "";
    if (info.kind === "card") {
      var deck = info.deck, card = info.card, tge = card.tge || {}, c = conceptOf(deck, card);
      title = plain(card.k === "quiz" ? (tge.quiz && tge.quiz.q) || "확인 문제" : card.title || deck.title);
      if (card.k === "quiz") {
        var v = tge.quiz || {};
        if (!info.answered) {
          out += '<p class="tgm-lock">먼저 풀어 보세요. 풀고 나면 해설이 여기 나와요.</p>';
          if (v.hint && (!ST.hintOk || ST.hintOk({ hint: plain(v.hint), choices: v.opts || [], answer: v.a }))) out += '<button type="button" class="tgm-hintbtn">힌트 보기</button><p class="tgm-hint" hidden>' + rich(v.hint) + "</p>";
        } else {
          out += sect("정답", '<p class="tgm-ans">' + esc(quizAnswerText(v)) + "</p>");
          out += sect("해설", para(v.why));
          if (v.type === "mcq" && info.pick != null && info.pick !== v.a && v.ex && v.ex[info.pick]) out += sect("내가 고른 " + (info.pick + 1) + "번이 틀린 이유", para(v.ex[info.pick]));
          var sl = v.src === "AI" ? "AI 풀이 · 확인 필요" : v.src === "자료" ? "자료 정답" : "";
          if (sl || card.p != null) out += '<p class="tgm-src">' + esc([sl, card.p != null ? "원문 p." + card.p : ""].filter(Boolean).join(" · ")) + "</p>";
        }
      } else if (card.k === "hook") {
        var after = ST.seriesAfter ? ST.seriesAfter(info.sid) : "";
        out += sect("이번 편에서 답할 질문", '<p class="tgm-big">' + esc(plain(card.title)) + "</p>" + (after ? '<p class="tgm-sub">다 보면 할 수 있어요 · ' + esc(plain(after)) + "</p>" : ""));
        var cs = deck.tge && deck.tge.cs ? deck.tge.cs : [];
        if (cs.length) out += sect("이번 편 개념", "<ul>" + cs.map(function (x) { return "<li>" + (x.w >= 3 ? '<b class="tgm-star">★</b> ' : "") + esc(x.name) + (x.pages && x.pages.length ? " <small>p." + esc(x.pages[0]) + "</small>" : "") + "</li>"; }).join("") + "</ul>");
        else if (card.lines && card.lines.length) out += sect("이번 편", card.lines.map(para).join(""));
      } else if (card.k === "recap") {
        var rs = deck.tge && deck.tge.cs ? deck.tge.cs : [];
        if (rs.length) out += sect("하나씩 다시 보기", "<ul class=\"tgm-rows\">" + rs.map(function (x) {
          return "<li><b>" + (x.w >= 3 ? "★ " : "") + esc(x.name) + "</b>" + (x.def || x.keep ? "<span>" + esc(x.def || x.keep) + (x.pages && x.pages.length ? " <small>원문 p." + esc(x.pages[0]) + "</small>" : "") + "</span>" : "") + (x.trap ? '<span class="tgm-trap">함정 · ' + esc(x.trap) + "</span>" : "") + "</li>";
        }).join("") + "</ul>");
        else out += sect("정리", "<ul>" + (card.check || []).map(function (x) { return "<li>" + rich(x) + "</li>"; }).join("") + "</ul>");
      } else {
        var lines = (card.lines || []).map(para).join("") + (c && c.what && (card.lines || []).join(" ").indexOf(c.what) < 0 ? para(c.what) : "");
        if (!lines && card.quote) lines = para(card.quote);
        if (!lines && card.analogy && card.analogy.t) lines = para(card.analogy.t);
        out += sect("쉬운 풀이", lines);
        var keep = tge.keep || (c && c.keep);
        out += sect("기억할 것", keep ? '<p class="tgm-keep">' + rich(keep) + "</p>" : "");
        var an = tge.analogy || card.analogy;
        out += sect("비유와 한계", an && an.t ? para(an.t) + (an.limit ? '<p class="tgm-sub">여기까진 달라요 · ' + rich(String(an.limit).replace(/^여기까진 달라요\s*[:·]?\s*/, "")) + "</p>" : "") : "");
        out += sect("자료 밖", tge.extra ? para(tge.extra) + '<p class="tgm-chip">자료 밖 · 시험에는 안 나와요</p>' : "");
        var ex = [];
        if (tge.tag || (c && c.w >= 3)) { if (c && c.w >= 3) ex.push("★ 자료가 강조한 곳이에요"); if (c && c.trap) ex.push("자주 틀려요 · " + c.trap); if (!ex.length && tge.tag) ex.push(tge.tag); }
        out += sect("시험 포인트인 이유", ex.map(function (x) { return "<p>" + esc(x) + "</p>"; }).join(""));
        var th = Array.isArray(tge.think) ? tge.think : tge.think && typeof tge.think === "object" ? [tge.think.what, tge.think.how] : [];
        out += sect("이렇게 그린 이유", th[1] ? para(th[1]) : "");
        if (c && c.def) out += sect("원문 정의" + (c.pages && c.pages.length ? " · p." + c.pages[0] : ""), '<p class="tgm-def">' + esc(c.def) + '</p><button type="button" class="tgm-swap">원문 노트 열기</button>');
        if (!out) out = sect("쉬운 풀이", para(plain(ST.cardText ? ST.cardText(card) : card.title)));
      }
      if (devOn()) {
        var vv = tge.v || {}, th2 = Array.isArray(tge.think) ? tge.think : [];
        var g = null; try { g = ST.groundCheck && ST.docOf ? ST.groundCheck(ST.docOf(info.sid) || "", { cards: [card] }) : null; } catch (e) {}
        out += '<details class="tgm-dev"><summary>개발 정보</summary><dl>' +
          [["카드", card.k + " · " + (info.ci + 1) + "/" + deck.cards.length], ["그림", vv.type || (card.tge ? "엔진" : "기본 카드")], ["그림 설명", vv.alt || ""], ["생각", th2[0] || ""],
            ["자료 시각 언어", deck.tge && deck.tge.world || ""], ["인용", tge.src && tge.src.q || card.quote || ""], ["원문 대조", g == null ? "확인할 글 없음" : g.length ? "다름 " + g.length : "같음"],
            ["모델 · 비용", (deck.model || "예시") + (deck.usd ? " · $" + (+deck.usd).toFixed(3) : "")], ["편 크기", Math.round(JSON.stringify(ST.deckOf ? ST.deckOf(info.sid, info.k) || {} : {}).length / 1024) + "KB"]]
            .filter(function (x) { return x[1]; }).map(function (x) { return "<dt>" + esc(x[0]) + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl></details>";
      }
    } else if (info.kind === "quiz") {
      var q = info.quiz || {};
      title = plain(q.q || "확인 문제");
      if (!info.answered) {
        out += '<p class="tgm-lock">먼저 풀어 보세요. 풀고 나면 해설이 여기 나와요.</p>';
        if (q.hint && ST.hintOk && ST.hintOk(q)) out += '<button type="button" class="tgm-hintbtn">힌트 보기</button><p class="tgm-hint" hidden>' + esc(q.hint) + "</p>";
      } else {
        out += sect("정답", '<p class="tgm-ans">' + esc((q.choices || [])[q.answer]) + "</p>");
        var why = String(q.why || "").replace(/\s*·?\s*원문 p\.\d+\s*$/, "");
        var lab = /\(AI 풀이 · 확인 필요\)/.test(why) ? "AI 풀이 · 확인 필요" : /\(자료 정답\)/.test(why) ? "자료 정답" : "";
        why = why.replace(/\s*\((AI 풀이 · 확인 필요|자료 정답)\)/g, "");
        out += sect("해설", para(why));
        if (info.pick != null && info.pick !== q.answer) out += sect("내가 고른 " + (info.pick + 1) + "번", "<p>" + esc((q.choices || [])[info.pick]) + "</p><p class=\"tgm-sub\">정답과 다시 비교해 보세요.</p>");
        if (lab || q.p != null) out += '<p class="tgm-src">' + esc([lab, q.p != null ? "원문 p." + q.p : ""].filter(Boolean).join(" · ")) + "</p>";
      }
    }
    return { title: title, html: out };
  }
  ST.whyNote = whyHTML;

  function keysOf(card) {
    var keys = [];
    if (!card) return keys;
    String(card.title || "").replace(/==([^=]+)==/g, function (m, a) { keys.push(a); });
    (card.lines || []).join(" ").replace(/==([^=]+)==/g, function (m, a) { keys.push(a); });
    return keys.slice(0, 3);
  }

  /* example decks that come from a real textbook: render that PDF's page here (pdf.js), mark the quoted line */
  var D = document, EXPDF = { tgx4: "test/deriv.pdf" };
  var exDocs = {}, exImgs = {};
  ST.exPdf = EXPDF;
  /* the example's own PDF page as a picture, with the box of a quoted line (the strip at the top of the phone uses it) */
  ST.exPageOf = function (info, p, quote) {
    var exm = info && info.deck && info.deck.ex && /tgx\d/.exec(String(info.sid || "") + " " + String(info.deck.sid || ""));
    return exm && EXPDF[exm[0]] && p != null ? exPage(EXPDF[exm[0]], p, quote || "") : null;
  };
  function exDoc(url) {
    if (!exDocs[url]) exDocs[url] = import(new URL("pdfjs/pdf.min.mjs", D.baseURI).href).then(function (lib) {
      lib.GlobalWorkerOptions.workerSrc = new URL("pdfjs/pdf.worker.min.mjs", D.baseURI).href;
      return lib.getDocument({ url: new URL(url, D.baseURI).href }).promise;
    });
    return exDocs[url];
  }
  function squash(s) { return String(s || "").replace(/[\s·.,'"“”‘’()\[\]]/g, ""); }
  function exPage(url, p, quote) {
    var key = url + "#" + p + "#" + quote;
    if (!exImgs[key]) exImgs[key] = exDoc(url).then(function (pdf) { return pdf.getPage(p); }).then(function (pg) {
      var vp0 = pg.getViewport({ scale: 1 }), scale = Math.min(2.2, 1400 / vp0.width), vp = pg.getViewport({ scale: scale });
      var cv = D.createElement("canvas"); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      return pg.render({ canvasContext: cv.getContext("2d"), viewport: vp }).promise.then(function () { return quote ? pg.getTextContent() : null; }).then(function (tc) {
        var box = null;
        if (tc && quote) {
          var acc = "", map = [];
          tc.items.forEach(function (it, i) { var s = squash(it.str); for (var j = 0; j < s.length; j++) map.push(i); acc += s; });
          var qq = squash(quote).slice(0, 18), at = qq.length >= 4 ? acc.indexOf(qq) : -1;
          if (at < 0 && qq.length > 8) { qq = qq.slice(0, 8); at = acc.indexOf(qq); }
          if (at >= 0) {
            var full = squash(quote), end = Math.min(map.length - 1, at + Math.max(qq.length, Math.min(full.length, 60)) - 1);
            var ids = {}; for (var k = at; k <= end; k++) ids[map[k]] = 1;
            var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
            Object.keys(ids).forEach(function (i) {
              var it = tc.items[i], tr = it.transform, h = Math.hypot(tr[2], tr[3]) || it.height || 10;
              var r = vp.convertToViewportRectangle([tr[4], tr[5] - h * 0.25, tr[4] + it.width, tr[5] + h * 0.95]);
              x0 = Math.min(x0, r[0], r[2]); x1 = Math.max(x1, r[0], r[2]); y0 = Math.min(y0, r[1], r[3]); y1 = Math.max(y1, r[1], r[3]);
            });
            if (x1 > x0) box = [Math.max(0, x0 / vp.width - 0.01), Math.max(0, y0 / vp.height - 0.006), Math.min(1, x1 / vp.width + 0.01), Math.min(1, y1 / vp.height + 0.006)];
          }
        }
        return { url: cv.toDataURL("image/jpeg", 0.86), box: box };
      });
    });
    return exImgs[key];
  }
  function exSrc(body, url, p, quote, tail, alive, fail) {
    body.innerHTML = '<div class="tgm-page loading"><p class="tgm-note">원문 쪽을 불러오는 중이에요</p></div>' + tail;
    exPage(url, p, quote).then(function (img) {
      if (!alive()) return;
      var slot = body.querySelector(".tgm-page"); if (!slot) return;
      slot.classList.remove("loading");
      slot.innerHTML = '<div class="tgm-pimg"><div class="tgz-in"><img alt="원문 ' + esc(p) + '쪽" src="' + img.url + '"></div></div>';
      var pimg = slot.querySelector(".tgm-pimg");
      try { zoomable(pimg); } catch (e) {}
      if (!img.box) return;
      var bx = img.box, mk = h("i", "tgm-marker");
      mk.setAttribute("aria-hidden", "true");
      mk.style.left = (bx[0] * 100).toFixed(2) + "%"; mk.style.top = (bx[1] * 100).toFixed(2) + "%";
      mk.style.width = ((bx[2] - bx[0]) * 100).toFixed(2) + "%"; mk.style.height = ((bx[3] - bx[1]) * 100).toFixed(2) + "%";
      (pimg.querySelector(".tgz-in") || pimg).appendChild(mk);
      requestAnimationFrame(function () { mk.classList.add("on"); });
      var im = pimg.querySelector("img");
      var center = function () { var sc = body.closest(".tgm-body"); if (sc && im.clientHeight) sc.scrollTop = Math.max(0, bx[1] * im.clientHeight - sc.clientHeight / 3); };
      if (im.complete) center(); else im.addEventListener("load", center, { once: true });
    }).catch(function (e) { console.warn("[ex pdf]", e); if (alive()) fail(); });
  }
  /* 원문 노트: the real PDF page with the quoted line marked, or a citation card with the page text */
  function buildSrc(body, info, alive) {
    var card = info.card || null, deck = info.deck || {}, q = info.quiz || null;
    var tge = card && card.tge || {};
    var p = card ? (card.p != null ? card.p : tge.src && tge.src.p != null ? tge.src.p : (deck.pages || [])[0]) : q && q.p;
    var quote = card ? plain(tge.src && tge.src.q || card.quote || "") : "";
    var doc = info.doc || (ST.docOf ? ST.docOf(info.sid) || "" : "");
    var saved = doc && ST.getText ? ST.getText(doc) : null;
    var pageText = (saved && saved.pages && p != null && saved.pages[p]) || (card && card.srcText) || "";
    var tail = "";
    body.__srcInfo = info; body.__srcAlive = alive; wireReattach(body);
    if (info.bare) quote = "";
    if (quote) tail += '<section class="tgm-sec"><h4>이 카드가 가져온 문장</h4><blockquote class="tgm-quote">' + esc(quote) + "</blockquote></section>";
    var g = null;
    try { if (card && doc && !info.bare && ST.groundCheck) g = ST.groundCheck(doc, { cards: [card] }); } catch (e) {}
    if (g) tail += g.length ? '<p class="tgm-ground no">원문과 글자가 달라요 · 직접 확인해 보세요</p>' : '<p class="tgm-ground ok"><i aria-hidden="true">✓</i>원문과 글자가 같아요</p>';
    if (!info.bare) try { tail += ccMapHTML(info.sid, p, card ? cardConcepts(deck, card) : []); } catch (e) {}
    function fallback(why) {
      var txt = String(pageText || "").trim();
      var bodyT = esc(txt ? txt.slice(0, 900) : "이 쪽의 글자가 이 기기에 남아 있지 않아요.");
      keysOf(card).forEach(function (k) { var e = esc(k); if (e) bodyT = bodyT.split(e).join('<mark class="tgm-mark-t">' + e + "</mark>"); });
      if (quote) { var eq = esc(quote.slice(0, 60)); if (eq.length >= 6 && bodyT.indexOf(eq) >= 0) bodyT = bodyT.split(eq).join('<mark class="tgm-mark-t">' + eq + "</mark>"); }
      /* owner 12/9: never put our own text where the original PDF belongs. Ask for the PDF; the page text stays folded. */
      var re = doc && !deck.ex && ST.openPdf && ST.attachPdf;
      var file = re && ST.fileOf ? ST.fileOf(info.sid) || "" : "";
      var ask = re ? '<div class="tgm-reat"><p class="tgm-reat-t">원본 PDF를 한 번만 다시 열어 주세요</p><p class="tgm-reat-d">' + (file ? "‘" + esc(file) + "’" : "같은 PDF") + '를 열면 이 자리에 원본 ' + esc(p != null ? p + "쪽" : "쪽") + '이 그대로 떠요. 이 기기에 저장해 두니까 다음부터는 안 물어봐요.</p><label class="tgm-reat-b">원본 PDF 열기<input type="file" accept="application/pdf,.pdf"></label><p class="tgm-reat-h">여기로 PDF 파일을 끌어 놓아도 돼요</p></div>' : '<p class="tgm-note">' + esc(why) + "</p>";
      return '<div class="tgm-cite">' + ask + (txt ? '<details class="tgm-txt"' + (re ? "" : " open") + '><summary>이 쪽 글자만 보기</summary><div class="tgm-pagetext">' + bodyT + "</div></details>" : "") + "</div>";
    }
    var note = deck.ex ? "예시라서 원문 쪽 글만 보여 드려요." : "원문 그림이 이 기기에 없어요. 같은 PDF를 다시 올리면 볼 수 있어요.";
    var exm = deck.ex && /tgx\d/.exec(String(info.sid || "") + " " + String(deck.sid || ""));
    if (exm && EXPDF[exm[0]] && p != null) { exSrc(body, EXPDF[exm[0]], p, quote, tail, alive, function () { body.innerHTML = fallback(note) + tail; }); return; }
    if (!doc || deck.ex || p == null || !ST.pageImage) { body.innerHTML = fallback(note) + tail; return; }
    body.innerHTML = '<div class="tgm-page loading"><p class="tgm-note">원문 쪽을 불러오는 중이에요</p></div>' + tail;
    Promise.resolve(ST.pageImage(doc, p)).then(function (img) {
      if (!alive()) return;
      var slot = body.querySelector(".tgm-page");
      if (!slot) return;
      if (!img || !img.url) { slot.outerHTML = fallback(note); return; }
      slot.classList.remove("loading");
      slot.innerHTML = '<div class="tgm-pimg"><div class="tgz-in"><img alt="원문 ' + esc(p) + '쪽" src="' + esc(img.url) + '"></div></div>';
      var pimg = slot.querySelector(".tgm-pimg");
      try { zoomable(pimg); } catch (e) {}
      if (!quote || !ST.findBox) return;
      Promise.resolve(ST.findBox(doc, p, quote)).then(function (r) {
        if (!alive() || !r || !r.box) return;
        var bx = r.box, mk = h("i", "tgm-marker");
        mk.setAttribute("aria-hidden", "true");
        mk.style.left = (bx[0] * 100).toFixed(2) + "%"; mk.style.top = (bx[1] * 100).toFixed(2) + "%";
        mk.style.width = ((bx[2] - bx[0]) * 100).toFixed(2) + "%"; mk.style.height = ((bx[3] - bx[1]) * 100).toFixed(2) + "%";
        (pimg.querySelector(".tgz-in") || pimg).appendChild(mk);
        requestAnimationFrame(function () { mk.classList.add("on"); });
        var im = pimg.querySelector("img");
        var center = function () { var sc = body.closest(".tgm-body"); if (sc && im.clientHeight) sc.scrollTop = Math.max(0, bx[1] * im.clientHeight - sc.clientHeight / 3); };
        if (im.complete) center(); else im.addEventListener("load", center, { once: true });
      }).catch(function () {});
    }).catch(function () { if (alive()) { var slot = body.querySelector(".tgm-page"); if (slot) slot.outerHTML = fallback(note); } });
  }

  /* 12/9: re-open the original PDF when this device lost it (an older series, another browser, cleared data) */
  function wireReattach(body) {
    if (body.__reat) return; body.__reat = 1;
    function take(f) {
      var info = body.__srcInfo, alive = body.__srcAlive;
      if (!f || !info || !/\.pdf$|application\/pdf/i.test(f.name + " " + f.type)) return;
      var doc = info.doc || (ST.docOf ? ST.docOf(info.sid) || "" : "");
      if (!doc) return;
      var box = body.querySelector(".tgm-reat"); if (box) box.classList.add("busy");
      f.arrayBuffer().then(function (b) { return ST.openPdf(b); }).then(function (pdf) {
        ST.attachPdf(doc, pdf);
        if (alive && alive()) buildSrc(body, info, alive);
      }).catch(function (e) { console.warn("[reattach]", e); if (box) { box.classList.remove("busy"); box.querySelector(".tgm-reat-h").textContent = "이 파일은 열 수 없어요. 다른 PDF를 골라 주세요."; } });
    }
    body.addEventListener("change", function (e) { var i = e.target; if (i && i.matches && i.matches(".tgm-reat input")) take(i.files && i.files[0]); });
    body.addEventListener("dragover", function (e) { if (body.querySelector(".tgm-reat")) { e.preventDefault(); body.classList.add("tgm-drop"); } });
    body.addEventListener("dragleave", function () { body.classList.remove("tgm-drop"); });
    body.addEventListener("drop", function (e) { if (!body.querySelector(".tgm-reat")) return; e.preventDefault(); body.classList.remove("tgm-drop"); take(e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]); });
  }

  /* 12/11 owner: "왼쪽 슬라이드하면 원본 pdf가 나오는데, 말 그대로 pdf를 그냥 볼 수 있게 … 그 개념이 있는 쪽이 바로 보이게 하되
     앞뒤 쪽들 등 스크롤하면서 쭉 훑어볼 수 있게 … 닫았다가 다시 돌아오면 그 개념이 있는 쪽으로". The phone's source note is a
     plain PDF reader: every page under the other, opened on the page of this concept, the other pages drawn as they come
     near. Nothing of ours is added to it. Without the PDF on this device the old note (which asks for the file) is used. */
  function buildPdf(body, info, alive, ui) {
    var card = info.card || null, deck = info.deck || {}, q = info.quiz || null, tge = card && card.tge || {};
    var p = card ? (card.p != null ? card.p : tge.src && tge.src.p != null ? tge.src.p : (deck.pages || [])[0]) : q && q.p;
    var doc = info.doc || (ST.docOf ? ST.docOf(info.sid) || "" : "");
    var exm = deck.ex && /tgx\d/.exec(String(info.sid || "") + " " + String(deck.sid || ""));
    var url = exm && EXPDF[exm[0]], getImg, getN;
    p = Math.max(1, parseInt(p, 10) || 1);
    if (url) { getImg = function (n) { return exPage(url, n, ""); }; getN = exDoc(url).then(function (pdf) { return pdf.numPages; }); }
    else if (doc && !deck.ex && ST.pageImage) {
      getImg = function (n) { return Promise.resolve(ST.pageImage(doc, n)); };
      var saved = ST.getText ? ST.getText(doc) : null, mx = p;
      if (saved && saved.pages) Object.keys(saved.pages).forEach(function (k) { if (+k > mx) mx = +k; });
      (deck.pages || []).forEach(function (k) { if (+k > mx) mx = +k; });
      getN = Promise.resolve(-mx);   /* at least this many: more are looked for at the end */
    }
    else return false;
    var sc = body.closest(".tgm-body") || body;
    body.innerHTML = '<div class="tgpv"><div class="tgpv-p cur loading" data-p="' + p + '"><span>p.' + p + "</span></div></div>";
    var list = body.firstChild, ar = 0, total = 0, open = true, io = null;
    function slot(n) { var d = h("div", "tgpv-p" + (n === p ? " cur" : "")); d.dataset.p = n; d.innerHTML = "<span>p." + n + "</span>"; if (ar) d.style.aspectRatio = String(ar); return d; }
    function fill(d) {
      if (d._ld) return Promise.resolve(); d._ld = 1;
      var n = +d.dataset.p;
      return getImg(n).then(function (img) {
        if (!alive()) return;
        if (!img || !img.url) { d._ld = 0; d.classList.add("none"); throw new Error("no page"); }
        var im = new Image(); im.alt = "원본 " + n + "쪽"; im.decoding = "async";
        im.onload = function () { if (!ar && im.naturalWidth) { ar = im.naturalWidth / im.naturalHeight; Array.prototype.forEach.call(list.children, function (x) { if (!x.querySelector("img")) x.style.aspectRatio = String(ar); }); } };
        im.src = img.url; d.classList.remove("loading"); d.style.aspectRatio = ""; d.appendChild(im);
      });
    }
    function here() {   /* the page under the middle of the window, for the "p.3 / 12" chip */
      var mid = sc.scrollTop + sc.clientHeight / 2, best = p;
      Array.prototype.forEach.call(list.children, function (x) { if (x.offsetTop <= mid) best = +x.dataset.p; });
      if (ui && ui.page) ui.page(best, total);
    }
    function watch() {
      if (!("IntersectionObserver" in W)) { Array.prototype.forEach.call(list.children, function (x) { fill(x).catch(function () {}); }); return; }
      io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting || !alive()) return;
          var d = e.target; io.unobserve(d);
          fill(d).then(function () {
            /* a file whose length is not known: one more page is tried after the last */
            if (open && +d.dataset.p === total && total < 600) { var nx = slot(total + 1); nx.classList.add("probe"); list.appendChild(nx); total++; io.observe(nx); }
          }, function () { if (d.classList.contains("probe")) { d.remove(); total--; open = false; here(); } });
        });
      }, { root: sc, rootMargin: "700px 0px" });
      Array.prototype.forEach.call(list.children, function (x) { if (!x._ld) io.observe(x); });
    }
    var first = list.firstChild;
    fill(first).then(function () {
      return getN;
    }).then(function (n) {
      if (!alive()) return;
      open = n < 0; total = Math.max(Math.abs(n), p);
      var im = first.querySelector("img");
      var lay = function () {
        if (!alive()) return;
        if (im && im.naturalWidth) ar = im.naturalWidth / im.naturalHeight;
        var fr = D.createDocumentFragment();
        for (var k = 1; k < p; k++) fr.appendChild(slot(k));
        list.insertBefore(fr, first);
        for (k = p + 1; k <= total; k++) list.appendChild(slot(k));
        sc.scrollTop = Math.max(0, first.offsetTop - 8);
        here(); watch();
        sc.addEventListener("scroll", here, { passive: true });
      };
      if (im && !im.naturalWidth) { im.addEventListener("load", lay, { once: true }); im.addEventListener("error", lay, { once: true }); } else lay();
    }).catch(function () {
      if (!alive()) return;
      /* the PDF is not on this device: back to the plain source note, header too (its PDF title, page chip and zoom
         button were left over and piled up in the corner) */
      var mm = body.closest(".tgmemo");
      if (mm) {
        mm.classList.remove("tgm-pdf");
        var hb = mm.querySelector(".tgm-ht b"); if (hb) hb.textContent = "원문 노트";
        mm.querySelectorAll(".tgpv-n, .tgpv-z").forEach(function (x) { x.remove(); });
      }
      buildSrc(body, info, alive);
    });
    return true;
  }

  /* 12/9 PC 웹: the big source pane beside the phone (tg-pc.js) draws the same 원문 view as the left note */
  ST.renderSrc = function (body, info) {
    var tok = {}; body.__srcTok = tok;
    buildSrc(body, info, function () { return body.__srcTok === tok && body.isConnected; });
  };

  function makeMemo(wcol, pager) {
    var bg = null, el = null, side = null, kind = null, opener = null, state = "closed", alive = 0;
    function memoW() { return el ? el.offsetWidth || 320 : 320; }
    function build(kd, info) {
      close(true);
      kind = kd; side = kd === MEMO_SIDES.right ? "l" : "r"; /* finger → (right) brings the note in from the LEFT edge */
      var myAlive = ++alive;
      bg = h("div", "tgmemo-bg"); bg.setAttribute("aria-hidden", "true");
      el = h("div", "tgmemo tgm-" + kd + " from-" + side);
      el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true");
      var tab = kd === "why" ? "왜?" : kd === "map" ? "쇼츠맵" : "원문" + (info.p != null ? " p." + info.p : "");
      var file = kd === "src" && ST.fileOf ? ST.fileOf(info.sid) : "";
      var w = kd === "why" ? whyHTML(info) : null;
      el.setAttribute("aria-label", kd === "why" ? "왜? 노트" : kd === "map" ? "쇼츠맵" : "원문 노트");
      el.innerHTML = '<div class="tgm-tab">' + esc(tab) + '</div><div class="tgm-head"><button type="button" class="tgm-x" aria-label="닫기"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (side === "l" ? "M15 5l-7 7 7 7" : "M9 5l7 7-7 7") + '"/></svg></button><div class="tgm-ht"><b>' + esc(kd === "why" ? "왜?" : "원문 노트") + "</b>" + (kd === "why" && w.title ? "<h3>" + esc(w.title) + "</h3>" : file ? '<span class="tgm-file">' + esc(file) + "</span>" : "") + '</div></div><div class="tgm-body"><div class="tgm-in"></div></div>';
      var inner = el.querySelector(".tgm-in");
      var liveFn = function () { return myAlive === alive && !!el; };
      if (kd === "why") inner.innerHTML = w.html || '<p class="tgm-lock">이 장은 더 볼 설명이 없어요.</p>';
      else if (kd === "map") {
        /* 12/11 owner: "확인 퀴즈는 왜 넣은거야.. 개념 단어만 좌르륵 깔끔하고 간단하게". One word per row, nothing else. */
        el.classList.add("tgm-pdf", "tgm-map");
        var hb0 = el.querySelector(".tgm-ht b"); if (hb0) hb0.textContent = "쇼츠맵";
        var rows = pager.mapRows ? pager.mapRows() : [];
        inner.innerHTML = rows.length ? '<ol class="tgmp">' + rows.map(function (r, i) { return '<li class="' + (r.here ? "here" : r.done ? "done" : "") + '"><button type="button" data-j="' + r.j + '"' + (r.here ? ' aria-current="true"' : "") + "><i>" + (i + 1) + "</i><b>" + esc(r.name) + "</b></button></li>"; }).join("") + "</ol>" : '<p class="tgm-lock">아직 볼 수 있는 개념이 없어요.</p>';
        inner.addEventListener("click", function (e) { var b = e.target.closest("button[data-j]"); if (!b) return; var j = +b.dataset.j; close(); setTimeout(function () { pager.to(j); }, 60); });
        setTimeout(function () { var n = inner.querySelector("li.here"); if (n && n.scrollIntoView) n.scrollIntoView({ block: "center" }); }, 40);
      }
      else {
        var hd = el.querySelector(".tgm-ht"), chip = h("span", "tgpv-n"), zb = h("button", "tgpv-z", "크게"); zb.type = "button"; zb.setAttribute("aria-label", "크게 보기");
        var okPdf = false;
        try { okPdf = buildPdf(inner, info, liveFn, { page: function (n, t) { chip.textContent = "p." + n + (t ? " / " + t : ""); } }); } catch (x) { okPdf = false; }
        if (okPdf) {
          el.classList.add("tgm-pdf");
          var hb = hd && hd.querySelector("b"); if (hb) hb.textContent = "원본 PDF";
          if (hd) { hd.appendChild(chip); hd.parentNode.appendChild(zb); }
          var zs = [1, 1.6, 2.3], zi = 0;
          zb.addEventListener("click", function () {
            var scb = el.querySelector(".tgm-body"), fy = scb.scrollHeight ? (scb.scrollTop + scb.clientHeight / 2) / scb.scrollHeight : 0;
            zi = (zi + 1) % zs.length; var pv = inner.querySelector(".tgpv"); if (!pv) return;
            pv.style.width = (zs[zi] * 100) + "%"; el.classList.toggle("zoomed", zi > 0); zb.textContent = zi === zs.length - 1 ? "원래대로" : zi ? "더 크게" : "크게";
            scb.scrollTop = Math.max(0, fy * scb.scrollHeight - scb.clientHeight / 2); if (zi) scb.scrollLeft = (scb.scrollWidth - scb.clientWidth) / 2; else scb.scrollLeft = 0;
          });
        }
        else buildSrc(inner, info, liveFn);
      }
      el.querySelector(".tgm-x").addEventListener("click", function () { close(); });
      inner.addEventListener("click", function (e) {
        var hb = e.target.closest(".tgm-hintbtn");
        if (hb) { var t = inner.querySelector(".tgm-hint"); if (t) t.hidden = false; hb.remove(); return; }
        if (e.target.closest(".tgm-swap")) { swapTo("src"); }
      });
      bg.addEventListener("click", function () { if (!bg._drag) close(); });
      wireCloseDrag(bg); wireCloseDrag(el);
      wcol.appendChild(bg); wcol.appendChild(el);
      wcol.classList.add("tgmemo-open");
      var sc = wcol.querySelector(".fscroll"); if (sc) sc.setAttribute("inert", "");
      return el;
    }
    function tf(p, settle) {
      /* p: 0 hidden at the edge → 1 open. From the left: rotate -4° → -1.5° (mirrored from the right). */
      if (reduce()) return "none";
      var sgn = side === "l" ? -1 : 1;
      var x = (sgn * 104 * (1 - p)).toFixed(2) + "%";
      var r = el && el.classList.contains("tgm-pdf") ? 0 : settle ? sgn * 1.5 : sgn * (4 - 2.5 * p);
      return "translateX(" + x + ") rotate(" + r.toFixed(2) + "deg)";
    }
    function setP(p, anim, dur, ease, settle) {
      if (!el) return;
      el.style.transition = anim ? (reduce() ? "opacity 120ms linear" : "transform " + dur + "ms " + ease) : "none";
      if (reduce()) { el.style.transform = "none"; el.style.opacity = String(p > 0.5 ? 1 : 0); }
      else el.style.transform = tf(p, settle);
      if (bg) { bg.style.transition = anim ? "opacity " + (reduce() ? 120 : dur) + "ms linear" : "none"; bg.style.opacity = String(clamp(p, 0, 1)); }
    }
    /* keyboard opens put focus on the close button; finger/mouse opens focus the note itself (no ring at the screen edge) */
    function focusNote(kbd) {
      setTimeout(function () {
        if (!el) return;
        var t = kbd ? el.querySelector(".tgm-x") : el;
        if (!kbd) el.setAttribute("tabindex", "-1");
        if (t) try { t.focus({ preventScroll: true }); } catch (e) {}
      }, 20);
    }
    function open(kd, info, how, op, kbd) {
      if (!info) return;
      if (state === "open" && kind === kd) return;
      if (state !== "closed") { close(true); }
      build(kd, info);
      opener = op || null;
      setP(0, false);
      void el.offsetWidth;
      state = "open";
      setP(1, true, 320, "cubic-bezier(.2,1.25,.35,1)", true);
      if (how) expAdd(kd, how);
      focusNote(how === "key" || !!kbd);
      pager._memoOpened(kd, how);
    }
    function close(now) {
      if (!el) { state = "closed"; return; }
      var e0 = el, b0 = bg, op = opener;
      el = null; bg = null; state = "closed"; opener = null; alive++;
      wcol.classList.remove("tgmemo-open");
      var sc = wcol.querySelector(".fscroll"); if (sc) sc.removeAttribute("inert");
      if (now || reduce()) { e0.remove(); b0 && b0.remove(); }
      else {
        var sgn = e0.classList.contains("from-l") ? -1 : 1;
        e0.style.transition = "transform 260ms cubic-bezier(.4,0,.8,.4)";
        e0.style.transform = "translateX(" + sgn * 108 + "%) rotate(" + sgn * 4 + "deg)";
        if (b0) { b0.style.transition = "opacity 260ms linear"; b0.style.opacity = "0"; }
        setTimeout(function () { e0.remove(); b0 && b0.remove(); }, 280);
      }
      if (op && op.isConnected && !now) try { op.focus({ preventScroll: true }); } catch (e) {}
      pager._memoClosed();
    }
    function swapTo(kd) {
      var info = pager.info();
      close();
      setTimeout(function () { open(kd, info, null); }, reduce() ? 0 : 170);
    }
    /* finger drag that pulls a note out (called by the pager after the horizontal axis lock) */
    var drag = null;
    function dragStart(kd, info) {
      build(kd, info);
      state = "drag";
      drag = { kd: kd };
      setP(0, false);
    }
    function dragMove(dx) { if (!drag || !el) return; var p = clamp(Math.abs(dx) / memoW(), 0, 1); drag.p = p; setP(p, false); }
    function dragEnd(dx, vx) {
      if (!drag) return;
      var p = drag.p || 0, kd = drag.kd; drag = null;
      var toward = side === "l" ? vx > 0 : vx < 0;
      if (p > 0.3 || (Math.abs(vx) > 0.4 && toward)) {
        state = "open";
        setP(1, true, 320, "cubic-bezier(.2,1.25,.35,1)", true);
        expAdd(kd, "swipe");
        focusNote(false);
        pager._memoOpened(kd, "swipe");
      } else { setP(0, true, 200, "ease-out"); var e0 = el; setTimeout(function () { if (el === e0) close(true); }, 210); }
    }
    /* a reverse drag on the note or the backdrop puts it back (vertical drags scroll the note) */
    function wireCloseDrag(node) {
      var d = null;
      node.addEventListener("pointerdown", function (e) {
        if (state !== "open" || e.button > 0) return;
        if (el && el.classList.contains("zoomed") && node === el) return;   /* a zoomed page is dragged sideways to read it */
        d = { x0: e.clientX, y0: e.clientY, t: e.timeStamp, ax: null, lx: e.clientX, lt: e.timeStamp, vx: 0, id: e.pointerId };
        node._drag = false;
      });
      node.addEventListener("pointermove", function (e) {
        if (!d || !el) return;
        var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
        if (!d.ax) { if (Math.hypot(dx, dy) < 10) return; d.ax = Math.abs(dx) > Math.abs(dy) ? "h" : "v"; if (d.ax === "h") { try { node.setPointerCapture(e.pointerId); } catch (x) {} node._drag = true; } }
        if (d.ax !== "h") return;
        var dt = Math.max(1, e.timeStamp - d.lt); d.vx = 0.7 * ((e.clientX - d.lx) / dt) + 0.3 * d.vx; d.lx = e.clientX; d.lt = e.timeStamp;
        var closing = side === "l" ? Math.min(0, dx) : Math.max(0, dx);
        setP(1 - Math.abs(closing) / memoW(), false, 0, "", false);
        e.preventDefault();
      });
      var up = function (e) {
        if (!d) return;
        var dd = d; d = null;
        if (dd.ax !== "h" || !el) { setTimeout(function () { node._drag = false; }, 0); return; }
        var dx = e.clientX - dd.x0, closing = Math.abs(side === "l" ? Math.min(0, dx) : Math.max(0, dx)) / memoW();
        var away = side === "l" ? dd.vx < -0.4 : dd.vx > 0.4;
        if (closing > 0.3 || away) close(); else setP(1, true, 220, "cubic-bezier(.2,1.25,.35,1)", true);
        setTimeout(function () { node._drag = false; }, 0);
      };
      node.addEventListener("pointerup", up); node.addEventListener("pointercancel", up);
    }
    return {
      open: open, close: close, dragStart: dragStart, dragMove: dragMove, dragEnd: dragEnd,
      isOpen: function () { return state !== "closed"; }, kind: function () { return kind; }, el: function () { return el; },
      destroy: function () { close(true); }
    };
  }

  /* ======================= rail icons ======================= */
  var IC = {
    src: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/><path d="M10 13h6M10 17h6"/></svg>',
    why: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z"/></svg>',
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7.5 7.5L12 3l4.5 4.5"/><path d="M5 12v8h14v-8"/></svg>',
    map: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="5" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="6" cy="19" r="2"/><path d="M11 5h9M11 12h9M11 19h9"/></svg>',
    like: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5S3.5 15.4 3.5 9.2A4.7 4.7 0 0 1 12 6.6a4.7 4.7 0 0 1 8.5 2.6c0 6.2-8.5 11.3-8.5 11.3z"/></svg>',
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
    wrong: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18H6z"/><path d="M9.5 9.5l5 5M14.5 9.5l-5 5"/></svg>'
  };

  /* ======================= the pager ======================= */
  ST.attachPager = function (sc, o) {
    o = o || {};
    if (!sc || sc.__pager) return function () {};
    var wcol = sc.parentNode;
    sc.setAttribute("data-tgpager", "");
    var feed = sc.closest(".watch");
    var alive = true, anim = 0, idx = -1, rubber = 0, rubAnim = 0;
    var Hh = function () { return sc.clientHeight || 1; };
    var count = function () { return sc.children.length; };
    var cur = function () { return clamp(Math.round(sc.scrollTop / Hh()), 0, Math.max(0, count() - 1)); };
    function pageInfo(i) {
      var s = sc.children[i];
      if (!s) return null;
      var d = s.dataset || {};
      var r = { i: i, el: s, kind: d.kind || "", sid: d.sid || "", k: +d.k || 0, ci: d.ci != null && d.ci !== "" ? +d.ci : null, tag: d.tag || "", ep: d.ep || "" };
      if (r.kind === "card") {
        var c = s.__tgpage;
        if (c) { r.ctrl = c; r.deck = c.deck; r.card = c.card; r.answered = c.answered(); r.pick = c.pick(); r.p = c.card.p != null ? c.card.p : c.card.tge && c.card.tge.src ? c.card.tge.src.p : null; }
        else { var dk = ST.feedDeck(r.sid, r.k); if (dk) { r.deck = dk; r.card = dk.cards[r.ci || 0]; r.p = r.card && r.card.p; } }
        if (!r.card) return null;
      } else if (r.kind === "quiz") {
        r.quiz = ST.quizOf ? ST.quizOf(r.sid, r.k) : null;
        if (!r.quiz) return null;
        r.p = r.quiz.p;
        var picked = s.querySelector(".topts .opt.wrong, .opts .opt.wrong");
        var right = s.querySelector(".topts .opt.right, .opts .opt.right, .tres");
        r.answered = !!(picked || right);
        if (picked) { var all = Array.prototype.slice.call(picked.parentNode.children); r.pick = all.indexOf(picked); } else r.pick = null;
      }
      return r;
    }
    function memoAllowed(info) { return !!info && (info.kind === "card" || info.kind === "quiz"); }

    /* ---------- overlays: rail, indicator, live region, coach ---------- */
    var rail = h("div", "tgrail"); rail.setAttribute("role", "toolbar"); rail.setAttribute("aria-label", "카드 도구");
    var ind = h("div", "tgind"); ind.setAttribute("aria-hidden", "true");
    var live = h("span", "tgsr"); live.setAttribute("aria-live", "polite");
    var coach = null;
    wcol.appendChild(ind); wcol.appendChild(rail); wcol.appendChild(live);
    var memo = makeMemo(wcol, api());

    function railBtn(id, label, aria, extra) {
      return '<button type="button" class="tgr-b" data-act="' + id + '" aria-label="' + esc(aria) + '"' + (extra || "") + '><span class="tgr-c">' + IC[id] + '</span><span class="tgr-l">' + esc(label) + "</span></button>";
    }
    function renderRail(info) {
      var g = geom(sc.clientWidth, Hh());
      feed && feed.setAttribute("data-tgrail", g.rail ? "1" : "0");
      if (!info || !memoAllowed(info) || !g.rail) { rail.hidden = true; return g; }
      rail.hidden = false;
      var chs = ST.channels ? ST.channels() : [], ch = null;
      for (var ci0 = 0; ci0 < chs.length && !ch; ci0++) if (chs[ci0].sid === info.sid) ch = chs[ci0];
      var chName = ch ? (ch.name || ch.title || "") : "", av = ch && ST.channelEmoji ? ST.channelEmoji(ch) : "📚";
      var html;
      if (g.full) {
        /* 12/18 owner: "UI좀 유튜브 쇼츠 같게" — actions stacked on the right over the short (icons only, no circles),
           channel · 구독 · title · page line at the bottom left, a thin red progress line on top of the strip */
        var lk = liked(info), sb = subbed(info.sid), sv0 = info.kind === "card" && isSaved(info.sid, info.k, info.ci);
        /* 12/18 owner: no side buttons, no music line; channel picture + name go up into the header, the page (p.N)
           sits small at the bottom right over the short and opens the 원문 note */
        /* 12/18 owner: "채널 프로필 사진 및 이름, 클릭하면 채널로 넘어가는거 중요" */
        html = '<a class="yt-top" href="' + (ch ? "#ch-" + esc(ch.sid) : "#mine") + '" aria-label="' + esc((chName || "StudyTok") + " 채널로 가기") + '"><span class="yt-av" aria-hidden="true">' + esc(av) + '</span><b>' + esc(chName || "StudyTok") + '</b></a>' +
          (info.p != null ? '<button type="button" class="tgr-b yt-pg" data-act="src" aria-label="원문 ' + esc(info.p) + '쪽 보기">p.' + esc(info.p) + '</button>' : "") +
          '<i class="yt-prog" aria-hidden="true"><b></b></i>';
      } else {
        html = '<a class="tgr-ch" href="' + (ch ? "#ch-" + esc(ch.sid) : "#mine") + '" aria-label="' + esc((chName || "StudyTok") + " 채널로 가기") + '"><span class="tgr-av" aria-hidden="true">' + esc(av) + '</span><b>' + esc(chName || "StudyTok") + "</b></a>";
        if (info.kind === "card") {
          var sv = isSaved(info.sid, info.k, info.ci);
          html += '<div class="tgr-fab">' + railBtn("save", sv ? "저장됨" : "저장", "카드 저장", ' aria-pressed="' + sv + '"') + railBtn("share", "공유", "공유") + "</div>";
        }
      }
      if (rail._html !== html) { rail.innerHTML = html; rail._html = html; }
      rail.style.left = g.railX.toFixed(1) + "px";
      rail.style.top = g.railY.toFixed(1) + "px";
      rail.style.width = g.railW.toFixed(1) + "px";
      rail.style.height = (g.full ? Hh() : BB) + "px";
      if (g.full) rail.style.top = "0px";
      rail.classList.toggle("yt", !!g.full);
      if (g.full) ytFill(info);
      return g;
    }
    function liked(info) { try { return !!JSON.parse(localStorage.getItem("st.likes") || "{}")[info.sid + ":" + info.k]; } catch (e) { return false; } }
    function subbed(sid) { try { return !!JSON.parse(localStorage.getItem("st.subs") || "{}")[sid]; } catch (e) { return false; } }
    function flip(key, id) { var m = {}; try { m = JSON.parse(localStorage.getItem(key) || "{}"); } catch (e) {} if (m[id]) delete m[id]; else m[id] = 1; try { localStorage.setItem(key, JSON.stringify(m)); } catch (e) {} return !!m[id]; }
    /* title and page line come from the header (the app keeps them right); the progress line is this concept's pages */
    function ytFill(info) {
      if (!rail.classList.contains("yt")) return;
      var fb = feed && feed.querySelector(".fbar .fttl"), t = rail.querySelector(".yt-t"), sn = rail.querySelector(".yt-snd em");
      if (fb && t) {
        var b = fb.querySelector("b"), sm = fb.querySelector(".fpg");
        var tt = b ? b.textContent.replace(/^확인 필요/, "").trim() : "";
        if (t.textContent !== tt) t.textContent = tt;
        var st = [sm ? sm.textContent.trim() : "", "StudyTok 오리지널"].filter(Boolean).join(" · ");
        if (sn && sn.textContent !== st) sn.textContent = st;
      }
      var pb = rail.querySelector(".yt-prog b"); if (!pb || !info) return;
      var ep = info.el && info.el.dataset.ep, n = 0, at = 0;
      if (ep) Array.prototype.forEach.call(sc.children, function (s, j) { if (s.dataset.ep === ep) { if (j === info.i) at = n; n++; } });
      pb.style.width = (n > 1 ? ((at + 1) / n) * 100 : 100).toFixed(1) + "%";
    }
    try { var fbar0 = feed && feed.querySelector(".fbar"); if (fbar0) new MutationObserver(function () { if (alive) ytFill(pageInfo(cur())); }).observe(fbar0, { childList: true, subtree: true, characterData: true }); } catch (x) {}
    function renderInd(i) {
      var info = { el: sc.children[i] }, ep = info.el && info.el.dataset.ep;
      var g = geom(sc.clientWidth, Hh());
      if (!ep) { ind.hidden = true; return; }
      var pages = [], at = -1;
      Array.prototype.forEach.call(sc.children, function (s, j) { if (s.dataset.ep === ep) { if (j === i) at = pages.length; pages.push(s.dataset.kind === "quiz" || (s.__tgpage && s.__tgpage.isQuiz) || s.dataset.q === "1" ? "q" : "c"); } });
      if (pages.length < 2) { ind.hidden = true; return; }
      ind.hidden = false;
      ind.style.left = (g.left + g.w - 12).toFixed(1) + "px";
      ind.style.top = (g.top + g.pt + 14).toFixed(1) + "px";
      if (pages.length > 9) {
        ind.className = "tgind track";
        var th = Math.max(14, 120 / pages.length);
        ind.innerHTML = '<i class="tgi-track"><b style="height:' + th.toFixed(1) + "px;top:" + ((120 - th) * at / Math.max(1, pages.length - 1)).toFixed(1) + 'px"></b></i>';
      } else {
        ind.className = "tgind";
        ind.innerHTML = pages.map(function (t, j) { return '<i class="' + (t === "q" ? "q" : "c") + (j === at ? " on" : "") + '"></i>'; }).join("");
      }
      live.textContent = pages.length + "장 중 " + (at + 1) + "장";
    }

    /* ---------- coach marks (shown once) ---------- */
    var CK = "st.tg.coach.v1", coachState = { memo: false, pages: 0 };
    function coachOn() { return !ls(CK); }
    function showCoach(info) {
      if (coach || !coachOn() || !info || info.kind !== "card") return;
      var g = geom(sc.clientWidth, Hh()), mode = memoMode();
      coach = h("div", "tgcoach");
      coach.setAttribute("aria-hidden", "true");
      var html = "";
      /* 12/10 a reading card keeps "개념 = 쉬운 설명" on its bottom row, so the two edge tabs sit on the line between its
         picture band and its story lines (both bands have padding there: nothing is covered) */
      var tabY = g.top + g.h - g.pb - 76;
      try {
        var cap = info.el && info.el.querySelector(".rd-stage + .rd-cap");
        if (cap) { var cy = cap.getBoundingClientRect().top - wcol.getBoundingClientRect().top; if (cy > g.top + 120 && cy < g.top + g.h - 150) tabY = cy; }
      } catch (e) {}
      if (mode !== "button") html += '<span class="tgc-tab l" style="top:' + tabY.toFixed(0) + "px;left:" + g.left.toFixed(0) + 'px">맵</span><span class="tgc-tab r" style="top:' + tabY.toFixed(0) + "px;left:" + (g.left + g.w).toFixed(0) + 'px">원문</span>';
      else if (g.rail) html += '<span class="tgc-rail" style="top:' + (g.railY - 30).toFixed(0) + "px;left:" + (g.railX + 12).toFixed(0) + 'px">원문·왜?는 여기서 열어요</span>';
      html += '<span class="tgc-up" style="top:' + (g.full ? tabY - 52 : g.top + g.h - g.pb - 48).toFixed(0) + "px;left:" + (g.left + g.w / 2).toFixed(0) + 'px">' + (ST.noteMode && ST.noteMode() ? "탭하면 다음 장 · <b>↑</b> 다음 개념" : scrollMode() === "concept" ? "탭하면 멈춤 · 꾹 2배속 (위쪽 3배속) · <b>↑</b> 다음 개념" : "<b>↑</b> 위로 넘기거나 탭하면 다음 장") + "</span>";
      coach.innerHTML = html;
      wcol.appendChild(coach);
    }
    function coachTick(ev) {
      if (!coach && !coachOn()) return;
      if (ev === "memo") coachState.memo = true;
      if (ev === "page") { coachState.pages++; var up = coach && coach.querySelector(".tgc-up"); if (up) up.remove(); }
      if ((coachState.memo && coachState.pages >= 1) || coachState.pages >= 3) { ls(CK, 1); if (coach) { coach.classList.add("out"); var c0 = coach; setTimeout(function () { c0.remove(); }, 300); coach = null; } }
    }
    ST.resetCoach = function () { ls(CK, null); };

    /* ---------- finish page: 건너뛴 문제 N개 · 풀러 가기 ---------- */
    function skipRow(info) {
      if (!info || info.kind !== "end") return;
      var host = info.el.querySelector(".tgrslot, .tfin, .fend") ; if (!host) return;
      var old = info.el.querySelector(".tgskiprow"); if (old) old.remove();
      var targets = [];
      var keys = ST.skipped ? ST.skipped() : [];
      Array.prototype.forEach.call(sc.children, function (s, j) { if (s.dataset.kind === "card" && keys.indexOf(s.dataset.sid + ":" + s.dataset.k + ":" + s.dataset.ci) >= 0) targets.push(j); });
      if (!targets.length) return;
      var row = h("p", "tgskiprow", '<button type="button" class="tgskip">건너뛴 문제 ' + targets.length + "개 · 풀러 가기</button>");
      row.querySelector("button").addEventListener("click", function () { to(targets[0]); });
      if (host.classList.contains("tgrslot")) host.parentNode.insertBefore(row, host); else host.appendChild(row);
    }

    /* ---------- sync on page change ---------- */
    function sync(force) {
      if (!alive) return;
      var i = cur();
      if (i === idx && !force) return;
      var prev = idx; idx = i;
      Array.prototype.forEach.call(sc.children, function (s, j) { s.classList.toggle("is-active", j === i); });
      var info = pageInfo(i);
      ST._feedCur = info ? { kind: info.kind, sid: info.sid, k: info.k } : null;
      try { W.dispatchEvent(new CustomEvent("st-feed-page", { detail: info })); } catch (e) {}
      try { if (info && info.kind === "card" && info.deck && !info.deck.ex) ST.ccSeen(info.sid, info.deck, info.card); } catch (e) {}
      renderRail(info); renderInd(i);
      if (prev >= 0 && prev !== i) { expAdd("pages"); coachTick("page"); if (memo.isOpen()) memo.close(true); }
      if (prev < 0 || prev !== i) setTimeout(function () { if (alive && idx === i) { showCoach(pageInfo(i)); skipRow(pageInfo(i)); } }, 60);
    }
    var sRaf = 0;
    function onScroll() { if (sRaf) return; sRaf = requestAnimationFrame(function () { sRaf = 0; sync(false); }); }
    sc.addEventListener("scroll", onScroll, { passive: true });

    /* ---------- animated move ---------- */
    function ease(t) { /* cubic-bezier(.2,.8,.2,1) approximation */ return 1 - Math.pow(1 - t, 3.2); }
    function to(i, vel, cut) {
      var n = count(); if (!n) return;
      i = clamp(i, 0, n - 1);
      cancelAnimationFrame(anim);
      var from = sc.scrollTop, target = i * Hh(), dist = target - from;
      /* cut: the next scene of the same concept replaces this one at once, like a cut in an edit (no slide) */
      if (Math.abs(dist) < 1 || reduce() || cut) { sc.scrollTop = target; sync(false); return; }
      var dur = clamp(Math.abs(dist) / Math.max(Math.abs(vel || 0), 1.6), 200, 360), t0 = performance.now();
      var step = function (now) {
        var t = clamp((now - t0) / dur, 0, 1);
        sc.scrollTop = from + dist * ease(t);
        if (t < 1 && alive) anim = requestAnimationFrame(step); else { anim = 0; sc.scrollTop = target; sync(false); }
      };
      anim = requestAnimationFrame(step);
    }
    function setRubber(px, animate) {
      cancelAnimationFrame(rubAnim);
      if (!animate) { rubber = px; sc.style.transform = px ? "translateY(" + px.toFixed(1) + "px)" : ""; return; }
      var from = rubber, t0 = performance.now();
      var st = function (now) { var t = clamp((now - t0) / 260, 0, 1); rubber = from * (1 - ease(t)); sc.style.transform = Math.abs(rubber) > 0.2 ? "translateY(" + rubber.toFixed(1) + "px)" : ""; if (t < 1) rubAnim = requestAnimationFrame(st); else { rubber = 0; sc.style.transform = ""; } };
      rubAnim = requestAnimationFrame(st);
    }

    /* ---------- 스크롤 = 다음 개념 (experiment, see scrollMode) ----------
       The app mounts only the page before and after the current one, so the first scene of another concept cannot follow the
       finger the way the next scene does. The page in view moves with the finger instead, a chip names the concept that is
       coming, and on release the page leaves and the new concept rises in while it mounts. */
    function epKey(i) {
      var s = sc.children[i], dd = s && s.dataset;
      if (!dd || !dd.ep) return "";
      var key = (dd.sid || "") + ":" + dd.ep;
      /* 12/10 owner: a page that teaches several concepts is several shorts. Its cards carry their concept's id, and a
         scroll turns from one concept to the next (a deck with one concept stays one group, its quiz page included) */
      try {
        var pg = s.__tgpage, dk = pg && pg.deck, ids = dk && dk.tge && dk.tge.ids, cc = pg && pg.card && pg.card.tge && pg.card.tge.c;
        if (ids && ids.length > 1 && cc && cc[0]) key += ":" + cc[0];
      } catch (e) {}
      return key;
    }
    function isQuizPage(i) {
      var s = sc.children[i], d = s && s.dataset; if (!d) return false;
      if (d.kind === "quiz") return true;
      var pg = s.__tgpage; return d.kind === "card" && !!(pg && pg.card && pg.card.k === "quiz");
    }
    function quizDone(i) { try { var inf = pageInfo(i); return !!(inf && inf.answered); } catch (e) { return false; } }
    function hopTarget(i, dir) {
      var n = count(), key = epKey(i), j;
      /* 12/16 (review, "기말 이틀 전 학생"): the next concept waits for this short's quiz. A scroll from a story card stops at
         the short's own quiz page first (one still to answer); from the quiz it goes on to the next concept. */
      if (dir > 0 && key && !isQuizPage(i)) { for (var q = i + 1; q < n && epKey(q) === key; q++) if (isQuizPage(q) && !quizDone(q)) return q; }
      if (dir > 0) { j = i + 1; if (key) while (j < n && epKey(j) === key) j++; return j < n ? j : -1; }
      j = i; if (key) while (j > 0 && epKey(j - 1) === key) j--;
      if (j === 0) return i > 0 ? 0 : -1;
      j--; var k2 = epKey(j); if (k2) while (j > 0 && epKey(j - 1) === k2) j--;
      return j;
    }
    var hint = null;
    function hopHint(t, dir, prog) {
      if (t == null || t < 0) { if (hint) { hint.remove(); hint = null; } return; }
      if (!hint || hint._t !== t) {
        if (hint) hint.remove();
        hint = h("div", "tghop " + (dir > 0 ? "dn" : "up")); hint.setAttribute("aria-hidden", "true"); hint._t = t;
        var inf = pageInfo(t), name = "";
        if (inf && inf.deck) { var cs = inf.deck.tge && inf.deck.tge.cs; name = (cs && cs[0] && cs[0].name) || plain(inf.deck.title || ""); }
        else if (inf && inf.kind === "quiz") name = "확인 퀴즈";
        hint.innerHTML = "<small>" + (dir > 0 ? "↑ 다음 개념" : "↓ 이전 개념") + "</small>" + (name ? "<b>" + esc(name) + "</b>" : "");
        var g = geom(sc.clientWidth, Hh());
        hint.style.left = (g.left + g.w / 2).toFixed(1) + "px";
        if (dir > 0) hint.style.top = (g.top + g.h - g.pb - 64).toFixed(1) + "px"; else hint.style.top = (g.top + g.pt + 14).toFixed(1) + "px";
        wcol.appendChild(hint);
      }
      hint.style.opacity = clamp(prog * 1.4, 0, 1).toFixed(2);
      hint.classList.toggle("go", prog >= 1);
    }
    var hopAnim = 0, hopping = null;
    function hopEnd() {
      if (!hopping) return;
      cancelAnimationFrame(hopAnim); hopAnim = 0;
      var hp = hopping; hopping = null;
      rubber = 0; sc.style.transform = ""; sc.style.opacity = "";
      if (!hp.switched) sc.scrollTop = hp.t * Hh();
      hopHint(null); sync(false);
    }
    function hop(t, dir) {
      hopEnd(); cancelAnimationFrame(anim); anim = 0; cancelAnimationFrame(rubAnim);
      var H0 = Hh();
      if (reduce()) { rubber = 0; sc.style.transform = ""; sc.scrollTop = t * H0; hopHint(null); sync(false); return; }
      var from = rubber, t0 = performance.now(), OUT = 170, IN = 240;
      hopping = { t: t, switched: false };
      var step = function (now) {
        if (!alive || !hopping) return;
        var el = now - t0;
        if (el < OUT) {
          var p = el / OUT; p = p * p;
          sc.style.transform = "translateY(" + (from + (-dir * 0.55 * H0 - from) * p).toFixed(1) + "px)"; sc.style.opacity = (1 - p).toFixed(3);
        } else {
          if (!hopping.switched) { hopping.switched = true; sc.scrollTop = t * H0; hopHint(null); sync(false); }
          var q = ease(clamp((el - OUT) / IN, 0, 1)), y2 = dir * 0.26 * H0 * (1 - q);
          if (q >= 1) { hopping = null; hopAnim = 0; rubber = 0; sc.style.transform = ""; sc.style.opacity = ""; return; }
          sc.style.transform = "translateY(" + y2.toFixed(1) + "px)"; sc.style.opacity = (0.2 + 0.8 * q).toFixed(3);
        }
        hopAnim = requestAnimationFrame(step);
      };
      hopAnim = requestAnimationFrame(step);
    }
    /* one step of a scroll: a scene, or a whole concept */
    function scrollStep(dir) {
      if (scrollMode() !== "concept") { to(cur() + dir); return; }
      var t = hopTarget(cur(), dir);
      if (t >= 0) hop(t, dir); else { setRubber(-dir * 22, false); setRubber(0, true); }
    }

    /* ---------- pointer: vertical paging, horizontal memo pull ---------- */
    var d = null, suppress = 0, lastTap = null;
    var tapT = 0, tapD = 0;
    var IGN = "[data-nopager], input, textarea, select, .setwrap, .tgmemo, .tgmemo-bg, .tsheet, .tge-sheet";
    function scrollableIn(t, dy) {
      for (var e = t; e && e !== sc && e !== wcol; e = e.parentElement) {
        if (e.scrollHeight > e.clientHeight + 2) {
          var oy = getComputedStyle(e).overflowY;
          if (oy === "auto" || oy === "scroll") { if (dy < 0 ? e.scrollTop + e.clientHeight < e.scrollHeight - 1 : e.scrollTop > 0) return e; }
        }
      }
      return null;
    }
    function onDown(e) {
      if (!alive || e.button > 0 || !e.isPrimary || sc.hasAttribute("inert") || memo.isOpen()) return;
      if (e.target.closest && e.target.closest(IGN)) {
        /* inside an open quiz sheet: horizontal pulls still open the notes, vertical stays with the sheet */
        if (!e.target.closest(".tsheet")) return;
        d = { x0: e.clientX, y0: e.clientY, t0: e.timeStamp, top0: sc.scrollTop, i0: cur(), ax: null, vy: 0, vx: 0, ly: e.clientY, lx: e.clientX, lt: e.timeStamp, id: e.pointerId, t: e.target, hOnly: true };
        return;
      }
      cancelAnimationFrame(anim); anim = 0; hopEnd();
      d = { x0: e.clientX, y0: e.clientY, t0: e.timeStamp, top0: sc.scrollTop, i0: cur(), ax: null, vy: 0, vx: 0, ly: e.clientY, lx: e.clientX, lt: e.timeStamp, id: e.pointerId, t: e.target };
      if (Math.abs(d.top0 - d.i0 * Hh()) > 2) d.top0 = sc.scrollTop;
    }
    function onMove(e) {
      if (!d || e.pointerId !== d.id) return;
      var dx = e.clientX - d.x0, dy = e.clientY - d.y0;
      var dt = Math.max(1, e.timeStamp - d.lt);
      d.vy = 0.75 * ((e.clientY - d.ly) / dt) + 0.25 * d.vy; d.vx = 0.75 * ((e.clientX - d.lx) / dt) + 0.25 * d.vx;
      d.ly = e.clientY; d.lx = e.clientX; d.lt = e.timeStamp;
      if (!d.ax) {
        if (Math.hypot(dx, dy) < 10) return;
        if (Math.abs(dy) >= Math.abs(dx)) {
          var se = scrollableIn(d.t, dy);
          if (se) {
            /* a scroll box inside the page: the browser scrolls it unless touch-action is none, then we scroll it by hand */
            if (e.pointerType === "mouse" || getComputedStyle(se).touchAction !== "none") { d = null; return; }
            d.ax = "s"; d.se = se; d.st0 = se.scrollTop;
          } else d.ax = "v";
        } else {
          var info = pageInfo(cur()), mode = memoMode();
          if (mode === "button" || !memoAllowed(info)) { d = null; return; }
          d.ax = "h"; d.kd = dx > 0 ? MEMO_SIDES.right : MEMO_SIDES.left;
          memo.dragStart(d.kd, info);
        }
        try { sc.setPointerCapture(e.pointerId); } catch (x) {}
        d.dx0 = dx; d.dy0 = dy;
      }
      if (d.ax === "v" && scrollMode() === "concept") {
        /* the page in view follows the finger; where there is no concept that way it only gives a little */
        var hdir = dy < 0 ? 1 : -1, ht = hopTarget(d.i0, hdir), Hc = Hh();
        if (ht < 0) { hopHint(null); setRubber(clamp(0.35 * dy, -0.22 * Hc, 0.22 * Hc), false); }
        else { setRubber(dy, false); hopHint(ht, hdir, Math.abs(dy) / (snapAt() * Hc)); }
      } else if (d.ax === "v") {
        var max = (count() - 1) * Hh(), top = d.top0 - dy;
        if (top < 0) { sc.scrollTop = 0; setRubber(Math.min(0.22 * Hh(), 0.35 * -top), false); }
        else if (top > max) { sc.scrollTop = max; setRubber(-Math.min(0.22 * Hh(), 0.35 * (top - max)), false); }
        else { if (rubber) setRubber(0, false); sc.scrollTop = top; }
      } else if (d.ax === "h") memo.dragMove(dx);
      else if (d.ax === "s") d.se.scrollTop = d.st0 - (dy - d.dy0);
      if (e.cancelable) e.preventDefault();
    }
    function onUp(e) {
      if (!d || e.pointerId !== d.id) return;
      var dd = d; d = null;
      var dx = e.clientX - dd.x0, dy = e.clientY - dd.y0;
      if (dd.ax) suppress = performance.now();
      /* velocity is the average over the last ~100 ms: a finger that stopped before lifting has none */
      if (e.timeStamp - dd.lt > 100) { dd.vy = 0; dd.vx = 0; }
      if (dd.ax === "v" && scrollMode() === "concept") {
        var Hc = Hh(), hdir = dy < 0 ? 1 : -1, ht = hopTarget(dd.i0, hdir);
        var hfast = Math.abs(dd.vy) > 0.45 && Math.sign(dd.vy) === Math.sign(dy) && Math.abs(dy) > 12;
        if (e.type !== "pointercancel" && ht >= 0 && (Math.abs(dy) > snapAt() * Hc || hfast)) hop(ht, hdir);
        else { hopHint(null); setRubber(0, true); }
        return;
      }
      if (dd.ax === "v") {
        var H0 = Hh(), base = dd.i0, target = base;
        var fast = Math.abs(dd.vy) > 0.45 && Math.sign(dd.vy) === Math.sign(dy) && Math.abs(dy) > 12;
        if (e.type !== "pointercancel" && (Math.abs(dy) > snapAt() * H0 || fast)) target = base + (dy < 0 ? 1 : -1);
        if (rubber) setRubber(0, true);
        to(target, dd.vy);
        return;
      }
      if (dd.ax === "s") return;
      if (dd.ax === "h") { memo.dragEnd(dx, e.type === "pointercancel" ? 0 : dd.vx); return; }
      /* a tap: two taps within 300 ms, <= 12 px apart, not on a control → replay the card's entrance */
      if (dd.hOnly) return;
      if (dd.t && dd.t.closest && dd.t.closest("button, a, [role=button], .tgrail > *")) { lastTap = null; return; }   /* the empty strip above the side buttons is screen too (12/11: a double tap on the right edge did nothing) */
      /* 12/10 owner ("좌우 탭 하면 쇼츠 안에서 이전/다음"): on a text-type scene a tap turns the page, like stories.
         Right half → next scene, left half → the one before. A scene has no clock, so there is nothing to pause, and
         scrolling still turns the page too. A long press (reading with a finger down) turns nothing. */
      var tin = e.type === "pointerup" ? pageInfo(cur()) : null;
      var tscene = !!(tin && tin.kind === "card" && tin.card && tin.card.tge && tin.card.tge.scene);
      /* with scroll = next concept a tap is the only way through one concept, so the empty parts of its quiz page turn too */
      var tquiz = !tscene && scrollMode() === "concept" && !!tin && (tin.kind === "quiz" || tin.kind === "card") && !!tin.el.dataset.ep && !(dd.t && dd.t.closest && dd.t.closest(".opt, .topts, .opts, .tdock, .tres, label"));
      if ((tscene || tquiz) && ST.pref("tapnav") !== false && e.timeStamp - dd.t0 < 450) {
        lastTap = null;
        var box = (tin.el || sc).getBoundingClientRect();
        var dir0 = e.clientX - box.left >= box.width / 2 ? 1 : -1, t0 = cur() + dir0;
        var turn = function () {
          tapT = 0; tapD = 0;
          if (!alive) return;
          /* inside one concept a tap is a cut; crossing into another concept is the vertical move of a scroll */
          if (scrollMode() === "concept" && t0 >= 0 && t0 < count() && epKey(t0) !== epKey(cur())) hop(t0, dir0);
          else to(t0, 0, scrollMode() === "concept");
        };
        /* 12/11 owner: on a playing scene two quick taps on one side jump 5 s (left back, right ahead), so one tap waits
           a moment to see whether a second one follows. Anywhere else a tap turns at once, as before. */
        if (tscene && ST.playing && ST.playing() && ST.playSeek) {
          /* 12/11 owner: "탭 한번 하면 정지". One tap stops the scene where it is and the next tap goes on, like a video.
             The second of two quick taps on one side undoes that and jumps 5 s. A scene that has finished turns. */
          if (tapT && tapD === dir0) { clearTimeout(tapT); tapT = 0; tapD = 0; if (ST.playToggle) ST.playToggle(true); ST.playSeek(dir0 * 5); return; }
          clearTimeout(tapT);
          if (ST.playToggle && ST.playToggle()) { tapD = dir0; tapT = setTimeout(function () { tapT = 0; tapD = 0; }, 260); return; }
          turn();
          return;
        }
        turn();
        return;
      }
      var now = performance.now();
      if (lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) <= 12) {
        lastTap = null;
        var inf = pageInfo(cur());
        if (inf && inf.ctrl) inf.ctrl.replay();
      } else lastTap = { t: now, x: e.clientX, y: e.clientY };
    }
    function onClickCap(e) { if (suppress && performance.now() - suppress < 400) { suppress = 0; e.stopPropagation(); e.preventDefault(); } }
    /* on the column, not only the scroller: a swipe that starts on the action rail (or its empty strip) pages too */
    wcol.addEventListener("pointerdown", onDown);
    wcol.addEventListener("pointermove", onMove, { passive: false });
    wcol.addEventListener("pointerup", onUp);
    wcol.addEventListener("pointercancel", onUp);
    wcol.addEventListener("click", onClickCap, true);
    /* native touch scrolling is off for the pager (touch-action: none); the drag above moves the page 1:1 */

    /* ---------- wheel: one flick = one page ---------- */
    var wAcc = 0, wLock = 0, wLast = 0;
    function onWheel(e) {
      if (!alive || sc.hasAttribute("inert") || memo.isOpen()) return;
      if (e.target.closest && e.target.closest(".tgmemo, .setwrap, .tsheet")) return;
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (scrollableIn(e.target, -e.deltaY)) return;
      var now = performance.now();
      e.preventDefault();
      var since = now - wLast; wLast = now;
      if (wLock) { if (now - wLock > 450 && since > 180) wLock = 0; else return; }
      wAcc += e.deltaY;
      if (Math.abs(wAcc) >= 40) { var dir = wAcc > 0 ? 1 : -1; wAcc = 0; wLock = now; scrollStep(dir); }
    }
    wcol.addEventListener("wheel", onWheel, { passive: false });

    /* ---------- keys ---------- */
    function onKey(e) {
      if (!alive || !sc.isConnected || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = e.target, tag = t && t.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (t && t.isContentEditable)) return;
      if (memo.isOpen()) {
        var k0 = memo.kind();
        var closeKey = e.key === "Escape" || (k0 === MEMO_SIDES.right && e.key === "ArrowLeft") || (k0 === MEMO_SIDES.left && e.key === "ArrowRight");
        if (closeKey) { e.preventDefault(); e.stopPropagation(); memo.close(); }
        return;
      }
      if (sc.hasAttribute("inert")) return;
      if (document.querySelector(".film .setwrap")) return;
      var onBtn = tag === "BUTTON" || tag === "A";
      /* ↑↓ and PageUp / PageDown go with the scroll (a scene, or a concept); Space and j k always turn one page */
      if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); scrollStep(1); return; }
      if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); scrollStep(-1); return; }
      if (e.key === "j" || (e.key === " " && !e.shiftKey && !onBtn)) { e.preventDefault(); hopEnd(); to(cur() + 1); return; }
      if (e.key === "k" || (e.key === " " && e.shiftKey && !onBtn)) { e.preventDefault(); hopEnd(); to(cur() - 1); return; }
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        var info = pageInfo(cur());
        if (!memoAllowed(info)) return;
        e.preventDefault();
        memo.open(e.key === "ArrowRight" ? MEMO_SIDES.right : MEMO_SIDES.left, info, "key");
      }
    }
    document.addEventListener("keydown", onKey, true);

    /* 12/18: 원문 · 왜? · 쇼츠맵 in the ⋯ sheet (the bottom bar is gone) */
    try {
      new MutationObserver(function () {
        var sh = document.querySelector('.setsheet[aria-label="더 보기"]');
        if (!sh || sh.querySelector(".tgr-sheet")) return;
        var info = pageInfo(cur()); if (!info || !memoAllowed(info)) return;
        var row = h("div", "tgr-sheet");
        row.innerHTML = railBtn("src", "원문", "원문 보기") + railBtn("why", "왜?", "왜? 보기") + railBtn("map", "쇼츠맵", "쇼츠맵 열기");
        row.addEventListener("click", function (e) {
          var bt = e.target.closest(".tgr-b"); if (!bt) return;
          var inf = pageInfo(cur()); if (!inf) return;
          var act = bt.getAttribute("data-act");
          var bg = document.querySelector(".setsheet-bg, .sheet-bg, .scrim"); try { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); } catch (x) {} if (bg) try { bg.click(); } catch (x) {}
          setTimeout(function () { if (act === "map") openMap(rail); else memo.open(act, inf, "btn", rail, false); }, 60);
        });
        var grip = sh.querySelector(".grip");
        if (grip && grip.nextSibling) sh.insertBefore(row, grip.nextSibling); else sh.insertBefore(row, sh.firstChild);
      }).observe(document.body, { childList: true, subtree: true });
    } catch (x) {}

    /* ---------- rail buttons ---------- */
    rail.addEventListener("click", function (e) {
      var sbb = e.target.closest(".yt-sub");
      if (sbb) { var inf0 = pageInfo(cur()); if (!inf0) return; var son = flip("st.subs", inf0.sid); rail._html = ""; renderRail(inf0); ST.toast && ST.toast(son ? "채널을 구독했어요" : "구독을 취소했어요"); return; }
      var bt = e.target.closest(".tgr-b"); if (!bt) return;
      var info = pageInfo(cur()); if (!info) return;
      var act = bt.getAttribute("data-act");
      if (act === "src" || act === "why" || act === "map") { memo.open(act, info, "btn", bt, e.detail === 0); return; }
      if (act === "like") { var lon = flip("st.likes", info.sid + ":" + info.k); rail._html = ""; renderRail(info); ST.toast && ST.toast(lon ? "좋아요를 눌렀어요" : "좋아요를 뺐어요"); return; }
      if (act === "save" && info.kind === "card") {
        var on = toggleSaved(info);
        rail._html = ""; renderRail(info);
        var nb = rail.querySelector('[data-act="save"]'); if (nb) try { nb.focus({ preventScroll: true }); } catch (x) {}
        ST.toast && ST.toast(on ? "저장했어요 · 내 시리즈에서 볼 수 있어요" : "저장을 뺐어요");
        return;
      }
      if (act === "share" && info.kind === "card") {
        var c = info.card, text = [plain(c.title)].concat((c.lines || []).map(plain)).filter(Boolean).join("\n") + "\n— StudyTok";
        var done = function () { ST.toast && ST.toast("글을 복사했어요"); };
        try {
          if (navigator.share) { navigator.share({ title: plain(c.title) || "StudyTok", text: text }).catch(function () {}); return; }
        } catch (x) {}
        try { navigator.clipboard.writeText(text).then(done, done); } catch (x) { done(); }
        return;
      }
      if (act === "wrong") { location.hash = "#x-" + info.sid; }
      if (act === "map") openMap(bt);
    });

    /* ---------- 개념맵 (12/9 owner): the whole series as one vertical map; tap a concept to jump to its short ---------- */
    function mapData() {
      var eps = [], byEp = {};
      Array.prototype.forEach.call(sc.children, function (s, j) {
        var d = s.dataset || {}; if (!d.sid) return;
        var key = d.sid + ":" + d.k, ep = byEp[key];
        var deck = ST.feedDeck ? ST.feedDeck(d.sid, +d.k || 0) : null;
        if (!ep) { ep = byEp[key] = { key: key, title: deck ? plain(deck.title) : "", j: j, cs: deck && deck.tge && deck.tge.cs ? deck.tge.cs : [], at: {}, quiz: -1 }; eps.push(ep); }
        if (d.kind === "card" && deck) {
          var card = deck.cards[+d.ci || 0] || {};
          if (card.k === "quiz" && ep.quiz < 0) ep.quiz = j;
          ((card.tge && card.tge.c) || []).forEach(function (id) { if (ep.at[id] == null) ep.at[id] = j; });
        } else if (d.kind === "quiz" && ep.quiz < 0) ep.quiz = j;
      });
      return eps;
    }
    /* the concept words of the series on screen, in order, each once */
    function mapRows() {
      var here = cur(), hi = pageInfo(here), out = [], seen = {};
      mapData().forEach(function (ep) {
        if (hi && hi.sid && ep.key.split(":")[0] !== hi.sid) return;
        ep.cs.forEach(function (c) {
          var nm = plain(c.name), k = nm.replace(/\s+/g, ""); if (!k || seen[k]) return; seen[k] = 1;
          out.push({ name: nm, j: ep.at[c.id] != null ? ep.at[c.id] : ep.j });
        });
      });
      var at = 0; out.forEach(function (r, i) { if (r.j <= here) at = i; });
      out.forEach(function (r, i) { r.here = i === at; r.done = i < at; });
      return out;
    }
    function openMap(from) {
      var old = wcol.querySelector(".tgmap"); if (old) { old.remove(); return; }
      var here = cur(), hi = pageInfo(here), eps = mapData().filter(function (ep) { return ep.cs.length && (!hi || !hi.sid || ep.key.split(":")[0] === hi.sid); });
      var wrap = h("div", "tgmap"); wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-label", "개념맵");
      var html = '<div class="tgmap-scrim"></div><div class="tgmap-sheet"><div class="tgmap-h"><b>개념맵</b><span>누르면 그 쇼츠로 가요</span><button type="button" class="tgmap-x" aria-label="닫기">✕</button></div><ol class="tgmap-eps">';
      eps.forEach(function (ep, ei) {
        var nowEp = here >= ep.j && (!eps[ei + 1] || here < eps[ei + 1].j);
        html += '<li class="tgmap-ep' + (nowEp ? " now" : "") + '"><button type="button" class="tgmap-et" data-j="' + ep.j + '"><i>' + (ei + 1) + "편</i>" + esc(ep.title || "") + "</button><ol>";
        ep.cs.forEach(function (c) {
          var j = ep.at[c.id] != null ? ep.at[c.id] : ep.j;
          html += '<li class="' + (j < here ? "done" : j === here ? "here" : "") + '"><button type="button" data-j="' + j + '"><span class="dot" aria-hidden="true"></span><b>' + esc(c.name) + (c.w >= 3 ? ' <em>★</em>' : "") + "</b>" + (c.keep ? "<small>" + esc(plain(c.keep)) + "</small>" : "") + "</button></li>";
        });
        if (ep.quiz >= 0) html += '<li class="q' + (ep.quiz < here ? " done" : "") + '"><button type="button" data-j="' + ep.quiz + '"><span class="dot" aria-hidden="true"></span><b>확인 퀴즈</b></button></li>';
        html += "</ol></li>";
      });
      html += "</ol></div>";
      wrap.innerHTML = html;
      wcol.appendChild(wrap);
      var close = function () { wrap.remove(); try { from && from.focus({ preventScroll: true }); } catch (x) {} };
      wrap.addEventListener("click", function (e) {
        if (e.target.closest(".tgmap-x") || e.target.classList.contains("tgmap-scrim")) { close(); return; }
        var b = e.target.closest("button[data-j]"); if (!b) return;
        close(); to(+b.dataset.j);
      });
      ["pointerdown", "pointerup", "touchstart", "touchmove", "wheel"].forEach(function (ev) { wrap.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.stopPropagation(); close(); } });
      setTimeout(function () { var n = wrap.querySelector("li.here button, .tgmap-ep.now button"); if (n) { n.scrollIntoView({ block: "center" }); try { n.focus({ preventScroll: true }); } catch (x) {} } }, 30);
    }

    function relayout() { idx = -1; sync(true); renderSwitch(); }
    var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(function () { if (!anim && !d) { var i = idx >= 0 ? idx : cur(); sc.scrollTop = i * Hh(); } relayout(); }) : null;
    if (ro) ro.observe(sc);
    /* the switch for trying both scroll ways: shown where the page asks for it (the test build) or with pref scrollsw */
    var sw = null;
    function renderSwitch() {
      if (!scrollSwitchOn()) { if (sw) { sw.remove(); sw = null; } return; }
      if (!sw) {
        sw = h("div", "tgsw"); sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "스크롤로 넘기는 것");
        sw.addEventListener("click", function (e) {
          var b = e.target.closest("button[data-m]"); if (!b) return;
          setScrollMode(b.getAttribute("data-m"));
          ST.toast && ST.toast(scrollMode() === "concept" ? "스크롤하면 다음 개념 · 탭하면 멈춰요" : "스크롤하거나 탭하면 다음 장면으로 넘어가요");
        });
        wcol.appendChild(sw);
      }
      var m = scrollMode(), g = geom(sc.clientWidth, Hh());
      var html = "<span>스크롤</span>" + '<button type="button" data-m="scene" aria-pressed="' + (m === "scene") + '">장면씩</button><button type="button" data-m="concept" aria-pressed="' + (m === "concept") + '">개념씩</button>';
      if (sw._html !== html) { sw.innerHTML = html; sw._html = html; }
      sw.style.left = (g.left + 10).toFixed(1) + "px"; sw.style.top = (g.top + g.pt + 8).toFixed(1) + "px";
    }
    function onPref(e) {
      if (e.detail && (e.detail.k === "memo" || e.detail.k === "snap")) { if (memo.isOpen()) memo.close(true); if (coach) { coach.remove(); coach = null; } relayout(); }
      if (e.detail && (e.detail.k === "scroll" || e.detail.k === "scrollsw")) { if (e.detail.k === "scroll") scrollPick = e.detail.v === "concept" ? "concept" : "scene"; hopEnd(); if (coach) { coach.remove(); coach = null; } renderSwitch(); }
    }
    W.addEventListener("st-pref", onPref);
    function onStat() { if (idx >= 0) { rail._html = ""; renderRail(pageInfo(idx)); } }
    W.addEventListener("st-stat", onStat);
    /* React re-renders page sections (lazy mount): keep the active class and overlays in step */
    var mo = new MutationObserver(function () { if (!alive) return; var i = cur(); Array.prototype.forEach.call(sc.children, function (s, j) { s.classList.toggle("is-active", j === i); }); renderInd(i); var inf = pageInfo(i); renderRail(inf); });
    mo.observe(sc, { childList: true });

    function api() {
      return {
        mapRows: mapRows, to: to, next: function () { to(cur() + 1); }, prev: function () { to(cur() - 1); }, index: cur, scrollStep: scrollStep,
        info: function () { return pageInfo(cur()); },
        openMemo: function (kd, how, op) { var inf = pageInfo(cur()); if (memoAllowed(inf)) memo.open(kd, inf, how === "chip" ? "btn" : how, op); },
        closeMemo: function () { memo.close(); },
        memoOpen: function () { return memo.isOpen(); },
        _memoOpened: function () { coachTick("memo"); },
        _memoClosed: function () {}
      };
    }
    var P = api();
    /* 12/11 owner ("영상 보듯이 쭉"): the scene player (tg-fun.js) turns the page when a scene has been read out.
       Inside one concept it is a cut, into another concept it is the move of a scroll. */
    ST.feedStep = function (dir) {
      if (!alive || sc.hasAttribute("inert") || memo.isOpen() || hopping) return false;
      var t0 = cur() + (dir < 0 ? -1 : 1);
      if (t0 < 0 || t0 >= count()) return false;
      if (scrollMode() === "concept" && epKey(t0) !== epKey(cur())) hop(t0, dir < 0 ? -1 : 1); else to(t0, 0, epKey(t0) === epKey(cur()));
      return true;
    };
    P.destroy = function () {
      alive = false; cancelAnimationFrame(anim); cancelAnimationFrame(rubAnim); cancelAnimationFrame(sRaf); cancelAnimationFrame(hopAnim); hopping = null;
      try { W.dispatchEvent(new CustomEvent("st-feed-page", { detail: null })); } catch (e) {}
      sc.removeEventListener("scroll", onScroll); wcol.removeEventListener("pointerdown", onDown); wcol.removeEventListener("pointermove", onMove);
      wcol.removeEventListener("pointerup", onUp); wcol.removeEventListener("pointercancel", onUp); wcol.removeEventListener("click", onClickCap, true);
      wcol.removeEventListener("wheel", onWheel); document.removeEventListener("keydown", onKey, true);
      W.removeEventListener("st-pref", onPref); W.removeEventListener("st-stat", onStat);
      if (ro) ro.disconnect(); mo.disconnect(); memo.destroy();
      rail.remove(); ind.remove(); live.remove(); if (coach) coach.remove(); if (hint) hint.remove(); if (sw) sw.remove();
      sc.removeAttribute("data-tgpager"); sc.style.transform = ""; sc.style.opacity = ""; sc.__pager = null;
    };
    sc.__pager = P;
    /* the bundle's own '↑ 넘기면 다음' hint and progress bar are not used here */
    requestAnimationFrame(function () { if (alive) { sync(true); renderSwitch(); } });
    return P.destroy;
  };

  /* ======================= debug panel section: 피드 실험 ======================= */
  ST.mountDbg = function (el) {
    if (!el) return function () {};
    function draw() {
      var e = expGet(), m = memoMode(), dv = ST.pref("dev") === true, sn = snapAt();
      var chip = function (grp, v, l, on) { return '<button type="button" class="tgdbg-chip" data-g="' + grp + '" data-v="' + v + '" aria-pressed="' + on + '">' + esc(l) + "</button>"; };
      el.innerHTML = "<h3>피드 실험</h3>" +
        '<p class="why">추가 정보 여는 법</p><div class="tgdbg-row">' + chip("memo", "both", "둘 다 · 기본", m === "both") + chip("memo", "swipe", "스와이프만", m === "swipe") + chip("memo", "button", "버튼만", m === "button") + "</div>" +
        '<p class="why">카드 개발 정보 보기</p><div class="tgdbg-row">' + chip("dev", "1", "켬", dv) + chip("dev", "0", "끔", !dv) + "</div>" +
        '<p class="why">스크롤로 넘기는 것</p><div class="tgdbg-row">' + chip("scroll", "scene", "장면씩 · 기본", scrollMode() === "scene") + chip("scroll", "concept", "개념씩 (장면은 탭)", scrollMode() === "concept") + "</div>" +
        '<p class="why">장면이 끝나면 저절로 다음 장면</p><div class="tgdbg-row">' + chip("auto", "1", "켬 · 기본", ST.pref("auto") !== false) + chip("auto", "0", "끔", ST.pref("auto") === false) + "</div>" +
        (ST.voice && ST.voice.kinds ? '<p class="why">목소리</p><div class="tgdbg-row">' + ST.voice.kinds().map(function (x) { return chip("vkind", x.v, x.l, x.on); }).join("") + "</div>" : "") +
        '<p class="why">넘김 기준 (화면 높이)</p><div class="tgdbg-row">' + chip("snap", "0.12", "12%", sn === 0.12) + chip("snap", "0.18", "18%", sn === 0.18) + chip("snap", "0.25", "25%", sn === 0.25) + "</div>" +
        '<div class="tgdbg-row"><button type="button" class="tgdbg-chip" data-g="coach">코치 마크 다시 보기</button><button type="button" class="tgdbg-chip" data-g="reset">숫자 지우기</button></div>' +
        '<dl class="tgdbg-n"><dt>원문 열기</dt><dd>스와이프 ' + e.src.swipe + " · 버튼 " + e.src.btn + " · 키 " + (e.src.key || 0) + "</dd><dt>왜? 열기</dt><dd>스와이프 " + e.why.swipe + " · 버튼 " + e.why.btn + " · 키 " + (e.why.key || 0) + "</dd><dt>넘긴 장</dt><dd>" + e.pages + '</dd></dl><p class="why">이 기기에만 남아요. 어디에도 보내지 않아요.</p>';
    }
    el.addEventListener("click", function (ev) {
      var b = ev.target.closest(".tgdbg-chip"); if (!b) return;
      var g = b.getAttribute("data-g"), v = b.getAttribute("data-v");
      if (g === "memo") ST.pref("memo", v);
      else if (g === "dev") ST.pref("dev", v === "1");
      else if (g === "snap") ST.pref("snap", +v);
      else if (g === "auto") ST.pref("auto", v === "1");
      else if (g === "vkind") { ST.pref("vkind", v); if (ST.voice && ST.voice.test) ST.voice.test(); }
      else if (g === "scroll") setScrollMode(v);
      else if (g === "coach") { ls("st.tg.coach.v1", null); ST.toast && ST.toast("다음 카드에서 코치 마크가 다시 나와요"); }
      else if (g === "reset") { ls(EXK, null); }
      draw();
    });
    W.addEventListener("st-exp", draw); W.addEventListener("st-pref", draw);
    draw();
    return function () { W.removeEventListener("st-exp", draw); W.removeEventListener("st-pref", draw); el.innerHTML = ""; };
  };
})();
