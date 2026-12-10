/* StudyTok TEXT 최신 — app shell for text-graphic shorts.
 *
 * This file is plain, readable JS loaded BEFORE app.js (the 1203 React bundle).
 * The bundle was patched (build/build.mjs) to call the hooks below.
 *
 * Hook API (window.StudyTok):
 *   startTextGeneration(pdfPages, range, title, ctx) -> Promise<Plan>
 *       Per-PDF design/plan step. pdfPages = [{n, text}] (only the chosen range),
 *       range = {from, to, pages:[n...]}, title = file name without extension,
 *       ctx = {signal, ask, images, onMsg, Err}.
 *       Plan = {sets:[{from, to, w:[[pages of episode 1], [pages of episode 2], ...]}],
 *               titles:[episode concept names], concepts:Number, usd:Number, meta:any}
 *       (sets = parts of at most 6 episodes; the first set is made now, the rest on request.)
 *   generateEpisode(ctx) -> Promise<{script:Deck, raw, usd, secs, model, v:"tg", pages}>
 *       Called once per episode by the bundle queue (concurrency, retry, stop, resume stay in the bundle).
 *   (12/4 피드 개편) There is no timed player any more: every card is its own page in the feed's vertical pager
 *       (tg-feed.js: ST.mountCardPage + ST.attachPager). This file keeps the card builder (ST.buildCard), fit, TTS,
 *       card position memory and the quiz/score store.
 *
 * Engine plug-in (window.TG, built separately). Every method is optional; the shell falls back to
 * its own basic version when a method is missing:
 *   TG.plan(pdfPages, range, title, ctx)        -> Plan                 (replaces the page split)
 *   TG.generateEpisode(ctx)                     -> Deck                 (replaces the basic one-call writer)
 *   TG.renderCard(card, el, ctx)                -> {items?:Element[], dur?:Number, destroy?()}
 *                                                  (draws one card's visual into el; items are revealed in order)
 *
 * Deck (one episode = one ~1 min text-graphic short, saved in film.made.shorts["sid:k"].pdfm.script):
 *   {v:"tg", title:"교재 용어 그대로의 개념 이름", hook:"질문형 한 줄", pages:[n...],
 *    cards:[Card...], quiz:[{q, choices[], answer, why, hint?, p?}], usd?, model?}
 * Card (basic renderer; the engine may add any other fields it draws itself):
 *   {k:"hook"|"concept"|"recap", p?:Number, src?:String, title, lines?:[], quote?, steps?:[], calc?:[],
 *    big?:{v, sub}, formula?, vars?:[[sym, meaning]], table?:{cols, rows}, analogy?:{t, limit?},
 *    chat?:[{who, t, me?}], check?:[]}
 *   Inline markup: ==key word== (half yellow highlighter, at most 3 per card), **bold**.
 */
(function () {
  "use strict";
  var W = window;
  var ST = (W.StudyTok = W.StudyTok || {});
  var qs = (function () { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(""); } })();

  /* ---------------- small helpers ---------------- */
  function ls(k, v) {
    try {
      if (arguments.length === 1) { var s = localStorage.getItem(k); return s == null ? null : JSON.parse(s); }
      if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
      return true;
    } catch (e) { return false; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}/g, ""); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  /* ==x== -> highlighter (max per card counted by ctx.hl), **x** -> bold */
  function rich(s, ctx) {
    var t = esc(s);
    t = t.replace(/==([^=]{1,40}?)==/g, function (m, x) {
      if (ctx && ctx.hl >= 3) return x;
      if (ctx) ctx.hl++;
      return '<mark class="tghl">' + x + "</mark>";
    });
    t = t.replace(/\*\*([^*]{1,60}?)\*\*/g, "<b>$1</b>");
    t = t.replace(/\{\{([^{}]{1,30}?)\}\}/g, '<em class="tgb">$1</em>').replace(/\n/g, "<br>");
    return t;
  }
  ST.esc = esc; ST.rich = function (s) { return rich(s, { hl: 0 }); };
  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  /* ---------------- dev-only sample stub (?mock=1) ---------------- */
  if (qs.get("mock") === "1") {
    W.__tgMock = true;
    var mockFn = async function (prompt, opts) {
      await new Promise(function (r) { setTimeout(r, 900); });
      var text = "";
      if (prompt.indexOf("[StudyTok TEXT 기본 카드]") >= 0) text = JSON.stringify(mockDeck(prompt));
      if (opts && opts.onText) try { opts.onText({ text: text }); } catch (e) {}
      return { text: text, modelApplied: "claude-opus-5-5", truncated: false };
    };
    mockFn.limits = async function () { return { images: true }; };
    W.claude = { use: async function (n) { return n === "sample" ? mockFn : null; } };
  }
  function mockDeck(prompt) {
    var m = /## 쪽 범위 p\.(\d+)/.exec(prompt), p = m ? +m[1] : 1;
    var body = (prompt.split("# 자료")[1] || "").replace(/\[p\.\d+\]/g, " ").replace(/\s+/g, " ").trim();
    var seen = {}, words = body.split(" ").map(function (w) { return w.replace(/[^가-힣A-Za-z]/g, "").replace(/(은|는|이|가|을|를|의|에|와|과|도|로|으로|에서)$/, ""); })
      .filter(function (w) { if (w.length < 2 || w.length > 6 || !/[가-힣]/.test(w) || seen[w]) return false; seen[w] = 1; return true; });
    var a = words[0] || "핵심 개념", b = words[1] || "원인", c = words[2] || "결과";
    return {
      title: a, hook: a + "은 왜 중요할까?",
      cards: [
        { k: "hook", p: p, title: a + ", 한 줄로?", lines: ["==" + a + "==부터 잡고 가요."] },
        { k: "concept", p: p, title: "흐름으로 보면", steps: [a, b, c], lines: ["순서대로 ==" + c + "==까지 이어져요."] },
        { k: "concept", p: p, title: "비유로 보면", analogy: { t: a + "은 지도의 나침반 같아요.", limit: "방향만 닮았고, 거리는 알려 주지 않아요." } },
        { k: "recap", p: p, title: "정리", check: [a + "부터 잡기", b + " → " + c + " 순서", "원문 p." + p + "에서 확인"] }
      ],
      quiz: [{ q: "방금 본 흐름에서 맨 처음은?", choices: [a, c, b], answer: 0, why: "흐름은 " + a + "에서 시작했어요.", hint: "카드 두 번째 장의 첫 칸을 떠올려 보세요.", p: p }]
    };
  }

  /* ---------------- prefs (text feed only; speed/sound/review stay in the bundle's film.prefs) ---------------- */
  var PK = "st.tg.prefs";
  /* memo: 추가 정보 여는 법 (both | swipe | button, owner 12/4 A/B test); dev: 카드 개발 정보. Stored pace / speed are ignored. */
  var prefDefault = { tts9: false, vrate: 1.25, font: "jua", again: true, tsize: "m", memo: "both", dev: false, cram: false, shorts: true, sfx: true }; /* 12/9 owner: 썰 목소리 기본 켬, 빠른 속도, 쇼츠 폰트 */
  /* a learner who already told the bundle an exam date ("이번 주") made a choice: it stands */
  function examSet() { try { var st = JSON.parse(localStorage.getItem("film.study") || "null"); return !!(st && +st.exam > 0); } catch (e) { return false; } }
  ST.pref = function (k, v) {
    var p = Object.assign({}, prefDefault, ls(PK) || {});
    /* 12/10 owner: "퀴즈 틀려도 복습 창에 안 뜬다" — a wrong answer was booked for tomorrow, so 복습 showed 0.
       Wrong answers now come back today (the bundle reads this pref when it books one) until the learner picks
       an exam date in settings; an old stored cram:false from before this change does not count as a choice. */
    if (!p.cramSet && !examSet()) p.cram = true;
    if (arguments.length === 1) return p[k];
    p[k] = v; if (k === "cram") p.cramSet = 1; ls(PK, p);
    try { W.dispatchEvent(new CustomEvent("st-pref", { detail: { k: k, v: v } })); } catch (e) {}
    return v;
  };
  ST.textMode = function () { return qs.get("motion") !== "1"; };

  /* ---------------- wait-screen game word bus (owner 12/4) ----------------
     The runner starts at once with page / neutral words; concept names are added live (no restart).
     Any game that plugs into the wait-screen slot reads words() and subscribes with on(). */
  (function () {
    var words = [], subsW = [];
    function clean(w) {
      w = String(w == null ? "" : w).replace(/==|\*\*|\{\{|\}\}|\$/g, "").replace(/\s*[(（][^)）]*[)）]?/g, "").replace(/\s+/g, " ").trim();
      return w.length >= 2 && w.length <= 12 && /[가-힣A-Za-z]/.test(w) ? w : "";
    }
    var defs = {};
    W.StudyTokGame = {
      addWords: function (list) {
        var added = 0;
        (list || []).forEach(function (x) {
          /* red team #2: {w, d} items carry the concept's one-line meaning, so the games can ask '이런 뜻의 개념은?' */
          var d = x && typeof x === "object" ? String(x.d || "").replace(/==|\*\*|\{\{|\}\}|\$/g, "").trim().slice(0, 60) : "";
          var w = clean(x && typeof x === "object" ? x.w : x);
          if (w && d && !defs[w]) { defs[w] = d; if (words.indexOf(w) >= 0) added++; }
          if (w && words.indexOf(w) < 0 && words.length < 40) { words.push(w); added++; }
        });
        if (added) {
          subsW.slice().forEach(function (f) { try { f(added); } catch (e) {} });
          try { W.dispatchEvent(new CustomEvent("st-game-words", { detail: { added: added, words: words.slice() } })); } catch (e) {}
        }
        return added;
      },
      words: function () { return words.map(function (w) { return defs[w] ? { w: w, d: defs[w] } : w; }); },
      reset: function () { words = []; defs = {}; },
      on: function (fn) { subsW.push(fn); return function () { subsW = subsW.filter(function (f) { return f !== fn; }); }; }
    };
  })();

  /* ---------------- wait-screen arcade (owner 12/4): A 개념 러너 · B 개념 탑 · C 단어 뱀 · D 종이비행기 ----------------
     tg-games.js (window.StudyTokArcade) is mounted into the wait screen's fixed game slot through a React ref callback.
     It starts with neutral words and receives concept names from the word bus above as they stream in. */
  (function () {
    var inst = null, unsub = null, mo = null, host = null;
    function themeOf(el) { var t = el && el.closest && el.closest("[data-theme]"); var v = (t || document.documentElement).getAttribute("data-theme"); return v === "dark" || v === "light" ? v : "auto"; }
    ST.arcadeRef = function (el) {
      if (el) {
        if (host === el && inst) return;
        if (!W.StudyTokArcade) return;
        host = el;
        var g = "A"; try { g = localStorage.getItem("st.arcade.game") || "A"; } catch (e) {}
        try {
          inst = W.StudyTokArcade.mount(el, { game: g, words: W.StudyTokGame.words(), theme: themeOf(el), title: "기다리며 한 판",
            onEvent: function (e) { if (e && e.type === "switch") { try { localStorage.setItem("st.arcade.game", e.game); } catch (x) {} } } });
          unsub = W.StudyTokGame.on(function () { try { inst && inst.addWords(W.StudyTokGame.words()); } catch (e) {} });
          try { var sx = ST.mountStrip && ST.mountStrip(el); if (sx) { var u0 = unsub; unsub = function () { u0(); sx(); }; } } catch (e) {}
          var t = el.closest("[data-theme]") || document.documentElement;
          mo = new MutationObserver(function () { try { inst && inst.setTheme(themeOf(el)); } catch (e) {} });
          mo.observe(t, { attributes: true, attributeFilter: ["data-theme"] });
        } catch (e) { inst = null; }
      } else {
        try { unsub && unsub(); mo && mo.disconnect(); inst && inst.destroy(); } catch (e) {}
        inst = null; unsub = null; mo = null; host = null;
      }
    };
  })();

  /* ---------------- PDF page text (replaces the bundle's VC join; red team A/D) ----------------
     1) rows by baseline, 2) two text columns (both sides wide) read left column then right column,
     3) a wide gap between items on one row becomes " | " (table cells / term | meaning),
     4) a Korean word split by a line break is joined back: the line ends in Hangul or a digit with no
        punctuation or trailing space, fills >= 85% of the column's usual width, and the next line starts with a short
        Hangul tail (<= 3 syllables ending in a particle or ending). Anything else keeps its line break. */
  ST.pdfText = function (items) {
    var it = [];
    (items || []).forEach(function (r) {
      if (!r || typeof r !== "object" || !("str" in r) || !r.transform) return;
      if (!r.str) return;
      var size = Math.hypot(r.transform[2], r.transform[3]) || r.height || 10;
      it.push({ s: r.str, x: r.transform[4], y: r.transform[5], w: r.width || r.str.length * size * 0.5, h: size });
    });
    if (it.length < 3) return null;
    var med = function (a) { a = a.slice().sort(function (p, q) { return p - q; }); return a.length ? a[a.length >> 1] : 0; };
    var fs = med(it.map(function (o) { return o.h; })) || 10;
    /* rows: same baseline within half a line */
    var sorted = it.slice().sort(function (a, b) { return b.y - a.y || a.x - b.x; });
    var rows = [];
    sorted.forEach(function (o) { var r = rows[rows.length - 1]; if (r && Math.abs(r.y - o.y) <= Math.max(o.h, r.h) * 0.5) { r.it.push(o); r.h = Math.max(r.h, o.h); } else rows.push({ y: o.y, h: o.h, it: [o] }); });
    rows.forEach(function (r) { r.it.sort(function (a, b) { return a.x - b.x; }); });
    /* segments split by a gap wider than ~2 characters */
    function segs(r) {
      var out = [], cur = null;
      r.it.forEach(function (o) {
        if (cur && o.x - (cur.x1) > Math.max(fs, o.h) * 2) { out.push(cur); cur = null; }
        if (!cur) cur = { x0: o.x, x1: o.x + o.w, parts: [o] };
        else { cur.parts.push(o); cur.x1 = Math.max(cur.x1, o.x + o.w); }
      });
      if (cur) out.push(cur);
      return out;
    }
    rows.forEach(function (r) { r.sg = segs(r); });
    var x0 = Math.min.apply(null, it.map(function (o) { return o.x; })), x1 = Math.max.apply(null, it.map(function (o) { return o.x + o.w; }));
    var span = Math.max(1, x1 - x0);
    /* two columns: a vertical gap in the middle of the page that (almost) no text segment crosses, with wide text on
       both sides. The two columns' baselines need not line up. Full-width rows (headings, footers) cross it and
       split the page into bands; each band is read left column first, then right column. */
    var gut = null, allSeg = [];
    rows.forEach(function (r, ri) { r.sg.forEach(function (q) { allSeg.push({ ri: ri, q: q }); }); });
    if (rows.length >= 6) {
      var best = null;
      for (var gx = x0 + span * 0.3; gx <= x0 + span * 0.7; gx += 2) {
        var cr = 0; allSeg.forEach(function (o) { if (o.q.x0 < gx - 2 && o.q.x1 > gx + 2) cr++; });
        if (!best || cr < best.cr || (cr === best.cr && Math.abs(gx - (x0 + span / 2)) < Math.abs(best.g - (x0 + span / 2)))) best = { g: gx, cr: cr };
      }
      if (best && best.cr <= Math.max(1, allSeg.length * 0.15)) {
        var lw = allSeg.filter(function (o) { return o.q.x1 <= best.g + 2; }).map(function (o) { return o.q.x1 - o.q.x0; });
        var rw = allSeg.filter(function (o) { return o.q.x0 >= best.g - 2; }).map(function (o) { return o.q.x1 - o.q.x0; });
        if (lw.length >= 3 && rw.length >= 3 && med(lw) > span * 0.3 && med(rw) > span * 0.3) gut = best.g;
      }
    }
    function lineText(parts) {
      var t = "", prev = null;
      parts.forEach(function (o) {
        if (prev && o.x - (prev.x + prev.w) > Math.min(o.h, prev.h) * 0.15 && !/\s$/.test(t) && !/^\s/.test(o.s)) t += " ";
        t += o.s; prev = o;
      });
      return t;
    }
    function block(lines) {
      /* lines: [{t, w, x0}] in reading order → text with Korean split words re-joined */
      var mw = med(lines.map(function (l) { return l.w; }));
      var out = "";
      lines.forEach(function (l, i) {
        var t = l.t.replace(/\s+$/, "");
        out += t;
        var nx = lines[i + 1];
        if (!nx) return;
        /* the next line's first word is a short tail (<= 3 syllables ending in a particle / ending): '2분\n자로', '수용\n체는' */
        var head = (nx.t.replace(/^\s+/, "").match(/^[가-힣]+/) || [""])[0];
        var join = /[가-힣0-9]$/.test(t) && !/\s$/.test(l.t) && l.w >= mw * 0.85 && head.length >= 1 && head.length <= 3 && /[은는이가을를에의와과도로만서며고다요까지게께체]$/.test(head);
        out += join ? "" : "\n";
      });
      return out;
    }
    function rowLine(r, sg) { return { t: sg.map(function (q) { return lineText(q.parts); }).join(" | "), w: (sg.length ? sg[sg.length - 1].x1 : 0) - (sg.length ? sg[0].x0 : 0), x0: sg.length ? sg[0].x0 : 0 }; }
    if (gut != null) {
      var outB = [], L = [], Rr = [];
      var flush = function () { if (L.length || Rr.length) outB.push([block(L), block(Rr)].filter(Boolean).join("\n")); L = []; Rr = []; };
      rows.forEach(function (r) {
        if (r.sg.some(function (q) { return q.x0 < gut - 2 && q.x1 > gut + 2; })) { flush(); outB.push(block([rowLine(r, r.sg)])); return; }
        var l = r.sg.filter(function (q) { return q.x1 <= gut + 2; }), rr = r.sg.filter(function (q) { return q.x0 >= gut - 2; });
        if (l.length) L.push(rowLine(r, l));
        if (rr.length) Rr.push(rowLine(r, rr));
      });
      flush();
      return outB.join("\n");
    }
    return block(rows.map(function (r) { return rowLine(r, r.sg); }));
  };
  ST.legacyBuilt = qs.get("motion") === "1";

  /* ---------------- storage: page text per doc, with the "storage full" one-line notice ---------------- */
  var TK = "st.tg.text.";
  function toast(msg) {
    var root = document.getElementById("app") || document.body;
    var t = h("div", "tgtoast", esc(msg));
    t.setAttribute("role", "status");
    root.appendChild(t);
    setTimeout(function () { t.classList.add("out"); }, 3200);
    setTimeout(function () { t.remove(); }, 3700);
  }
  ST.toast = toast;

  /* ---------------- one result path for every answered quiz (red team: all four) ----------------
     Feed quiz page (bundle patch → quizHit) and inline engine quiz cards (bridge → quizAnswer) both land here:
     session score + best combo (finish screen), a quiet combo chip, and for inline cards the bundle's
     오답노트 / spaced-review store (StudyTok.saveInline, wired by the build patch). */
  var SS = "st.tg.session";
  var stat = (function () { try { var v = JSON.parse(sessionStorage.getItem(SS) || "null"); if (v && v.at && Date.now() - v.at < 6 * 3600e3) return v; } catch (e) {} return { n: 0, ok: 0, cur: 0, best: 0, at: Date.now() }; })();
  function saveStat() { stat.at = Date.now(); try { sessionStorage.setItem(SS, JSON.stringify(stat)); } catch (e) {} }
  ST.stats = function () { return { n: stat.n, ok: stat.ok, best: stat.best, cur: stat.cur, skip: stat.skip || 0 }; };
  ST.combo = function () { return stat.cur; };
  /* an inline quiz card swiped past unanswered: not wrong, not in 오답노트, the combo stays (owner 12/4, spec D3) */
  ST.quizSkip = function (o) {
    o = o || {};
    var key = (o.sid || "") + ":" + (o.k || 0) + ":" + (o.ci || 0);
    var list = ls("st.tg.skip") || [];
    if (list.indexOf(key) < 0) { list.push(key); ls("st.tg.skip", list.slice(-60)); stat.skip = (stat.skip || 0) + 1; saveStat(); }
    try { W.dispatchEvent(new CustomEvent("st-stat")); } catch (e) {}
  };
  ST.quizUnskip = function (o) {
    var key = (o.sid || "") + ":" + (o.k || 0) + ":" + (o.ci || 0);
    var list = ls("st.tg.skip") || [], i = list.indexOf(key);
    if (i >= 0) { list.splice(i, 1); ls("st.tg.skip", list); stat.skip = Math.max(0, (stat.skip || 0) - 1); saveStat(); }
  };
  ST.skipped = function (sid) { return (ls("st.tg.skip") || []).filter(function (k) { return !sid || k.indexOf(sid + ":") === 0; }); };
  /* finish screen: ONE score for the headline + tile. pn/pok = this series' feed quiz pages, wrong = items waiting in 오답노트.
     The session count also holds quizzes answered inside cards; it wins unless the page answers predate this session. */
  ST.finScore = function (pn, pok, wrong) {
    pn = +pn || 0; pok = +pok || 0; wrong = +wrong || 0;
    var n = stat.n >= pn ? stat.n : pn, ok = stat.n >= pn ? stat.ok : pok, miss = n - ok;
    if (!n) return { n: 0, ok: 0, head: "", miss: "" };
    var when = ST.pref && ST.pref("cram") ? "오늘 안에" : "내일";
    if (!miss) return { n: n, ok: ok, head: wrong ? "이번엔 다 맞혔어요" : "다 맞혔어요, 잘했어요", miss: wrong ? "전에 틀린 " + wrong + "개는 " + when + " 다시 나와요" : "" };
    /* red team: the 오답노트 count is the truth (a retried and fixed question is no longer waiting) */
    return { n: n, ok: ok, head: n + "문제 중 " + ok + "개 맞혔어요", miss: wrong ? "틀린 " + wrong + "개는 오답노트에 담았어요 · " + when + " 다시 나와요" : "틀린 문제는 다시 풀어서 오답노트에서 뺐어요" };
  };
  ST.noteText = function () { return "오답노트에 담았어요 · " + (ST.pref("cram") ? "오늘 안에 다시 나와요" : "내일 다시 나와요"); };
  var comboEl = null, comboT = 0;
  function comboChip(msg, good) {
    var host = document.getElementById("app") || document.body;
    if (!comboEl || !comboEl.isConnected) { comboEl = h("div", "tgcombo"); comboEl.setAttribute("role", "status"); host.appendChild(comboEl); }
    comboEl.textContent = msg;
    comboEl.classList.toggle("soft", !good);
    comboEl.classList.remove("on"); void comboEl.offsetWidth; comboEl.classList.add("on");
    clearTimeout(comboT); comboT = setTimeout(function () { comboEl && comboEl.classList.remove("on"); }, 1900);
  }
  ST.quizHit = function (ok) {
    stat.n++; if (ok) { stat.ok++; stat.cur++; stat.best = Math.max(stat.best, stat.cur); } else { var was = stat.cur; stat.cur = 0; if (was >= 3) comboChip(was + "연속에서 멈췄어요 · 다시 도전에서 되찾아요", false); }
    saveStat();
    try { W.dispatchEvent(new CustomEvent("st-stat")); } catch (e) {}
    if (ok && stat.cur >= 2) { comboChip(stat.cur + "연속 정답", true); try { navigator.vibrate && navigator.vibrate(10); } catch (e) {} }
  };
  ST.quizAnswer = function (o) {
    o = o || {};
    ST.quizHit(!!o.ok);
    var at = o.deck && o.deck._at, c = o.card;
    if (at && c && o.deck.cards && ST.quizUnskip) ST.quizUnskip({ sid: at.sid, k: at.k, ci: o.deck.cards.indexOf(c) });
    if (!o.inline || !at || !c || !c.rq || (o.deck && o.deck.ex)) return;
    try { if (ST.saveInline) ST.saveInline(at.sid, +at.k || 0, (+c.qi || 0) + 1, c.rq, !!o.ok); } catch (e) { console.warn("[StudyTok] 카드 안 문제를 오답노트에 담지 못했어요", e); }
  };
  function pruneOldest() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf(TK) === 0) keys.push(k); }
      if (!keys.length) return false;
      keys.sort(function (a, b) { return ((ls(a) || {}).at || 0) - ((ls(b) || {}).at || 0); });
      localStorage.removeItem(keys[0]);
      return true;
    } catch (e) { return false; }
  }
  ST.storageFull = function () {
    if (pruneOldest()) toast("저장 공간이 부족해 가장 오래된 자료 1개를 정리했어요");
  };
  /* ---------------- range to study first (12/9 owner) ----------------
     "저 교재는 1-23까지는 인트로고 24쪽부터 본격적으로 시작. 그럼 24-34 공부해볼까요? 라고 제안하고 만드는 거지".
     A long material is studied RANGE pages at a time. The first suggestion skips the front matter: cover, 목차/차례,
     머리말, 이 책의 구성, 시험 안내… are found by their words (and a table of contents by its dotted leaders / runs of
     page numbers); the main text starts at the first full page after the last such page in the front part of the book. */
  /* owner 12/9 요금제(1쪽 1크레딧): 가벼운 모드는 한 범위를 100쪽까지 한 번에 설계한다. ?full=1 이면 예전 11쪽 */
  ST.RANGE = /[?&]full=1\b/.test(W.location && W.location.search || "") ? 11 : 100;
  var INTRO = /(목\s*차|차\s*례|CONTENTS|머\s*리\s*말|서\s*문|들어가며|들어가는\s*글|이\s*책의\s*(구성|특징|활용|차례|학습)|시험\s*(안내|정보|일정|개요)|출제\s*(기준|경향|분석)|합격\s*(전략|수기|후기)|저자\s*(소개|약력)|PREFACE|GUIDE|INFORMATION|학습\s*(계획|플랜|전략)|무료\s*(강의|동영상)|일러두기|Copyright|ISBN|발행인|펴낸)/i;
  function introLike(t) {
    t = String(t || "");
    var chars = t.replace(/\s/g, "").length;
    if (chars < 120) return "short";
    if (INTRO.test(t.slice(0, 600))) return "word";
    var dots = (t.match(/[·.…]{4,}\s*\d{1,3}/g) || []).length;
    var nums = (t.match(/\s\d{1,3}(?=\s|$)/g) || []).length;
    if (dots >= 4 || (nums >= 12 && nums * 30 > chars)) return "toc";
    return "";
  }
  ST.suggestRange = function (pages, from) {
    var ps = (pages || []).filter(function (p) { return p && p.n != null; });
    if (!ps.length || ps.length <= ST.RANGE) return null;
    /* owner 12/9: "그냥 모든 페이지를 하라니까" — never skip front pages on our own (a lecture PDF defined options on p.3
       and was told 1–7 is intro). Start at page 1; a cover / 목차 / blank page still becomes a one-line skip short in
       the design step, so every page is accounted for. */
    var first = ps[0].n, last = ps[ps.length - 1].n, start = from || first, intro = null;
    var to = Math.min(last, start + ST.RANGE - 1);
    return { from: start, to: to, last: last, intro: intro, range: start + "-" + to };
  };
  ST.nextRange = function (from, last) { return from + "-" + Math.min(last, from + ST.RANGE - 1); };

  ST.saveText = function (doc, pages, plan) {
    var rec = { at: Date.now(), pages: {}, plan: plan || null };
    var budget = 160000;
    (pages || []).forEach(function (p) { if (budget > 0) { var t = String(p.text || "").slice(0, budget); rec.pages[p.n] = t; budget -= t.length; } });
    if (!ls(TK + doc, rec)) { if (pruneOldest()) { toast("저장 공간이 부족해 가장 오래된 자료 1개를 정리했어요"); ls(TK + doc, rec); } }
    mem[doc] = rec;
  };
  var mem = {};
  ST.getText = function (doc) { return mem[doc] || (mem[doc] = ls(TK + doc)); };

  /* ---------------- plan step (per-PDF design) ---------------- */
  function splitPlan(pdfPages) {
    var ns = pdfPages.filter(function (p) { return String(p.text || "").trim().length > 20; }).map(function (p) { return p.n; });
    if (!ns.length) ns = pdfPages.map(function (p) { return p.n; });
    var sets = [];
    for (var i = 0; i < ns.length; i += 48) {
      var part = ns.slice(i, i + 48), w = [];
      var per = Math.max(1, Math.ceil(part.length / 6));
      per = Math.min(per, 8);
      for (var j = 0; j < part.length; j += per) w.push(part.slice(j, j + per));
      sets.push({ from: part[0], to: part[part.length - 1], w: w.slice(0, 6) });
    }
    return sets;
  }
  ST.startTextGeneration = async function (pdfPages, range, title, ctx) {
    ctx = ctx || {};
    var plan = null;
    if (W.TG && typeof W.TG.plan === "function") {
      plan = await W.TG.plan(pdfPages, range, title, ctx);
    }
    if (!plan || !plan.sets || !plan.sets.length) {
      var sets = splitPlan(pdfPages);
      plan = { sets: sets, titles: sets[0].w.map(function (w) { return w.length > 1 ? "p." + w[0] + "–" + w[w.length - 1] : "p." + w[0]; }), concepts: sets[0].w.length, usd: 0, meta: { basic: true } };
    }
    return plan;
  };

  /* ---------------- episode writer (basic one-call fallback; the engine replaces it) ---------------- */
  var BASIC = [
    "[StudyTok TEXT 기본 카드]",
    "너는 대학생용 세로 숏폼 '글·그림 카드'를 쓰는 작가다. 아래 자료의 쪽만 써서, 소리 없이 휴대폰으로 1분 안에 이해되는 카드 4~6장과 확인 문제 1개를 JSON으로 쓴다.",
    "규칙:",
    "- 말투는 해요체, 한 줄 16자 안팎(최대 22자), 카드 한 장에 줄 3개 이하.",
    "- 첫 카드(k:\"hook\")는 질문 한 줄로 바로 시작. 마지막 카드(k:\"recap\")는 check 3개 이하로 정리.",
    "- 개념 이름(title)은 교재 용어 그대로. 새 용어는 3개 이하, 쓰기 전에 먼저 뜻을 보여 준다.",
    "- 과정·순서는 steps, 비교는 table, 공식은 formula+vars, 계산은 calc(줄마다 a ○ b = c)와 big, 정의는 짧은 lines.",
    "- 숫자는 화면에서 계산 과정과 함께만 등장(마법의 숫자 금지).",
    "- 비유(analogy)는 한 가지 면만 닮게, limit에 '여기까진 달라요' 한 줄.",
    "- 핵심 낱말만 ==낱말== 로 표시(카드마다 3개 이하, 조사·어미는 빼고).",
    "- 카드마다 p에 원문 쪽 번호. 자료에 없는 보충은 lines 끝에 '(교재 밖 설명)'.",
    "- 문제: 보기 3~4개, 오답 하나는 흔한 착각에서. hint는 단서(정의·원리)만, 정답 글자를 쓰지 않는다. why는 1~2줄.",
    "JSON 형식: {\"title\":\"개념 이름\",\"hook\":\"질문 한 줄\",\"cards\":[{\"k\":\"hook|concept|recap\",\"p\":쪽,\"title\":\"\",\"lines\":[],\"steps\":[],\"table\":{\"cols\":[],\"rows\":[[]]},\"formula\":\"\",\"vars\":[[\"기호\",\"뜻\"]],\"calc\":[],\"big\":{\"v\":\"\",\"sub\":\"\"},\"analogy\":{\"t\":\"\",\"limit\":\"\"},\"check\":[]}],\"quiz\":[{\"q\":\"\",\"choices\":[],\"answer\":0,\"why\":\"\",\"hint\":\"\",\"p\":쪽}]}",
    "쓰지 않는 칸은 빼고, JSON만 출력한다."
  ].join("\n");

  function parseJSON(t) {
    t = String(t || "").trim().replace(/^```(?:json)?/i, "").replace(/```$/, "");
    var a = t.indexOf("{"), b = t.lastIndexOf("}");
    if (a < 0 || b < a) throw new Error("no json");
    return JSON.parse(t.slice(a, b + 1));
  }
  function normalizeDeck(d, pages) {
    d = d && typeof d === "object" ? d : {};
    var cards = Array.isArray(d.cards) ? d.cards.filter(function (c) { return c && typeof c === "object"; }) : [];
    cards = cards.slice(0, 14).map(function (c, i) {
      var o = Object.assign({}, c);
      o.k = c.k === "hook" || c.k === "recap" || (c.k === "quiz" && c.tge) ? c.k : i === 0 && !(c.tge && c.k === "concept") ? "hook" : "concept"; /* 12/9: an engine short may open the episode (no intro card) */
      o.title = String(c.title || "").slice(0, o.k === "hook" ? 80 : 40);
      if (Array.isArray(c.lines)) o.lines = c.lines.map(String).slice(0, 4);
      if (c.p != null && !isFinite(+c.p)) delete o.p;
      return o;
    });
    var quiz = (Array.isArray(d.quiz) ? d.quiz : []).filter(function (q) {
      return q && q.q && Array.isArray(q.choices) && q.choices.length >= 2 && Number.isInteger(+q.answer) && +q.answer >= 0 && +q.answer < q.choices.length;
    }).map(function (q) { return { q: String(q.q), choices: q.choices.map(String), answer: +q.answer, why: q.why ? String(q.why) : "", hint: q.hint ? String(q.hint) : "", p: q.p != null ? +q.p : undefined }; });
    return {
      v: "tg",
      title: String(d.title || (cards[0] && plain(cards[0].title)) || "").slice(0, 40),
      hook: String(d.hook || "").slice(0, 60),
      pages: Array.isArray(d.pages) && d.pages.length ? d.pages : pages || [],
      cards: cards,
      quiz: quiz,
      usd: d.usd || 0,
      model: d.model || "",
      ex: !!d.ex,
      skip: !!d.skip,
      next: d.next ? String(d.next).slice(0, 80) : "",
      tge: d.tge && typeof d.tge === "object" ? d.tge : undefined
    };
  }
  ST.normalizeDeck = normalizeDeck;

  /* raw notation kept for the bundle's legacy readers (TITLE / #n / QUIZ) */
  function rawOf(deck) {
    var cut = function (s, n) { return plain(s).replace(/[|\n]/g, " ").slice(0, n); };
    var out = ["TITLE " + (cut(deck.title, 40) || "숏폼")];
    deck.cards.forEach(function (c, i) { out.push("#" + (i + 1) + " s" + (i + 1) + " | " + (cut(c.title, 60) || cut(deck.title, 40))); });
    var q = deck.quiz[0];
    if (q) {
      var ch = q.choices.map(function (c) { return cut(c, 30); });
      var right = ch[q.answer];
      out.push("QUIZ " + cut(q.q, 80) + " | " + [right].concat(ch.filter(function (c, i) { return i !== q.answer; })).join(" | ") + (q.why ? " | why=" + cut(q.why, 80) : ""));
    }
    return out.join("\n") + "\n";
  }
  ST.rawOf = rawOf;

  ST.generateEpisode = async function (o) {
    var t0 = Date.now();
    var pages = o.pages || [];
    var say = o.onMsg || function () {};
    var Err = o.Err || Error;
    var ctx = o.ctx || {};
    var txt = {};
    if (ctx.text && typeof ctx.text.get === "function") pages.forEach(function (n) { var v = ctx.text.get(n); if (v) txt[n] = v; });
    if (Object.keys(txt).length < pages.length) {
      var saved = ST.getText(o.doc);
      if (saved && saved.pages) pages.forEach(function (n) { if (!txt[n] && saved.pages[n]) txt[n] = saved.pages[n]; });
    }
    if (Object.keys(txt).length < pages.length && o.readDoc) {
      try { var d = await o.readDoc(); if (d && d.text) pages.forEach(function (n) { if (!txt[n] && d.text[n]) txt[n] = d.text[n]; }); } catch (e) {}
    }
    var pdfPages = pages.map(function (n) { return { n: n, text: txt[n] || "" }; });
    var deck, usd = 0, model = "";
    var basic = !(W.TG && typeof W.TG.generateEpisode === "function");
    if (!basic) {
      say("이 자료에 맞는 화면을 설계하는 중");
      var plan = (ST.getText(o.doc) || {}).plan || null;
      try {
        deck = await W.TG.generateEpisode(Object.assign({}, o, { pdfPages: pdfPages, plan: plan }));
        usd = (deck && deck.usd) || 0; model = (deck && deck.model) || "";
      } catch (e) { if (e && e.code === "no_concept") basic = true; else throw e; }
    }
    if (basic) {
      say("쉬운 말 카드로 옮기는 중");
      if (!o.ask) throw new Err("이 화면에서는 Claude를 부를 수 없어요.", "NO_KEY");
      var range = pages.length ? "p." + pages[0] + (pages.length > 1 ? "–" + pages[pages.length - 1] : "") : "";
      var body = pdfPages.map(function (p) { return "[p." + p.n + "]\n" + String(p.text).slice(0, 6000); }).join("\n\n");
      var res = await o.ask({ system: BASIC, user: "## 쪽 범위 " + range + "\n# 자료\n" + body + "\n\nJSON만 출력해요.", maxTokens: 4000, tag: "tg-basic", signal: o.signal, images: ctx.images && ctx.images.length ? ctx.images : undefined });
      try { deck = parseJSON(res.text); } catch (e) { throw new Err("받은 카드를 읽지 못했어요. 다시 눌러 주세요 (오류: BAD_OUTPUT)", "BAD_OUTPUT"); }
      usd = (res.usage && (res.usage.usd || 0)) || 0; model = res.model || "";
    }
    deck = normalizeDeck(deck, pages);
    if (deck.cards.length < 1) throw new Err("이 쪽으로는 카드를 거의 만들지 못했어요. 다시 눌러 주세요 (오류: THIN)", "THIN");
    deck.usd = usd; deck.model = model;
    /* 12/10 쓰는 대로 채우기: a story handed over from its first scene. The app keeps THIS object, so it joins its fill
       now and the scenes that arrive later are written into it (tg-bridge.js: TG.bindFill). */
    if (deck.tge && deck.tge.fill && W.TG && W.TG.bindFill) { try { W.TG.bindFill(deck); } catch (e) {} }
    say("카드를 맞춰 보는 중");
    return { script: deck, raw: rawOf(deck), usd: usd, secs: Math.round((Date.now() - t0) / 1000), model: model, v: "tg", pages: pages };
  };

  /* ---------------- entrance stagger (basic cards): one element every 0.6 s; no reading clock ---------------- */
  var STEP = 0.6;
  function koLen(s) {
    var n = 0; s = plain(s);
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); n += (c >= 0xac00 && c <= 0xd7a3) || (c >= 48 && c <= 57) ? 1 : 0.5; }
    return n;
  }
  /* ---------------- basic card renderer ---------------- */
  function srcLabel(card, deck) {
    if (card.src) return String(card.src);
    if (card.p != null) return "원문 p." + card.p;
    if (deck && deck.pages && deck.pages.length) return "원문 p." + deck.pages[0];
    return "";
  }
  /* 12/9 owner: the episode opener is a 썰 channel intro (짧주 style): a black band with a two-line headline
     (white, then yellow), a white 'community post' capture with the hook title, and today's concepts on black. */
  function clip(s, n) { s = String(s == null ? "" : s); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function bandLines(card) {
    if (Array.isArray(card.band) && card.band.length) return [plain(card.band[0] || ""), plain(card.band[1] || "")];
    var t = plain(String(card.title || "")).replace(/\s+/g, " ").trim();
    if (t.length <= 12) return ["", t];
    var w = t.split(" "), best = [t, ""], bd = 1e9;
    for (var i = 1; i < w.length; i++) { var a = w.slice(0, i).join(" "), b = w.slice(i).join(" "), d = Math.abs(a.length - b.length); if (d < bd) { bd = d; best = [a, b]; } }
    return best;
  }
  function renderIntro(card, el, rc) {
    var items = [];
    var bl = bandLines(card), m = Math.max(bl[0].length, bl[1].length, 8);
    var fs = Math.max(18, Math.min(34, Math.floor(318 / m)));
    var band = h("div", "tgi-band", (bl[0] ? '<b>' + esc(bl[0]) + "</b>" : "") + '<b class="y">' + esc(bl[1]) + "</b>");
    band.style.setProperty("--bfs", fs + "px");
    el.appendChild(band); items.push(band);
    var post = h("div", "tgi-post", '<p class="tgi-board"><span aria-hidden="true">🔥</span>| ' + esc(clip(plain(card.board || "전공"), 14)) + ' · 썰 게시판 ›</p><p class="tgi-t">' + String(card.title || "").split("\n").map(function (s) { return esc(plain(s)); }).join("<br>") + "</p>");
    el.appendChild(post); items.push(post);
    var now = (card.route && card.route.now) || [];
    if (now.length) {
      var lr = h("div", "tgi-learn", '<p>오늘 배울 것 <b>' + now.length + "개</b></p><ol>" + now.slice(0, 4).map(function (c) { return "<li><b>" + esc(plain(c.n)) + "</b>" + (c.w >= 3 ? "<em>★ 시험</em>" : "") + (c.p ? "<small>p." + esc(c.p) + "</small>" : "") + "</li>"; }).join("") + "</ol>");
      el.appendChild(lr); items.push(lr);
    }
    var go = h("p", "tgi-go", "↑ 올리면 본론 시작");
    el.appendChild(go); items.push(go);
    return items;
  }
  function renderBasic(card, el, rc) {
    if (card.k === "hook" && card.route) { var nd = el.closest && el.closest(".tgc"); if (nd) nd.classList.add("intro"); return renderIntro(card, el, rc); }
    var items = [];
    function add(node) { el.appendChild(node); items.push(node); return node; }
    var k = card.k;
    if (card.title) add(h("h2", "tgt" + (k === "hook" ? " hook" + (/\n/.test(card.title) || plain(card.title).length > 26 ? " long" : "") : ""), rich(card.title, rc)));
    if (card.quote) add(h("blockquote", "tgq", rich(card.quote, rc)));
    if (card.big) {
      var b = h("div", "tgbig");
      b.innerHTML = '<b>' + rich(card.big.v, rc) + "</b>" + (card.big.sub ? "<span>" + rich(card.big.sub, rc) + "</span>" : "");
      if (!card.calc) add(b); else card._big = b;
    }
    if (card.formula) add(h("div", "tgf", rich(card.formula, rc)));
    if (Array.isArray(card.vars) && card.vars.length) {
      var vl = h("dl", "tgvars"); el.appendChild(vl);
      card.vars.slice(0, 4).forEach(function (v) { var r = h("div", "tgvar", "<dt>" + esc(v[0]) + "</dt><dd>" + rich(v[1], rc) + "</dd>"); vl.appendChild(r); items.push(r); });
    }
    if (Array.isArray(card.steps) && card.steps.length) {
      var ol = h("ol", "tgsteps"); el.appendChild(ol);
      card.steps.slice(0, 5).forEach(function (s, i) { var li = h("li", "", "<i>" + (i + 1) + "</i><span>" + rich(s, rc) + "</span>"); ol.appendChild(li); items.push(li); });
    }
    if (Array.isArray(card.calc) && card.calc.length) {
      var cl = h("div", "tgcalc"); el.appendChild(cl);
      card.calc.slice(0, 4).forEach(function (s) { var r = h("p", "", rich(s, rc)); cl.appendChild(r); items.push(r); });
      if (card._big) { add(card._big); delete card._big; }
    }
    if (card.table && Array.isArray(card.table.rows)) {
      var tb = h("table", "tgtab"), cols = card.table.cols || [];
      el.appendChild(tb);
      if (cols.length) { var hr = h("tr", "", cols.map(function (c) { return "<th>" + rich(c, rc) + "</th>"; }).join("")); var th = h("thead"); th.appendChild(hr); tb.appendChild(th); items.push(hr); }
      var tbody = h("tbody"); tb.appendChild(tbody);
      card.table.rows.slice(0, 5).forEach(function (r) { var tr = h("tr", "", (r || []).map(function (c, i) { return (i ? "<td>" : "<th>") + rich(c, rc) + (i ? "</td>" : "</th>"); }).join("")); tbody.appendChild(tr); items.push(tr); });
    }
    if (Array.isArray(card.chat) && card.chat.length) {
      var ch = h("div", "tgchat"); el.appendChild(ch);
      card.chat.slice(0, 4).forEach(function (m) { var r = h("div", "tgmsg" + (m.me ? " me" : ""), (m.who ? "<em>" + esc(m.who) + "</em>" : "") + "<p>" + rich(m.t, rc) + "</p>"); ch.appendChild(r); items.push(r); });
    }
    if (card.analogy && card.analogy.t) {
      var an = add(h("div", "tgana", '<span class="tgtag">비유</span><p>' + rich(card.analogy.t, rc) + "</p>"));
      if (card.analogy.limit) add(h("p", "tglimit", "여기까진 달라요 · " + rich(card.analogy.limit, rc)));
      an = null;
    }
    if (Array.isArray(card.lines)) card.lines.forEach(function (s) { add(h("p", k === "hook" && card.tease !== undefined ? "tgl tgcap" : "tgl", rich(s, rc))); });
    if (k === "hook" && card.route && card.route.now && card.route.now.length) {
      var rt = h("div", "tgroute");
      el.appendChild(rt);
      var rh = h("p", "tgr-h", "오늘 배울 것 <b>" + card.route.now.length + "개</b>");
      rt.appendChild(rh); items.push(rh);
      var rol = h("ol", "tgr-now"); rt.appendChild(rol);
      card.route.now.slice(0, 4).forEach(function (c, i) {
        var li = h("li", c.w >= 3 ? "star" : "", "<i>" + (i + 1) + "</i><div><b>" + esc(plain(c.n)) + (c.w >= 3 ? ' <em>★ 시험</em>' : "") + "</b>" + (c.d ? "<span>" + rich(c.d, rc) + "</span>" : "") + "</div>" + (c.p ? "<small>p." + esc(c.p) + "</small>" : ""));
        rol.appendChild(li); items.push(li);
      });
      var eps = card.route.eps || [];
      if (eps.length > 1) {
        var ni = -1; eps.forEach(function (e, i) { if (e.now) ni = i; });
        var path = h("div", "tgr-eps", '<p>시리즈 지도 · ' + (ni >= 0 ? (ni + 1) + "/" : "") + eps.length + "편</p><ol>" + eps.map(function (e, i) { return '<li class="' + (e.now ? "now" : ni >= 0 && i < ni ? "done" : "") + '"><i>' + (ni >= 0 && i < ni ? "✓" : i + 1) + "</i><span>" + esc(plain(e.t)) + "</span></li>"; }).join("") + "</ol>");
        rt.appendChild(path); items.push(path);
        setTimeout(function () { var n = path.querySelector("li.now"); if (n && path.querySelector("ol").scrollTo) { var ol = path.querySelector("ol"); ol.scrollLeft = Math.max(0, n.offsetLeft - 24); } }, 50);
      }
    }
    if (k === "hook" && card.tease && /^<svg[\s>]/.test(card.tease)) {
      var tz = h("div", "tgtease");
      tz.setAttribute("aria-hidden", "true");
      tz.innerHTML = '<div class="tge" data-theme="light"><div class="v-scene">' + card.tease + '</div></div><span class="tgtq">?</span>';
      add(tz);
    }
    if (Array.isArray(card.check) && card.check.length) {
      var ul = h("ul", "tgcheck"); el.appendChild(ul);
      card.check.slice(0, 4).forEach(function (s) { var li = h("li", "", '<i aria-hidden="true"></i><span>' + rich(s, rc) + "</span>"); ul.appendChild(li); items.push(li); });
    }
    return items;
  }
  function cardText(card) {
    var parts = [card.title, card.quote, card.big && card.big.v, card.big && card.big.sub, card.formula, card.analogy && card.analogy.t, card.analogy && card.analogy.limit];
    ["lines", "steps", "calc", "check"].forEach(function (k) { if (Array.isArray(card[k])) parts = parts.concat(card[k]); });
    if (Array.isArray(card.vars)) card.vars.forEach(function (v) { parts.push(v[0] + " " + v[1]); });
    if (card.table && Array.isArray(card.table.rows)) card.table.rows.forEach(function (r) { parts = parts.concat(r || []); });
    if (Array.isArray(card.chat)) card.chat.forEach(function (m) { parts.push(m.t); });
    return parts.filter(Boolean).map(plain).join(" ");
  }
  ST.cardText = cardText;

  /* builds one card node: <div class="tgc"> head(kicker + 원문 chip) / body / foot(StudyTok) */
  ST.srcLabel = srcLabel;
  function buildCard(card, deck, i, n) {
    var node = h("div", "tgc k-" + card.k);
    var head = h("div", "tghead");
    var kick = card.k === "hook" ? (card.kick || "오늘의 질문") : card.k === "recap" ? "정리" : (i + 1) + " / " + n;
    head.innerHTML = '<span class="tgkick">' + esc(kick) + "</span>";
    var lab = srcLabel(card, deck);
    var chip = null;
    if (lab) { chip = h("button", "tgsrc", esc(lab)); chip.type = "button"; chip.setAttribute("data-nostage", ""); head.appendChild(chip); }
    node.appendChild(head);
    var body = h("div", "tgbody");
    node.appendChild(body);
    node.appendChild(h("div", "tgfoot", 'Study<span>T<i>o</i>k</span>'));
    var rc = { hl: 0 }, items = null, ext = null;
    if (W.TG && typeof W.TG.renderCard === "function") {
      try { ext = W.TG.renderCard(card, body, { deck: deck, index: i, count: n, rich: function (s) { return rich(s, rc); } }) || null; if (ext) items = ext.items || null; } catch (e) { console.warn("[StudyTok] TG.renderCard 실패, 기본 카드로 그려요", e); body.innerHTML = ""; node.classList.remove("tg-eng"); ext = null; }
    }
    if (!items) items = ext ? Array.prototype.slice.call(body.children) : renderBasic(card, body, rc);
    var isHook = card.k === "hook";
    items.forEach(function (it, j) { it.classList.add("tgi"); it._at = (isHook ? 0 : 0.25) + j * STEP; });
    var marks = Array.prototype.slice.call(body.querySelectorAll("mark.tghl"));
    marks.forEach(function (m) { var host = items.filter(function (it) { return it.contains(m); })[0]; m._at = (host ? host._at : 0) + STEP + 0.0; });
    return { node: node, items: items, marks: marks, chip: chip, ext: ext, text: cardText(card) };
  }

  function fit(node) {
    var body = node.querySelector(".tgbody");
    if (!body) return;
    var s = 1;
    node.style.setProperty("--fs", "1");
    for (var g = 0; g < 8 && body.scrollHeight > body.clientHeight + 2 && s > 0.72; g++) { s -= 0.04; node.style.setProperty("--fs", s.toFixed(2)); }
  }

  /* ---------------- TTS (읽어 주기, off by default) ---------------- */
  function speak(text, rate) {
    try {
      if (!ST.pref("tts9") || !W.speechSynthesis) return;
      W.speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR"; u.rate = clamp(rate || 1, 0.6, 1.6);
      W.speechSynthesis.speak(u);
    } catch (e) {}
  }
  function hush() { try { W.speechSynthesis && W.speechSynthesis.cancel(); } catch (e) {} }

  /* ---------------- card position memory (이어보기 by card) ---------------- */
  var POS = "st.tg.pos";
  function savePos(sid, k, i) { var p = ls(POS) || {}; if (i == null) delete p[sid + ":" + k]; else p[sid + ":" + k] = i; ls(POS, p); }
  function loadPos(sid, k) { var p = ls(POS) || {}; return p[sid + ":" + k] || 0; }

  var reduce = function () { try { return W.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } };
  ST.reduce = reduce;
  ST.buildCard = buildCard; ST.fit = fit; ST.speak = speak; ST.hush = hush; ST.savePos = savePos; ST.loadPos = loadPos;

  /* miniature: draw at the real 360 x 640 card size, then scale down (keeps the layout identical) */
  function mini(el, root) {
    var w = el.clientWidth || 120, hh = el.clientHeight || (w * 16) / 9;
    var s = Math.min(w / 360, hh / 640);
    root.style.cssText = "position:absolute;left:" + ((w - 360 * s) / 2).toFixed(1) + "px;top:" + ((hh - 640 * s) / 2).toFixed(1) + "px;width:360px;height:640px;transform:scale(" + s.toFixed(4) + ");transform-origin:0 0;--u:1";
  }
  /* still poster (feed neighbours, 이어보기 thumbnail, 예시 list): the first card, fully drawn */
  ST.mountStill = function (el, deck, at) {
    deck = normalizeDeck(deck || {}, []);
    el.innerHTML = "";
    var root = h("div", "tgstage tgstill");
    el.appendChild(root);
    if (at == null && deck.cards[1] && deck.cards[1].tge && W.TG && W.TG.renderCard) at = 1;
    var c = deck.cards[at || 0] || deck.cards[0];
    if (!c) { root.appendChild(h("div", "tgc", '<div class="tgbody"><h2 class="tgt">' + esc(deck.title) + "</h2></div>")); return function () { el.innerHTML = ""; }; }
    var b = buildCard(c, deck, at || 0, deck.cards.length);
    b.items.forEach(function (it) { it.classList.add("on"); }); b.marks.forEach(function (m) { m.classList.add("on"); });
    root.appendChild(b.node);
    function sz() { mini(el, root); fit(b.node); }
    sz();
    if (b.ext && b.ext.tick) b.ext.tick(99, true);
    var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(sz) : null; ro && ro.observe(el);
    return function () { ro && ro.disconnect(); el.innerHTML = ""; };
  };

  /* home hero preview: a looping text-card animation (replaces the motion mp4s) */
  ST.mountPreview = function (el, slide, on) {
    var deck = ST.exampleDeck(slide.deck);
    el.innerHTML = "";
    var root = h("div", "tgstage tgprev");
    el.appendChild(root);
    var i = deck && deck.cards[1] && deck.cards[1].tge && W.TG && W.TG.renderCard ? 1 : 0, timer = 0, sub = 0, lastB = null;
    function sz() { mini(el, root); }
    function next() {
      if (!deck) return;
      var c = deck.cards[i % deck.cards.length];
      var b = buildCard(c, deck, i % deck.cards.length, deck.cards.length);
      lastB = b;
      var old = root.querySelector(".tgc");
      root.appendChild(b.node); sz(); fit(b.node);
      if (old) { old.classList.add("out"); setTimeout(function () { old.remove(); }, 640); b.node.classList.add("in"); setTimeout(function () { b.node.classList.remove("in"); }, 640); }
      var t0 = performance.now();
      clearInterval(sub);
      sub = setInterval(function () {
        var lt = (performance.now() - t0) / 1000;
        b.items.forEach(function (it) { it.classList.toggle("on", lt >= it._at * 0.8 || reduce()); });
        b.marks.forEach(function (m) { m.classList.toggle("on", lt >= m._at * 0.8 || reduce()); });
        if (b.ext && b.ext.tick) b.ext.tick(reduce() ? 99 : lt + 0.3, false);
        if (lt > 4) clearInterval(sub);
      }, 80);
      i++;
    }
    function start() { stopIt(); next(); timer = setInterval(next, 4200); }
    function stopIt() { clearInterval(timer); clearInterval(sub); }
    if (on) start(); else { next(); var c = root.querySelector(".tgc"); c && c.querySelectorAll(".tgi, mark.tghl").forEach(function (n) { n.classList.add("on"); }); clearInterval(sub); if (lastB && lastB.ext && lastB.ext.tick) lastB.ext.tick(99, true); }
    return stopIt;
  };

  /* quiz helpers used by the bundle's quiz page */
  ST.hintOk = function (q) {
    if (!q || !q.hint) return false;
    var hint = plain(q.hint).replace(/\s+/g, "");
    var right = plain((q.choices || [])[q.answer] || "").replace(/\s+/g, "");
    return !!hint && !(right.length >= 2 && hint.indexOf(right) >= 0);
  };

  /* bundle's Is(): a text deck in the shape the series/feed code reads */
  var isCache = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  ST.isInfo = function (sid, k, entry, deck) {
    var key = entry;
    if (isCache && isCache.has(key) && isCache.get(key).deck === deck) return isCache.get(key).v;
    var d = normalizeDeck(deck, []);
    /* the bundle still wants a duration to list shorts; no screen shows it (12/4: no time in the TEXT feed) */
    var dur = d.cards.length * 6;
    var page = function (q) { return q.p != null ? q.p : d.pages[0]; };
    var quiz = d.quiz.map(function (q) {
      var p = page(q);
      var why = q.why || "";
      if (p != null && why.indexOf("원문 p.") < 0) why = (why ? why + " · " : "") + "원문 p." + p;
      return { q: q.q, choices: q.choices, answer: q.answer, why: why, hint: q.hint, p: p };
    });
    var v = { raw: entry.raw, script: { title: d.title, hook: d.hook, quiz: quiz, beats: [], tg: true }, issues: [], errs: [], scenes: d.cards.length, dur: Math.round(dur), entry: entry };
    if (isCache) isCache.set(key, { deck: deck, v: v });
    return v;
  };

  /* wait screen: rough remaining time, never a countdown */
  ST.eta = function (run, store) {
    var total = (store && store.totalShorts) || 0, ready = (store && store.readyShorts) || 0;
    if (!total) return "보통 1~2분이면 첫 숏폼이 나와요";
    var left = Math.max(0, total - ready);
    if (!left) return "거의 다 됐어요";
    var el = run && run.t0 ? (Date.now() - run.t0) / 1000 : 0;
    var per = ready ? el / ready : 45;
    var mins = Math.ceil((left * per) / 2 / 60);
    return mins <= 1 ? "1분 안에 끝나요" : "약 " + mins + "분 남았어요";
  };

  /* ---------------- built-in example series (PDF 없이 먼저 보기) ---------------- */
  var LAW245 = "민법 제245조(점유로 인한 부동산소유권의 취득기간)\n① 20년간 소유의 의사로 평온, 공연하게 부동산을 점유하는 자는 등기함으로써 그 소유권을 취득한다.\n② 부동산의 소유자로 등기한 자가 10년간 소유의 의사로 평온, 공연하게 선의이며 과실없이 그 부동산을 점유한 때에는 소유권을 취득한다.";
  var EX = [
    {
      id: "tgx1", kicker: "예시 · 대학 전공 교재", series: "공급사슬관리 9강 · EOQ",
      after: "주문비와 보관비가 반대로 움직이는 이유 말하기 / EOQ 공식으로 주문량 계산하기",
      decks: [{
        v: "tg", ex: true, title: "경제적 주문량(EOQ)", hook: "한 번에 몇 개씩 주문할까?", pages: [17, 18, 19], src: "17-19",
        cards: [
          { k: "hook", p: 17, title: "딱 맞는 주문량은 몇 개?", lines: ["자주 시키면 ==주문비==가,", "왕창 사면 ==보관비==가 늘어요."] },
          { k: "concept", p: 17, title: "두 비용은 반대로 움직여요", table: { cols: ["", "주문비", "보관비"], rows: [["조금씩 자주", "늘어요 ↑", "줄어요 ↓"], ["많이 한 번에", "줄어요 ↓", "늘어요 ↑"]] }, analogy: { t: "시소처럼 한쪽이 내려가면 다른 쪽이 올라가요.", limit: "우리는 두 비용의 ==합==이 가장 작은 점을 찾아요." } },
          { k: "concept", p: 18, title: "EOQ 공식", formula: "EOQ = √(2 × D × S ÷ H)", vars: [["D", "1년 동안 필요한 양"], ["S", "한 번 주문할 때 드는 비용"], ["H", "1개를 1년 보관하는 비용"]] },
          { k: "concept", p: 18, title: "숫자로 풀어 봐요", lines: ["D 1,000개 · S 20,000원 · H 1,000원"], calc: ["2 × 1,000 × 20,000 = 40,000,000", "40,000,000 ÷ 1,000 = 40,000", "√40,000 = 200"], big: { v: "==200개==", sub: "한 번에 이만큼씩 주문해요" } },
          { k: "recap", p: 19, title: "정리", check: ["주문비 ↔ 보관비는 반대로 움직여요", "EOQ = 두 비용 합이 가장 작은 주문량", "√(2DS÷H)로 계산해요"] }
        ],
        quiz: [{ q: "한 번 주문할 때 드는 비용 S가 4배가 되면 EOQ는?", choices: ["2배가 돼요", "4배가 돼요", "그대로예요", "절반이 돼요"], answer: 0, why: "S는 루트 안에 있어요. √4 = 2라서 EOQ는 2배가 돼요.", hint: "공식에서 S가 어디에 들어 있는지 보세요.", p: 18 }]
      }]
    },
    {
      id: "tgx2", kicker: "예시 · 자격증 민법", series: "민법 제245조 · 점유취득시효",
      after: "점유취득시효의 요건 네 가지 말하기 / 등기가 왜 필요한지 설명하기",
      decks: [{
        v: "tg", ex: true, title: "점유취득시효", hook: "남의 땅도 내 것이 될 수 있을까?", pages: [],
        cards: [
          { k: "hook", src: "민법 제245조 ①", srcText: LAW245, title: "20년 쓰면 내 땅?", lines: ["조건 ==네 가지==를 채우고", "한 가지를 더 해야 해요."] },
          { k: "concept", src: "민법 제245조 ①", srcText: LAW245, title: "조문 그대로", quote: "20년간 소유의 의사로 평온, 공연하게 부동산을 점유하는 자는 ==등기==함으로써 그 소유권을 취득한다." },
          { k: "concept", src: "민법 제245조 ①", srcText: LAW245, title: "네 가지 조건", steps: ["20년 동안", "내 것처럼 (소유의 의사)", "조용히 (평온)", "드러내 놓고 (공연)"], lines: ["그다음 ==등기==를 해야 내 것이 돼요."] },
          { k: "concept", src: "민법 제245조 ①", srcText: LAW245, title: "흔한 착각", chat: [{ who: "나", t: "20년 넘게 살았으니 벌써 내 땅이죠?", me: true }, { who: "선배", t: "아직이에요. ==등기==를 마쳐야 소유권을 얻어요." }] },
          { k: "recap", src: "민법 제245조 ①", srcText: LAW245, title: "정리", check: ["20년 · 소유의 의사 · 평온 · 공연", "조건을 채워도 등기 전엔 아직 아니에요", "등기함으로써 소유권을 얻어요"] }
        ],
        quiz: [{ q: "점유취득시효로 소유권을 얻으려면 마지막에 꼭 해야 하는 것은?", choices: ["등기", "20년치 세금 내기", "이웃의 동의 받기", "법원의 허가 받기"], answer: 0, why: "제245조 ①은 '등기함으로써' 소유권을 취득한다고 적어요.", hint: "조문의 끝 '…함으로써' 앞을 보세요.", p: null }]
      }]
    }
  ];
  ST.exampleDeck = function (id) { var s = EX.filter(function (e) { return e.id === id; })[0]; return s ? normalizeDeck(s.decks[0], s.decks[0].pages) : null; };
  var exMemo = null;
  ST.exampleSeries = function () {
    if (exMemo) return exMemo;
    return (exMemo = EX.map(function (s) {
      var lines = ["SERIES " + s.series, "AFTER " + s.after];
      s.decks.forEach(function (d, i) {
        lines.push("SHORT " + (i + 1) + " | " + d.title + " | concept=" + d.title + (d.src ? " | src=" + d.src : ""));
        lines.push("STEP 1 " + d.hook + " => 질문으로 시작");
        lines.push("STEP 2 핵심을 글과 그림으로 => 쉬운 말");
        lines.push("STEP 3 확인 문제 => 바로 풀기");
      });
      var decks = s.decks.map(function (d) { return normalizeDeck(d, d.pages); });
      return { id: s.id, kicker: s.kicker, planText: lines.join("\n") + "\n", decks: decks, raws: decks.map(rawOf) };
    }));
  };
  ST.heroSlides = [
    { src: "tgx1", deck: "tgx1", href: "#w-tgx1-1", name: "공급사슬관리 9강 EOQ", tag: "대학 전공 교재", head: "막히던 공식이\n카드 한 장씩 풀려요", body: "교재 속 핵심 줄을 쉬운 말과 그림으로 바꿔 보여 줘요." },
    { src: "tgx2", deck: "tgx2", href: "#w-tgx2-1", name: "민법 제245조 점유취득시효", tag: "자격증 · 민법", head: "딱딱한 조문이\n네 줄로 남아요", body: "지어낸 말 대신, 내 자료 원문을 짚어 설명해요." }
  ];

  /* ---------------- How it works (demo panel) ---------------- */
  ST.hiwSteps = [
    { t: "0. 자료 읽기 (이 기기)", d: "PDF를 이 기기에서 쪽마다 글자로 읽어요. 파일은 서버에 보내지 않고, 고른 범위의 글자만 보내요." },
    { t: "1. 이 자료 전용 설계", d: "자료 전체를 먼저 읽고, 개념마다 어떤 그림이 가장 잘 맞는지 정해요. 과정은 단계 그림, 비교는 표, 계산은 한 줄씩 풀이, 조문은 원문 인용처럼 자료에 맞춰 고르고, 6편 안쪽으로 나눠요." },
    { t: "2. 편마다 카드 쓰기", d: "편마다 1분 내외의 카드 4~6장과 확인 문제를 써요. 한 줄 16자 안팎, 새 용어 3개 이하, 숫자는 계산 과정과 함께, 비유는 한 면만 닮게, 핵심 낱말만 반쪽 형광펜." },
    { t: "3. 화면에 맞추기 (코드)", d: "글자 크기와 자리는 코드가 정해요. 넘치면 글자를 줄이고, 요소는 0.6초 간격으로 하나씩 나타난 뒤 그대로 멈춰요. 다 읽고 위로 넘기면 다음 장이에요." },
    { t: "비용과 시간", d: "모션 영상보다 그릴 것이 적어 한 편 비용이 더 낮아요. 첫 편은 보통 1분 안팎이면 나오고, 나머지는 보는 동안 계속 만들어요. 정확한 값은 디버그 창에 나와요." }
  ];
  ST.hiwStudy = [
    { t: "원문 보기", d: "카드 위 '원문 p.N'을 누르면 그 카드가 나온 쪽의 글을 보여 줘요. 문제 해설도 '원문 p.N'으로 끝나요." },
    { t: "피드 안 퀴즈", d: "한 편이 끝나면 바로 아래 카드로 확인 문제가 나와요. 힌트는 '힌트 보기'를 눌러야 열리고 정답 글자는 담지 않아요. 10초가 지나면 '답 보기'가 나와요." },
    { t: "틀린 문제 다시", d: "틀린 문제는 3장 뒤 '다시 도전'으로 한 번 더 나오고, 끝 화면에서 다시 풀 수 있어요. 보기 설정에서 끌 수 있어요." },
    { t: "간격 복습 1·3·7일", d: "푼 문제가 1일, 3일, 7일 뒤 '복습'으로 다시 나오고, 틀리면 1일부터 다시 시작해요. 횟수는 보기 설정에서 골라요." },
    { t: "읽어 주기", d: "보기 설정에서 켜면 카드 글을 기기 음성으로 읽어 줘요. 기본은 꺼짐이고, 글만으로도 이해되게 만들어요." }
  ];

  /* ---------------- 사용 기록 (owner 12/4): files made on this device, shorts per file, Claude cost (추정) ----------------
     Source: localStorage "film.made" = { series:[{id, kicker, planText, usd (plan pass), at, file?, start?, to?, pages, doc}],
     shorts:{ "<sid>-<k>": {usd, model, at, pdfm:{script}} } }. Built-in examples never live there; decks flagged ex are skipped.
     usd <= 0 means nothing was recorded (decks made before the 12/4 meter, or a host that reports nothing) → '기록 없음', never 0. */
  var KRW = 1400;
  function modelName(m) { m = String(m || ""); return /opus/i.test(m) ? "Opus" : /sonnet/i.test(m) ? "Sonnet" : /haiku/i.test(m) ? "Haiku" : m ? m : ""; }
  ST.usage = function () {
    var made = ls("film.made") || {}, series = Array.isArray(made.series) ? made.series : [], shorts = made.shorts && typeof made.shorts === "object" ? made.shorts : {};
    var rows = series.filter(function (x) { return x && x.id; }).map(function (x) {
      var title = ((String(x.planText || "").match(/^SERIES\s+(.+)$/m) || [])[1] || "").trim();
      var ks = Object.keys(shorts).filter(function (k) { return k.indexOf(x.id + "-") === 0 && /^\d+$/.test(k.slice(x.id.length + 1)); })
        .filter(function (k) { var sc = shorts[k] && shorts[k].pdfm && shorts[k].pdfm.script; return !(sc && sc.ex); })
        .sort(function (a, b) { return +a.slice(x.id.length + 1) - +b.slice(x.id.length + 1); });
      var tx = x.doc ? ST.getText(x.doc) : null, basic = !!(tx && tx.plan && tx.plan.basic);
      var planUsd = +x.usd > 0 ? +x.usd : null;
      var eps = ks.map(function (k) { var r = shorts[k] || {}; return { k: +k.slice(x.id.length + 1), usd: +r.usd > 0 ? +r.usd : null, model: r.model || "", at: r.at || 0 }; });
      var known = (planUsd || 0) + eps.reduce(function (a, e) { return a + (e.usd || 0); }, 0);
      var missing = eps.filter(function (e) { return e.usd == null; }).length + (planUsd == null && !basic ? 1 : 0);
      var models = {}; eps.forEach(function (e) { var n = modelName(e.model); if (n) models[n] = 1; });
      var range = x.file ? "p." + (x.start || 1) + "–" + (x.to || x.last || "") : x.pages ? x.pages + "쪽" : "";
      return { id: x.id, title: title || "이름 없는 시리즈", file: x.file || String(x.kicker || "").replace(/^내 자료 · /, ""), at: x.at || (eps[0] && eps[0].at) || 0, range: range,
        shorts: eps.length, planUsd: planUsd, planNone: basic, eps: eps, usd: Math.round(known * 1e6) / 1e6, missing: missing, models: Object.keys(models) };
    }).sort(function (a, b) { return b.at - a.at; });
    var tot = rows.reduce(function (a, r) { a.shorts += r.shorts; a.usd += r.usd; a.missing += r.missing; r.models.forEach(function (m) { a.models[m] = 1; }); return a; }, { shorts: 0, usd: 0, missing: 0, models: {} });
    return { rows: rows, files: rows.length, shorts: tot.shorts, usd: Math.round(tot.usd * 1e6) / 1e6, krw: Math.round(tot.usd * KRW), missing: tot.missing, models: Object.keys(tot.models), rate: KRW };
  };
  var won = function (usd) { return Math.round(usd * KRW).toLocaleString("ko-KR") + "원"; };
  var dol = function (usd) { return "$" + usd.toFixed(usd >= 1 ? 2 : 4); };
  var day = function (t) { if (!t) return ""; var d = new Date(t); return d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate(); };
  function costText(usd, missing, any) { return !any ? "기록 없음" : dol(usd) + " · 약 " + won(usd) + (missing ? " (기록 없음 " + missing + "개 빼고)" : ""); }
  /* 내 시리즈 header: '숏폼 N편 · 약 X원' (cost only when something was recorded) */
  ST.usageLine = function () {
    var u = ST.usage(); if (!u.files) return "";
    return "숏폼 " + u.shorts + "편" + (u.usd > 0 && ST.pref("dev") ? " · 약 " + won(u.usd) : ""); /* 12/3: cost only in the debug view */
  };
  ST.usageText = function () {
    var u = ST.usage(), out = ["StudyTok 사용 기록 (" + day(Date.now()) + " · 이 기기)", "자료 " + u.files + "개 · 숏폼 " + u.shorts + "편 · Claude 비용 " + costText(u.usd, u.missing, u.usd > 0), "비용: Vercel에서는 서버가 받은 실제 토큰 × 모델 요금(Claude Console 청구 기준), claude.ai 안에서는 글자 수 추정, 1달러 = " + KRW.toLocaleString("ko-KR") + "원", ""];
    u.rows.forEach(function (r, i) {
      out.push((i + 1) + ". " + r.title + (r.file ? " (" + r.file + (r.range ? " " + r.range : "") + ")" : r.range ? " (" + r.range + ")" : ""));
      out.push("   " + day(r.at) + " · 숏폼 " + r.shorts + "편 · " + (r.models.join("/") || "모델 기록 없음") + " · " + costText(r.usd, r.missing, r.usd > 0));
      out.push("   설계 " + (r.planNone ? "호출 없음" : r.planUsd != null ? dol(r.planUsd) : "기록 없음") + " · " + r.eps.map(function (e) { return e.k + "편 " + (e.usd != null ? dol(e.usd) : "기록 없음"); }).join(" · "));
    });
    return out.join("\n");
  };
  /* Shown as a bottom tab pinned to each debug panel (owner 12/4 rev: '디버그창 안에 하단 탭 형식으로 따로 펼쳐서').
     The tab sticks to the bottom of the panel's scroll area; tapping it opens a drawer upward (≤70% of the panel).
     Open/closed is remembered per device in localStorage "st.usageOpen". */
  var useSeq = 0;
  ST.mountUsage = function (el) {
    if (!el) return function () {};
    var note = "", sig = "", id = "tgu-d" + (++useSeq);
    el.innerHTML = '<div class="tgu-drawer" id="' + id + '" role="region" aria-label="사용 기록">' +
      '<div class="tgu-dh"><h3>사용 기록</h3><button type="button" class="tgu-x" data-g="close" aria-label="사용 기록 닫기"><span aria-hidden="true">▼</span></button></div>' +
      '<div class="tgu-body"></div></div>' +
      '<button type="button" class="tgu-tab" aria-expanded="false" aria-controls="' + id + '"><b>사용 기록</b><span class="tgu-sum"></span><span class="tgu-chev" aria-hidden="true">▲</span></button>';
    var body = el.querySelector(".tgu-body"), tab = el.querySelector(".tgu-tab"), sum = el.querySelector(".tgu-sum"), drawer = el.querySelector(".tgu-drawer");
    var panel = el.parentElement;
    function fit() {
      /* 70% of the panel: the in-app box grows to its max-height (70vh), the desktop aside has a fixed height */
      var h = panel ? panel.clientHeight : 0, mh = panel ? parseFloat(getComputedStyle(panel).maxHeight) : NaN;
      if (isFinite(mh) && mh > h) h = mh;
      el.style.setProperty("--tgu-max", Math.max(160, Math.round((h || W.innerHeight * 0.7) * 0.7)) + "px");
    }
    function setOpen(o, save) {
      fit();
      el.toggleAttribute("data-open", o); tab.setAttribute("aria-expanded", o ? "true" : "false");
      drawer.toggleAttribute("inert", !o);
      if (save) { try { localStorage.setItem("st.usageOpen", o ? "1" : "0"); } catch (e) {} }
    }
    var open0 = false; try { open0 = localStorage.getItem("st.usageOpen") === "1"; } catch (e) {}
    setOpen(open0, false);
    var ro = null; try { if (W.ResizeObserver && panel) { ro = new ResizeObserver(fit); ro.observe(panel); } } catch (e) {}
    function draw() {
      var u = ST.usage(), sg = JSON.stringify(u) + note;
      if (sg === sig) return; sig = sg;
      sum.textContent = u.files ? ST.usageLine() : "아직 없어요";
      var rows = u.rows.map(function (r) {
        var eps = r.eps.map(function (e) { return "<li><span>" + e.k + "편</span><span>" + (e.usd != null ? dol(e.usd) : '<em class="tgu-none">기록 없음</em>') + "</span></li>"; }).join("");
        return '<li class="tgu-row"><b>' + esc(r.title) + '</b><span class="tgu-m">' + esc([r.file, r.range, day(r.at)].filter(Boolean).join(" · ")) + "</span>" +
          '<span class="tgu-m">숏폼 ' + r.shorts + "편 · " + esc(r.models.join("/") || "모델 기록 없음") + "</span>" +
          '<span class="tgu-c">' + (r.usd > 0 ? dol(r.usd) + " · 약 " + won(r.usd) + (r.missing ? ' <em class="tgu-none">기록 없음 ' + r.missing + "개</em>" : "") : '<em class="tgu-none">기록 없음</em>') + "</span>" +
          '<details><summary>편마다 보기</summary><ul class="tgu-eps"><li><span>설계</span><span>' + (r.planNone ? "호출 없음" : r.planUsd != null ? dol(r.planUsd) : '<em class="tgu-none">기록 없음</em>') + "</span></li>" + eps + "</ul></details></li>";
      }).join("");
      body.innerHTML = (u.files ?
        '<dl class="tgdbg-n tgu-tot"><dt>자료</dt><dd data-u="files">' + u.files + "개</dd><dt>숏폼</dt><dd data-u=\"shorts\">" + u.shorts + "편</dd><dt>Claude 비용</dt><dd data-u=\"cost\">" + (u.usd > 0 ? dol(u.usd) + " · 약 " + won(u.usd) : '<em class="tgu-none">기록 없음</em>') + "</dd><dt>모델</dt><dd>" + esc(u.models.join(", ") || "기록 없음") + "</dd></dl>" +
        (u.missing ? '<p class="tgu-p">비용 기록이 없는 항목 ' + u.missing + "개는 합계에서 빠졌어요. 12/4 전에 만든 편은 비용을 남기지 않았어요.</p>" : "") +
        '<ol class="tgu-list">' + rows + "</ol>" : '<p class="tgu-p">이 기기에서 만든 시리즈가 아직 없어요. 예시는 세지 않아요.</p>') +
        '<div class="tgdbg-row"><button type="button" class="tgdbg-chip" data-g="copy">기록 복사</button>' + (note ? '<span class="tgu-note" role="status">' + esc(note) + "</span>" : "") + "</div>" +
        '<p class="tgu-p">Vercel에서는 서버가 받은 실제 토큰에 모델 요금(Sonnet $2/$10, Haiku $0.1/$0.5, 100만 토큰)을 곱해요. Claude Console 청구와 같은 기준이에요. claude.ai 안에서는 글자 수로 센 추정이에요. 1달러 = ' + KRW.toLocaleString("ko-KR") + "원으로 바꿨어요. claude.ai 안에서는 보는 사람의 Claude 사용량에서 빠져요.</p>";
    }
    function copy() {
      var t = ST.usageText();
      var done = function (ok) { note = ok ? "복사했어요" : "복사하지 못했어요"; draw(); setTimeout(function () { note = ""; draw(); }, 1800); };
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { done(fallback(t)); });
        else done(fallback(t));
      } catch (e) { done(fallback(t)); }
    }
    function fallback(t) { try { var ta = document.createElement("textarea"); ta.value = t; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;opacity:0;top:0"; document.body.appendChild(ta); ta.select(); var ok = document.execCommand("copy"); ta.remove(); return ok; } catch (e) { return false; } }
    el.addEventListener("click", function (ev) {
      if (ev.target.closest('[data-g="copy"]')) copy();
      else if (ev.target.closest(".tgu-tab")) setOpen(!el.hasAttribute("data-open"), true);
      else if (ev.target.closest('[data-g="close"]')) { setOpen(false, true); tab.focus(); }
    });
    var onSt = function (ev) { if (!ev || !ev.key || ev.key === "film.made") draw(); };
    W.addEventListener("storage", onSt);
    var iv = setInterval(draw, 4000);
    draw();
    return function () { W.removeEventListener("storage", onSt); clearInterval(iv); if (ro) ro.disconnect(); el.innerHTML = ""; };
  };

  /* side demo tabs show on phones only with ?demo=1 or ?debug=1 */
  try { if (qs.get("demo") === "1" || qs.get("debug") === "1") document.documentElement.classList.add("st-demo"); } catch (e) {}
})();

/* 12/9 owner: "왜 원본 pdf를 왼쪽에 틀어놓지 않는거야" — keep the uploaded PDF itself on this device (IndexedDB), so the
   real page can be drawn again after a reload or for an older series. app.js calls keepPdf when it opens a PDF and
   loadPdf when a page picture is missing. The 5 most recent PDFs are kept. */
(function () {
  "use strict";
  var W = window, ST = W.StudyTok || (W.StudyTok = {});
  var DBN = "studytok-src", STO = "pdf", MAX = 5, dbp = null, opened = {};
  function db() {
    return dbp || (dbp = new Promise(function (res) {
      try { var r = indexedDB.open(DBN, 1); r.onupgradeneeded = function () { r.result.createObjectStore(STO); };
        r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; } catch (e) { res(null); }
    }));
  }
  function tx(mode, fn) {
    return db().then(function (d) { if (!d) return null; return new Promise(function (res) {
      try { var t = d.transaction(STO, mode), st = t.objectStore(STO), out = fn(st); t.oncomplete = function () { res(out && out.result); }; t.onerror = t.onabort = function () { res(null); }; } catch (e) { res(null); }
    }); });
  }
  ST.keepPdf = function (doc, pdf) {
    if (!doc || !pdf || !pdf.getData) return;
    opened[doc] = pdf;
    tx("readonly", function (st) { return st.get(doc); }).then(function (have) {
      if (have) { tx("readwrite", function (st) { have.at = Date.now(); st.put(have, doc); }); return; }
      return pdf.getData().then(function (bytes) {
        var rec = { at: Date.now(), blob: new Blob([bytes], { type: "application/pdf" }) };
        return tx("readwrite", function (st) { st.put(rec, doc); }).then(function () {
          return tx("readonly", function (st) { return st.getAllKeys(); });
        }).then(function (keys) {
          if (!keys || keys.length <= MAX) return;
          return Promise.all(keys.map(function (k) { return tx("readonly", function (st) { return st.get(k); }).then(function (r) { return { k: k, at: r && r.at || 0 }; }); }))
            .then(function (all) { all.sort(function (a, b) { return a.at - b.at; }); var drop = all.slice(0, all.length - MAX);
              return tx("readwrite", function (st) { drop.forEach(function (x) { st.delete(x.k); }); }); });
        });
      });
    }).catch(function (e) { console.warn("[keepPdf]", e); });
  };
  ST.loadPdf = function (doc) {
    if (!doc) return Promise.resolve(null);
    return tx("readonly", function (st) { return st.get(doc); }).then(function (rec) {
      if (!rec || !rec.blob || !ST.openPdf) return null;
      return rec.blob.arrayBuffer().then(function (b) { return ST.openPdf(b); });
    }).catch(function () { return null; });
  };
})();
