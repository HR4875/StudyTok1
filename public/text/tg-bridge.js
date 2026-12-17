/* StudyTok TEXT 최신 — bridge between the app shell (window.StudyTok, tg-shell.js) and
 * 텍스트 그래픽 엔진1203 (window.TGE1203, engine1203.js + prompts1203.js).
 *
 * Load order: tg-shell.js → prompts1203.js → engine1203.js → examples1203.js → tg-bridge.js → app.js
 *
 * It fills the shell's engine slot (window.TG):
 *   TG.plan(pdfPages, range, title, ctx)  pass 1: the model reads the chosen pages and designs a visual
 *                                         language for THIS PDF (streamed into the wait screen), then the
 *                                         concepts are grouped into ~1 minute episodes (2-3 concepts each).
 *   TG.generateEpisode(o)                 pass 2 for one episode: the episode's concepts are drawn as SVG
 *                                         scenes (engine batch), then turned into the app's Deck
 *                                         (hook card, engine cards, quiz for the feed quiz page, recap card).
 *   TG.renderCard(card, el, api)          draws an engine card on a feed card page (entrance once, then hold).
 * and adds:
 *   StudyTok.mountDesign(el)              live "생각/설계" panel for the wait screen
 *   StudyTok.mountRecap(el, decks, seen)  한 장 정리 + 빠짐없이 봤어요 for the finish screen
 *   StudyTok.exampleSeries / exampleDeck  built-in examples drawn by the engine (labelled 예시)
 *   StudyTok.heroSlides                   home hero previews (engine cards, no video)
 * Dev only: ?mock=1 installs a local fake `sample` that answers the engine's prompts from the page text.
 */
(function () {
  "use strict";
  var W = window, ST = W.StudyTok, E = W.TGE1203, X = W.TGE1203_EXAMPLES;
  if (!ST || !E) { try { console.warn("[StudyTok] 엔진 파일이 없어 기본 카드로 만들어요"); } catch (e) {} return; }
  var qs = (function () { try { return new URLSearchParams(location.search); } catch (e) { return new URLSearchParams(""); } })();
  var MOCK = qs.get("mock") === "1";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function clip(s, n) { s = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  /* model text → plain text for places that do not render markup (quiz page, titles) */
  var SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "n": "ⁿ", "-": "⁻", "+": "⁺" };
  var SUB = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "n": "ₙ" };
  var TEX = { times: "×", div: "÷", le: "≤", ge: "≥", ne: "≠", to: "→", alpha: "α", beta: "β", gamma: "γ", delta: "δ", Delta: "Δ", pi: "π", theta: "θ", sigma: "σ", mu: "μ", lambda: "λ", cdot: "·", pm: "±", infty: "∞", approx: "≈", rightarrow: "→", leftarrow: "←", sum: "Σ" };
  function flat(s) {
    s = String(s == null ? "" : s);
    s = s.replace(/\$([^$]{1,200})\$/g, function (m, x) {
      x = x.replace(/\\ce\{([^}]*)\}/g, "$1").replace(/\\text\{([^}]*)\}/g, "$1")
        .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "($1)/($2)").replace(/\\sqrt\{([^}]*)\}/g, "√($1)")
        .replace(/\^\{([^}]*)\}/g, function (m2, y) { return y.split("").map(function (c) { return SUP[c] || "^" + c; }).join(""); })
        .replace(/\^(\w)/g, function (m2, y) { return SUP[y] || "^" + y; })
        .replace(/_\{([^}]*)\}/g, function (m2, y) { return y.split("").map(function (c) { return SUB[c] || c; }).join(""); })
        .replace(/_(\w)/g, function (m2, y) { return SUB[y] || y; })
        .replace(/\\([A-Za-z]+)/g, function (m2, y) { return TEX[y] || y; })
        .replace(/\\[ ,;!]/g, " ").replace(/[{}]/g, "");
      return x;
    });
    return s.replace(/==|\*\*/g, "").replace(/\s+/g, " ").trim();
  }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  /* ======================= errors: engine {code,message} → app error (Kn) ======================= */
  function appErr(e, Err) {
    Err = Err || Error;
    if (e instanceof Err) return e;
    var code = String((e && e.code) || "ENGINE").toUpperCase();
    if (code === "CANCELLED" || (e && e.name === "AbortError")) return new Err("취소했어요", "CANCELLED");
    var msg = E.errText(e);
    /* sample.d.ts: these are permanent / need the viewer → the bundle pauses its queue (NO_KEY / NO_CREDIT are in its pause set) */
    if (/^(NOT_GRANTED|SAMPLING_DISABLED|NOT_DECLARED|CAPABILITY_DISABLED|CAPABILITY_REMOVED|UNAVAILABLE)$/.test(code)) code = "NO_KEY";
    /* RATE_LIMITED / SESSION_EXPIRED keep their code: the bundle pauses the queue (build patch) but keeps '만들기' */
    return new Err(msg + " (오류: " + code.slice(0, 30) + ")", code);
  }
  function toBlob(x) {
    try {
      if (!x) return null;
      if (typeof Blob !== "undefined" && x instanceof Blob) return x;
      if (x.blob instanceof Blob) return x.blob;
      if (x.data && x.type) { var b = atob(x.data), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], { type: x.type }); }
    } catch (e) {}
    return null;
  }

  /* ======================= live design state (wait screen panel) ======================= */
  var LIVE = null, subs = [];
  function liveSet(patch) { LIVE = Object.assign(LIVE || {}, patch || {}); LIVE.at = Date.now(); subs.slice().forEach(function (f) { try { f(); } catch (e) {} }); }
  /* wait-screen runner game (owner 12/4): concept names join the running game as they stream in, without a restart */
  function gameWords(cs) {
    try { if (W.StudyTokGame && cs && cs.length) W.StudyTokGame.addWords(cs.map(function (c) {
      if (!c || c.name == null) return flat(c);
      var n = flat(c.name), sh = n.length > 12 ? flat(String(c.name).split(/[(（:·,]/)[0]) : n;
      return { w: sh, d: clip(flat(c.keep || c.what || c.def || ""), 40) };
    })); } catch (e) {}
  }
  function epState(i, st) { if (!LIVE || !LIVE.eps || !LIVE.eps[i]) return; LIVE.eps[i].st = st; liveSet({}); }

  /* red team B/D: the wait screen shows what the student can use while the plan streams in: '오늘 배울 것' (names + hooks),
     then a 3-question OX warm-up built locally from the plan (trap = a known wrong statement → X, def/what → O; no model call).
     The designer brief (세계관 / 도식 / 퀴즈 방식) is folded behind '설계 보기'. */
  function warmItems(cs) {
    var out = [];
    cs.forEach(function (c) {
      if (c.trap && out.length < 3) out.push({ t: flat(c.trap), a: false, why: "자주 나오는 함정이에요" + (c.keep ? " · " + flat(c.keep) : ""), n: c.name });
      else if ((c.def || c.what) && out.length < 3 && c.what) out.push({ t: flat(c.def || c.what), a: true, why: "자료에 그대로 나와요", n: c.name });
    });
    return out.slice(0, 3);
  }
  ST.mountDesign = function (el) {
    if (!el) return function () {};
    el.innerHTML = "";
    var box = document.createElement("section");
    box.className = "tgd";
    box.setAttribute("aria-live", "polite");
    box.innerHTML = '<div class="tgd-h"><span class="tgd-ai" aria-hidden="true"><i></i><i></i><i></i></span><b></b></div><p class="tgd-s"></p><p class="tgd-cov" role="note" hidden></p><ol class="tgd-learn" hidden></ol><div class="tgd-warm" hidden></div><div class="tgd-eps" hidden></div><div class="tgd-fold"><div class="tgd-plan"></div></div><button type="button" class="tgd-more" aria-expanded="false" hidden>AI 설계 보기</button>';
    el.appendChild(box);
    var more = box.querySelector(".tgd-more"), learn = box.querySelector(".tgd-learn"), warm = box.querySelector(".tgd-warm");
    more.addEventListener("click", function () { var o = !box.classList.contains("open"); box.classList.toggle("open", o); more.setAttribute("aria-expanded", String(o)); more.textContent = o ? "설계 접기" : "AI 설계 보기"; });
    var pv = E.planView(box.querySelector(".tgd-plan"));
    var last = null, lastEps = "", lastLearn = "", wq = null, wi = 0, wok = 0;
    function drawWarm() {
      if (!wq || !wq.length) { warm.hidden = true; return; }
      warm.hidden = false;
      if (wi >= wq.length) { warm.innerHTML = '<p class="tgw-k">몸풀기 OX</p><p class="tgw-done"><b>' + wok + " / " + wq.length + "</b> 맞혔어요 · 숏폼에서 이어서 확인해요</p>"; return; }
      var it = wq[wi];
      warm.innerHTML = '<p class="tgw-k">몸풀기 OX <em>' + (wi + 1) + " / " + wq.length + '</em></p><p class="tgw-q">' + esc(it.t) + '</p><div class="tgw-b"><button type="button" data-v="1">O 맞아요</button><button type="button" data-v="0">X 틀려요</button></div><p class="tgw-r" hidden></p>';
      warm.querySelector(".tgw-b").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b || warm.classList.contains("ans")) return;
        var ok = (b.dataset.v === "1") === it.a; if (ok) wok++;
        warm.classList.add("ans");
        warm.querySelectorAll(".tgw-b button").forEach(function (x) { x.disabled = true; x.classList.toggle("right", (x.dataset.v === "1") === it.a); x.classList.toggle("wrong", x === b && !ok); });
        var r = warm.querySelector(".tgw-r"); r.hidden = false; r.textContent = (ok ? "맞아요. " : "정답은 " + (it.a ? "O" : "X") + "예요. ") + it.why;
        setTimeout(function () { warm.classList.remove("ans"); wi++; drawWarm(); }, 1800);
      });
    }
    function draw() {
      if (!LIVE || Date.now() - LIVE.at > 6 * 3600e3) { box.hidden = true; return; }
      box.hidden = false;
      var done = !!LIVE.plan;
      box.classList.toggle("on", !done || (LIVE.eps || []).some(function (x) { return x.st !== "ok" && x.st !== "fail"; }));
      var cs = done ? LIVE.plan.concepts : (E.streamConcepts ? E.streamConcepts(LIVE.text || "") : []);
      box.querySelector(".tgd-h b").textContent = done ? "오늘 배울 " + cs.length + "가지" : cs.length ? "AI가 자료를 읽는 중 · " + cs.length + "가지 찾았어요" : "AI가 자료를 읽는 중";
      box.querySelector(".tgd-s").textContent = done
        ? (LIVE.eps || []).length + "편으로 나눴어요. 한 편은 1분 안팎이에요." + (cs.some(function (c) { return (+c.weight || 0) >= 3; }) ? " ★는 자료가 강조한 곳이에요." : "")
        : "개념과 처음 3초 질문을 먼저 보여 드려요." + (LIVE.figs && LIVE.figs.length ? " 그림 쪽 " + pList(LIVE.figs) + josa(LIVE.figs[Math.min(LIVE.figs.length, 6) - 1]) + " 사진으로 읽어요." : "");
      /* honest coverage on the wait screen: pages no planned concept cites */
      var cvl = box.querySelector(".tgd-cov"), pm = done ? planMiss() : null;
      cvl.hidden = !pm; cvl.textContent = pm ? (LIVE.range.length + "쪽 중 " + (LIVE.range.length - pm.length) + "쪽을 다뤄요 · " + missNote(pm, LIVE.figsAll || [])) : "";
      var lk = cs.map(function (c) { return c.name + "|" + (c.hook || "") + "|" + (c.weight || ""); }).join("~");
      if (lk !== lastLearn) {
        lastLearn = lk;
        learn.hidden = !cs.length;
        learn.innerHTML = cs.slice(0, 8).map(function (c, i) { var hk = realHook(c.hook); return '<li><span class="n">' + (i + 1) + '</span><span class="tx"><b>' + ((+c.weight || 0) >= 3 ? '<i aria-label="핵심">★</i>' : "") + esc(clip(c.name, 22)) + "</b>" + (hk ? "<small>" + esc(clip(hk, 40)) + "</small>" : "") + "</span></li>"; }).join("") + (cs.length > 8 ? '<li class="more">외 ' + (cs.length - 8) + "가지</li>" : "");
      }
      if (done && !wq) { wq = warmItems(LIVE.plan.concepts); wi = 0; wok = 0; drawWarm(); }
      var src = LIVE.plan || LIVE.text || "";
      if (src !== last) { last = src; try { pv.update(src); } catch (e) {} }
      more.hidden = !src;
      var eps = LIVE.eps || [];
      var key = eps.map(function (x) { return x.st; }).join(",");
      if (key !== lastEps) {
        lastEps = key;
        var wrap = box.querySelector(".tgd-eps");
        wrap.hidden = !eps.length;
        wrap.innerHTML = eps.map(function (x, i) {
          var lab = x.st === "ok" ? "완성" : x.st === "run" ? (LIVE && LIVE.read ? "쓰는 중" : "그리는 중") : x.st === "fail" ? "다시 필요" : "대기";
          return '<span class="tgd-ep s-' + esc(x.st || "wait") + '"><em>' + (i + 1) + '편</em>' + esc(clip(x.title, 18)) + '<small>' + lab + "</small></span>";
        }).join("");
      }
    }
    function planMiss() {
      if (!LIVE || !LIVE.plan || !LIVE.range || !LIVE.range.length) return null;
      var got = {}; LIVE.plan.concepts.forEach(function (c) { (c.pages || []).forEach(function (p) { got[p] = 1; }); });
      var m = LIVE.range.filter(function (p) { return !got[p] && (LIVE.blank || []).indexOf(p) < 0; });
      return m.length ? m : null;
    }
    subs.push(draw);
    draw();
    return function () { subs = subs.filter(function (f) { return f !== draw; }); try { pv.destroy(); } catch (e) {} el.innerHTML = ""; };
  };

  /* 12/9 (운영): 대기 화면 게임 바로 아래, 가로로 나눈 칸에 '만들어지는 개념'을 실시간으로 보여 줘요.
     계획 전에는 읽으면서 찾은 개념 이름, 계획 뒤에는 개념마다 몇 편에 들어가는지와 그 편의 상태(대기 · 그리는 중 · 완성). */
  ST.mountStrip = function (el) {
    if (!el) return function () {};
    var box = document.createElement("section");
    box.className = "tgx"; box.setAttribute("aria-live", "polite");
    box.innerHTML = '<div class="tgx-h"><b>만들어지는 개념</b><span class="tgx-n"></span></div><ol class="tgx-l"></ol>';
    el.appendChild(box);
    var list = box.querySelector(".tgx-l"), last = "";
    function draw() {
      var done = !!(LIVE && LIVE.plan);
      /* 12/10 owner: "전체 개념들을 보는 거라서 오래 걸리는 건가?" — nothing reads the whole file first. In the page-by-page mode
         (LIVE.read) the strip shows the concept of each page the moment its writer names it, and says "쓰는 중". */
      var reading = !!(LIVE && LIVE.read);
      var cs = !LIVE ? [] : done ? LIVE.plan.concepts : reading ? (LIVE.names || []).map(function (x) { return { id: "", name: x.name, pages: [x.n] }; }) : (E.streamConcepts ? E.streamConcepts(LIVE.text || "") : []);
      var eps = (LIVE && LIVE.eps) || [];
      var rows = cs.map(function (c, i) {
        var ep = -1; eps.forEach(function (x, k) { if (x.ids && x.ids.indexOf(c.id) >= 0) ep = k; });
        var st = ep < 0 ? (done ? "wait" : "find") : (eps[ep].st || "wait");
        /* a story the reader already got with its first scene: "완성" only when its last scene is written */
        var fl = "";
        if (reading && st === "ok" && c.pages && c.pages.length) { var ux = /^q([\d.]+)_c1$/.exec(c.id || ""), Fx = FILL[FILL_AT[LIVE.pid + ":p" + (ux ? ux[1] : c.pages[0])]]; if (Fx && !Fx.done) { fl = Fx.got + "/" + Fx.slots; st = Fx.fail ? "fail" : "run"; } }
        return { n: flat(c.name), w: +c.weight || 0, ep: ep, st: st, fl: fl, p: (c.pages || []).slice(0, 3) };
      });
      var ok = rows.filter(function (r) { return r.st === "ok"; }).length;
      var key = JSON.stringify(rows) + done;
      if (key === last) return; last = key;
      box.querySelector(".tgx-n").textContent = !rows.length ? (reading ? "1쪽부터 쓰는 중" : "자료를 읽는 중") : done ? ok + " / " + rows.length + " 완성" : reading ? "쓰는 중" : rows.length + "개 찾는 중";
      /* red team #6: rows update in place (keyed by name); only new rows play the fade-in */
      if (!rows.length) { list.innerHTML = '<li class="s-find"><span class="d" aria-hidden="true"></span><span class="t">' + (reading ? "1쪽부터 썰을 쓰는 중" : "개념을 찾고 있어요") + '</span><em>' + (reading ? "곧 나와요" : "잠깐만요") + '</em></li>'; return; }
      var old = {}; Array.prototype.forEach.call(list.querySelectorAll("li[data-n]"), function (li) { old[li.getAttribute("data-n")] = li; });
      var frag = document.createDocumentFragment(), runEl = null;
      rows.forEach(function (r) {
        var lab = r.st === "ok" ? "완성" : r.st === "run" ? (reading ? "쓰는 중" : "그리는 중") : r.st === "fail" ? "다시 필요" : r.st === "find" ? (reading ? "쓰는 중" : "찾았어요") : "대기";
        if (r.fl) lab = r.fl + "장면 · " + (r.st === "fail" ? "멈춤" : "보면서 이어 써요");
        var html = '<span class="d" aria-hidden="true"></span><span class="t">' + (r.w >= 3 ? '<i aria-label="핵심">★</i>' : "") + esc(clip(r.n, 18)) +
          (r.p.length ? '<small>p.' + r.p.join("·") + "</small>" : "") + '</span><em>' + (r.ep >= 0 ? (r.ep + 1) + "편 · " : "") + lab + "</em>";
        var li = old[r.n];
        if (li) { delete old[r.n]; li.style.animation = "none"; } else { li = document.createElement("li"); li.setAttribute("data-n", r.n); }
        li.className = "s-" + r.st;
        if (li._h !== html) { li.innerHTML = html; li._h = html; }
        if (r.st === "run" && !runEl) runEl = li;
        frag.appendChild(li);
      });
      list.innerHTML = ""; list.appendChild(frag);
      if (runEl) try { list.scrollTop = Math.max(0, runEl.offsetTop - list.offsetTop - 40); } catch (e) {}
    }
    subs.push(draw); draw();
    return function () { subs = subs.filter(function (f) { return f !== draw; }); box.remove(); };
  };

  /* ======================= episodes from the plan ======================= */
  /* 12/9 owner: "원본 한 쪽 한 쪽마다", "한 쪽 안에 개념이 많으니 720편 이상". One concept is one episode, in page order.
     A page with nothing to learn (plan.skip) is a one-line "넘어가요" episode; a page the designers missed altogether gets
     its own episode written straight from the page (miss). So every page of the range shows up at least once. */
  function groupEpisodes(plan, rangePages) {
    var cs = plan.concepts || [];
    var eps = cs.map(function (c, i) {
      var ps = (c.pages || []).slice().sort(function (a, b) { return a - b; });
      return { ids: [c.id], names: [c.name], pages: ps.length ? ps : rangePages.slice(0, 1), title: clip(c.name, 26), at: (ps[0] || 0) + i / 1000 };
    });
    var cov = {};
    cs.forEach(function (c) { (c.pages || []).forEach(function (p) { cov[p] = 1; }); });
    (plan.skip || []).forEach(function (x) {
      if (cov[x.p]) return; cov[x.p] = 1;
      eps.push({ ids: [], names: [], pages: [x.p], title: "p." + x.p + " · " + clip(x.why || "넘어가요", 14), skip: x.why || "배울 내용이 없는 쪽", at: x.p - 0.5 });
    });
    (rangePages || []).forEach(function (p) {
      if (cov[p]) return; cov[p] = 1;
      /* light mode (owner 12/9, 1쪽 1크레딧): a page the designer left out rides with the nearest short instead of costing
         a short of its own */
      if (E.LIGHT) {
        var best = null, bd = 1e9;
        eps.forEach(function (e) { if (e.skip || e.miss || !e.ids.length) return; e.pages.forEach(function (q) { var d = Math.abs(q - p); if (d < bd) { bd = d; best = e; } }); });
        if (best && bd <= 3) { best.pages = best.pages.concat([p]).sort(function (a, b) { return a - b; }); return; }
      }
      eps.push({ ids: [], names: [], pages: [p], title: "p." + p, miss: true, at: p - 0.4 });
    });
    eps.sort(function (a, b) { return a.at - b.at; });
    eps.forEach(function (e) { delete e.at; });
    return eps;
  }
  /* compact plan kept with the saved page text (and the decks) so episodes can be written after a reload */
  function compactPlan(plan) {
    return {
      title: plan.title, material: plan.material, hard: plan.hard, fun: plan.fun, design: plan.design, skip: plan.skip || [],
      concepts: plan.concepts.map(function (c) { return { id: c.id, name: c.name, full: c.full, pages: c.pages, weight: c.weight, what: c.what, def: c.def, keep: c.keep, confuse: c.confuse, trap: c.trap, exam: c.exam, hook: c.hook, hookType: c.hookType, answer: c.answer, fun: c.fun, analogy: c.analogy, limit: c.limit, how: c.how, visual: c.visual, motion: c.motion, story: c.story, qs: c.qs, span: c.span, count: c.count }; })
    };
  }

  /* ======================= 그림 쪽: figure pages go to the engine as page photos =======================
     Ops 12/4 (제품책임.pdf): pages that are mostly a diagram / photo / table drawn as an image have little extractable text,
     so they never reached the engine. Here each page of the chosen range is measured from its pdf.js operator list
     (share of the page painted by images, number of vector paths) plus its text length; figure pages are rendered to a
     JPEG (long side 1400px, quality 0.8, smaller if over the host's per-image cap) and handed to the engine as
     {fig:true, imageBlob}. The engine's existing scan path then sends them as labelled photos ([p.7 그림]) to the plan
     pass and to every batch whose concepts cite them (or reads them into text first when there are more than maxCount). */
  var FIG = { scan: 40, chars: 150, area: 0.3, areaLow: 0.08, paths: 40, long: 1400, q: 0.8, max: 300 };
  function mulM(m, t) { return [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3], m[0] * t[4] + m[2] * t[5] + m[4], m[1] * t[4] + m[3] * t[5] + m[5]]; }
  /* {area: share of the page covered by painted images (0..1), paths, imgs} from one page's operator list */
  function measureOps(ol, OPS, pageArea) {
    var m = [1, 0, 0, 1, 0, 0], st = [], area = 0, paths = 0, imgs = 0;
    var IMG = [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject, OPS.paintJpegXObject, OPS.paintImageXObjectRepeat, OPS.paintImageMaskXObjectRepeat, OPS.paintInlineImageXObjectGroup].filter(function (x) { return typeof x === "number"; });
    var PATH = [OPS.constructPath, OPS.moveTo, OPS.lineTo, OPS.curveTo, OPS.rectangle].filter(function (x) { return typeof x === "number"; });
    for (var i = 0; i < ol.fnArray.length; i++) {
      var fn = ol.fnArray[i], a = ol.argsArray[i];
      if (fn === OPS.save) st.push(m);
      else if (fn === OPS.restore) m = st.pop() || m;
      else if (fn === OPS.transform && a && a.length >= 6) m = mulM(m, a);
      else if (fn === OPS.paintFormXObjectBegin) { st.push(m); if (a && Array.isArray(a[0]) && a[0].length === 6) m = mulM(m, a[0]); else if (a && a[0] && a[0].length === 6) m = mulM(m, Array.from(a[0])); }
      else if (fn === OPS.paintFormXObjectEnd) m = st.pop() || m;
      else if (IMG.indexOf(fn) >= 0) { imgs++; area += Math.min(pageArea, Math.abs(m[0] * m[3] - m[1] * m[2])); }
      else if (PATH.indexOf(fn) >= 0) paths++;
    }
    return { area: Math.min(1, area / Math.max(1, pageArea)), paths: paths, imgs: imgs };
  }
  function classify(chars, mz) {
    var blank = chars < 3 && mz.area < 0.02 && mz.paths <= 5;
    /* a page that is one big image but already carries a full text layer (an OCR'd scan) reads fine as text */
    var ocrScan = mz.area >= 0.85 && chars >= 400;
    /* 12/17 owner: "이미지로 읽어야지": any page with a picture, a drawn diagram or a table (images or many vector paths)
       is also sent as a photo, so labels drawn inside the figure are read. A page of plain text stays text only. */
    var fig = !blank && !ocrScan && (chars < FIG.chars || mz.area >= FIG.areaLow || mz.paths > FIG.paths);
    return { fig: fig, blank: blank };
  }
  async function imageLimits() {
    try { var smp = W.claude && W.claude.use ? await W.claude.use("sample") : null; var lim = smp && smp.limits ? await smp.limits() : null; return lim && lim.images && typeof lim.images === "object" ? lim.images : null; } catch (e) { return null; }
  }
  async function renderFig(doc, n, maxBytes) {
    if (!ST.renderPage) return null;
    var tries = [[FIG.long, FIG.q], [1100, 0.65], [900, 0.5]];
    for (var i = 0; i < tries.length; i++) {
      var r = null;
      try { r = await ST.renderPage(doc, n, tries[i][0], tries[i][1]); } catch (e) { r = null; }
      if (!r || !r.blob) return null;
      if (!maxBytes || r.blob.size <= maxBytes) return r.blob;
    }
    return null;
  }
  /* pages: [{n,text}] (mutated: fig pages get fig + imageBlob). Returns {figs, blank, sent} page numbers. */
  async function prepFigures(doc, pages, say, signal) {
    var out = { figs: [], blank: [], sent: [] };
    var pdf = doc && ST.pdfDoc ? ST.pdfDoc(doc) : null;
    if (!pdf || !ST.pdfOps) return out;
    var OPS = null;
    try { OPS = await ST.pdfOps(); } catch (e) { OPS = null; }
    if (!OPS) return out;
    var log = [];
    for (var i = 0; i < pages.length; i++) {
      if (signal && signal.aborted) return out;
      if (say && pages.length > 10 && i % 10 === 0) say("쪽마다 그림이 많은지 살펴보는 중 " + i + "/" + pages.length);
      var p = pages[i], chars = String(p.text || "").replace(/\s/g, "").length, mz = { area: 0, paths: 0, imgs: 0 };
      try {
        var pg = await pdf.getPage(p.n);
        try { var v = pg.view || [0, 0, 1, 1]; mz = measureOps(await pg.getOperatorList(), OPS, Math.abs((v[2] - v[0]) * (v[3] - v[1]))); } finally { try { pg.cleanup(); } catch (e) {} }
      } catch (e) { continue; }
      var k = classify(chars, mz);
      log.push(p.n + ":" + (k.fig ? "fig" : k.blank ? "blank" : "text") + " " + chars + "c img" + Math.round(mz.area * 100) + "% " + mz.paths + "path");
      if (k.blank) out.blank.push(p.n);
      if (k.fig) out.figs.push(p.n);
    }
    try { console.info("[figs] " + log.join(" | ")); } catch (e) {}
    if (!out.figs.length) return out;
    var lim = await imageLimits();
    if (!lim) return out; /* this host takes no photos: figure pages stay text-only (and show up as not covered if nothing cites them) */
    var cap = Math.max(200000, Math.min(+lim.maxBytes || 5000000, 5000000));
    var todo = out.figs.slice(0, FIG.max);
    for (var j = 0; j < todo.length; j++) {
      if (signal && signal.aborted) return out;
      say("그림 쪽을 사진으로 준비하는 중 " + (j + 1) + "/" + todo.length + " (p." + todo[j] + ")");
      var blob = await renderFig(doc, todo[j], cap);
      if (!blob) continue;
      var pp = pages.filter(function (x) { return x.n === todo[j]; })[0];
      if (pp) { pp.fig = true; pp.imageBlob = blob; out.sent.push(todo[j]); }
    }
    try { console.info("[figs] sent p." + out.sent.join(", p.") + " (" + out.sent.length + "장)"); } catch (e) {}
    return out;
  }
  /* after a reload the engine ctx is gone: render the episode's figure pages again while the PDF is still open */
  async function refigure(doc, pages, figs) {
    if (!doc || !figs || !figs.length || !ST.pdfDoc || !ST.pdfDoc(doc)) return;
    var lim = await imageLimits(); if (!lim) return;
    var cap = Math.max(200000, Math.min(+lim.maxBytes || 5000000, 5000000));
    for (var i = 0; i < pages.length; i++) if (figs.indexOf(pages[i].n) >= 0) { var b = await renderFig(doc, pages[i].n, cap); if (b) { pages[i].fig = true; pages[i].imageBlob = b; } }
  }

  /* ======================= honest page coverage =======================
     A page counts as covered only when a made short cites it: its src.p, or the pages of a concept the short teaches.
     Pages of episodes not made yet are 'pending' (not counted, not listed). Blank pages have nothing to teach. */
  function josa(n) { var d = String(n).slice(-1); return "2459".indexOf(d) >= 0 ? "는" : "은"; }
  function pList(ns) { var a = ns.slice(0, 6).map(function (p) { return "p." + p; }).join(", "); return a + (ns.length > 6 ? " 외 " + (ns.length - 6) + "쪽" : ""); }
  function missNote(miss, figs) {
    var f = miss.filter(function (p) { return figs.indexOf(p) >= 0; }), o = miss.filter(function (p) { return figs.indexOf(p) < 0; }), out = [];
    if (f.length) out.push(pList(f) + josa(f[Math.min(f.length, 6) - 1]) + " 그림이라 다루지 못했어요");
    if (o.length) out.push(pList(o) + josa(o[Math.min(o.length, 6) - 1]) + " 다루지 못했어요");
    return out.join(" · ");
  }
  ST.missNote = missNote;
  ST.coverOf = function (sid, from, to) {
    try {
      var doc = ST.docOf ? ST.docOf(sid) : "", saved = doc && ST.getText(doc), meta = saved && saved.plan;
      if (!meta || !meta.eps || !meta.plan || !meta.plan.concepts) return null;
      var byId = {}; meta.plan.concepts.forEach(function (c) { byId[c.id] = c; });
      var cov = {}, pend = {}, gap = {};
      meta.eps.forEach(function (ep, i) {
        var d = ST.deckOf ? ST.deckOf(sid, i + 1) : null;
        if (!d || !d.cards) { (ep.pages || []).forEach(function (p) { pend[p] = 1; }); return; }
        /* 12/16 (GPT·Gemini review): a short stopped by the budget was not made: its page is not covered */
        if (d.budget) { (ep.pages || []).forEach(function (p) { gap[+p] = 1; }); return; }
        /* 12/17: a cover or contents page made into a brief card is not a page the series failed to teach */
        if (d.skip || ep.skip || ep.brief || (d.tge && d.tge.brief) || (d.cards[0] && d.cards[0].tge && d.cards[0].tge.brief)) { (ep.pages || []).forEach(function (p) { cov[+p] = 1; }); return; }
        d.cards.forEach(function (c) {
          var t = c && c.tge; if (!t || (c.k !== "concept" && c.k !== "quiz")) return;
          if (t.src && +t.src.p) cov[+t.src.p] = 1;
          (t.c || []).forEach(function (id) { ((byId[id] && byId[id].pages) || []).forEach(function (p) { cov[+p] = 1; }); });
        });
      });
      var blank = (meta.blank || []).concat(Object.keys(meta.skips || {}).map(Number)), figs = meta.figs || [];
      from = +from || 1; to = +to || from;
      var covered = [], missing = [], pending = [];
      for (var p = from; p <= to; p++) {
        /* 12/16: a page is covered when every short of it is made (one of its three concepts was not enough) */
        if (blank.indexOf(p) >= 0) covered.push(p);
        else if (gap[p]) missing.push(p);
        else if (pend[p]) pending.push(p);
        else if (cov[p]) covered.push(p);
        else missing.push(p);
      }
      return { total: to - from + 1, covered: covered, missing: missing, pending: pending, figs: figs.filter(function (x) { return x >= from && x <= to; }), note: missing.length ? missNote(missing, figs) : "" };
    } catch (e) { return null; }
  };
  var CTX = {}; // pid → engine ctx (sample, normalized pages) for this session

  var TG = W.TG = W.TG || {};
  TG.engine = E.version;

  /* ======================= AI 원가 상한 (owner 12/9: "100쪽에 1000원") =======================
     A series may spend at most 10원 per uploaded page (≈ $0.0069). The plan's real cost (server usage) is counted first;
     if the shorts would not fit in what is left, neighbouring shorts are merged so there are fewer of them; while writing,
     a short that would cross the cap is not started (a calm "여기까지" card instead). Kept per series in localStorage. */
  var KRW_PER_PAGE = 10, USD_PER_PAGE = 0.0069, EP_EST = 0.012;
  function bKey(pid) { return "st.budget." + pid; }
  function bGet(pid, meta) { try { var b = JSON.parse(localStorage.getItem(bKey(pid)) || "null"); if (b) return b; } catch (e) {} return meta && meta.budget ? { usd: meta.budget.usd, spent: meta.budget.plan || 0, eps: 0, epUsd: 0 } : null; }
  function bSet(pid, b) { try { localStorage.setItem(bKey(pid), JSON.stringify(b)); } catch (e) {} }
  function epEst(b) { return b && b.eps ? Math.max(0.004, b.epUsd / b.eps) : EP_EST; }
  /* merge the neighbouring pair of written shorts with the fewest pages until at most max are left */
  function fitEpisodes(eps, max) {
    var live = function () { return eps.filter(function (e) { return !e.skip && !e.miss; }).length; };
    while (live() > Math.max(1, max)) {
      var best = -1, bs = 1e9;
      for (var i = 0; i + 1 < eps.length; i++) {
        var a = eps[i], c = eps[i + 1];
        if (a.skip || a.miss || c.skip || c.miss) continue;
        var n = a.pages.length + c.pages.length;
        if (n < bs) { bs = n; best = i; }
      }
      if (best < 0) break;
      var x = eps[best], y = eps[best + 1];
      eps.splice(best, 2, { ids: x.ids.concat(y.ids), names: x.names.concat(y.names), pages: x.pages.concat(y.pages).sort(function (p, q) { return p - q; }), title: clip(x.names.concat(y.names).join(" · "), 26) });
    }
    return eps;
  }
  function budgetDeck(pages) {
    var p = (pages || [])[0];
    return { title: "p." + p + " · 여기까지", hook: "", pages: pages, skip: true, usd: 0, model: "", budget: true,
      cards: [{ k: "hook", p: p, calm: true, title: "이 범위는 여기까지예요", lines: ["이 자료에 쓸 수 있는 AI 몫을 다 써서", "이 편은 만들지 않았어요"] }], quiz: [] };
  }

  /* ======================= 12/9 owner 3차: 1쪽부터 차례로 =======================
     "pdf 첫 페이지부터 순서대로 보면 되는거 아닌가?" / 앞에서 모든 쪽을 훑는 그림 검사는 "없애". So in light mode the range is
     not designed as a whole before the first short: every page gets its own Haiku designer (16 at a time, page 1 first), each
     designer first checks only its own page for a figure (figChecker, in its own lane), and TG.plan returns as soon as
     the first page's design is in. generateEpisode then waits only for its own page's design. */
  var LAZY = {};
  /* status lines also go to the debug window (tg-debug.js) */
  function dbgSay(f) { return function (m) { try { W.dispatchEvent(new CustomEvent("st-dbg", { detail: { msg: String(m) } })); } catch (e) {} if (f) f(m); }; }
  function figChecker(doc) {
    var pdf = doc && ST.pdfDoc ? ST.pdfDoc(doc) : null;
    if (!pdf || !ST.pdfOps) return null;
    var opsP = null, limP = null, sent = 0, out = { figs: [], blank: [], sent: [] };
    var fn = async function (p) {
      try {
        opsP = opsP || ST.pdfOps().catch(function () { return null; });
        var OPS = await opsP; if (!OPS) return;
        var chars = String(p.text || "").replace(/\s/g, "").length, mz = { area: 0, paths: 0, imgs: 0 };
        var pg = await pdf.getPage(p.n);
        try { var v = pg.view || [0, 0, 1, 1]; mz = measureOps(await pg.getOperatorList(), OPS, Math.abs((v[2] - v[0]) * (v[3] - v[1]))); } finally { try { pg.cleanup(); } catch (e) {} }
        var k = classify(chars, mz);
        if (k.blank) out.blank.push(p.n);
        if (!k.fig) return;
        out.figs.push(p.n);
        if (sent >= FIG.max) return;
        limP = limP || imageLimits();
        var lim = await limP; if (!lim) return;
        sent++;
        var blob = await renderFig(doc, p.n, Math.max(200000, Math.min(+lim.maxBytes || 5000000, 5000000)));
        if (blob) { p.imageBlob = blob; p.fig = true; out.sent.push(p.n); }
      } catch (e) {}
    };
    fn.out = out;
    return fn;
  }
  function waitPage(L, n, signal) {
    if (L.got[n]) return Promise.resolve(L.got[n]);
    if (L.over) return Promise.resolve({ plan: null, err: L.err });
    return new Promise(function (res, rej) {
      (L.wait[n] = L.wait[n] || []).push(res);
      if (signal) signal.addEventListener("abort", function () { rej({ code: "cancelled" }); }, { once: true });
    });
  }
  async function planStream(pages, range, title, ctx, say) {
    var pid = "p" + Date.now().toString(36) + (hash(title) % 1000);
    var want = range && range.pages ? range.pages : pages.map(function (p) { return p.n; });
    var nums = pages.map(function (p) { return p.n; }).filter(function (n) { return want.indexOf(n) >= 0; });
    if (!nums.length) nums = pages.map(function (p) { return p.n; });
    var chk = ctx.doc ? figChecker(ctx.doc) : null;
    var L = { got: {}, wait: {}, ctx: null, over: false, err: null, live: true };
    LAZY[pid] = L;
    var meta = { tge: E.version, pid: pid, lazy: 1, plan: { title: clip(flat(title || ""), 30) || "학습 자료", concepts: [], skip: [] },
      eps: nums.map(function (n) { return { ids: [], pages: [n], title: "p." + pn(n) }; }), figs: chk ? chk.out.sent : [], blank: chk ? chk.out.blank : [] };
    MEM.last = meta;
    liveSet({ plan: meta.plan, eps: meta.eps.map(function (x) { return { title: x.title, st: "wait", ids: x.ids }; }), pid: pid, figs: meta.figs });
    function fill(n, pl) {
      var i = nums.indexOf(n), ep = meta.eps[i];
      pl.concepts.forEach(function (c) { c.id = "q" + n + "_" + c.id; });
      var cp = compactPlan(pl);
      meta.plan.concepts = meta.plan.concepts.concat(cp.concepts);
      meta.plan.skip = meta.plan.skip.concat(cp.skip);
      if (!ep) return;
      ep.ids = pl.concepts.slice(0, 2).map(function (c) { return c.id; });
      if (ep.ids.length) ep.title = clip(pl.concepts.slice(0, 2).map(function (c) { return c.name; }).join(" · "), 26);
      else if (pl.skip && pl.skip.length) { ep.skip = pl.skip[0].why || "배울 내용이 없는 쪽"; ep.title = "p." + pn(n) + " · " + clip(ep.skip, 14); }
      if (LIVE && LIVE.pid === pid && LIVE.eps && LIVE.eps[i]) { LIVE.eps[i].title = ep.title; LIVE.eps[i].ids = ep.ids; liveSet({}); }
      gameWords(pl.concepts);
    }
    function put(n, v) { L.got[n] = v; (L.wait[n] || []).forEach(function (f) { f(v); }); delete L.wait[n]; }
    function flush() { Object.keys(L.wait).forEach(function (n) { put(+n, { plan: null, err: L.err }); }); }
    var firstDone, firstFail, first = new Promise(function (res, rej) { firstDone = res; firstFail = rej; });
    say("1쪽부터 차례로 설계하는 중 (쪽마다 Haiku 한 명)");
    E.planPass({ pages: pages, title: title, signal: ctx.signal, fresh: !!TG._planFailed, prepPage: chk || undefined,
      onStatus: function (m) { if (L.live) say(m); },
      onPlan: function (plan, info) { if (!plan && info && info.text) { liveSet({ text: info.text }); gameWords(E.streamConcepts ? E.streamConcepts(info.text || "") : []); } },
      onPart: function (pt) {
        L.ctx = L.ctx || pt.ctx;
        var n = pt.pages[0];
        try { if (pt.plan) fill(n, pt.plan); } catch (e) { console.warn("[StudyTok] 쪽 설계 합치기", e); }
        put(n, { plan: pt.plan, err: pt.err });
        if (n === nums[0]) firstDone();
      }
    }).then(function () {
      L.over = true; flush(); TG._planFailed = false;
      try { console.info("[StudyTok] 쪽별 설계 끝 · 개념 " + meta.plan.concepts.length + "개 · 그림 쪽 " + meta.figs.length + "개"); } catch (e) {}
    }, function (e) {
      L.over = true; L.err = e; flush(); if (!isCancel(e)) TG._planFailed = true; firstFail(e);
    });
    try { await first; } catch (e) { liveSet({ text: "", failed: true }); throw appErr(e, ctx.Err); }
    L.live = false;
    var allP = nums.slice();
    var sets = [{ from: allP[0], to: allP[allP.length - 1], w: allP.map(function (n) { return [n]; }) }];
    say("1편부터 바로 만들어요 · 나머지 쪽은 뒤에서 계속 설계해요");
    return { sets: sets, titles: meta.eps.map(function (x) { return x.title; }), concepts: nums.length, usd: 0, meta: meta, title: clip(flat(meta.plan.title || ""), 30), after: "" };
  }

  /* ======================= 12/9 owner 4차: 읽는 썰 (쪽마다 Haiku 한 번) =======================
     "영상형 말고 텍스트가 쭉 뜨는 걸로 · 쉽고 재밌고 자극적인 썰 · 쪽마다 새로 설계 · 목차에 퀴즈를 왜 내 · Haiku로 100쪽에 1000원."
     There is no plan pass. Every page has its own writer (E.pagePass): in ONE call it decides skip / story scenes /
     picture parts / quiz. Pages are written a few at a time, the asked page first and the next ones ahead of the reader.
     - TG.plan waits only until the first page with something to learn is known; the pages before it (cover, contents,
       part title: their own writers said so) are left out of the series, so the first card is never a "넘어가요" card.
     - A later page with nothing to learn becomes a skip deck: it has no quiz and the feed does not lay it out.
     - A page that fails is asked once more (a wrong sum is sent back for a recount), then fails honestly: never the
       basic one-call card. */
  var READ = {};
  /* 12/10 owner (시험판에서 222초가 지나도 첫 쇼츠가 없었다): "첫 쇼츠는 진짜 순식간에 … 한쪽씩 빠르게, 1페이지부터 순서대로".
     - a page is ONE call again (the five-step chain needs four to five calls in a row before anything shows).
     - until the first story is handed over only the first pages are asked, two at a time and in order, and nothing
       else (no tail check, no read-ahead) shares the line with them.
     - after that the writers keep ahead of the reader (three at first; two since the change below).
     12/10 owner, later that day: "개념은 별개로 순식간에 찾게 해주자. 특히 1페이지부터. 1페이지를 순식간에 읽고, 개념 찾아서
     게임에 보내고, 썰 작성하고 쇼츠 만들어서 보내기. (표지는 생략, 목차는 간단하게 정리) 이후 2페이지를 읽고, 반복."
     - the first thing a page's writer says is what the page is: the name of its concept, or that it is a contents
       page. That goes out the moment it is written (partFn): TG.plan ends there (the app's "개념 찾기" step is over in
       about the time to the first letter), and the wait screen's strip and the game get the name. The story follows
       in the same answer, so finding the concept costs no extra call and no extra wait.
     - a cover is skipped; a contents page becomes one brief list card without a quiz (data.brief): it is no concept
       and gives the game no word.
     - in a fresh run nothing but the first pages is asked until the first story's first scene is out (R.sceneOut);
       from then on two writers work in the order the app asks for the pages. (The owner's log of the five-step run
       shows calls waiting for each other: a 3-token answer took 13 to 40 seconds while longer calls were running.)
       ?lanes=N or TG_TEST.lanes (1~4) sets the number of writers, for comparing. */
  /* 12/10 owner: "쇼츠 10개는 한꺼번에 만들도록 해. 비용은 문제없어" — after the first scene is out, ten writers work
     at once and the ten pages after the one being read are asked for right away (was 2 writers, 3 ahead). */
  /* 12/11 owner, for the presentation: "쇼츠 5개는 한꺼번에 만드는 것으로 결정하자. 대신, 무슨 일이 있어도 쇼츠 5개는
     확정적으로 만들어야 해" and "홈화면으로 나가서 다른 예시 보여줄 건데 … 백그라운드에서 끊기지 않고 무조건 5개".
     - five writers from the start, and the first five stories are asked for together (GATE_N);
     - the stories after the fifth are not written until the learner asks (채널의 "전체 만들기", or opening one):
       the app is told "BUDGET", which is its own pause ("나머지 N편은 눌러서 만들 수 있어요");
     - a page that turns out to be a skip, or fails after its retries, does not count: the next one is let in, so
       five real shorts come out whenever the material has five. */
  var GATE_N = 5;
  var READ_LANES = 5, READ_AHEAD = 5, START_LANES = 5, READ_EST = 0.003;
  /* the first story of the material is still being written: fewer writers beside it, so its scenes keep coming fast
     (the owner's log showed calls stalling each other); ten as soon as it is whole */
  var LEAD_LANES = 5;
  function leadBusy(R) { return !!(R.lead && !R.done[R.lead] && R.job[R.lead]); }
  function lanesOf(R) {
    if (!R.started) return R.leadLanes || START_LANES;
    if (R.cold && !R.sceneOut) return GATE_N;
    var t = +((W.TG_TEST && W.TG_TEST.lanes) || qs.get("lanes")) | 0;
    if (t >= 1 && t <= 10) return t;
    return leadBusy(R) ? LEAD_LANES : READ_LANES;
  }
  /* tail check at plan time: wait only for pages asked less than TAIL_FRESH ago (older ones are stories being written), TAIL_WAIT at most */
  var TAIL_FRESH = 4000, TAIL_WAIT = 6000;
  function headOf(text, rep) {
    var t = String(text || "");
    try { if (E.pageText) t = E.pageText({ text: t }, rep || new Set()); } catch (e) {}   /* drops the running header, glued or not */
    var ls = t.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
    for (var i = 0; i < ls.length; i++) if (!rep || !rep.has(ls[i].replace(/\d+/g, "#"))) return clip(ls[i].replace(/^[•·ü\-\s]+/, ""), 28);
    return "";
  }
  var NO_RETRY = /rate_limited|not_granted|sampling_disabled|not_declared|capability|unavailable|session_expired|no_credit|no_key|budget|no_prompts/;
  /* a page and its picture. The picture is measured and rendered once, whoever asks first (the tail check or the page's
     writer; "다시 만들기" reuses it too), so one page never counts twice against the picture limit */
  /* 12/10 owner: a page with several concepts gets one short per concept. A short is a UNIT: the page number for the
     page's first concept (so a one-concept page works exactly as before), page + 0.01·j for its j-th other concept.
     pn(unit) is the real page (text, picture, "p.N" on screen); R.focus[unit] is the concept that unit's writer gets. */
  function pn(u) { return Math.floor(+u + 1e-9); }
  function unitOf(n, j) { return j ? Math.round((n + j / 100) * 100) / 100 : n; }
  function palN(u) { return pn(u) + Math.round((+u - pn(u)) * 100) * 5; }   /* a page's other concepts get other colours */
  function epU(ep) { return ep && ep.u != null ? +ep.u : ep.pages[0]; }
  async function pageOf(R, n) {
    var pg = { n: pn(n), text: R.text[pn(n)] || "" };
    if (!R.chk) return pg;
    R.figOf = R.figOf || {};
    if (!R.figOf[pg.n]) R.figOf[pg.n] = (async function () { var q = { n: pg.n, text: pg.text }; try { await R.chk(q); } catch (e) {} return { imageBlob: q.imageBlob || null, fig: !!q.fig }; })();
    var f = await R.figOf[pg.n];
    if (f.imageBlob) { pg.imageBlob = f.imageBlob; pg.fig = f.fig; }
    return pg;
  }
  /* the tail check's short question: would this page's writer skip it? "" = it has something to learn, or nobody answered
     (then the page is simply written in its turn). Its small cost counts toward the cap like any other call. */
  async function skipAsk(R, n, sig, again) {
    if (R.done[n]) return R.done[n].skip || "";
    if ((sig && sig.aborted) || !E.skipPass || R.spent + READ_EST > R.cap) return "";
    var u = 0, why = "";
    try { var r = await E.skipPass({ page: await pageOf(R, n), title: R.title, rep: R.rep, signal: sig, fresh: !!again }); u = (r.usage && r.usage.usd) || 0; why = r.skip || ""; }
    catch (e) { u = (e && e.usage && e.usage.usd) || 0; }
    R.spent += u; R.probeUsd = (R.probeUsd || 0) + u;
    return why;
  }
  /* ======================= 12/10 owner 5차: 쪽마다 하이쿠 다섯 번 (해부 → 설계 → 줄거리 점검 → 집필 → 검수) =======================
     "위 채팅에서 내가 말한것들 다시 검토해서 반영하도록 엔진 하이쿠 에이전트 기법 설계해줘" · "매번 설계하게 해야한다니까? 맞춤형으로?"
     One writer per page did everything in one answer; the judges' reports named what that costs (an incident that fits any
     concept, a story that contradicts itself, terms nobody explained). Now each page goes through five small calls, each
     with one job: ① 해부 reads the page into a card (or says skip), ② 설계 designs this page's own incident and scenes,
     ②b 줄거리 점검 walks through the design and mends holes, ③ 집필 writes the story from the design, ④ 검수 checks it
     against the page and patches it. About 9원 a page in all (the cap stays 10원).
     - kept: what a finished step made stays when a later step fails, so a retry starts where it broke (a wrong sum is
       sent back to the writer only).
     - a failed plot check or edit never fails the page: the design or the story stays as it was.
     - 12/10 owner, the same day: the chain is OFF in the app (five calls in a row took four minutes before the first
       short). ?chain=1 or TG_TEST.chain turns it on for comparing; the one-call writer is the default again. */
  function chainOn() { return !!(E.readPass && E.designPass && E.plotPass && E.writePass && E.editPass) && (/[?&]chain=1/.test(String(location.search || "")) || !!(W.TG_TEST && W.TG_TEST.chain)); }
  /* the first picture part of the page just before this one (when its story is known): this page opens with another part */
  function opensOf(R, n) {
    var i = R.nums.indexOf(n);
    for (var j = i - 1; j >= 0 && j >= i - 3; j--) { var v = R.done[R.nums[j]]; if (v && v.data && v.data.scenes && v.data.scenes[0] && v.data.scenes[0].v) return [v.data.scenes[0].v.type]; if (v && v.data) return []; }
    return [];
  }
  var CHAIN_STEPS = { read: "① 쪽 해부", design: "② 썰 설계", plot: "② 줄거리 점검", write: "③ 썰 집필", edit: "④ 검수" };
  async function chainPage(R, n, pg, x, sig, fresh, fix, kept) {
    var usd = 0;
    var took = function (r) { usd += (r && r.usage && r.usage.usd) || 0; return r; };
    var step = function (k) {
      var m = "p." + pn(n) + " " + CHAIN_STEPS[k];
      dbgSay()(m);
      R.step = R.step || {}; R.step[n] = k;
      if (R.say && R.want[n]) { try { R.say(m + " 중"); } catch (e) {} }
    };
    var out = function (o) { o.page = n; o.usage = { usd: usd }; o.chain = { holes: kept.holes || [], mended: !!kept.mended, issues: kept.issues || [], edited: kept.edited | 0 }; return o; };
    try {
      if (!kept.card) {
        step("read");
        var a = took(await E.readPass({ page: pg, title: R.title, rep: R.rep, formulas: x.formulas, signal: sig, fresh: fresh }));
        if (a.skip) return out({ skip: a.skip });
        kept.card = a.card;
      }
      if (!kept.design) {
        step("design");
        var d = took(await E.designPass({ page: pg, title: R.title, rep: R.rep, card: kept.card, near: x.near, prior: x.prior, opens: x.opens, signal: sig, fresh: fresh }));
        if (d.skip) return out({ skip: d.skip });
        step("plot");
        var p = took(await E.plotPass({ page: pg, rep: R.rep, card: kept.card, design: d.design, opens: x.opens, signal: sig, fresh: fresh }));
        kept.design = p.design || d.design; kept.holes = p.holes || []; kept.mended = !!p.changed;
      }
      step("write");
      var w = took(await E.writePass({ page: pg, title: R.title, rep: R.rep, card: kept.card, design: kept.design, near: x.near, prior: x.prior, learned: x.learned, signal: sig, fresh: fresh, fix: fix }));
      if (w.skip) return out({ skip: w.skip });
      step("edit");
      var e = took(await E.editPass({ page: pg, title: R.title, rep: R.rep, card: kept.card, data: w.data, signal: sig, fresh: fresh }));
      kept.issues = e.issues || []; kept.edited = e.changed | 0;
      return out({ data: e.data || w.data });
    } catch (err) {
      /* what the finished steps of this try cost travels with the error (writePage counts it) */
      var mine = (err && err.usage && err.usage.usd) || 0;
      if (err && typeof err === "object") { try { err.usage = { usd: usd + mine }; } catch (e2) {} }
      throw err;
    }
  }
  async function writePage(R, n, sig) {
    if (sig && sig.aborted) throw { code: "cancelled" };
    if (R.spent + READ_EST > R.cap) throw { code: "budget" };
    var pg = await pageOf(R, n);
    var i = R.nums.indexOf(n);
    var near = { prev: i > 0 ? headOf(R.text[pn(R.nums[i - 1])], R.rep) : "", next: i >= 0 && i + 1 < R.nums.length ? headOf(R.text[pn(R.nums[i + 1])], R.rep) : "" };
    var fk = R.pid + ":p" + n, usd = 0, fix = "", kept = {}, rl = 0;
    for (var t = 0; ; t++) {
      try {
        /* headlines the series already has (nearest pages first), so this page picks another incident and stage */
        var prior = Object.keys(R.done).map(Number).filter(function (k) { return k !== n && R.done[k] && R.done[k].data && !R.done[k].data.brief; })
          .sort(function (x, y) { return Math.abs(x - n) - Math.abs(y - n); }).slice(0, 8)
          .map(function (k) { var d = R.done[k].data; var h = clip(flat([d.hook, d.title].filter(Boolean).join(" · ")), 34); return h && d.quiz && d.quiz.q ? h + " (문제: " + clip(flat(d.quiz.q), 40) + ")" : h; }).filter(Boolean);
        /* what earlier pages already taught (nearest earlier page first, one per concept): the same easy words, and a name for what an exercise page computes */
        var seenName = {}; var learned = [];
        Object.keys(R.done).map(Number).filter(function (k) { return k < n && R.done[k] && R.done[k].data && R.done[k].data.name && !R.done[k].data.brief; })
          .sort(function (x, y) { return y - x; })
          .forEach(function (k) { var d = R.done[k].data, key = flat(d.name); if (seenName[key] || learned.length >= 6) return; seenName[key] = 1; learned.push(clip(key + (d.easy ? " = " + flat(d.easy) : ""), 48)); });
        /* formulas earlier pages taught (nearest earlier page first), so an exercise page solves with the textbook's own formula */
        var seenF = {}; var formulas = [];
        Object.keys(R.done).map(Number).filter(function (k) { return k < n && R.done[k] && R.done[k].data && Array.isArray(R.done[k].data.formulas); })
          .sort(function (x, y) { return y - x; })
          .forEach(function (k) { R.done[k].data.formulas.forEach(function (f) { var key = flat(f).replace(/\s+/g, ""); if (!key || seenF[key]) return; seenF[key] = 1; formulas.push(clip(flat(f), 60)); }); });
        /* formula pick v2: the 10 nearest, then up to 6 older ones that name at least two things this page's text also names (a long PDF's exercise page reaches back for them) */
        if (formulas.length > 10) {
          var body = String(pg.text || ""), older = formulas.slice(10).map(function (f, i) {
            var hit = 0; f.split(/[=+−×÷\-–\/*()\s,·:]+/).forEach(function (w) { if (w.length >= 2 && !/^\d+$/.test(w) && body.indexOf(w) >= 0) hit++; });
            return { f: f, hit: hit, i: i };
          }).filter(function (o) { return o.hit >= 2; }).sort(function (x, y) { return y.hit - x.hit || x.i - y.i; }).slice(0, 6).map(function (o) { return o.f; });
          formulas = formulas.slice(0, 10).concat(older);
        }
        var fresh = !!FAILED[fk] || t > 0;
        /* 12/10 "첫 쇼츠는 진짜 순식간에": the answer is read while it is written (onPart). When this page's first scenes
           are already on the reader's screen (an early deck is out: FILL), the story is CONTINUED from them: after a
           broken stream or a reload the scenes that were shown stay and only the rest is asked for. */
        var F0 = fillOf(R, n), open0 = F0 && !F0.done ? F0 : null;
        var given = open0 && open0.raw && open0.raw.scenes && open0.raw.scenes.length ? { head: open0.raw.head || {}, scenes: open0.raw.scenes, slots: open0.slots } : null;
        R.at = R.at || {}; R.at[n] = Date.now();
        epRun(R, n);
        var r = chainOn() ? await chainPage(R, n, pg, { near: near, prior: prior, learned: learned, formulas: formulas, opens: opensOf(R, n) }, sig, fresh, fix, kept)
          : await E.pagePass({ page: pg, title: R.title, seed: R.seed, near: near, prior: prior, learned: learned, formulas: formulas, rep: R.rep, signal: sig, fresh: fresh || !!open0, fix: given ? "" : fix, focus: (R.focus && R.focus[n]) || null,
            given: given, slots: open0 && !given ? open0.slots : 0, onPart: partFn(R, n), taken: function () { var F = fillOf(R, n); return !!F && !F.done; } });
        delete FAILED[fk];
        var mine = (r.usage && r.usage.usd) || 0;
        r.usd = usd + mine;
        R.spent += mine;
        /* 12/16 (실제 PDF 시험): a concept the counter found on this page came back as "표지/목차" from its writer and was
           lost ("훈련(Training)"). A page with a counted concept is asked once more, fresh, before a skip is believed. */
        if (r.skip && R.focus && R.focus[n] && t === 0 && !(sig && sig.aborted) && !/목차|학습\s*목표|표지|개요|일정|agenda|contents/i.test(String(r.skip))) { usd += mine; dbgSay()("p." + pn(n) + " 「" + clip(R.focus[n].name || "", 16) + "」을 건너뛰겠다고 해서 한 번 더 써요"); continue; }
        earlyEnd(R, n);
        var F1 = fillOf(R, n);
        if (F1 && !F1.done && r.data) { fillDone(R, F1, r); r.given = true; }
        return r;
      } catch (e) {
        var u = (e && e.usage && e.usage.usd) || 0; usd += u; R.spent += u;
        var code = String((e && e.code) || "").toLowerCase();
        var F2 = fillOf(R, n), open2 = F2 && !F2.done ? F2 : null;
        if (!open2) earlyDrop(R, n);   /* nobody was shown this try's scenes: the next try starts clean */
        /* ten writers at once can meet the sampler's rate limit: wait and ask again (four times, longer each time),
           without counting it as a failed try */
        if (code === "rate_limited" && rl < 4 && !(sig && sig.aborted)) { rl++; t--; dbgSay()("p." + pn(n) + " 요청이 몰려 " + (3 * rl) + "초 뒤 다시 써요"); await new Promise(function (res) { setTimeout(res, 3000 * rl + Math.round(Math.random() * 1500)); }); continue; }
        /* a story that is on screen gets one more try than a story nobody has seen */
        if (isCancel(e) || t >= (open2 ? 2 : 1) || NO_RETRY.test(code)) { if (!isCancel(e)) FAILED[fk] = 1; earlyEnd(R, n); if (open2) fillFail(R, open2, e); throw e; }
        fix = code === "bad_math" ? String(e.message || "") : "";
        dbgSay()("p." + pn(n) + (open2 ? " 이어 쓰는 중 (" + open2.got + "/" + open2.slots + "장면까지 나감)" : " 다시 쓰는 중") + (fix ? " · 계산이 맞지 않음: " + clip(fix, 40) : ""));
        if (open2) await new Promise(function (res) { setTimeout(res, 900 * (t + 1)); });
      }
    }
  }
  /* the page's writer has started: its place in the series says "쓰는 중" (it said "대기" until the app asked for the page) */
  function epRun(R, n) {
    var meta = R.meta; if (!meta || !LIVE || LIVE.pid !== R.pid || !LIVE.eps) return;
    var i = -1; (meta.eps || []).forEach(function (ep, j) { if (epU(ep) === n) i = j; });
    if (i >= 0 && LIVE.eps[i] && (LIVE.eps[i].st || "wait") === "wait") epState(i, "run");
  }
  /* what a finished page tells the series: its concept (wait screen, coverage, game words) or that it was skipped */
  function noteDone(R, n, r) {
    var meta = R.meta; if (!meta || !r) return;
    var i = -1; (meta.eps || []).forEach(function (ep, j) { if (epU(ep) === n) i = j; });
    var id = "q" + n + "_c1", woke = false;
    var drop = function () { var k = -1; meta.plan.concepts.forEach(function (c, j) { if (c.id === id) k = j; }); if (k >= 0) meta.plan.concepts.splice(k, 1); };
    if (r.skip) {
      meta.skips = meta.skips || {}; meta.skips[n] = r.skip;
      drop();   /* a name told early by a try that failed */
      if (i >= 0) { meta.eps[i].skip = r.skip; meta.eps[i].ids = []; meta.eps[i].title = "p." + pn(n) + " · " + clip(r.skip, 14); woke = true; }
    } else if (r.data && r.data.brief) {
      /* a contents page: a brief card, not a concept (nothing for the game, nothing in "오늘 배울 것") */
      drop();
      if (i >= 0) { meta.eps[i].brief = 1; meta.eps[i].ids = []; meta.eps[i].title = "p." + pn(n) + " · " + clip(flat(r.data.name || "목차"), 14); woke = true; }
    } else if (r.data) {
      var d = r.data;
      var c0 = meta.plan.concepts.filter(function (c) { return c.id === id; })[0];
      var hk = flat([d.hook, d.title].filter(Boolean).join(" "));
      if (!c0) {
        /* 12/10: the name alone is enough to tell (a writer names its concept before it writes the story) */
        meta.plan.concepts.push({ id: id, u: n, name: d.name, pages: [pn(n)], what: d.easy || "", keep: d.keep || "", hook: hk, weight: 2 });
        meta.plan.concepts.sort(function (a, b) { return (a.u != null ? a.u : a.pages[0]) - (b.u != null ? b.u : b.pages[0]); });
        gameWords([{ name: d.name, keep: d.keep, what: d.easy }]);
      } else {
        /* told early, when only the name or the first scene was written: the easy line and the line to keep come with the ending */
        var ch = false;
        if (d.name && c0.name !== d.name) { c0.name = d.name; ch = true; }
        if ((d.easy || d.keep) && (c0.what !== (d.easy || "") || c0.keep !== (d.keep || ""))) { c0.what = d.easy || ""; c0.keep = d.keep || ""; ch = true; }
        if (hk && c0.hook !== hk) c0.hook = hk;
        if (ch) gameWords([{ name: c0.name, keep: c0.keep, what: c0.what }]);
      }
      if (i >= 0) { meta.eps[i].ids = [id]; meta.eps[i].title = clip(flat(d.name), 26); if (meta.eps[i].brief) delete meta.eps[i].brief; }
    }
    if (LIVE && LIVE.pid === R.pid && LIVE.eps && i >= 0 && LIVE.eps[i]) { LIVE.eps[i].title = meta.eps[i].title; LIVE.eps[i].ids = meta.eps[i].ids || []; liveSet({ plan: meta.plan }); }
    if (woke) wakeReaders();
  }
  /* 12/9: a page that sets a problem (numbers and a question, no worked answer) is solved with formulas that EARLIER
     pages taught, most of them right before it (a chapter ends: summary, then exercises). With five writers at once
     such a page used to be written next to its summary page, without those formulas. So its writer waits until the
     teaching pages before it that are being written have finished, and gets everything they taught.
     - Only read-ahead pages wait. A page somebody asked for is written at once (in reading order the pages before
       it are finished by then anyway).
     - Pages that wait never wait for each other, so a wrong guess costs one round at most. */
  var ASKS = /(?:계산|작성|구|답|풀이|설명|비교|추정|결정|판단|분석|산출|도출|증명|서술|기술|완성)하(?:라|시오|세요|여라|여\s*보자|여\s*보라)|(?:구|풀|쓰|고르|채우|밝히|보이|나타내)(?:시오|어라|라\.|세요\.|어\s*보자|어\s*보라)|얼마(?:인가|일까|인지|입니까)|무엇(?:인가|일까|입니까)|연습\s*문제|예제\s*\d|문제\s*\d|\b(?:calculate|compute|determine|prepare|construct|solve|find the|what (?:is|are|was|were)|how (?:much|many))\b|\b(?:exercise|problem|question)s?\s*\d/i;
  function needsEarlier(R, n) {
    R.asks = R.asks || {};
    if (R.asks[n] == null) {
      var t = String(R.text[pn(n)] || "");
      try { if (E.pageText) t = E.pageText({ text: t }, R.rep || new Set()); } catch (e) {}
      /* a question, or bare data: many numbers and not one formula of its own (a line with = and + − × ÷) */
      var big = (t.match(/\d[\d,]*(?:\.\d+)?/g) || []).filter(function (x) { return x.replace(/\D/g, "").length >= 2; }).length;
      var own = t.split("\n").some(function (l) { return l.indexOf("=") >= 0 && /[+−×÷]/.test(l); });
      R.asks[n] = ASKS.test(t) || (big >= 8 && !own) ? 1 : 0;
    }
    return !!R.asks[n];
  }
  function ready(R, it) {
    if (it.probe || R.want[it.n] || !needsEarlier(R, it.n)) return true;
    for (var k in R.job) { k = +k; if (k < it.n && !R.done[k] && !needsEarlier(R, k)) return false; }
    return true;
  }
  /* which waiting page goes first: a short tail question, then an asked page, then a page of the tail check (last page first), then the lowest page */
  function sooner(R, a, b) {
    if (!a.probe !== !b.probe) return !!a.probe;
    var ua = urgentOf(R, a) ? 0 : 1, ub = urgentOf(R, b) ? 0 : 1;
    if (ua !== ub) return ua < ub;
    var wa = R.want[a.n] ? 0 : 1, wb = R.want[b.n] ? 0 : 1;
    if (wa !== wb) return wa < wb;
    var ta = R.tail && R.tail[a.n] ? 1 : 0, tb = R.tail && R.tail[b.n] ? 1 : 0;
    if (ta !== tb) return ta < tb;
    return ta ? a.n > b.n : a.n < b.n;
  }
  /* a story whose first scenes are on the reader's screen and that is taken up again ("다시 쓰기", a reload, a page the
     reader opened): the reader is looking at it now, so it goes first and never waits behind pages written ahead
     (one writer more than usual may run for it) */
  function urgentOf(R, it) { return !it.probe && !!(R.urgent && R.urgent[it.n]); }
  function pump(R) {
    while (R.q.length) {
      var bi = -1;
      for (var i = 0; i < R.q.length; i++) if (ready(R, R.q[i]) && (bi < 0 || sooner(R, R.q[i], R.q[bi]))) bi = i;
      if (bi < 0) break; /* only pages waiting for an earlier page are left: the page that finishes pumps again */
      if (R.lanes >= lanesOf(R) + (urgentOf(R, R.q[bi]) ? 1 : 0)) break;
      var it = R.q.splice(bi, 1)[0];
      R.lanes++;
      (function (it) {
        (it.probe ? skipAsk(R, it.n, it.sig, it.again).then(function (v) { it.res(v); }, function () { it.res(""); })
          : writePage(R, it.n, it.sig).then(function (v) { R.done[it.n] = v; if (v && v.data && !v.data.brief) { if (R.at && R.at[it.n]) (R.took = R.took || []).push(Date.now() - R.at[it.n]); R.storyDone = true; if (!R.sceneOut) { R.sceneOut = true; holdWake(R, "scene"); } } try { noteDone(R, it.n, v); } catch (e) {} it.res(v); }, function (e) { delete R.job[it.n]; it.rej(e); }))
          .then(function () { R.lanes--; if (!it.probe && R.urgent) delete R.urgent[it.n]; pump(R); });
      })(it);
    }
  }
  function askSkip(R, n, again) {
    return new Promise(function (res) { R.q.push({ n: n, probe: 1, again: !!again, res: res, sig: R.signal }); pump(R); });
  }
  function readPage(R, n, prio) {
    if (prio) R.want[n] = 1;
    if (R.done[n]) return Promise.resolve(R.done[n]);
    if (R.job[n]) { if (prio) pump(R); return R.job[n]; }
    var p = new Promise(function (res, rej) { R.q.push({ n: n, res: res, rej: rej, sig: R.signal }); });
    p.catch(function () {});
    R.job[n] = p;
    pump(R);
    return p;
  }
  /* the gate: how many real stories (written or being written) the material has so far, counted from its start */
  function gateOpen(R) { return !!(R.gateOff || UNLOCK[R.pid]); }
  function gateRoom(R) {
    var real = 0;
    for (var j = 0; j < R.nums.length; j++) { var m = R.nums[j], d = R.done[m]; if (d ? !d.skip && !(d.data && d.data.brief) : (R.job[m] && !FAILED[R.pid + ":p" + m])) real++; }
    return GATE_N - real;
  }
  function ahead(R, n) {
    var i = R.nums.indexOf(n), k = 0;
    if (!gateOpen(R)) {
      /* before the gate opens: the first pages of the material, until five real stories are written or on their way */
      var room = gateRoom(R);
      for (var g = 0; g < R.nums.length && room > 0; g++) { var q = R.nums[g]; if (R.done[q] || R.job[q] || FAILED[R.pid + ":p" + q]) continue; room--; readPage(R, q, false); }
      return;
    }
    for (var j = i + 1; j < R.nums.length && k < READ_AHEAD; j++) { var m = R.nums[j]; if (R.done[m]) continue; k++; if (!R.job[m] && !FAILED[R.pid + ":p" + m]) readPage(R, m, false); }
  }
  var UNLOCK = {}, GATE = {};
  try { UNLOCK = JSON.parse(localStorage.getItem("st.tg.unlock") || "{}") || {}; } catch (e) {}
  /* 채널의 "전체 만들기": every story of this material may be written */
  TG.unlockAll = function (id) { if (!id) return; UNLOCK[id] = 1; try { localStorage.setItem("st.tg.unlock", JSON.stringify(UNLOCK)); } catch (e) {} Object.keys(READ).forEach(function (k) { var R = READ[k]; if (R && (R.pid === id || R.sid === id)) { R.gateOff = true; UNLOCK[R.pid] = 1; } }); };
  TG.gateN = GATE_N;
  /* one episode asks to be written. Resolves when it may go; rejects with the app's own BUDGET stop when five real
     shorts are out and this one is beyond them. After the stop every later call is the learner's own (a short that was
     opened, "나머지 이어서 만들기", "전체 만들기") and goes through. */
  async function gatePass(R, k, o) {
    var sid = (o.ctx && o.ctx.sid) || "";
    if (sid) { R.sid = sid; if (UNLOCK[sid]) R.gateOff = true; }
    var G = GATE[R.pid] || (GATE[R.pid] = { in: {}, good: 0, open: 0, closed: false, wake: [] });
    /* the app learns of the stop a moment later; a call it had already lined up in that moment is stopped as well */
    if (!gateOpen(R) && G.closed && !G.in[k] && Date.now() - G.closedAt < 1500) throw new (o.Err || Error)("나머지 편은 눌러서 만들어요", "RATE_LIMITED");
    if (gateOpen(R) || G.closed || G.in[k]) return G;
    for (;;) {
      if (G.good + G.open < GATE_N) { G.in[k] = 1; G.open++; return G; }
      if (G.good >= GATE_N) { G.closed = true; G.closedAt = Date.now(); throw new (o.Err || Error)("나머지 편은 눌러서 만들어요", "RATE_LIMITED"); } /* the code this runner pauses on: "나머지 N편은 눌러서 만들 수 있어요" */
      await new Promise(function (res) { G.wake.push(res); });   /* the five let in are still being written: wait and see */
      if (gateOpen(R)) return G;
    }
  }
  function gateDone(G, k, ok) { if (!G || !G.in[k] || G.in[k] === 2) return; G.in[k] = 2; G.open--; if (ok) G.good++; var w = G.wake; G.wake = []; w.forEach(function (f) { f(); }); }
  /* 12/10 wait screen, the line under the progress bar (the bundle asks ST.eta(run, store) on every render).
     The shell's text promised "보통 1~2분이면 첫 숏폼이 나와요": wrong for the page-by-page writer, whose first short
     comes with its first scene. Afterwards the rest of the file is estimated from how long the stories written so
     far really took (two writers), and the line says that writing goes on while the reader watches. */
  var etaShell = ST.eta;
  ST.eta = function (run, store) {
    if (!LIVE || !LIVE.read || chainOn()) return etaShell ? etaShell.apply(this, arguments) : "";
    if (!((store && store.readyShorts) || 0)) return "첫 장면이 써지는 대로 바로 보여 드려요";
    var R = READ[LIVE.pid];
    if (!R) return "보는 동안 이어서 써요";
    var left = R.nums.filter(function (n) { return !R.done[n]; }).length;   /* shorts, not pages */
    if (!left) return "거의 다 됐어요";
    var tk = R.took || [], per = tk.length ? tk.reduce(function (a, b) { return a + b; }, 0) / tk.length / 1000 : 25;
    var mins = Math.ceil(left * per / Math.max(1, lanesOf(R)) / 60);
    return (mins <= 1 ? "나머지는 1분 안에 끝나요" : "나머지 " + left + "편은 약 " + mins + "분") + " · 보는 동안 이어서 써요";
  };
  function newRead(pid, title, seed, nums, texts, doc, signal) {
    var R = { pid: pid, title: clip(flat(title || ""), 40), seed: seed | 0, nums: nums, text: texts, rep: new Set(), chk: doc ? figChecker(doc) : null, doc: doc || "", job: {}, done: {}, q: [], lanes: 0, want: {}, signal: signal || null, meta: null,
      cap: Math.max(1, nums.length) * USD_PER_PAGE, spent: 0 };
    try { R.rep = E.repeatedLines(nums.map(function (n) { return { n: n, text: texts[n] || "" }; })); } catch (e) {}
    READ[pid] = R;
    return R;
  }
  /* 12/9: lecture slides often end on empty answer sheets or a closing slide; their writers say "skip" as well. So the
     end of the file is checked while the first pages are written: one short question per page (askSkip: "would this
     page be skipped?"), the last page first and then three at a time while everything comes back as a skip.
     A page the short question calls a skip is written at once: its own writer has the last word, and a skip costs
     little (if the writer finds something to learn after all, its story is kept and the check ends there).
     The first page with something to learn ends the check and is NOT written early. It waits for its turn, so
     its writer gets the words and formulas of the pages before it (the exercise pages that close a chapter need them
     most; written first, they had none). TG.plan then leaves out the skips already known at the end, so "N편" counts
     what can really be watched. It never holds the first card back. */
  function probeTail(R, nums, live) {
    var t = nums.length - 1, width = 1, open = 0, over = false;
    R.tail = R.tail || {};
    var rest = function () { if (over && !open) live.settled = true; if (live.wake) live.wake(); };
    (function step() {
      if (over) return;
      if (!live.on || t <= 0) { over = true; return rest(); }
      var batch = [];
      for (var b = 0; b < width && t - b > 0; b++) batch.push(nums[t - b]);
      t -= batch.length; width = 3;
      live.askedAt = Date.now();
      Promise.all(batch.map(function (n) { return askSkip(R, n); })).then(async function (says) {
        if (over) return rest();
        /* from the end: each page called a skip is written now; the first page with something to learn stops the check.
           That answer ends everything, so it is asked for twice: a heading on an empty answer sheet is now and then
           taken for a problem, and then the dead pages at the end would stay in the series */
        var all = true, now = [];
        for (var i = 0; i < batch.length; i++) {
          var why = says[i];
          if (!why) { live.askedAt = Date.now(); why = await askSkip(R, batch[i], true); if (over) return rest(); }
          if (!why) { all = false; break; }
          now.push(batch[i]);
        }
        open += now.length;                    /* counted before step(), so the check cannot settle under them */
        if (all) step(); else over = true;     /* the next short questions queue ahead of this batch's writers */
        now.forEach(function (n) {
          R.tail[n] = 1; live.askedAt = Date.now();
          readPage(R, n, true).then(function (r) { if (!r || !r.skip) over = true; }, function () { over = true; }).then(function () { open--; rest(); });
        });
        rest();
      });
    })();
  }
  /* 12/10 owner: "pdf 1쪽에서 당연히 개념 여러개가 나올때가 많은데 … 그 개념수에 맞게 빠지는 개념 없이 쇼츠를 개수에 맞게
     만들어줘. 매우 중요해." Before the series is laid out, short calls (a few pages each, all at once) count the concepts
     on every page. A page with two or more becomes that many shorts (units, see pn); a page the count did not answer
     in time, or with one concept, is written as one short as before. The first short of a page also takes whatever on
     the page belongs to none of the listed concepts (prompt focusBlock), so nothing on the page is left out. */
  var CONCEPT_CHUNK = 4, CONCEPT_HEAD = 8, CONCEPT_HEAD_WAIT = 8000, CONCEPT_WAIT = 20000, MAX_EPS = 60;
  /* -> {map, head, all}: head settles when the first CONCEPT_HEAD pages are counted (the first story starts then),
     all when every page is (the series is laid out then; the first pages are being written meanwhile) */
  function countConcepts(R, nums, ctx, say) {
    var map = {}, none = Promise.resolve();
    if (!E.conceptPass || !nums.length || chainOn() || /[?&]split=0\b/.test(String(location.search || ""))) return { map: map, head: none, all: none };
    var chunks = [];
    for (var i = 0; i < nums.length; i += CONCEPT_CHUNK) chunks.push(nums.slice(i, i + CONCEPT_CHUNK));
    say("쪽마다 개념을 세는 중 · 개념 하나에 쇼츠 한 편씩 만들어요");
    var T0 = Date.now();
    var calls = chunks.map(function (ch) {
      var pages = ch.map(function (n) { var t = String(R.text[n] || ""); try { if (E.pageText) t = E.pageText({ text: t }, R.rep || new Set()); } catch (e) {} return { n: n, text: t }; });
      return E.conceptPass({ title: R.title, pages: pages, signal: ctx.signal }).then(function (r) {
        R.spent += (r.usage && r.usage.usd) || 0;
        Object.keys(r.map || {}).forEach(function (k) { map[k] = r.map[k]; });
      }, function (e) { console.warn("[StudyTok] 개념 세기 실패 p." + ch.join(","), e); });
    });
    var until = function (ps, ms) { var t = 0; return Promise.race([Promise.all(ps), new Promise(function (res) { t = setTimeout(res, ms); })]).then(function () { clearTimeout(t); }); };
    var all = until(calls, CONCEPT_WAIT).then(function () {
      var many = Object.keys(map).filter(function (k) { return map[k].length > 1; });
      dbgSay()("개념 세기 끝 · " + ((Date.now() - T0) / 1000).toFixed(1) + "초 · 개념이 여럿인 쪽 " + many.length + "개 (" + many.map(function (k) { return "p." + k + "×" + map[k].length; }).join(" ") + ")");
    });
    return { map: map, head: until(calls.slice(0, Math.ceil(CONCEPT_HEAD / CONCEPT_CHUNK)), CONCEPT_HEAD_WAIT), all: all };
  }
  /* the shorts of one page: its own page number alone, or one unit per counted concept */
  function unitsOf(R, map, n) {
    var c = map[n];
    if (!c || c.length < 2) return [n];
    /* 12/18 a page with a story designed ahead (tg/pre1218.js) stays one short: the design already covers the page's concepts,
       and split units would each get the same design */
    try { var PR = window.TG_PRESET; if (PR && typeof PR.find === "function" && PR.find(String(R.text[n] || ""), n)) return [n]; } catch (e) {}
    return c.map(function (nm, j) { var u = unitOf(n, j); R.focus[u] = { name: nm, all: c.slice(), i: j }; return u; });
  }
  /* the first line of a page that is only a contents / agenda / objectives heading ("AGENDA & OBJECTIVES", "목차", "학습목표") */
  var TOC_HEAD = /^(?:[\d.\s]*)(?:agenda|(?:table of )?contents|outline|(?:learning |course |today'?s )?(?:objectives?|goals?|agenda)|agenda (?:&|and) objectives|목\s*차|차\s*례|학습\s*목표|(?:오늘(?:의)?\s*)?(?:배울|학습)\s*(?:내용|것)|강의\s*(?:개요|목표|순서))(?:\s*[:：])?$/i;
  function tocHead(text) {
    var first = String(text || "").split("\n").map(function (l) { return l.trim(); }).filter(Boolean)[0] || "";
    return first.length <= 40 && TOC_HEAD.test(first);
  }
  async function readPlan(pages, range, title, ctx, say) {
    var pid = "p" + Date.now().toString(36) + (hash(title) % 1000);
    var want = range && range.pages ? range.pages : pages.map(function (p) { return p.n; });
    var nums = pages.map(function (p) { return p.n; }).filter(function (n) { return want.indexOf(n) >= 0; });
    if (!nums.length) nums = pages.map(function (p) { return p.n; });
    var texts = {}; pages.forEach(function (p) { texts[p.n] = p.text; });
    /* 12/16 (실제 PDF 시험, Chrome): the AI still counted "AGENDA & OBJECTIVES" as three concepts now and then. A page whose
       title line IS a contents / agenda / objectives heading is no episode at all, decided by code before any call. */
    var tocP = nums.filter(function (n) { return tocHead(texts[n]); });
    if (tocP.length && tocP.length < nums.length) { nums = nums.filter(function (n) { return tocP.indexOf(n) < 0; }); say("p." + tocP.join("·") + " 목차라서 건너뛰어요"); }
    else tocP = [];
    var R = newRead(pid, title, hash(title || "") % 97, nums, texts, ctx.doc || "", ctx.signal);
    var realNums = nums.slice(), cc = countConcepts(R, realNums, ctx, say);
    await cc.head;
    if (ctx.signal && ctx.signal.aborted) throw appErr({ code: "cancelled" }, ctx.Err);
    R.focus = {};
    var units = []; realNums.forEach(function (n, i) { units = units.concat(i < CONCEPT_HEAD ? unitsOf(R, cc.map, n) : [n]); });
    nums = units; R.nums = units; R.cap = Math.max(R.cap, Math.max(1, units.length) * USD_PER_PAGE);
    var meta = { tge: E.version, pid: pid, read: 1, seed: R.seed, plan: { title: clip(flat(title || ""), 30) || "학습 자료", concepts: [], skip: [] }, eps: [], figs: R.chk ? R.chk.out.sent : [], blank: R.chk ? R.chk.out.blank : [], skips: {} };
    tocP.forEach(function (n) { meta.skips[n] = "목차"; });
    R.meta = meta;
    MEM.last = meta;
    say(chainOn() ? "1쪽부터 바로 썰을 만드는 중 (쪽마다 해부 → 설계 → 점검 → 집필 → 검수)" : "1쪽부터 바로 썰을 쓰는 중 (쪽마다 한 번에)");
    R.say = say; /* the asked page's steps show on the wait screen until the plan is handed over */
    /* the tail check (probeTail) asked its short questions beside the first pages; it is off now, so nothing shares
       the line with the first story. An empty page at the end simply becomes a skip when its turn comes. */
    var tailOn = { on: false }, probe = false, T0 = Date.now();
    liveSet({ read: 1, names: [] });
    /* 12/10: the pages in front with little on them (cover, contents, part title) and the first full page after them
       start together (four at most). A skip answer is a few letters, so it takes nothing from the story's speed, and
       the first story no longer waits for one round per empty page. */
    var thinN = 0; while (thinN < Math.min(nums.length, 3) && thinPage(R, nums[thinN])) thinN++;
    R.leadLanes = Math.max(START_LANES, Math.min(4, thinN + 1));
    readPage(R, nums[0], true);
    for (var q0 = 1; q0 <= thinN && q0 < nums.length; q0++) readPage(R, nums[q0], false);
    var first = -1, LEAD = Math.min(nums.length, 8), leadUsd = 0, leadWhy = [];
    for (var i = 0; i < LEAD; i++) {
      var n = nums[i], r = null;
      /* a page with little on it is likely a cover or a contents page: the page after it is asked at the same time, so
         such a page in front costs the first story no time. A full page is written alone, so nothing slows its first scene. */
      if (i + 1 < nums.length && thinPage(R, n)) readPage(R, nums[i + 1], false);
      try { r = await firstOf(R, n, null, true); }
      catch (e) {
        if (i === 0 || isCancel(e) || NO_RETRY.test(String((e && e.code) || "").toLowerCase())) { tailOn.on = false; liveSet({ text: "", failed: true }); if (!isCancel(e)) TG._planFailed = true; throw appErr(e, ctx.Err); }
        first = i; break; /* this page will be asked again as its own episode */
      }
      /* 12/16 owner: "목차에서 쇼츠 만드는 그런거 없애라" (12/11: "목차랑 표지는 아예 만들지 말자"). A contents page in front
         that its writer named as such ({ident:{toc}}) is skipped like a cover: it is no episode, so the first short is
         1편 and the count has no hidden "넘어가요" page in it. */
      if (r.ident && r.ident.toc && !r.early) { if (leadWhy.indexOf("목차") < 0) leadWhy.push("목차"); meta.skips[pn(n)] = "목차"; say("p." + pn(n) + " 건너뜀 · 목차"); continue; }
      /* the page's writer has said what the page is (its concept's name): the series starts here */
      if (r.ident || r.early || !r.skip) { first = i; break; }
      leadUsd += r.usd || 0; r.given = true; if (leadWhy.indexOf(r.skip) < 0) leadWhy.push(r.skip);
      meta.skips[pn(n)] = r.skip;   /* 12/17: a cover in front is no page the series missed ("p.1은 다루지 못했어요" was wrong) */
      say("p." + pn(n) + " 건너뜀 · " + r.skip);
    }
    if (first < 0) {
      if (LEAD >= nums.length) { tailOn.on = false; liveSet({ text: "", failed: true }); throw new (ctx.Err || Error)("이 범위에는 배울 내용이 있는 쪽이 없어요 (표지·목차·빈 쪽뿐이에요). 다른 쪽을 골라 주세요", "BAD_INPUT"); }
      first = LEAD;
    }
    var lead0 = nums[Math.min(first, nums.length - 1)], id0 = (R.ident && R.ident[lead0]) || null;
    if (!R.done[lead0]) R.lead = lead0;
    /* a fresh run: until the first story's first scene is out, no page but the first ones is asked (lanesOf) */
    R.cold = true;
    if (R.done[lead0] && R.done[lead0].data && !R.done[lead0].data.brief) { R.storyDone = true; R.sceneOut = true; }
    nums.forEach(function (n) { if (earlyOf(R, n)) R.sceneOut = true; });
    dbgSay()("첫 쪽 확인 끝 · " + ((Date.now() - T0) / 1000).toFixed(1) + "초 (p." + lead0 + (R.done[lead0] ? "" : id0 && id0.toc ? " · 목차라서 간단히 정리해요" : id0 && id0.name ? " · 개념 「" + clip(id0.name, 16) + "」" : "") + ")" + (R.done[lead0] ? "" : " · 썰은 쓰는 대로 첫 장면부터 보여 줘요"));
    /* the first page is known: the series is laid out now and its pages are written in order */
    R.started = true;
    var tw0 = Date.now();
    while (probe && !tailOn.settled && !(ctx.signal && ctx.signal.aborted) && Date.now() - tw0 < TAIL_WAIT && Date.now() - (tailOn.askedAt || 0) < TAIL_FRESH) {
      await new Promise(function (res) { tailOn.wake = res; setTimeout(res, 250); });
    }
    tailOn.wake = null;
    tailOn.on = false;
    /* every page counted now: the pages nobody has started on are split by their count; a series holds MAX_EPS
       shorts at most (the app keeps no more), so the pages after that become the next range, whole */
    await cc.all;
    var fixedP = {}; nums.forEach(function (u) { if (R.job[u] || R.done[u] || (R.at && R.at[u])) fixedP[pn(u)] = 1; });
    var nn = [];
    realNums.forEach(function (p) { if (fixedP[p]) nums.forEach(function (u) { if (pn(u) === p) nn.push(u); }); else nn = nn.concat(unitsOf(R, cc.map, p)); });
    first = Math.max(0, nn.indexOf(lead0));
    if (nn.length - first > MAX_EPS) {
      var lastP = pn(nn[first + MAX_EPS - 1]);
      if (pn(nn[first + MAX_EPS]) === lastP) lastP = Math.max(pn(nn[first]), lastP - 1);   /* a page's shorts stay together */
      nn = nn.filter(function (u) { return pn(u) <= lastP; });
      if (nn.length - first > MAX_EPS) nn = nn.slice(0, first + MAX_EPS);
    }
    nums = nn; R.nums = nn; R.cap = Math.max(R.cap, Math.max(1, nn.length) * USD_PER_PAGE);
    var last = nums.length - 1, tailCut = 0;
    while (last > first && R.done[nums[last]] && R.done[nums[last]].skip) { var tr = R.done[nums[last]]; if (!tr.given) { leadUsd += tr.usd || 0; tr.given = true; } last--; tailCut++; }
    if (R.probeUsd) { leadUsd += R.probeUsd; R.probeUsd = 0; }
    var epsN = nums.slice(first, last + 1);
    meta.eps = epsN.map(function (n) {
      var f = R.focus[n], ep = { ids: [], pages: [pn(n)], title: f ? clip(f.name, 26) : "p." + pn(n) };
      if (n !== pn(n) || f) { ep.u = n; ep.focus = f; }
      return ep;
    });
    liveSet({ plan: meta.plan, eps: meta.eps.map(function (x) { return { title: x.title, st: "wait", ids: x.ids }; }), pid: pid, figs: meta.figs, range: [] });
    nums.forEach(function (n) { if (R.done[n]) noteDone(R, n, R.done[n]); });
    /* pages still being written whose writer has already said what they are: the wait screen and the series list show it */
    epsN.forEach(function (n) {
      if (R.done[n]) return;
      var e1 = earlyOf(R, n), x = R.ident && R.ident[n];
      if (e1) noteDone(R, n, { data: e1.data });
      else if (x && x.toc) noteDone(R, n, { data: { brief: "toc", name: "목차" } });
      else if (x && x.name) noteDone(R, n, { data: { name: x.name } });
      if (R.at && R.at[n]) epRun(R, n);
    });
    ahead(R, epsN[0]);
    R.say = null;
    TG._planFailed = false;
    bSet(pid, { usd: Math.round(R.cap * 1e6) / 1e6, spent: Math.round(R.spent * 1e6) / 1e6, eps: 0, epUsd: 0 });
    say((first ? "앞의 " + first + "쪽(" + clip(leadWhy.join("·"), 20) + ")은 건너뛰고 p." + pn(epsN[0]) + "부터 시작해요" : "1편부터 바로 보여 드려요 · 나머지 쪽은 뒤에서 계속 써요") + (tailCut ? " · 끝의 " + tailCut + "쪽도 배울 내용이 없어 뺐어요" : ""));
    return { sets: [{ from: pn(epsN[0]), to: pn(epsN[epsN.length - 1]), w: epsN.map(function (n) { return [pn(n)]; }) }], titles: meta.eps.map(function (x) { return x.title; }), concepts: epsN.length, usd: Math.round(leadUsd * 1e6) / 1e6, meta: meta, title: clip(flat(meta.plan.title || ""), 30), after: "" };
  }
  /* after a reload the run state is gone: rebuild it from the saved plan and page texts */
  function reviveRead(meta, o) {
    var saved = ST.getText(o.doc || "") || {}, tx = saved.pages || {}, texts = {};
    Object.keys(tx).forEach(function (n) { texts[+n] = String(tx[n]); });
    var nums = (meta.eps || []).map(epU);
    var R = newRead(meta.pid, (meta.plan && meta.plan.title) || "", meta.seed | 0, nums, texts, o.doc || "", o.signal);
    R.meta = meta; R.started = true;
    R.focus = {}; (meta.eps || []).forEach(function (ep) { if (ep.focus) R.focus[epU(ep)] = ep.focus; });
    R.cap = Math.max(R.cap, Math.max(1, nums.length) * USD_PER_PAGE);
    var b = bGet(meta.pid, meta); if (b) { R.cap = Math.max(R.cap, +b.usd || 0); R.spent = +b.spent || 0; }
    return R;
  }
  /* ======================= 12/10 쓰는 대로 채우기 (owner: "첫 쇼츠는 진짜 순식간에 만들 수 있어야 하는 거 아냐?") =======================
     A page's story is read while it is being written (E.pagePass onPart). The moment its first scene is finished the
     story can be handed to the app as an EARLY deck: the scenes written so far are real cards, the ones still being
     written are "쓰는 중" cards (card.pend), and the quiz (written before the first scene) is already there. The app saves
     that deck and the feed lays out one page per card, so the number of cards never changes afterwards (F.slots).
     The app keeps the deck object it was given (ST.generateEpisode's script) and the feed reads that same object, so
     each scene that arrives is written INTO it (fillApply) and announced with a window 'st-fill' event: a mounted page
     redraws its card. The last page waits for the end of the story (the ending and the line to keep come together).
     - who gets an early deck: the first story of a material, and later a story the reader is about to run into (the
       story before it was read to its last scene) while it is still being written. Every other story is handed over
       whole, as before, so a wrong sum can still be sent back to its writer.
     - FILL[id]: one fill per early deck {slots, got, cards, raw, obj: the bound deck objects, done, running, fail}.
     - a stream that breaks is continued from what was shown (writePage: given). A reload continues the same way from
       this device's record (localStorage st.tg.fill: what the writer wrote, a few KB a story), and without a call
       when the story had finished.
     - a story that cannot be finished shows "다시 쓰기" on its open pages (card.pend = 2). */
  var FILL = {}, FILL_AT = {}, FILL_KEY = "st.tg.fill", FILL_KEEP = 12, EARLY_EST = 0.0015;
  function fillOf(R, n) { var id = FILL_AT[R.pid + ":p" + n]; return (id && FILL[id]) || null; }
  function fillRecs() { try { return JSON.parse(localStorage.getItem(FILL_KEY) || "{}") || {}; } catch (e) { return {}; } }
  function fillSave(F) {
    try {
      var all = fillRecs();
      all[F.id] = { at: Date.now(), pid: F.pid, n: F.n, doc: F.doc, slots: F.slots, pages: F.pages, done: F.done ? 1 : 0, raw: F.raw };
      Object.keys(all).sort(function (a, b) { return (all[b].at || 0) - (all[a].at || 0); }).slice(FILL_KEEP).forEach(function (k) { delete all[k]; });
      localStorage.setItem(FILL_KEY, JSON.stringify(all));
    } catch (e) {}
  }
  /* --- the writer's side: what a page has written so far --- */
  function earlyOf(R, n) { var p = R.early && R.early[n]; return p && p.data && p.data.quiz && p.data.scenes && p.data.scenes.length ? p : null; }
  function earlyDrop(R, n) { if (R.early) delete R.early[n]; }
  function earlyEnd(R, n) { earlyDrop(R, n); if (R.earlyWait) delete R.earlyWait[n]; }
  function earlyReady(R, n) {
    var p = earlyOf(R, n);
    if (p) return Promise.resolve(p);
    return new Promise(function (res) { R.earlyWait = R.earlyWait || {}; (R.earlyWait[n] = R.earlyWait[n] || []).push(res); });
  }
  function earlyMode() { var m = (W.TG_TEST && W.TG_TEST.early) || qs.get("early") || ""; return m === "off" || m === "all" ? m : ""; }
  /* the page's whole result, or {early: part} as soon as its first scene (and its quiz) is written.
     gate: a promise that says when an early deck is wanted (none = at once). */
  function firstOf(R, n, gate, ident) {
    var full = readPage(R, n, true);
    if (chainOn() || R.done[n] || earlyMode() === "off") return full;
    var early = (gate && earlyMode() !== "all" ? gate : Promise.resolve()).then(function () { return earlyReady(R, n); }).then(function (p) { return { early: p }; });
    /* ident: also {ident: {name} | {toc}} the moment the writer has said what the page is (TG.plan waits for no more) */
    return Promise.race(ident ? [full, early, identReady(R, n).then(function (x) { return { ident: x }; })] : [full, early]);
  }
  /* what a page's writer said first: the name of its concept ({name}) or that it is a contents page ({toc}) */
  function identSet(R, n, x) {
    R.ident = R.ident || {}; R.ident[n] = x;
    var w = R.identWait && R.identWait[n];
    if (w) { delete R.identWait[n]; w.forEach(function (f) { try { f(x); } catch (e) {} }); }
  }
  function identReady(R, n) {
    var x = R.ident && R.ident[n];
    if (x) return Promise.resolve(x);
    return new Promise(function (res) { R.identWait = R.identWait || {}; (R.identWait[n] = R.identWait[n] || []).push(res); });
  }
  /* 12/10: the app says "첫 숏폼 준비됐어요" at the first deck it gets and the reader opens the feed there. So in a fresh run
     the first deck handed over is one the reader can read on from:
     - the deck of a skipped page (it has no page in the feed) waits until a deck with cards is out ("real");
     - a contents card waits, a few seconds at most, until the first story's first scene is written ("scene"), so the
       page after it is that story and not the feed's "다 봤어요" page.
     Both waits end by themselves (SKIP_HOLD, BRIEF_HOLD), so nothing can wait for ever. */
  var SKIP_HOLD = 20000, BRIEF_HOLD = 6000;
  function holdFor(R, k, ms) { return new Promise(function (res) { R.hold = R.hold || {}; (R.hold[k] = R.hold[k] || []).push(res); setTimeout(res, ms); }); }
  function holdWake(R, k) { var w = R.hold && R.hold[k]; if (w) { delete R.hold[k]; w.forEach(function (f) { try { f(); } catch (e) {} }); } }
  function sceneOut(R) { if (R.sceneOut) return; R.sceneOut = true; holdWake(R, "scene"); try { pump(R); } catch (e) {} }
  function realOut(R) { if (R.realOut) return; R.realOut = true; holdWake(R, "real"); }
  function partFn(R, n) {
    return function (p) {
      if (!p) return;
      if (p.data) {
        R.early = R.early || {}; R.early[n] = p;
        var w = R.earlyWait && R.earlyWait[n];
        if (w && earlyOf(R, n)) { delete R.earlyWait[n]; w.forEach(function (f) { try { f(p); } catch (e) {} }); }
        var F = fillOf(R, n);
        if (F && !F.done) fillPart(R, F, p);
        /* the first scene of a story is written: from now on a second writer may work (lanesOf) */
        sceneOut(R);
        return;
      }
      var took = R.at && R.at[n] ? " · " + ((Date.now() - R.at[n]) / 1000).toFixed(1) + "초" : "";
      var m = p.toc ? "p." + pn(n) + " 목차를 간단히 정리하는 중" : p.name ? "p." + pn(n) + " 「" + clip(flat(p.name), 16) + "」 썰을 쓰는 중" : p.note ? "p." + pn(n) + " · " + p.note : "";
      var say = (R.sayOf && R.sayOf[n]) || (R.want[n] ? R.say : null);
      if (m && say) { try { say(m); } catch (e) {} }
      if (!p.toc && !p.name) return;
      /* 12/10 owner: "개념은 순식간에 찾게 … 개념 찾아서 게임에 보내고, 썰 작성하고". What the page is goes out the moment its
         writer says it: to whoever waits for the page to be identified (TG.plan ends there), to the wait screen's strip
         and to the game. A contents page is no concept: it only gets its place in the series. */
      var x = p.toc ? { toc: true } : { name: flat(p.name) };
      identSet(R, n, x);
      dbgSay()("p." + pn(n) + (x.toc ? " 목차 쪽으로 확인" : " 개념 찾음 「" + clip(x.name, 16) + "」") + took);
      if (LIVE && LIVE.read && !LIVE.plan && MEM.last && MEM.last.pid === R.pid) {
        /* before the series exists: the strip lists the names as they come */
        if (x.name) {
          var nm = LIVE.names || [];
          if (!nm.some(function (y) { return y.n === n; })) { nm.push({ n: n, name: x.name }); nm.sort(function (a, b) { return a.n - b.n; }); liveSet({ names: nm }); gameWords([{ name: x.name }]); }
        }
      } else if (R.meta && R.started) {
        try { noteDone(R, n, { data: x.toc ? { brief: "toc", name: "목차" } : { name: x.name } }); } catch (e) {}
        epRun(R, n);
      }
    };
  }
  /* little on the page (a cover, a contents page, a part title): only used to decide whether the next page starts beside it */
  function thinPage(R, n) {
    var t = String(R.text[pn(n)] || "");
    try { if (E.pageText) t = E.pageText({ text: t }, R.rep || new Set()); } catch (e) {}
    return t.replace(/\s/g, "").length < 260;
  }
  /* --- the reader's side: has the story before episode k been read to its last scene? (the feed remembers reached cards) --- */
  function prevRead(sid, k, meta) {
    if (k <= 1) return true;
    try {
      for (var j = k - 1; j >= 1; j--) {
        var ep = meta && meta.eps && meta.eps[j - 1];
        if (ep && (ep.skip || ep.brief)) continue;              /* a skipped page or a contents card: no story to have read */
        var d = ST.deckOf ? ST.deckOf(sid, j) : null;
        if (!d) return false;                                   /* not handed over yet: the reader cannot be past it */
        if (d.tge && d.tge.brief) continue;
        var cnt = ST.cardCount ? ST.cardCount(d) : 1;
        if (!cnt) continue;                                     /* a skipped page has no card of its own */
        return (ST.reachedCards ? ST.reachedCards(sid, j) : []).indexOf(cnt - 1) >= 0;
      }
    } catch (e) { return false; }
    return true;                                                /* no story before it: this is the first story of the series */
  }
  var READER_WAIT = [];
  function whenReader(sid, k, meta) {
    if (!sid || prevRead(sid, k, meta)) return Promise.resolve();
    return new Promise(function (res) { READER_WAIT.push({ sid: sid, k: k, meta: meta || null, res: res }); });
  }
  /* asked again when the reader moves and when a page turns out to be a skip or a contents card */
  function wakeReaders() {
    READER_WAIT = READER_WAIT.filter(function (w) { if (prevRead(w.sid, w.k, w.meta)) { try { w.res(); } catch (e) {} return false; } return true; });
  }
  W.addEventListener("st-reader", wakeReaders);
  /* --- cards --- */
  function fillerCard(R, F, d, i, lines, pend) {
    var sh = null;
    try { sh = E.validate([{ kind: "c", c: ["q" + F.n + "_c1"], title: d.title || F.title, hook: d.hook || F.hook || "", scene: { lines: lines }, pal: E.palOf(palN(F.n), R ? R.seed : 0), sn: [i + 1, F.slots], cname: d.name || F.name, ceasy: d.easy || F.easy || "", keep: "", source: { page: F.n } }]).deck.shorts[0]; } catch (e) { sh = null; }
    var c = { k: "concept", p: pn(F.n), title: flat(d.title || F.title || ""), lines: lines.slice(0, 4) };
    if (pend) c.pend = pend;
    if (sh) c.tge = packShort(sh);
    return c;
  }
  var PEND_LINES = ["다음 장면을 쓰는 중"];
  /* the story so far as a deck of exactly F.slots cards: the written scenes, then "쓰는 중" cards. Until the story is
     whole its last page stays open, so the ending never changes under the reader. */
  function fillCards(R, F, d, whole) {
    var deck = readDeck(R, F.n, d, F.pages, F.slots), cs = deck.cards;
    if (whole) {
      if (cs.length > F.slots) cs = cs.slice(0, F.slots - 1).concat([cs[cs.length - 1]]);
      for (var j = cs.length; j < F.slots; j++) cs.push(fillerCard(R, F, d, j, ["여기까지가 이 쪽의 썰", "(다음 쪽으로 넘어감)"], 0));
    } else {
      cs = cs.slice(0, Math.max(1, F.slots - 1));
      for (var i = cs.length; i < F.slots; i++) cs.push(fillerCard(R, F, d, i, PEND_LINES, F.fail ? 2 : 1));
    }
    deck.cards = cs;
    return deck;
  }
  function takeFill(R, n, p, pages) {
    var key = R.pid + ":p" + n, id = key + ":" + Date.now().toString(36);
    var F = { id: id, pid: R.pid, n: n, doc: R.doc || "", slots: clamp(Math.max(p.slots | 0, p.got | 0, 3), 3, 8), pages: pages && pages.length ? pages.slice() : [pn(n)], got: 0, done: 0, fail: "", running: 1, obj: [], cards: [], raw: p.raw || null, name: "", title: "", hook: "", easy: "" };
    FILL[id] = F; FILL_AT[key] = id;
    return F;
  }
  function earlyDeck(R, F, p) {
    var d = p.data, deck = fillCards(R, F, d, false);
    deck.tge.fill = { id: F.id, pid: F.pid, n: F.n, doc: F.doc, slots: F.slots };
    F.name = d.name || ""; F.title = d.title || ""; F.hook = d.hook || ""; F.easy = d.easy || ""; F.raw = p.raw || F.raw;
    F.cards = ST.normalizeDeck(deck, F.pages).cards;
    F.got = F.cards.filter(function (c) { return c && !c.pend; }).length;
    fillSave(F);
    return deck;
  }
  function fillApply(F, obj) {
    if (!obj || !Array.isArray(obj.cards)) return;
    for (var i = 0; i < F.slots; i++) if (F.cards[i] && obj.cards[i] !== F.cards[i]) obj.cards[i] = F.cards[i];
    if (!F.final) return;
    var fd = F.final;
    obj.cards.length = F.slots;
    obj.title = fd.title; obj.hook = fd.hook;
    if (fd.next) obj.next = fd.next;
    if (fd.quiz && fd.quiz.length && JSON.stringify(obj.quiz || []) !== JSON.stringify(fd.quiz)) obj.quiz = fd.quiz;
    obj.tge = fd.tge;
    if (fd.usd) obj.usd = fd.usd;
    if (fd.model) obj.model = fd.model;
  }
  function fillPush(F) {
    F.obj.forEach(function (o) { try { fillApply(F, o); } catch (e) {} });
    try { W.dispatchEvent(new CustomEvent("st-fill", { detail: { id: F.id, n: F.n, got: F.got, slots: F.slots, done: !!F.done, fail: F.fail || "", objs: F.obj.slice() } })); } catch (e) {}
    if (LIVE && LIVE.pid === F.pid) liveSet({});   /* the wait screen's strip shows how far the story is written */
  }
  /* one more scene is written */
  function fillPart(R, F, p) {
    if (!p || !p.data || F.done) return;
    var cards;
    F.fail = ""; F.running = 1;
    try { cards = ST.normalizeDeck(fillCards(R, F, p.data, false), F.pages).cards; } catch (e) { return; }
    var ch = false;
    for (var i = 0; i < F.slots; i++) {
      var a = F.cards[i], b = cards[i];
      if (!b || (b.pend && a && !a.pend)) continue;               /* a page that was filled is never emptied again */
      if (!a || JSON.stringify(a) !== JSON.stringify(b)) { F.cards[i] = b; ch = true; }
    }
    F.raw = p.raw || F.raw; F.name = p.data.name || F.name; F.title = p.data.title || F.title; F.hook = p.data.hook || F.hook; F.easy = p.data.easy || F.easy;
    F.got = F.cards.filter(function (c) { return c && !c.pend; }).length;
    fillSave(F);
    if (ch) fillPush(F);
  }
  /* the story is whole */
  function fillDone(R, F, r) {
    var nd;
    try { nd = ST.normalizeDeck(fillCards(R, F, r.data, true), F.pages); } catch (e) { fillFail(R, F, e); return; }
    nd.model = "claude-haiku-5-5"; nd.usd = Math.round((r.usd || 0) * 1e6) / 1e6;
    F.final = nd; F.cards = nd.cards; F.got = F.slots; F.done = 1; F.running = 0; F.fail = ""; F.raw = r.raw || F.raw;
    fillSave(F); fillPush(F);
    if (R) { try { bSet(R.pid, { usd: Math.round(R.cap * 1e6) / 1e6, spent: Math.round(R.spent * 1e6) / 1e6, eps: Object.keys(R.done).length, epUsd: Math.round(R.spent * 1e6) / 1e6 }); } catch (e) {} }
    dbgSay()("p." + pn(F.n) + " 남은 장면까지 다 채웠어요 (" + F.slots + "장면)");
    if (R) pump(R);
  }
  function fillFail(R, F, e) {
    F.running = 0;
    if (isCancel(e)) { fillSave(F); return; }                     /* stopped, not failed: the next visit goes on writing */
    F.fail = String((e && e.code) || "fail");
    F.cards = F.cards.map(function (c) { return c && c.pend ? Object.assign({}, c, { pend: 2 }) : c; });
    fillPush(F);
    dbgSay()("p." + pn(F.n) + " 남은 장면을 쓰지 못했어요 (" + F.fail + ") · 그 장면에서 '다시 쓰기'를 누르면 이어서 써요");
  }
  function fillMeta(F) {
    var m = null;
    try { m = (ST.getText(F.doc) || {}).plan || null; } catch (e) {}
    if (m && m.pid === F.pid && m.read) return m;
    if (MEM.last && MEM.last.pid === F.pid) return MEM.last;
    return null;
  }
  /* what the cards themselves say when this device has no record of the story (storage was cleared): enough to go on from */
  function rawFromCards(obj, F) {
    try {
      var scenes = [], head = {};
      obj.cards.forEach(function (c) { if (!c || c.pend || !c.tge || !c.tge.scene) return; scenes.push(c.tge.scene); if (!head.title) { head.title = c.tge.title || ""; head.hook = c.tge.hook || ""; head.name = c.tge.cname || ""; head.easy = c.tge.ceasy || ""; } });
      var q = obj.quiz && obj.quiz[0];
      if (q) head.quiz = { q: q.q, opts: q.choices, a: q.answer, why: q.why || "" };
      return scenes.length ? { head: head, scenes: scenes } : null;
    } catch (e) { return null; }
  }
  function resumeFill(F) {
    if (!F || F.done || F.running) return false;
    var R = READ[F.pid];
    if (!R) { var meta = fillMeta(F); if (meta) { try { R = reviveRead(meta, { doc: F.doc }); } catch (e) { R = null; } } }
    if (!R || !E.pagePass) { fillFail(null, F, { code: "no_plan" }); return false; }
    FILL_AT[R.pid + ":p" + F.n] = F.id;
    F.fail = ""; F.running = 1;
    if (F.cards.some(function (c) { return c && c.pend === 2; })) { F.cards = F.cards.map(function (c) { return c && c.pend ? Object.assign({}, c, { pend: 1 }) : c; }); fillPush(F); }
    /* the story had finished before the reload: its pages are built again from what was written, without a call */
    if (F.recDone && F.raw && F.raw.scenes && F.raw.scenes.length) {
      try {
        var text = String(R.text[pn(F.n)] || "");
        try { if (E.pageText) text = E.pageText({ text: text }, R.rep || new Set()); } catch (e) {}
        var data = E.cleanPage(Object.assign({}, F.raw.head || {}, { scenes: F.raw.scenes }), pn(F.n), text);
        if (data && !data.skip && data.scenes && data.scenes.length) { fillDone(R, F, { data: data, usd: 0, raw: F.raw }); return true; }
      } catch (e) {}
    }
    delete R.done[F.n]; delete R.job[F.n]; delete FAILED[R.pid + ":p" + F.n];
    if (R.signal && R.signal.aborted) R.signal = null;
    /* what the record holds beyond the saved cards (scenes written after the app last saved the deck) is shown at once */
    if (F.raw && F.raw.scenes && F.raw.scenes.length > F.got) {
      try {
        var text2 = String(R.text[pn(F.n)] || "");
        try { if (E.pageText) text2 = E.pageText({ text: text2 }, R.rep || new Set()); } catch (e) {}
        var part2 = E.cleanPage(Object.assign({}, F.raw.head || {}, { scenes: F.raw.scenes }), pn(F.n), text2, null, null, { partial: true });
        if (part2 && !part2.skip && part2.scenes && part2.scenes.length) fillPart(R, F, { data: part2, raw: F.raw });
      } catch (e) {}
    }
    dbgSay()("p." + pn(F.n) + " 남은 장면을 이어서 쓰는 중 (" + F.got + "/" + F.slots + "장면까지 있음)");
    R.urgent = R.urgent || {}; R.urgent[F.n] = 1;   /* the reader is on this story: it does not wait for a free writer */
    readPage(R, F.n, true).catch(function () {});
    return true;
  }
  /* the deck object the app keeps (its saved script) joins its fill: from now on new scenes are written into it.
     Called by the shell when it hands an early deck to the app and by the feed whenever it reads a stored deck. */
  TG.bindFill = function (obj) {
    var f = obj && obj.tge && obj.tge.fill;
    if (!f || !f.id || !Array.isArray(obj.cards)) return null;
    var F = FILL[f.id];
    if (!F) {
      /* after a reload: this device's record says how far the writer got */
      var rec = fillRecs()[f.id] || null;
      F = FILL[f.id] = { id: f.id, pid: f.pid, n: +f.n, doc: f.doc || "", slots: clamp(+f.slots || obj.cards.length, 1, 14), pages: (rec && rec.pages) || (obj.pages && obj.pages.length ? obj.pages.slice() : [pn(+f.n)]), got: 0, done: 0, fail: "", running: 0, obj: [], cards: obj.cards.slice(), raw: (rec && rec.raw) || null, recDone: !!(rec && rec.done && rec.raw), name: "", title: "", hook: "", easy: "" };
      F.got = F.cards.filter(function (c) { return c && !c.pend; }).length;
      if (!F.raw) F.raw = rawFromCards(obj, F);
      var c1 = obj.cards[0]; if (c1 && c1.tge) { F.name = c1.tge.cname || ""; F.title = c1.tge.title || ""; F.hook = c1.tge.hook || ""; F.easy = c1.tge.ceasy || ""; }
      var key = f.pid + ":p" + f.n; if (!FILL_AT[key]) FILL_AT[key] = f.id;
      if (F.recDone) setTimeout(function () { try { resumeFill(F); } catch (e) {} }, 0);
    }
    if (F.obj.indexOf(obj) < 0) { F.obj.push(obj); fillApply(F, obj); }
    return F;
  };
  /* a page of this deck is on (or next to) the screen: a story nobody is writing any more is taken up again */
  TG.fillWant = function (obj) {
    var F = TG.bindFill(obj);
    if (F && !F.done && !F.running && !F.fail) { try { resumeFill(F); } catch (e) {} }
    return F ? { id: F.id, got: F.got, slots: F.slots, done: !!F.done, fail: F.fail || "" } : null;
  };
  TG.fillRetry = function (id) { var F = FILL[id]; if (!F || F.done || F.running) return false; F.fail = ""; return resumeFill(F); };
  TG.fillState = function (id) { var F = FILL[id]; return F ? { id: F.id, n: F.n, got: F.got, slots: F.slots, done: !!F.done, running: !!F.running, fail: F.fail || "", bound: F.obj.length } : null; };

  function sceneWords(sc) { return (sc.lines || []).map(function (l) { return flat(String(l.t || "").replace(/==/g, "")); }).filter(Boolean); }
  function readDeck(R, n, d, pages, S) {
    var brief = !!d.brief, cid = "q" + n + "_c1", ids = brief ? [] : [cid], pal = E.palOf(palN(n), R.seed), pg0 = pn(n), N = S || d.scenes.length, cards = [];
    d.scenes.forEach(function (sc, i) {
      var sh = null;
      try { sh = E.validate([{ kind: "c", c: ids, title: d.title, hook: d.hook || "", scene: sc, pal: pal, sn: [i + 1, N], cname: d.name, ceasy: d.easy || "", keep: i === N - 1 ? d.keep : "", source: { page: pg0 } }]).deck.shorts[0]; } catch (e) { sh = null; }
      if (!sh && !S) return;
      var card = { k: "concept", p: pg0, title: flat(i === 0 ? [d.hook, d.title].filter(Boolean).join(" ") : d.title), lines: sceneWords(sc).slice(0, 4) };
      if (sh) card.tge = packShort(sh);   /* S: the feed already has a page for this scene, so it stays (as plain lines) even when it cannot be drawn */
      cards.push(card);
    });
    /* 12/17 owner ("왜 빼먹어?"): the page as read (picture labels included) rides on its last written scene */
    if (d.facts && d.facts.length) { var lc = cards.filter(function (c) { return c && c.tge; }).pop(); if (lc) lc.tge.facts = d.facts.slice(0, 10); }
    var quiz = [];
    if (d.quiz) {
      var right = d.quiz.opts[d.quiz.a], wrong = d.quiz.opts.filter(function (x, i) { return i !== d.quiz.a; });
      var pk = withAnswer(flat(right), wrong.map(flat), hash(d.quiz.q) || 1);
      if (pk.choices.length >= 2) quiz.push({ q: flat(d.quiz.q), choices: pk.choices, answer: pk.answer, why: flat(d.quiz.why || ""), hint: "", p: pg0 });
    }
    var i0 = R.nums.indexOf(n), nx = null;
    for (var j = i0 + 1; j < R.nums.length && j <= i0 + 3; j++) { var v = R.done[R.nums[j]]; if (v && v.data) { nx = v.data; break; } if (!v || !v.skip) break; }
    var all = ((R.meta && R.meta.plan && R.meta.plan.concepts) || []).map(function (c) { return { id: c.id, name: c.name, pages: c.pages || [], w: 2 }; });
    return {
      v: "tg", title: clip(flat(d.name) + " · " + flat(d.title), 40), hook: clip(flat([d.hook, d.title].filter(Boolean).join(" ")), 60), pages: pages && pages.length ? pages : [pg0], cards: cards, quiz: quiz, ex: false,
      next: nx ? "다음 편: " + clip(flat([nx.hook, nx.title].filter(Boolean).join(" ")), 60) : "",
      tge: brief ? { v: E.version, read: 1, brief: 1, ids: [], cs: [], all: all, world: "", title: R.title, order: "" }   /* a contents card: no concept, no quiz */
        : { v: E.version, read: 1, ids: [cid], cs: [{ id: cid, name: flat(d.name), full: "", what: clip(flat(d.easy || ""), 90), keep: flat(d.keep || ""), def: "", trap: "", w: 2, pages: [pg0] }], all: all, world: "", title: R.title, order: "" }
    };
  }
  async function readEpisode(meta, o, k, say) {
    var R = READ[meta.pid] || reviveRead(meta, o);
    (o.pdfPages || []).forEach(function (p) { if (p && p.text && !R.text[p.n]) R.text[p.n] = String(p.text); });
    if (!R.signal || R.signal.aborted) R.signal = o.signal || null;
    var hit = findEp(meta, k, o.pages || []);
    var n = hit ? epU(hit.ep) : (o.pages || [])[0];
    var live = function (st) { if (LIVE && LIVE.pid === meta.pid && hit) epState(hit.i, st); };
    /* asked again for a page that was already handed over = "다시 만들기": write it fresh */
    if (R.done[n] && R.done[n].given) { delete R.done[n]; delete R.job[n]; FAILED[R.pid + ":p" + n] = 1; delete FILL_AT[R.pid + ":p" + n]; earlyEnd(R, n); if (R.ident) delete R.ident[n]; }
    live("run");
    var x0 = (R.ident && R.ident[n]) || null;
    if (!R.done[n]) say("p." + pn(n) + (x0 && x0.toc ? " 목차를 간단히 정리하는 중" : x0 && x0.name ? " 「" + clip(x0.name, 16) + "」 썰을 쓰는 중" : " 썰을 쓰는 중"));
    R.say = say;
    R.sayOf = R.sayOf || {}; R.sayOf[n] = say;
    /* the whole story, or its first scenes when the reader needs it now: the first story of a material, or the story
       right after one that was read to its last scene */
    var sid = (o.ctx && o.ctx.sid) || "";
    var pr = firstOf(R, n, hit && hit.i > 0 ? whenReader(sid, hit.i + 1, meta) : null);
    ahead(R, n);
    var r;
    try { r = await pr; R.say = null; delete R.sayOf[n]; }
    catch (e) {
      R.say = null; delete R.sayOf[n];
      realOut(R);   /* nothing to wait for any more: the decks behind this one go out */
      if (e && e.code === "budget") { console.info("[StudyTok] 원가 상한에 닿아 이 편은 만들지 않아요"); live("ok"); return budgetDeck(o.pages || [pn(n)]); }
      live(isCancel(e) ? "wait" : "fail");
      throw appErr(e, o.Err);
    }
    if (R.cold && !R.realOut && !(r && r.early)) {
      if (r.skip && hit && hit.i > 0) await holdFor(R, "real", SKIP_HOLD);
      else if (r.data && r.data.brief && !R.sceneOut) { say("첫 썰의 첫 장면을 준비하는 중"); await holdFor(R, "scene", BRIEF_HOLD); }
    }
    var deck;
    if (r && r.early) {
      if (R.done[n]) r = R.done[n];                       /* it finished in the meantime: the whole story */
      else {
        var part = earlyOf(R, n) || r.early, F = fillOf(R, n);
        if (!F || F.done) F = takeFill(R, n, part, o.pages || [pn(n)]);
        say("첫 장면부터 보여 드려요 · 나머지 장면은 이어서 써요");
        deck = earlyDeck(R, F, part);
        try { noteDone(R, n, { data: part.data }); } catch (e) {}
        deck.model = "claude-haiku-5-5";
        deck.usd = EARLY_EST;                             /* the call is still running: the real figure replaces this when the story ends */
        dbgSay()("p." + pn(n) + " 첫 장면을 먼저 넘겼어요 (" + F.got + "/" + F.slots + "장면) · 나머지는 쓰는 대로 채워요");
        live("ok");
        realOut(R);
        return deck;
      }
    }
    var usd = r.given ? 0 : Math.round((r.usd || 0) * 1e6) / 1e6;
    r.given = true;
    try { bSet(meta.pid, { usd: Math.round(R.cap * 1e6) / 1e6, spent: Math.round(R.spent * 1e6) / 1e6, eps: Object.keys(R.done).length, epUsd: Math.round(R.spent * 1e6) / 1e6 }); } catch (e) {}
    if (r.skip) {
      deck = skipDeck({ pages: [pn(n)], skip: r.skip }, o.pages || [pn(n)]);
      deck.cards[0].skipPage = 1; /* the feed does not lay out a skipped page (ST.cardCount) */
    } else {
      say("카드로 옮기는 중");
      deck = readDeck(R, n, r.data, o.pages || [pn(n)]);
      if (!deck.cards.length) { live("fail"); FAILED[R.pid + ":p" + n] = 1; delete R.done[n]; delete R.job[n]; throw appErr({ code: "invalid_json", message: "장면을 그리지 못했어요" }, o.Err); }
    }
    deck.model = usd || r.data ? "claude-haiku-5-5" : "";
    deck.usd = usd;
    live("ok");
    if (!r.skip) realOut(R);
    return deck;
  }

  TG.plan = async function (pdfPages, range, title, ctx) {
    ctx = ctx || {};
    var say = dbgSay(ctx.onMsg);
    var pages = (pdfPages || []).map(function (p) { return { n: p.n, text: String(p.text || "") }; });
    var imgs = (ctx.images || []).map(toBlob).filter(Boolean);
    if (imgs.length) {
      var textLen = pages.reduce(function (a, p) { return a + p.text.replace(/\(사진 자료 \d+장\)/, "").replace(/\s/g, "").length; }, 0);
      if (textLen < 40) pages = imgs.map(function (b, i) { return { n: i + 1, text: "", imageBlob: b }; });
    }
    try { W.StudyTokGame && W.StudyTokGame.reset(); } catch (e) {}
    liveSet({ title: title, text: "", plan: null, eps: [], t0: Date.now(), figs: [], range: pages.map(function (p) { return p.n; }) });
    if (E.LIGHT && !imgs.length && E.pagePass) return readPlan(pages, range, title, ctx, say);
    if (E.LIGHT && !imgs.length && pages.length > 1 && E.planPass) return planStream(pages, range, title, ctx, say);
    var fx = { figs: [], blank: [], sent: [] };
    if (ctx.doc && !imgs.length) {
      say("쪽마다 그림이 많은지 살펴보는 중");
      try { fx = await prepFigures(ctx.doc, pages, say, ctx.signal); } catch (e) { console.warn("[StudyTok] 그림 쪽을 살피지 못했어요", e); }
      liveSet({ figs: fx.sent, figsAll: fx.figs, blank: fx.blank });
    }
    say("AI가 자료 전체를 읽고, 이 자료만을 위한 그림을 설계하는 중" + (fx.sent.length ? " · 그림 쪽 " + fx.sent.length + "개는 사진으로 읽어요" : ""));
    var r;
    try {
      r = await E.planPass({
        pages: pages, title: title, signal: ctx.signal, fresh: !!TG._planFailed,
        onStatus: function (m) { say(m); },
        onPlan: function (plan, info) {
          if (plan) return;
          liveSet({ text: info.text });
          gameWords(E.streamConcepts ? E.streamConcepts(info.text || "") : []);
          var n = (String(info.text).match(/"name"\s*:/g) || []).length;
          if (n && !info.parts) say("개념 " + n + "개째 설계하는 중"); /* 쪽별 설계는 엔진이 "쪽별 설계 k/N 끝"을 띄운다 */
        }
      });
    } catch (e) { liveSet({ text: "", failed: true }); if (!isCancel(e)) TG._planFailed = true; throw appErr(e, ctx.Err); }
    var plan = r.plan;
    var pid = "p" + Date.now().toString(36) + (hash(title) % 1000);
    CTX[pid] = r.ctx;
    var rangeN = (range && range.pages ? range.pages : pages).length;
    var budget = { usd: Math.round(rangeN * USD_PER_PAGE * 1e6) / 1e6, krw: rangeN * KRW_PER_PAGE, plan: (r.usage && r.usage.usd) || 0 };
    var eps = groupEpisodes(plan, range && range.pages ? range.pages : pages.map(function (p) { return p.n; }));
    var fitN = E.LIGHT ? Math.floor(Math.max(0, budget.usd - budget.plan) / EP_EST) : Infinity; /* ?full=1 (비교용)은 상한 없음 */
    var before = eps.filter(function (x) { return !x.skip && !x.miss; }).length;
    if (fitN < before) { fitEpisodes(eps, fitN); console.info("[StudyTok] 원가 상한 " + budget.krw + "원: 숏폼 " + before + "편 → " + eps.filter(function (x) { return !x.skip && !x.miss; }).length + "편"); }
    if (E.LIGHT) bSet(pid, { usd: budget.usd, spent: budget.plan, eps: 0, epUsd: 0 });
    liveSet({ plan: plan, eps: eps.map(function (x) { return { title: x.title, st: "wait", ids: x.ids }; }), pid: pid });
    gameWords(plan.concepts);
    /* the chosen range is already small (about 11 pages), so all of its episodes are one set: they are written one after
       another without a "다음 세트" tap; the next range is offered at the end ("35쪽부터 이어서") */
    var allP = []; eps.forEach(function (x) { allP = allP.concat(x.pages); });
    var sets = eps.length ? [{ from: Math.min.apply(null, allP), to: Math.max.apply(null, allP), w: eps.map(function (x) { return x.pages; }) }] : [];
    var meta = { tge: E.version, pid: pid, budget: E.LIGHT ? budget : undefined, plan: compactPlan(plan), eps: eps.map(function (x) { var o = { ids: x.ids, pages: x.pages, title: x.title }; if (x.skip) o.skip = x.skip; if (x.miss) o.miss = 1; return o; }), figs: fx.figs, blank: fx.blank };
    MEM.last = meta;
    var nSkip = eps.filter(function (x) { return x.skip; }).length;
    say("개념 " + plan.concepts.length + "개 · " + eps.length + "편으로 나눴어요" + (nSkip ? " (넘어가는 쪽 " + nSkip + "개)" : ""));
    TG._planFailed = false;
    var after = plan.material && plan.material.goal ? clip(flat(plan.material.goal), 80) : plan.concepts.length ? clip(plan.concepts.slice(0, 3).map(function (c) { return c.name; }).join(", ") + (plan.concepts.length > 3 ? " 등 " + plan.concepts.length + "개" : "") + " 개념을 한 줄로 말하기", 80) : "";
    return { sets: sets, titles: eps.map(function (x) { return x.title; }), concepts: plan.concepts.length, usd: (r.usage && r.usage.usd) || 0, meta: meta, title: clip(flat(plan.title || ""), 30), after: after };
  };
  var MEM = {};
  var FAILED = {};
  function isCancel(e) { return !!e && (e.code === "cancelled" || e.code === "CANCELLED" || e.name === "AbortError"); }

  function sameList(a, b) { return a && b && a.length === b.length && a.every(function (x, i) { return x === b[i]; }); }
  function findEp(meta, k, pages) {
    var eps = meta.eps || [];
    if (k && eps[k - 1] && sameList(eps[k - 1].pages, pages)) return { ep: eps[k - 1], i: k - 1 };
    for (var i = 0; i < eps.length; i++) if (sameList(eps[i].pages, pages)) return { ep: eps[i], i: i };
    var best = null, bi = -1, bs = 0;
    eps.forEach(function (x, j) { var s = x.pages.filter(function (p) { return pages.indexOf(p) >= 0; }).length; if (s > bs) { bs = s; best = x; bi = j; } });
    return best ? { ep: best, i: bi } : null;
  }

  /* a page with nothing to learn: one calm card, no Claude call, nothing to pay */
  function skipDeck(ep, pages) {
    var p = (ep.pages || pages || [])[0];
    return { title: "p." + p + " · " + clip(ep.skip, 14), hook: "", pages: ep.pages || pages, skip: true, usd: 0, model: "",
      cards: [{ k: "hook", p: p, calm: true, title: "p." + p + " · 넘어가요", lines: ["‘" + clip(ep.skip, 16) + "’ 쪽이라 배울 내용이 없어요", "다음 쪽으로 넘어가요 →"] }], quiz: [] };
  }

  TG.generateEpisode = async function (o) {
    var say = dbgSay(o.onMsg);
    var meta = (o.plan && o.plan.plan ? o.plan : null) || (MEM.last && o.doc && MEM.byDoc && MEM.byDoc[o.doc]) || null;
    if (!meta && MEM.last && LIVE && LIVE.pid === MEM.last.pid) meta = MEM.last;
    var k = (o.ctx && +o.ctx.k) || 0, usd0 = 0;
    if (meta && meta.read && E.pagePass) {
      var Rg = READ[meta.pid] || reviveRead(meta, o), G = await gatePass(Rg, k, o), first5 = !!(G.in[k] === 1);
      for (var tryN = 0; ; tryN++) {
        try {
          var dk = await readEpisode(meta, o, k, say);
          gateDone(G, k, !!(dk && !dk.skip && (dk.cards || []).some(function (c) { return c && c.k === "concept"; })));
          return dk;
        } catch (eg) {
          /* one of the first five: asked again (twice more) before it is given up; a stop by the learner is a stop.
             12/16 red team: any later short gets one more try too (a broken AI answer was the usual failure) */
          var cg = (eg && (eg.code || eg.name)) || "";
          if (tryN < (first5 ? 2 : 1) && !/CANCEL|Abort|BUDGET|RATE_LIMITED|SESSION|NO_|UNAVAIL/i.test(String(cg)) && !(o.signal && o.signal.aborted)) { say("한 번 더 써 보는 중"); await new Promise(function (r2) { setTimeout(r2, 600); }); continue; }
          gateDone(G, k, false);
          throw eg;
        }
      }
    }
    try {
      if (meta && meta.lazy && LAZY[meta.pid]) { /* 1쪽부터 차례로: wait only for this page's own design */
        var L = LAZY[meta.pid], hitL = findEp(meta, k, o.pages || []);
        var n0 = hitL ? hitL.ep.pages[0] : (o.pages || [])[0];
        if (LIVE && LIVE.pid === meta.pid && hitL) epState(hitL.i, "run");
        if (!L.got[n0]) say("p." + n0 + " 설계를 기다리는 중");
        var v = await waitPage(L, n0, o.signal);
        var pl = v.plan;
        if (pl && !pl.concepts.length && pl.skip && pl.skip.length) {
          if (LIVE && LIVE.pid === meta.pid && hitL) epState(hitL.i, "ok");
          return skipDeck({ pages: [n0], skip: pl.skip[0].why || "배울 내용이 없는 쪽" }, o.pages || []);
        }
        if (!pl || !pl.concepts.length) { if (v.err && isCancel(v.err)) throw v.err; throw { code: "no_concept", message: "설계를 받지 못한 쪽" }; }
        var cs = pl.concepts.slice(0, 2), fkL = meta.pid + ":" + k;
        say("설계대로 그리는 중 · " + clip(cs.map(function (c) { return c.name; }).join(" · "), 30));
        var resL = await E.batchPass({ ctx: L.ctx, plan: pl, concepts: cs, pages: o.pdfPages || [], signal: o.signal, prevTitles: [], fresh: !!FAILED[fkL] });
        delete FAILED[fkL];
        say("카드 순서와 글자 크기를 맞추는 중");
        var deckL = toDeck(resL.shorts, cs, meta.plan, o.pages || [], { pid: meta.pid, eps: meta.eps, epi: hitL ? hitL.i : -1 });
        deckL.model = "claude-haiku-5-5";
        deckL.usd = Math.round(((resL.usage && resL.usage.usd) || 0) * 1e6) / 1e6;
        if (LIVE && LIVE.pid === meta.pid && hitL) epState(hitL.i, "ok");
        gameWords(cs);
        return deckL;
      }
      if (!meta || !meta.plan || !meta.plan.concepts || !meta.plan.concepts.length) {
        say("이 쪽을 다시 읽고 설계하는 중");
        var rp = await E.planPass({ pages: o.pdfPages, title: "", signal: o.signal });
        usd0 = (rp.usage && rp.usage.usd) || 0; /* a re-plan here is paid by this episode */
        var pid0 = "p" + Date.now().toString(36);
        CTX[pid0] = rp.ctx;
        meta = { tge: E.version, pid: pid0, plan: compactPlan(rp.plan), eps: [{ ids: rp.plan.concepts.slice(0, 3).map(function (c) { return c.id; }), pages: o.pages, title: "" }] };
      }
      if (o.doc) { MEM.byDoc = MEM.byDoc || {}; MEM.byDoc[o.doc] = meta; }
      var hit = findEp(meta, k, o.pages || []);
      if (hit && hit.ep.skip) { if (LIVE && LIVE.pid === meta.pid) epState(hit.i, "ok"); return skipDeck(hit.ep, o.pages || []); }
      if (hit && hit.ep.miss) throw { code: "no_concept", message: "설계에서 빠진 쪽" };
      var ids = hit ? hit.ep.ids : meta.plan.concepts.filter(function (c) { return (c.pages || []).some(function (p) { return (o.pages || []).indexOf(p) >= 0; }); }).slice(0, 3).map(function (c) { return c.id; });
      if (!ids.length) ids = meta.plan.concepts.slice(0, 2).map(function (c) { return c.id; });
      var concepts = meta.plan.concepts.filter(function (c) { return ids.indexOf(c.id) >= 0; });
      if (LIVE && LIVE.pid === meta.pid && hit) epState(hit.i, "run");
      say("설계대로 그리는 중 · " + clip(concepts.map(function (c) { return c.name; }).join(" · "), 30));
      var ctx = CTX[meta.pid] || null;
      var figs = meta.figs || [];
      var pdfPages = (o.pdfPages || []).filter(function (p) { return String(p.text || "").trim() || figs.indexOf(p.n) >= 0; }).map(function (p) { return { n: p.n, text: p.text }; });
      if (!ctx && !pdfPages.length) pdfPages = o.pdfPages || [];
      if (!ctx && figs.length) { try { await refigure(o.doc, pdfPages, figs); } catch (e) {} }
      var bud = bGet(meta.pid, meta);
      if (bud && bud.spent + epEst(bud) > bud.usd) {
        console.info("[StudyTok] 원가 상한에 닿아 이 편은 만들지 않아요", bud);
        if (LIVE && LIVE.pid === meta.pid && hit) epState(hit.i, "ok");
        return budgetDeck(o.pages || []);
      }
      var fk = meta.pid + ":" + k;
      var res = await E.batchPass({ ctx: ctx, plan: meta.plan, concepts: concepts, pages: pdfPages, signal: o.signal, prevTitles: [], fresh: !!FAILED[fk] });
      delete FAILED[fk];
      say("카드 순서와 글자 크기를 맞추는 중");
      var deck = toDeck(res.shorts, concepts, meta.plan, o.pages || [], { pid: meta.pid, eps: meta.eps, epi: hit ? hit.i : -1 });
      deck.model = "claude-haiku-5-5"; /* owner 12/7: the engine asks for Haiku on every call */
      deck.usd = Math.round((usd0 + ((res.usage && res.usage.usd) || 0)) * 1e6) / 1e6; /* 추정 (engine meter) */
      if (bud) { var eu = (res.usage && res.usage.usd) || 0; bud.spent = Math.round((bud.spent + usd0 + eu) * 1e6) / 1e6; bud.eps += 1; bud.epUsd += eu; bSet(meta.pid, bud); }
      if (LIVE && LIVE.pid === meta.pid && hit) epState(hit.i, "ok");
      gameWords(concepts);
      return deck;
    } catch (e) {
      if (e && e.code === "no_concept") throw e; /* the shell writes this page with the basic one-call writer */
      if (meta && !isCancel(e)) FAILED[meta.pid + ":" + k] = 1; /* sample.json caches a good-JSON answer 5 min: ask fresh next time */
      if (LIVE && meta && LIVE.pid === meta.pid) { var h2 = findEp(meta, k, o.pages || []); if (h2) epState(h2.i, isCancel(e) ? "wait" : "fail"); }
      throw appErr(e, o.Err);
    }
  };

  /* ======================= engine shorts → app Deck ======================= */
  function shuffleIdx(n, seed) { var a = []; for (var i = 0; i < n; i++) a.push(i); var s = seed || 1; for (var j = n - 1; j > 0; j--) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; var r = s % (j + 1); var t = a[j]; a[j] = a[r]; a[r] = t; } return a; }
  function withAnswer(right, wrong, seed) {
    var all = [right].concat(wrong.filter(function (w) { return w && w !== right; })).slice(0, 4);
    var seen = {}; all = all.filter(function (x) { if (seen[x]) return false; seen[x] = 1; return true; });
    var ord = shuffleIdx(all.length, seed);
    return { choices: ord.map(function (i) { return all[i]; }), answer: ord.indexOf(0) };
  }
  /* the feed's quiz page is text-only and single-answer: it takes mcq / ox / blank-with-real-distractors and a short
     passage. Everything else (order, match, a blank without distractors, a long 기출 passage, a picture quiz) stays an
     interactive engine card in the feed, where nothing is cut and the answer still counts (오답노트, combo, score). */
  function ctxText(v) { return v.ctx && Array.isArray(v.ctx.lines) && v.ctx.lines.length ? v.ctx.lines.map(flat).join(v.ctx.code ? " ⏎ " : " ") : ""; }
  function toQuiz(sh, plan, concepts) {
    var v = sh.quiz; if (!v) return null;
    var c0 = concepts.filter(function (c) { return sh.c.indexOf(c.id) >= 0; })[0] || concepts[0] || {};
    var p = sh.src ? sh.src.p : (c0.pages || [])[0];
    var why = flat(v.why || ""), hint = flat(v.hint || "");
    var seed = hash(JSON.stringify(v).slice(0, 200));
    var q = null;
    if (v.type === "mcq") q = { q: flat(v.q || sh.title), choices: v.opts.map(flat), answer: v.a };
    else if (v.type === "ox") q = { q: flat(v.q), choices: ["O (맞아요)", "X (틀려요)"], answer: v.a ? 0 : 1 };
    else if (v.type === "blank") {
      var blanks = []; var t = String(v.t).replace(/\[\[(.+?)\]\]/g, function (m, x) { blanks.push(flat(x)); return "____"; });
      var right = blanks[0];
      /* only the model's own distractors (same form as the answer). Never other concept names: without two real
         distractors the blank stays a tap-to-reveal self-check card instead (red team A/C). */
      var wrongs = (Array.isArray(v.wrong) ? v.wrong.map(flat) : []).filter(function (x) { return x && x !== right; });
      if (blanks.length !== 1 || wrongs.length < 2) return null;
      var pick = withAnswer(right, wrongs.slice(0, 3), seed);
      q = { q: flat(t.replace(/____/, "＿＿＿")), choices: pick.choices, answer: pick.answer, blank: true };
    } else return null; /* order / match keep their interactive form inline */
    if (!q || !q.q || q.choices.length < 2 || q.answer < 0) return null;
    var cx = ctxText(v);
    if (cx) { if (cx.length > 140) return null; q.q = cx + (v.ctx.cap ? " (" + flat(v.ctx.cap) + ")" : "") + " — " + q.q; }
    /* per-option explanations: the most tempting wrong option's line joins the explanation */
    if (v.type === "mcq" && Array.isArray(v.ex) && v.ex.length) { var wi = v.opts.map(function (o, i) { return i; }).filter(function (i) { return i !== v.a && v.ex[i]; })[0]; if (wi != null && why.indexOf(flat(v.ex[wi])) < 0) why = (why ? why + " " : "") + "'" + clip(flat(v.opts[wi]), 20) + "'은(는) " + flat(v.ex[wi]); }
    if (v.src === "AI") why = (why ? why + " " : "") + "(AI 풀이 · 확인 필요)";
    else if (v.src === "자료" && v.n) why = (why ? why + " " : "") + "(자료 정답)";
    q.why = why; q.hint = hint; if (p != null) q.p = p;
    return q;
  }
  /* any engine quiz → the bundle's single-answer form, for 오답노트 / spaced review of inline answers */
  function reviewForm(sh, plan, concepts) {
    var q = toQuiz(sh, plan || { concepts: [] }, concepts || []);
    if (q) return q;
    var v = sh.quiz || {}, why = flat(v.why || "");
    if (v.type === "blank") {
      var t = String(v.t || ""), ans = ((t.match(/\[\[(.+?)\]\]/) || [])[1] || "");
      var wr = (v.wrong || []).map(flat).filter(Boolean);
      if (ans && wr.length) { var pk = withAnswer(flat(ans), wr.slice(0, 3), hash(t)); return { q: flat(t.replace(/\[\[(.+?)\]\]/, "＿＿＿").replace(/\[\[(.+?)\]\]/g, "$1")), choices: pk.choices, answer: pk.answer, why: why }; }
      return { q: flat(t.replace(/\[\[(.+?)\]\]/, "＿＿＿").replace(/\[\[(.+?)\]\]/g, "$1")) + " (빈칸을 떠올려 보세요)", choices: ["떠올렸어요", "기억이 안 나요"], answer: 0, why: "정답: " + flat(ans) + (why ? " · " + why : "") };
    }
    if (v.type === "order" && v.items) {
      var it = v.items.map(flat), good = it.join(" → ");
      var sw = function (i) { var a = it.slice(); var x = a[i]; a[i] = a[i + 1]; a[i + 1] = x; return a.join(" → "); };
      var alts = []; for (var i = 0; i < it.length - 1 && alts.length < 3; i++) alts.push(sw(i));
      var po = withAnswer(good, alts, hash(good));
      return { q: flat(v.q || "") || "맞는 순서는?", choices: po.choices, answer: po.answer, why: why || good };
    }
    if (v.type === "match" && v.pairs) { var pr = v.pairs.map(function (x) { return [flat(x[0]), flat(x[1])]; }); var pm = withAnswer(pr[0][1], pr.slice(1).map(function (x) { return x[1]; }), hash(pr[0][0])); return { q: "'" + pr[0][0] + "'와(과) 짝인 것은?", choices: pm.choices, answer: pm.answer, why: why || pr.map(function (x) { return x[0] + " → " + x[1]; }).join(" · ") }; }
    return null;
  }
  TG.reviewForm = reviewForm;
  /* a quiz the feed's text-only quiz page can show as it is (no picture, no long passage, convertible) */
  function textQuizOk(sh) { return !!sh && !!sh.quiz && !(sh.v && sh.v.type === "scene") && !(sh.quiz.ctx && sh.quiz.ctx.code); }
  /* strip non-enumerable flags / fields the player does not need, keep the deck small */
  function packShort(sh) {
    var o = { k: sh.k, c: sh.c, title: sh.title, lines: sh.lines, think: sh.think, tag: sh.tag };
    if (sh.hook) o.hook = sh.hook;
    if (sh.keep) o.keep = sh.keep;
    if (sh.an) o.analogy = sh.an;
    if (sh.extra) o.extra = sh.extra;
    if (sh.calm) o.calm = true;
    if (sh.cmts) o.cmts = sh.cmts;
    if (sh.look) o.look = sh.look; /* 12/9: the per-short design was dropped here, so every short looked the same */
    if (sh.beats) o.beats = sh.beats; /* 12/9 story short */
    if (sh.scene) { o.scene = sh.scene; o.pal = sh.pal; if (sh.sn) o.sn = sh.sn; if (sh.cname) o.cname = sh.cname; if (sh.ceasy) o.ceasy = sh.ceasy; } /* 12/9 읽는 썰 · 12/10 개념 = 쉬운 설명 줄 */
    if (sh.quiz) o.quiz = sh.quiz;
    if (sh.src) o.src = sh.src;
    if (sh.v) o.v = sh.v.type === "scene" ? { type: "scene", svg: sh.v.svg, alt: sh.v.alt } : sh.v;
    return o;
  }
  /* hooks that fit any concept are not hooks (red team: '왜 중요할까요?' on every episode) */
  var GENERIC = /왜\s*(중요|알아야|배워야|필요)|알아볼까요|살펴볼까요|함께 볼까요|무엇일까요\?*$|에 대해 알아/;
  function realHook(t) { t = flat(t || ""); return t && !GENERIC.test(t) ? t : ""; }
  var HOOK_KICK = { "착각": "흔한 착각", "숫자": "숫자 하나", "장면": "이런 장면", "예측": "먼저 찍어 보세요", "결과": "결과부터", "썰": "실화 썰", "POV": "POV" };
  /* cliffhanger for the episode end page: the example's own line, else the next episode's first concept hook */
  function nextTease(opt, plan) {
    if (opt.next) return clip(flat(opt.next), 70);
    try {
      var nx = (opt.eps || [])[opt.epi + 1]; if (!nx || opt.epi < 0) return "";
      var byId = {}; ((plan && plan.concepts) || []).forEach(function (c) { byId[c.id] = c; });
      var c = byId[(nx.ids || [])[0]]; var hk = c ? realHook(c.hook) : "";
      return hk ? "다음 편: " + clip(hk, 60) : c ? "다음 편: " + clip(c.name, 30) : "";
    } catch (e) { return ""; }
  }
  function toDeck(shorts, concepts, plan, pages, opt) {
    opt = opt || {};
    var names = concepts.map(function (c) { return c.name; });
    var byId = {}; concepts.forEach(function (c) { byId[c.id] = c; });
    var c0 = concepts[0] || {};
    var first = (pages && pages[0]) || ((c0.pages || [])[0]);
    var cards = [];
    var hookQ = opt.hookTitle ? flat(String(opt.hookTitle).replace(/\{\{|\}\}/g, "")) : realHook(c0.hook);
    /* 12/9 owner: no blurred '?' teaser. The opener is a '오늘 배울 것' map: this episode's concepts (one line each, p.N)
       and where it sits in the series, so the first second already says what you will learn. */
    var route = { now: concepts.map(function (c) { return { n: c.name, d: clip(flat(c.keep || c.what || c.def || ""), 40), p: (c.pages || [])[0] || 0, w: +c.weight || 2 }; }), eps: [] };
    try {
      var byIdAll = {}; ((plan && plan.concepts) || []).forEach(function (c) { byIdAll[c.id] = c; });
      (opt.eps || []).slice(0, 12).forEach(function (ep, i) {
        var nm = (ep.ids || []).map(function (id) { return byIdAll[id] ? byIdAll[id].name : ""; }).filter(Boolean);
        route.eps.push({ t: clip(nm.join(" · "), 28), now: i === opt.epi });
      });
    } catch (e) {}
    /* owner 12/9: "갈아엎고 바로 본론으로" — no intro card. The episode opens on the first page's story short. */
    if (opt.ex && !opt.noIntro) cards.push({ k: "hook", p: first, title: opt.hookTitle || (hookQ ? clip(hookQ, 44) : "오늘 배울 것"), kick: hookQ ? (HOOK_KICK[c0.hookType] || "오늘 배울 것") : "", lines: [], route: route, band: opt.band || null, board: opt.board || clip(flat((plan && plan.title) || ""), 14) });
    var quiz = [];
    /* strategy #24 / planning #17 #33: quizzes stay where the engine put them (every 2-3 explanation cards).
       The last quiz of the episode becomes the feed's quiz page when it can be answered as text; every other
       quiz (and any quiz that needs its picture or passage) plays inline as an engine quiz card. Nothing is dropped. */
    var qsh = shorts.filter(function (sh) { return sh.k === "q"; });
    var lastQ = qsh.length ? qsh[qsh.length - 1] : null;
    var tail = lastQ && shorts.indexOf(lastQ) > shorts.map(function (x) { return x.k; }).lastIndexOf("c") && textQuizOk(lastQ) ? lastQ : null;
    var seenC = {}, qi = 0;
    shorts.forEach(function (sh) {
      if (sh.k === "q") {
        if (sh === tail) { var q = toQuiz(sh, plan, concepts); if (q) { quiz.push(q); return; } }
        cards.push({ k: "quiz", p: sh.src ? sh.src.p : (c0.pages || [])[0], title: "확인 문제", tge: packShort(sh), qi: qi++, rq: reviewForm(sh, plan, concepts) });
        return;
      }
      if (sh.k === "r") return;
      var own = concepts.filter(function (c) { return sh.c.indexOf(c.id) >= 0; })[0] || c0;
      var firstOfConcept = !seenC[own.id]; seenC[own.id] = 1;
      /* the plan's per-concept fun points reach the card: hook kicker, keep pill, analogy + where it breaks */
      var x = Object.assign({}, sh);
      if (!x.hook && firstOfConcept && !(own === c0 && hookQ)) x.hook = realHook(own.hook);
      if (x.hook && own === c0 && hookQ && flat(x.hook) === hookQ) x.hook = "";
      if (!x.keep && own.keep && firstOfConcept) x.keep = own.keep;
      if (!x.an && own.analogy && own.limit && firstOfConcept) x.an = { t: own.analogy, limit: own.limit };
      /* the sticker means something: the plan's weight / trap, not the model's mood */
      var w = +own.weight || 2;
      if (w >= 3 && firstOfConcept) x.tag = own.trap ? "자주 틀려요" : (x.tag && x.tag !== "핵심" ? x.tag : "시험 포인트");
      else if (/^(핵심|시험 포인트|중요)$/.test(x.tag || "")) x.tag = "";
      var card = { k: "concept", p: sh.src ? sh.src.p : (own.pages || [])[0], title: flat(sh.title), lines: sh.lines.slice(0, 3), tge: packShort(x) };
      if (opt.ex && sh.src && sh.src.q) card.srcText = sh.src.q;
      cards.push(card);
    });
    /* 정리: '아까 질문 → 답', then term + keep (+ the material's exact definition, p.N, ★ core, 함정).
       A one-concept episode has its keep on the card already, so it skips the recap card. */
    var rows = concepts.slice().sort(function (a, b) { return (+b.weight || 2) - (+a.weight || 2); }).map(function (c) {
      return { n: c.name, k: flat(c.keep || "") || clip(flat(c.what || ""), 90), d: flat(c.def || "") || (c.keep ? clip(flat(c.what || ""), 90) : ""), p: (c.pages || [])[0] || 0, w: +c.weight || 2, trap: flat(c.trap || "") };
    });
    if (concepts.length > 1 || opt.ex) {
      var ans = flat(c0.answer || "");
      var rv = E.validate([{ kind: "recap", title: "이것만 기억해요", lines: [], visual: { type: "recap", q: hookQ && ans ? { t: hookQ, a: ans } : null, rows: rows } }]).deck.shorts[0];
      cards.push({ k: "recap", p: first, title: "이것만 기억해요", check: concepts.map(function (c) { return c.name; }), tge: rv ? packShort(rv) : null });
    }
    var deck = {
      v: "tg", title: clip(names.join(" · "), 40), hook: hookQ ? clip(hookQ.replace(/\n/g, " "), 60) : "", pages: pages || [], cards: cards, quiz: quiz, ex: !!opt.ex,
      next: nextTease(opt, plan),
      tge: { v: E.version, ids: concepts.map(function (c) { return c.id; }), cs: concepts.map(function (c) { return { id: c.id, name: c.name, full: c.full || "", what: clip(flat(c.what || ""), 90), keep: flat(c.keep || ""), def: clip(flat(c.def || ""), 130), trap: flat(c.trap || ""), w: +c.weight || 2, pages: c.pages || [] }; }), all: plan.concepts.map(function (c) { return { id: c.id, name: c.name, pages: c.pages || [], w: +c.weight || 2 }; }), world: plan.design ? clip(plan.design.world || "", 80) : "", title: plan.title || "", order: plan.material && /자료 순서와 다르/.test(plan.material.order || "") ? clip(flat(plan.material.order), 80) : "" }
    };
    /* size guard: one episode stays under ~60 KB in localStorage */
    var size = JSON.stringify(deck).length;
    if (size > 60000) {
      cards.forEach(function (c) { if (size > 60000 && c.tease) { size -= c.tease.length; c.tease = ""; } });
      cards.filter(function (c) { return c.tge && c.tge.v && c.tge.v.type === "scene"; }).sort(function (a, b) { return b.tge.v.svg.length - a.tge.v.svg.length; }).forEach(function (c) {
        if (size <= 60000) return;
        var before = c.tge.v.svg.length;
        c.tge.v = { type: "big", w: clip(c.title, 14), sub: "" };
        size -= before;
      });
    }
    if (!quiz.length && !qsh.length) {
      var cs = concepts.filter(function (c) { return c.what; });
      if (cs.length) { var others = plan.concepts.filter(function (c) { return c.id !== cs[0].id; }).map(function (c) { return c.name; }); var pk = withAnswer(cs[0].name, others.slice(0, 3), hash(cs[0].name)); if (pk.choices.length >= 2) deck.quiz = [{ q: "'" + clip(flat(cs[0].what), 60) + "' 이 설명에 맞는 개념은?", choices: pk.choices, answer: pk.answer, why: cs[0].name + "의 뜻이에요.", hint: "", p: (cs[0].pages || [])[0] }]; }
    }
    return deck;
  }
  TG.toDeck = toDeck;

  /* ======================= engine card on a feed card page ======================= */
  var vCache = typeof WeakMap !== "undefined" ? new WeakMap() : null;
  function liveShort(raw) {
    if (!raw) return null;
    if (vCache && vCache.has(raw)) return vCache.get(raw);
    var src = Object.assign({}, raw, { kind: raw.k, visual: raw.v, source: raw.src });
    delete src.k; delete src.v; delete src.src;
    var sh = E.validate([src]).deck.shorts[0] || null;
    if (vCache && sh) vCache.set(raw, sh);
    return sh;
  }
  TG.renderCard = function (card, el, api) {
    if (!card || !card.tge) return null;
    var sh = liveShort(card.tge);
    if (!sh) return null;
    var node = el.parentNode;
    if (node && node.classList) node.classList.add("tg-eng");
    var wrap = document.createElement("div");
    wrap.className = "tge tgew";
    var deck = (api && api.deck) || {};
    /* 12/10: a scene that is still being written keeps its page (same headline row, same colours): moving dots, and
       "다시 쓰기" when the writer gave up. The feed redraws the page when the scene arrives ('st-fill'). */
    var pend = card.pend | 0, fillId = deck.tge && deck.tge.fill ? deck.tge.fill.id : "";
    if (pend) wrap.className += " tg-pend" + (pend === 2 ? " tg-pend-fail" : "");
    var sec;
    try {
      sec = E.renderShort(sh, api ? api.index : 0, {
        example: !!deck.ex,
        /* red team (all four): an inline quiz counts like the feed quiz page: 오답노트 + spaced review + combo + score */
        wrongNote: !deck.ex,
        noteText: ST.noteText ? ST.noteText() : undefined,
        onAnswer: function (ok) { try { if (ST.quizAnswer) ST.quizAnswer({ deck: deck, card: card, ok: !!ok, inline: true }); } catch (e) { console.warn(e); } },
        next: function () { try { wrap.dispatchEvent(new CustomEvent("tg-next", { bubbles: true })); } catch (e) {} },
        onSource: function () { var chip = node && node.querySelector(".tgsrc"); if (chip) { chip.click(); return true; } return false; }
      });
    } catch (e) { console.warn("[StudyTok] 엔진 카드를 그리지 못해 기본 카드로 그려요", e); return null; }
    sec.classList.remove("pre");
    if (card.k === "recap") { var kind = sec.querySelector(".s-kind"); if (kind) kind.textContent = "정리"; }
    /* numbering counts the concept cards only ('1/3 개념'), not the hook and recap */
    var no = sec.querySelector(".s-no");
    if (no && card.k === "concept" && deck.cards) {
      var cc = deck.cards.filter(function (c) { return c.k === "concept"; });
      no.textContent = cc.length > 1 ? (cc.indexOf(card) + 1) + "/" + cc.length : "";
    } else if (no && card.k !== "concept") no.textContent = "";
    wrap.appendChild(sec);
    el.appendChild(wrap);
    if (pend) {
      var body = sec.querySelector(".rd-mid") || sec.querySelector(".rd-body") || sec;
      var pe = document.createElement("div");
      pe.className = "tgpend";
      pe.setAttribute("role", "status");
      pe.innerHTML = pend === 2
        ? '<p class="tgpend-t">이 장면을 아직 쓰지 못했어요</p><button type="button" class="tgpend-btn">다시 쓰기</button><p class="tgpend-s">앞 장면은 그대로 두고 이어서 써요</p>'
        : '<div class="tgpend-dots" aria-hidden="true"><i></i><i></i><i></i></div><p class="tgpend-t">이 장면을 쓰는 중</p><p class="tgpend-s">앞 장면을 읽는 동안 이어서 채워져요</p>';
      body.appendChild(pe);
      var rb = pe.querySelector(".tgpend-btn");
      if (rb) rb.addEventListener("click", function (ev) { ev.stopPropagation(); ev.preventDefault(); rb.disabled = true; rb.textContent = "이어서 쓰는 중"; try { if (fillId) TG.fillRetry(fillId); } catch (e) {} });
    }
    sec.querySelectorAll("button").forEach(function (b) { b.setAttribute("data-nostage", ""); });
    /* 12/4 피드 개편: a card page plays its entrance once (first visit), then HOLDS. Nothing advances by time.
       activate({first}) / deactivate() / replay() are called by the card page (tg-feed.js). */
    var isQ = card.k === "quiz", answered = false, shownAt = 0, active = false;
    /* a tap that lands on a quiz card within 650 ms of it settling (or a drag that ends on an option) never answers (red team C) */
    if (isQ) sec.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest(".qz-opt, .ox-b, .bl-b, .od-b, .mt-b, .bl-self button, .or-b");
      if (b && (!active || !shownAt || Date.now() - shownAt < 650)) { ev.stopPropagation(); ev.preventDefault(); }
    }, true);
    if (isQ) sec.addEventListener("click", function (ev) {
      var b = ev.target && ev.target.closest && ev.target.closest("button, .bl");
      if (!b || answered) return;
      setTimeout(function () { if (!answered && isAnswered()) answered = true; }, 60);
    });
    function isAnswered() { return !!sec.querySelector(".qz-opt.right, .qz-opt.wrong, .ox-b.right, .ox-b.wrong, .v-order.done, .v-match.done, .bl-self.done, .bl-b.on, .shown"); }
    function mount() { if (!sec._mounted && sec.isConnected) { try { E.mountShort(sec); } catch (e) {} } }
    return {
      items: [wrap],
      sec: sec,
      isQuiz: isQ,
      answered: function () { return answered || (isQ && isAnswered()); },
      /* still posters / home preview: lt seconds into the entrance (99 = final state) */
      tick: function (lt, instant) {
        if (lt < 0.2) return;
        if (sec._tk) return; sec._tk = true;
        mount();
        try { if (instant || lt > 2.6) { sec._played = true; E.play(sec, false); } else E.play(sec, true); } catch (e) {}
      },
      /* mounted next to the active page (visible while dragging): first visit = armed (entrance not played yet),
         returning visit = final state */
      prepare: function (first) {
        mount();
        try { if (first && !ST.reduce()) E.arm(sec, true); else { sec._played = true; E.play(sec, false); } } catch (e) {}
      },
      activate: function (first) {
        active = true; shownAt = Date.now();
        mount();
        try { if (first && !ST.reduce()) E.play(sec, true); else { sec._played = true; E.play(sec, false); } } catch (e) {}
      },
      deactivate: function () { active = false; try { sec.querySelectorAll(".tge-sheet").forEach(function (x) { x.remove(); }); sec.querySelectorAll(".tge-sheet-bg").forEach(function (x) { x.remove(); }); } catch (e) {} },
      replay: function () { if (sec.classList.contains("st-short")) return false; if (isQ && (answered || isAnswered())) return false; try { E.arm(sec, true); E.play(sec, true); } catch (e) {} return true; },
      refit: function () { if (sec._mounted) { try { E.fit(sec); } catch (e) {} } else mount(); },
      destroy: function () { active = false; }
    };
  };

  /* ======================= grounding line (planning #40): each card's quote must really be in the page ======================= */
  /* returns null (line hidden) when nothing can be checked, [] when every quote was found, or [{pages:[p],exact:true}...] */
  function norm(t) { return String(t || "").replace(/[\s\u00a0·•‧∙'"“”‘’`]/g, "").replace(/[‐-―−]/g, "-").toLowerCase(); }
  ST.groundCheck = function (doc, deck) {
    if (!deck || deck.ex) return null;
    var saved = ST.getText(doc || "");
    if (!saved || !saved.pages) return null;
    var fails = [], checked = 0, figs = (saved.plan && saved.plan.figs) || [];
    (deck.cards || []).forEach(function (c) {
      var src = c.tge && c.tge.src;
      if (!src || !src.q || !(src.p > 0)) return;
      if (figs.indexOf(+src.p) >= 0) return; /* 그림 쪽: the quote is the picture's own label / caption, not in the text layer */
      var near = [src.p, src.p - 1, src.p + 1].map(function (p) { return saved.pages[p]; }).filter(function (t) { return t != null; });
      if (!near.length) return; /* page text not kept on this device: cannot check */
      var q = norm(flat(src.q).replace(/…$/, ""));
      if (q.length < 6) return;
      checked++;
      if (!near.some(function (t) { return norm(t).indexOf(q) >= 0; })) fails.push({ pages: [src.p], exact: true });
    });
    return checked ? fails : null;
  };

  /* ======================= finish screen: 한 장 정리 + 빠짐없이 봤어요 ======================= */
  /* red team: the finish screen leads with what to keep (★ core first, keep line big, exact definition + 함정 on '가물가물'),
     the session's score across every quiz (inline included) and best combo, then coverage. */
  var FUZ = "st.tg.fuzzy";
  function fuzzy(id, v) { var m = {}; try { m = JSON.parse(localStorage.getItem(FUZ) || "{}") || {}; } catch (e) {} if (v === undefined) return m[id]; if (v == null) delete m[id]; else m[id] = v; try { localStorage.setItem(FUZ, JSON.stringify(m)); } catch (e) {} return v; }
  ST.mountRecap = function (el, decks, seen) {
    if (!el) return function () {};
    decks = (decks || []).filter(Boolean);
    var cs = [], all = [], have = {};
    decks.forEach(function (d, i) {
      var watched = !seen || seen[i] !== false;
      if (d.tge && d.tge.cs) {
        d.tge.cs.forEach(function (c) { if (!have[c.id]) { cs.push(c); have[c.id] = watched ? 1 : 0; } else if (watched) have[c.id] = 1; });
        if (d.tge.all && d.tge.all.length > all.length) all = d.tge.all;
      } else {
        var rc = (d.cards || []).filter(function (c) { return c.k === "recap"; })[0];
        var items = rc && rc.check ? rc.check : [d.title];
        items.forEach(function (t, j) { var id = "b" + i + "-" + j; cs.push({ id: id, name: flat(t), what: "" }); have[id] = watched ? 1 : 0; });
      }
    });
    if (!all.length) all = cs.map(function (c) { return { id: c.id, name: c.name, pages: c.pages || [], w: c.w }; });
    if (!cs.length) { el.innerHTML = ""; return function () {}; }
    var ok = all.filter(function (c) { return have[c.id]; }).length;
    var core = all.filter(function (c) { return (+c.w || 0) >= 3; }), coreOk = core.filter(function (c) { return have[c.id]; }).length;
    var rows = cs.slice().sort(function (a, b) { return (+b.w || 2) - (+a.w || 2); }).slice(0, 12);
    function statHtml() {
      var st = ST.stats ? ST.stats() : null;
      // the score itself is the finish tile above (StudyTok.finScore); here only the extras, so one screen shows one score
      var bits = (st && st.best >= 2 ? "<p><b>" + st.best + "</b><span>최고 연속 정답</span></p>" : "") + (core.length ? "<p><b>" + coreOk + " / " + core.length + "</b><span>★ 핵심 확인</span></p>" : "");
      return bits ? '<div class="tgr-card tgr-stat">' + bits + "</div>" : "";
    }
    var stat = '<div class="tgr-statslot">' + statHtml() + "</div>";
    el.innerHTML = '<section class="tgr" aria-label="정리">' + stat +
      '<div class="tgr-card"><p class="tgr-k">이것만 기억해요 <small>떠올려 보고 하나씩 눌러요</small></p><ul class="tgr-cheat">' + rows.map(function (c) {
        var key = c.keep || c.what || "", fz = fuzzy(c.id);
        return '<li class="' + ((+c.w || 0) >= 3 ? "core " : "") + (fz === 1 ? "fz" : fz === 0 ? "ok" : "") + '" data-id="' + esc(c.id) + '"><div class="tgr-top"><b>' + ((+c.w || 0) >= 3 ? '<i aria-label="핵심">★</i>' : "") + esc(clip(c.name, 22)) + "</b>" + (c.pages && c.pages.length ? "<small>p." + esc(c.pages[0]) + "</small>" : "") + "</div>" + (key ? '<span class="tgr-keep">' + esc(key) + "</span>" : "") +
          '<div class="tgr-more">' + (c.full && c.full !== c.name ? '<span class="tgr-full">' + esc(c.full) + "</span>" : "") + (c.def ? '<span class="tgr-def">원문 · ' + esc(c.def) + "</span>" : "") + (c.trap ? '<span class="tgr-trap"><b>함정</b>' + esc(c.trap) + "</span>" : "") + "</div>" +
          (key ? '<div class="tgr-self"><button type="button" data-v="0">기억나요</button><button type="button" data-v="1">가물가물</button></div>' : "") + "</li>";
      }).join("") + "</ul></div>" +
      '<div class="tgr-card"><p class="tgr-k">빠짐없이 봤어요 <em>' + ok + " / " + all.length + '</em></p><div class="tgr-bar" aria-hidden="true"><i style="width:' + Math.round((100 * ok) / Math.max(1, all.length)) + '%"></i></div><ul class="tgr-cover">' +
      all.slice(0, 24).map(function (c) {
        var y = !!have[c.id];
        return '<li class="' + (y ? "y" : "n") + '"><i aria-hidden="true">' + (y ? '<svg viewBox="0 0 16 16"><path d="M3.5 8.5l3 3 6-7"/></svg>' : "") + "</i><span>" + ((+c.w || 0) >= 3 ? "★ " : "") + esc(clip(c.name, 22)) + "</span>" + (c.pages && c.pages.length ? "<small>p." + esc(c.pages.slice(0, 3).join(", ")) + "</small>" : "") + '<span class="sr">' + (y ? "봤어요" : "아직") + "</span></li>";
      }).join("") + (all.length > 24 ? '<li class="n"><span>외 ' + (all.length - 24) + "개</span></li>" : "") + "</ul>" + (ok < all.length ? '<p class="tgr-note">남은 개념은 다음 편에서 이어서 볼 수 있어요.</p>' : "") + "</div></section>";
    el.querySelectorAll(".tgr-self").forEach(function (g) {
      g.addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        var li = g.closest("li"), v = +b.dataset.v;
        fuzzy(li.dataset.id, v);
        li.classList.toggle("fz", v === 1); li.classList.toggle("ok", v === 0);
        if (v === 1 && ST.toast) ST.toast("원문 정의와 함정을 펼쳐 뒀어요");
      });
    });
    function onStat() { var slot = el.querySelector(".tgr-statslot"); if (slot) slot.innerHTML = statHtml(); }
    W.addEventListener("st-stat", onStat);
    return function () { W.removeEventListener("st-stat", onStat); el.innerHTML = ""; };
  };

  /* ======================= storage: LRU when localStorage is full ======================= */
  /* called by the bundle when writing film.<key> fails. 1) drop the oldest saved page texts one by one,
     2) then shrink the pictures of the oldest generated episodes (text, quiz and progress stay). */
  ST.freeSpace = function (key, obj) {
    var full = "film." + key, json;
    try { json = JSON.stringify(obj); } catch (e) { return false; }
    function tryWrite() { try { localStorage.setItem(full, json); return true; } catch (e) { return false; } }
    var texts = [];
    try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("st.tg.text.") === 0) { var at = 0; try { at = (JSON.parse(localStorage.getItem(k)) || {}).at || 0; } catch (e) {} texts.push({ k: k, at: at }); } } } catch (e) {}
    texts.sort(function (a, b) { return a.at - b.at; });
    var freed = 0;
    while (texts.length) { try { localStorage.removeItem(texts.shift().k); freed++; } catch (e) {} if (tryWrite()) { ST.toast && ST.toast("저장 공간이 부족해 오래된 자료 글 " + freed + "개를 정리했어요"); return true; } }
    if (key !== "made" || !obj || typeof obj !== "object") return false;
    var decks = [];
    (function walk(o, d) { if (!o || typeof o !== "object" || d > 8) return; if (o.v === "tg" && Array.isArray(o.cards) && !o.ex) { decks.push(o); return; } for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) walk(o[k], d + 1); })(obj, 0);
    var shrunk = 0;
    for (var j = 0; j < decks.length; j++) {
      var changed = false;
      decks[j].cards.forEach(function (c) { if (c.tge && c.tge.v && c.tge.v.type === "scene") { c.tge.v = { type: "big", w: clip(flat(c.title), 14), sub: "" }; changed = true; } });
      if (!changed) continue;
      shrunk++;
      try { json = JSON.stringify(obj); } catch (e) { return false; }
      if (tryWrite()) { ST.toast && ST.toast("저장 공간이 부족해 오래된 숏폼 " + shrunk + "편의 그림을 줄였어요"); return true; }
    }
    return false;
  };
  /* ======================= built-in examples, drawn by the engine ======================= */
  function curve(f, x0, x1, Xf, Yf, n) { n = n || 40; var d = ""; for (var i = 0; i <= n; i++) { var x = x0 + ((x1 - x0) * i) / n; d += (i ? "L" : "M") + Xf(x).toFixed(1) + " " + Yf(f(x)).toFixed(1); } return d; }
  var eX = function (q) { return 46 + q * 96; }, eY = function (c) { return 232 - c * 52; };
  var EOQ_SVG = '<svg viewBox="0 0 360 290">' +
    '<line x1="46" y1="232" x2="346" y2="232" class="s-ink thin" data-step="1"/><line x1="46" y1="232" x2="46" y2="14" class="s-ink thin" data-step="1"/>' +
    '<text x="346" y="284" class="t-cap end" data-step="1">한 번에 주문하는 양 →</text><text x="54" y="24" class="t-cap" data-step="1">비용</text>' +
    '<path d="' + curve(function (q) { return 1 / q; }, 0.27, 3.05, eX, eY) + '" class="s-accent thick" data-step="2" data-anim="draw"/>' +
    '<text x="86" y="44" class="t-label accent b" data-step="2">주문비</text>' +
    '<path d="' + curve(function (q) { return q * 0.5; }, 0, 3.05, eX, eY) + '" class="s-muted thick dash" data-step="3" data-anim="draw"/>' +
    '<text x="346" y="180" class="t-label muted end" data-step="3">보관비</text>' +
    '<path d="' + curve(function (q) { return 1 / q + q * 0.5; }, 0.36, 3.05, eX, eY) + '" class="s-ink thick" data-step="4" data-anim="draw"/>' +
    '<text x="346" y="120" class="t-label end b" data-step="4">합계</text>' +
    '<line x1="' + eX(1.414).toFixed(1) + '" y1="' + eY(1.414).toFixed(1) + '" x2="' + eX(1.414).toFixed(1) + '" y2="232" class="s-accent dash" data-step="5"/>' +
    '<circle cx="' + eX(1.414).toFixed(1) + '" cy="' + eY(1.414).toFixed(1) + '" r="8" class="hl s-ink" data-step="5" data-anim="pop" data-loop="ring"/>' +
    '<rect x="' + (eX(1.414) - 36).toFixed(1) + '" y="238" width="72" height="28" rx="10" class="accent" data-step="5"/><text x="' + eX(1.414).toFixed(1) + '" y="257" class="t-label on-accent mid b" data-step="5">EOQ</text>' +
    "</svg>";
  var EOQ_F_SVG = '<svg viewBox="0 0 360 300">' +
    '<rect x="20" y="8" width="320" height="70" rx="18" class="accent-soft" data-step="1"/>' +
    '<text x="180" y="54" class="t-big mid t-math" data-step="1" data-anim="pop">EOQ = √(2DS ÷ H)</text>' +
    '<g data-step="2"><circle cx="44" cy="118" r="18" class="accent"/><text x="44" y="124" class="t-label on-accent mid b">D</text><text x="74" y="124" class="t-body">1년 동안 필요한 양</text></g>' +
    '<g data-step="3"><circle cx="44" cy="168" r="18" class="accent"/><text x="44" y="174" class="t-label on-accent mid b">S</text><text x="74" y="174" class="t-body">한 번 주문할 때 드는 비용</text></g>' +
    '<g data-step="4"><circle cx="44" cy="218" r="18" class="ink"/><text x="44" y="224" class="t-label on-ink mid b">H</text><text x="74" y="224" class="t-body">1개를 1년 보관하는 비용</text></g>' +
    '<g data-step="5"><rect x="20" y="252" width="320" height="38" rx="12" class="hl-soft"/><text x="180" y="277" class="t-label mid">S는 위(분자), H는 아래(분모)에 있어요</text></g>' +
    "</svg>";
  var LAW_SVG = '<svg viewBox="0 0 360 312">' +
    '<g data-step="1"><rect x="12" y="10" width="162" height="58" rx="14" class="surface"/><text x="93" y="45" class="t-label mid b">20년 동안</text></g>' +
    '<g data-step="2"><rect x="186" y="10" width="162" height="58" rx="14" class="surface"/><text x="267" y="36" class="t-label mid b">내 것처럼</text><text x="267" y="56" class="t-cap mid">소유의 의사</text></g>' +
    '<g data-step="3"><rect x="12" y="80" width="162" height="58" rx="14" class="surface"/><text x="93" y="106" class="t-label mid b">조용히</text><text x="93" y="126" class="t-cap mid">평온</text></g>' +
    '<g data-step="4"><rect x="186" y="80" width="162" height="58" rx="14" class="surface"/><text x="267" y="106" class="t-label mid b">드러내 놓고</text><text x="267" y="126" class="t-cap mid">공연</text></g>' +
    '<path d="M180 150 V188" class="s-muted thick" data-step="5" data-anim="draw"/><path d="M170 180 L180 192 L190 180" class="s-muted thick" data-step="5"/>' +
    '<g data-step="5"><rect x="96" y="198" width="168" height="48" rx="14" class="hl"/><text x="180" y="228" class="t-label on-hl mid b">등기</text></g>' +
    '<g data-step="6"><rect x="60" y="258" width="240" height="46" rx="14" class="accent"/><text x="180" y="287" class="t-label on-accent mid b">소유권을 얻어요</text></g>' +
    "</svg>";
  var LAW_CHAT_SVG = '<svg viewBox="0 0 360 260">' +
    '<g data-step="1"><rect x="96" y="14" width="252" height="70" rx="20" class="accent"/><text x="118" y="44" class="t-body on-accent">20년 넘게 살았으니</text><text x="118" y="68" class="t-body on-accent">벌써 내 땅이죠?</text><text x="340" y="104" class="t-cap end">나</text></g>' +
    '<g data-step="2"><rect x="12" y="122" width="270" height="94" rx="20" class="surface"/><text x="34" y="154" class="t-body">아직이에요.</text><text x="34" y="180" class="t-body"><tspan class="accent b">등기</tspan>를 마쳐야</text><text x="34" y="204" class="t-body">소유권을 얻어요.</text><text x="20" y="238" class="t-cap">선배</text></g>' +
    '<circle cx="300" cy="170" r="22" class="hl" data-step="3" data-anim="pop" data-loop="pulse"/><text x="300" y="177" class="t-label on-hl mid b" data-step="3">!</text>' +
    "</svg>";
  var LAW245 = "민법 제245조(점유로 인한 부동산소유권의 취득기간) ① 20년간 소유의 의사로 평온, 공연하게 부동산을 점유하는 자는 등기함으로써 그 소유권을 취득한다.";
  /* ---------------- 12/9 owner: 파생증권론 예시 (교재 Ch.7 옵션시장의 기초, test/deriv.pdf 쪽 번호 그대로) ----------------
     발표용 '도파민' 톤 예시. 숫자·인용은 교재 원문 그대로, 비유는 교재 p.3이 든 일상 사례(수강철회·할인쿠폰·취소가능 항공권)에서. */
  var OPT_DEFS = '<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" class="s-ink" fill="none"/></marker></defs>';
  var OPT1_SVG = '<svg viewBox="0 0 360 300">' + OPT_DEFS +
    '<g data-step="1"><rect x="40" y="12" width="280" height="118" rx="18" class="surface"/><text x="64" y="46" class="t-body">중간고사 망함… 이 과목 어쩌지</text></g>' +
    '<rect x="64" y="66" width="232" height="46" rx="12" class="bad" data-step="2" data-anim="pop" data-loop="pulse"/><text x="180" y="96" class="t-label on-accent mid b" data-step="2">수강철회</text>' +
    '<line x1="180" y1="134" x2="180" y2="160" class="s-ink" marker-end="url(#ah)" data-step="3" data-anim="draw"/>' +
    '<g data-step="3"><rect x="24" y="168" width="148" height="92" rx="16" class="accent-soft"/><text x="98" y="204" class="t-label mid">누른다</text><text x="98" y="232" class="t-cap mid">손절, 성적 지킴</text></g>' +
    '<g data-step="4"><rect x="188" y="168" width="148" height="92" rx="16" class="surface"/><text x="262" y="204" class="t-label mid">안 누른다</text><text x="262" y="232" class="t-cap mid">끝까지 간다</text></g>' +
    '<text x="180" y="290" class="t-label mid accent b" data-step="5">고르는 건 나 = 권리</text>' +
    "</svg>";
  var OPT2_SVG = '<svg viewBox="0 0 360 300">' +
    '<g data-step="1"><rect x="104" y="10" width="120" height="40" rx="10" class="ink"/><text x="164" y="36" class="t-label on-ink mid">선도·선물</text>' +
    '<rect x="232" y="10" width="120" height="40" rx="10" class="accent"/><text x="292" y="36" class="t-label on-accent mid">옵션</text></g>' +
    '<g data-step="2"><text x="10" y="94" class="t-cap">만기에</text><text x="164" y="94" class="t-body mid">해야 함(의무)</text><text x="292" y="94" class="t-body mid accent b">골라서(권리)</text><line x1="8" y1="116" x2="352" y2="116" class="s-line thin"/></g>' +
    '<g data-step="3"><text x="10" y="156" class="t-cap">처음 낼 돈</text><text x="164" y="156" class="t-body mid">없음</text><text x="292" y="156" class="t-body mid">프리미엄</text><line x1="8" y1="178" x2="352" y2="178" class="s-line thin"/></g>' +
    '<g data-step="4"><text x="10" y="218" class="t-cap">최대 손실</text><text x="164" y="218" class="t-body mid bad b">무제한</text></g>' +
    '<rect x="236" y="196" width="112" height="34" rx="8" class="hl" data-step="5" data-anim="sweep"/><text x="292" y="218" class="t-body mid on-hl b" data-step="5">프리미엄까지</text>' +
    '<text x="180" y="276" class="t-cap mid" data-step="6">교재 p.4 표 그대로</text>' +
    "</svg>";
  var OPT3_SVG = '<svg viewBox="0 0 360 290">' + OPT_DEFS.replace('s-ink', 's-bad') +
    '<g data-step="1"><text x="110" y="30" class="t-label mid">선물 산 사람</text><text x="250" y="30" class="t-label mid">옵션 산 사람</text>' +
    '<line x1="30" y1="56" x2="330" y2="56" class="s-ink thin"/><text x="26" y="52" class="t-cap end">0</text></g>' +
    '<rect x="70" y="56" width="80" height="170" class="bad-soft" data-step="2" data-anim="fade"/><line x1="110" y1="70" x2="110" y2="236" class="s-bad thick" marker-end="url(#ah)" data-step="2" data-anim="draw"/>' +
    '<text x="110" y="270" class="t-label mid bad" data-step="2">끝이 없어요</text>' +
    '<rect x="210" y="56" width="80" height="46" class="accent" data-step="3" data-anim="fade"/><line x1="196" y1="102" x2="304" y2="102" class="s-ink thick" data-step="3"/>' +
    '<text x="250" y="132" class="t-label mid accent" data-step="3">프리미엄에서</text><text x="250" y="156" class="t-label mid accent" data-step="3">딱 멈춤</text>' +
    '<circle cx="304" cy="102" r="8" class="hl" data-step="4" data-anim="pop" data-loop="pulse"/>' +
    "</svg>";
  var LEV_SVG = '<svg viewBox="0 0 360 300">' +
    '<line x1="30" y1="190" x2="340" y2="190" class="s-ink thin" data-step="1"/><text x="105" y="270" class="t-label mid" data-step="1">주식</text><text x="245" y="270" class="t-label mid" data-step="1">콜옵션</text>' +
    '<g data-step="2"><rect x="70" y="185" width="70" height="5" class="grey"/><rect x="70" y="190" width="70" height="5" class="grey"/><text x="105" y="176" class="t-label mid">+33%</text><text x="105" y="218" class="t-cap mid">−33%</text></g>' +
    '<rect x="210" y="50" width="70" height="140" class="accent" data-step="3" data-anim="grow"/><text x="245" y="40" class="t-big mid accent b" data-step="3" data-anim="pop">+900%</text>' +
    '<rect x="210" y="190" width="70" height="16" class="bad" data-step="4" data-anim="fade"/><text x="245" y="232" class="t-label mid bad b" data-step="4">−100%</text>' +
    '<text x="180" y="294" class="t-cap mid" data-step="5">주가 ±33%일 때 (교재 p.10)</text>' +
    "</svg>";
  var SHOCK_SVG = '<svg viewBox="0 0 360 300">' + OPT_DEFS +
    '<g data-step="1"><text x="20" y="28" class="t-cap">KOSPI200 (9.11 다음 날)</text><text x="20" y="58" class="t-label">66.55</text></g>' +
    '<polyline points="24,72 70,76 100,70 150,150" class="s-bad thick" fill="none" data-step="2" data-anim="draw"/><text x="150" y="176" class="t-label mid bad" data-step="2">58.59</text>' +
    '<g data-step="3"><text x="268" y="40" class="t-cap mid">풋옵션 가격</text><text x="268" y="74" class="t-body mid muted">1,000원</text></g>' +
    '<line x1="268" y1="86" x2="268" y2="112" class="s-ink" marker-end="url(#ah)" data-step="3" data-anim="draw"/>' +
    '<text x="268" y="150" class="t-big mid accent b" data-step="4" data-anim="pop">505,000원</text>' +
    '<rect x="50" y="206" width="260" height="62" rx="18" class="hl" data-step="5" data-anim="pop" data-loop="pulse"/><text x="180" y="246" class="t-title mid on-hl b" data-step="5">하루 만에 504배</text>' +
    '<text x="180" y="292" class="t-cap mid" data-step="6">교재 p.11 실제 사례</text>' +
    "</svg>";
  var SWORD_SVG = '<svg viewBox="0 0 360 300">' +
    '<g data-step="1"><rect x="14" y="26" width="158" height="156" rx="18" class="accent-soft"/><text x="93" y="66" class="t-label mid">풋을 산 쪽</text></g>' +
    '<text x="93" y="120" class="t-big mid accent b" data-step="2" data-anim="pop">+504배</text><text x="93" y="158" class="t-cap mid" data-step="2">1,000원 → 505,000원</text>' +
    '<g data-step="3"><rect x="188" y="26" width="158" height="156" rx="18" class="bad-soft"/><text x="267" y="66" class="t-label mid">풋을 판 쪽</text></g>' +
    '<text x="267" y="120" class="t-big mid bad b" data-step="4" data-anim="pop">−수백억</text><text x="267" y="158" class="t-cap mid" data-step="4">양매도 증권사</text>' +
    '<text x="180" y="222" class="t-label mid" data-step="5">같은 날, 같은 옵션</text>' +
    '<rect x="70" y="240" width="220" height="44" rx="22" class="ink" data-step="6" data-anim="pop"/><text x="180" y="268" class="t-body on-ink mid b" data-step="6">레버리지 = 양날의 검</text>' +
    "</svg>";
  var CALL_SVG = '<svg viewBox="0 0 360 300">' +
    '<g data-step="1"><line x1="40" y1="240" x2="344" y2="240" class="s-ink thin"/><line x1="40" y1="240" x2="40" y2="20" class="s-ink thin"/>' +
    '<text x="344" y="290" class="t-cap end">만기 주가 ST →</text><text x="48" y="28" class="t-label">CT</text><text x="190" y="264" class="t-cap mid">K 30,000</text></g>' +
    '<path d="M40 240 L190 240" class="s-accent thick" data-step="2" data-anim="draw"/><text x="52" y="226" class="t-cap" data-step="2">여기선 안 사요 → 0원</text>' +
    '<circle cx="190" cy="240" r="8" class="hl" data-step="3" data-anim="pop" data-loop="pulse"/>' +
    '<path d="M190 240 L340 90" class="s-accent thick" data-step="4" data-anim="draw"/>' +
    '<line x1="240" y1="240" x2="240" y2="190" class="s-grey dash thin" data-step="5"/><circle cx="240" cy="190" r="6" class="accent" data-step="5" data-anim="pop"/>' +
    '<text x="232" y="166" class="t-cap end" data-step="5">4만 원이면 1만 원 이득</text>' +
    '<text x="340" y="80" class="t-label end accent b" data-step="6">ST − K</text>' +
    "</svg>";
  var DERIV_EX = {
    id: "tgx4", board: "파생증권론", kicker: "예시 · 파생증권론", series: "파생증권론 · 옵션시장의 기초", after: "옵션 매입자의 최대 손실이 프리미엄인 이유 말하기 / 레버리지가 양날의 검인 이유 말하기 / CT = max(ST − K, 0) 계산하기",
    eps: [{
      title: "옵션의 정의와 최대 손실", pages: [3, 4], band: ["중간고사 망치고 누른", "수강철회, 사실 옵션임"], next: "다음 편: 1,000원이 하루 만에 505,000원 된 날",
      hookTitle: "POV: 중간고사 망치고\n{{수강철회}} 누른 나\n…그거 사실 옵션 구조임",
      concepts: [
        { id: "d1", name: "옵션(권리)", pages: [3, 4], what: "정해진 기간에 약정한 가격으로 사거나 팔 수 있는 권리예요. 의무는 없어요.", hook: "철회할까 말까, 고르는 건 나", hookType: "POV", answer: "철회할지 말지 고르는 '권리'라서 옵션 구조 (p.3)", keep: "옵션 = 사거나 팔 수 있는 권리", def: "미리 정해진 기간 동안 특정 자산을 미리 약정한 가격에 사거나 팔 수 있는 권리가 부여된 증권", weight: 3, trap: "옵션 매입자도 만기에 반드시 거래해야 한다", analogy: "수강철회 버튼: 기간 안에 누를지 말지 내 맘", limit: "옵션은 이 버튼을 프리미엄 내고 사요" },
        { id: "d2", name: "프리미엄과 최대 손실", pages: [3, 4], what: "옵션을 살 때 내는 값이 프리미엄이고, 매입자가 잃을 수 있는 건 그 프리미엄까지예요.", hook: "선물은 끝없이 잃는데, 옵션은?", hookType: "예측", keep: "매입자 최대 손실 = 프리미엄", def: "매입자의 최대손실은 프리미엄 수준에 한정", weight: 3, trap: "옵션 매입자의 손실도 이론적으로 무제한이다", analogy: "자취방 가계약금: 계약 엎어도 잃는 건 그 돈뿐", limit: "프리미엄은 집값 일부가 아니라 권리의 가격" }
      ],
      shorts: [
        { kind: "concept", c: ["d1"], hook: "철회할까 말까, 고르는 건 나", title: "옵션 = 고를 권리", cmts: ["수강철회를 이렇게 쓰네ㅋㅋㅋ 바로 이해됨","철회 버튼 = 옵션, 평생 안 까먹을 듯"], lines: ["약속한 가격에 사거나 팔 수 있는 ==권리==", "불리하면 안 쓰면 끝. 의무 없음 ㅇㅈ?"], analogy: { t: "수강철회 버튼: 기간 안에 누를지 말지 내 맘", limit: "옵션은 이 버튼을 프리미엄 내고 사요" }, keep: "옵션 = 사거나 팔 수 있는 권리", visual: { svg: OPT1_SVG, alt: "수강철회 버튼 앞에서 누른다와 안 누른다 두 갈래가 나오고, 고르는 건 나라는 뜻의 권리 표시" }, source: { page: 3, quote: "수강철회 제도는 모두 옵션의 구조를 내포한 친숙한" }, think: { what: "옵션의 핵심은 '권리'예요. 학생이 실제로 써 본 수강철회로 권리를 먼저 느끼게 해요.", how: "교재 p.3이 직접 든 일상 사례라서 비유가 틀릴 위험이 없어요." } },
        { kind: "concept", c: ["d1"], hook: "둘 다 '산 사람'인데 입장 정반대", title: "선물은 의무, 옵션은 권리", cmts: ["읽씹 가능한 쪽이 옵션이구나ㅋㅋ","선물은 확정 구매라 도망 못 감 ㄹㅇ"], lines: ["선물 산 사람: 만기 거래가 ==의무==, 선택지 없음", "옵션 산 사람: 유리할 때만 거래, 불리하면 읽씹"], analogy: { t: "중고거래: 선물은 '확정 구매', 옵션은 예약금 건 찜", limit: "선물은 처음 내는 돈이 원칙적으로 없어요" }, keep: "선물 = 의무, 옵션 = 권리", visual: { svg: OPT2_SVG, alt: "선도·선물과 옵션을 만기에, 처음 낼 돈, 최대 손실 세 줄로 비교하는 표. 옵션의 최대 손실은 프리미엄까지에 형광펜" }, source: { page: 4, quote: "만기에 거래를 이행할 의무" }, think: { what: "선물과 옵션을 헷갈리는 게 첫 함정이라 나란히 둬요.", how: "교재 p.4 비교표를 세 줄로 줄여 그렸어요." } },
        { kind: "concept", c: ["d2"], hook: "선물은 끝없이 잃는데, 옵션은?", title: "폭망해도 프리미엄까지", cmts: ["가계약금 비유 미쳤다 저장각","무제한 손실은 선물 쪽! 이거 시험 나옴"], lines: ["선물 산 사람 최대 손실: 이론적으로 무제한", "옵션 산 사람: 처음 낸 ==프리미엄==이 전부"], analogy: { t: "자취방 가계약금: 계약 엎어도 잃는 건 그 돈뿐", limit: "프리미엄은 집값 일부가 아니라 권리의 가격" }, keep: "매입자 최대 손실 = 프리미엄", visual: { svg: OPT3_SVG, alt: "선물 산 사람의 손실 막대는 아래로 끝없이 내려가고, 옵션 산 사람의 손실은 프리미엄 높이에서 멈춘다" }, source: { page: 4, quote: "프리미엄 수준에 한정" }, think: { what: "손실 한정은 옵션의 존재 이유라서 그림으로 꽂히게 해요.", how: "끝없이 내려가는 막대와 멈추는 막대를 나란히 두면 바로 보여요." } },
        { kind: "quiz", c: ["d2"], quiz: { type: "mcq", q: "옵션 산 사람, 최악의 날 최대 손실은?", opts: ["프리미엄 수준", "이론적으로 무제한", "행사가격 K만큼", "기초자산 가격 전부"], a: 0, why: "불리하면 포기하면 끝이라 잃는 건 낸 프리미엄까지(p.4 표). '무제한'은 선도·선물 매입자 쪽이에요.", hint: "옵션 산 사람은 불리하면 안 써도 돼요." } }
      ]
    }, {
      title: "레버리지와 풋옵션 사례", pages: [10, 11], band: ["하루 만에 504배 된", "1,000원짜리 옵션"], next: "다음 편: 폭락장에서도 0에서 딱 멈추는 그래프",
      hookTitle: "2001년 9월, 하루 만에\n{{1,000원}}짜리 옵션이\n{{505,000원}}이 됐다",
      concepts: [
        { id: "d3", name: "레버리지", pages: [9, 10], what: "적은 돈(프리미엄)으로 주식 직접 투자와 비슷한 크기의 손익을 얻는 성질이에요.", hook: "주식 33% 떡상할 때 옵션은 몇 %?", hookType: "숫자", answer: "1,000원 콜옵션은 +900%, 대신 떨어지면 −100% (p.10)", keep: "레버리지 = 수익률도 손실률도 확대", def: "기초자산에 직접 투자하는 경우에 비해 적은 금액으로 유사한 규모의 손익 노출을 얻을 수 있는 성질", weight: 3, trap: "레버리지는 수익률만 키우고 손실률은 그대로다", analogy: "한정판 굿즈 예약금만 걸고 리셀가 차익 노리기", limit: "굿즈는 손에 남지만, 옵션은 안 오르면 0원" },
        { id: "d4", name: "양날의 검 (풋옵션 사례)", pages: [11], what: "같은 옵션이 산 쪽엔 504배, 판 쪽(양매도 증권사)엔 수백억 원 손실이 됐어요.", hook: "근데 반대편에 선 사람은?", hookType: "결과", keep: "레버리지 = 양날의 검", weight: 2, trap: "프리미엄을 받는 양매도는 안전하다", tragic: true }
      ],
      shorts: [
        { kind: "concept", c: ["d3"], hook: "주식 33% 떡상할 때 옵션은 몇 %?", title: "+900% 실화임?", cmts: ["1,000원으로 +900%면 나도 살래","근데 −100%도 있다는 거 잊지 마라ㅋㅋ"], lines: ["30,000원 주식 대신 ==1,000원== 콜옵션을 샀다면", "40,000원이면 +900%, 20,000원이면 −100%"], analogy: { t: "한정판 굿즈 예약금만 걸고 리셀가 차익 노리기", limit: "굿즈는 손에 남지만, 옵션은 안 오르면 0원" }, keep: "레버리지 = 수익률도 손실률도 확대", visual: { svg: LEV_SVG, alt: "주식은 +33%와 −33%로 작은 막대, 콜옵션은 +900%로 큰 파란 막대와 −100% 빨간 막대" }, source: { page: 10, quote: "옵션투자 수익률은 +900%와 −100%로 극단적인" }, think: { what: "숫자 하나의 충격으로 레버리지를 체감하게 해요.", how: "교재 p.10 수치 예제의 네 숫자만 막대로 세웠어요." } },
        { kind: "concept", c: ["d4"], hook: "9.11 테러 다음 날, 한국 증시", title: "하루 만에 504배", lines: ["KOSPI200 66.55 → ==58.59== 급락", "1,000원 풋옵션(팔 권리), 종가 505,000원"], keep: "1일 수익률 504배 (50,400%)", calm: true, visual: { svg: SHOCK_SVG, alt: "KOSPI200이 66.55에서 58.59로 꺾여 내려가고, 풋옵션 가격이 1,000원에서 505,000원으로 뛰어 하루 만에 504배" }, source: { page: 11, quote: "종가 기준 505,000원으로 마감되었다" }, think: { what: "실제 사건은 레버리지를 잊지 못하게 만들어요. 비극이 얽힌 날이라 밈 없이 사실만 담담히 써요.", how: "지수 하락선과 가격 숫자를 나란히 두고 마지막에 504배를 보여요." } },
        { kind: "concept", c: ["d4"], hook: "근데 반대편에 선 사람은?", title: "판 쪽은 수백억 손실", cmts: ["양매도 안전하다며… 반전 소름","레버리지 = 양날의 검, 이제 체감됨"], lines: ["프리미엄 받는 ==양매도==, '안전'해 보였는데", "같은 날 그 증권사들은 수백억 원대 손실"], analogy: { t: "단톡방 폰 보험 해 주다 단체로 액정 깨진 날", limit: "실제 옵션 매도자는 증거금을 미리 맡겨야 해요" }, keep: "레버리지 = 양날의 검", visual: { svg: SWORD_SVG, alt: "왼쪽 풋을 산 쪽은 +504배, 오른쪽 풋을 판 양매도 증권사는 −수백억, 아래 레버리지 = 양날의 검" }, source: { page: 11, quote: "증권사들이 수백억 원대 손실을 입은" }, think: { what: "썰의 반전: 누가 벌면 누군가는 잃어요.", how: "산 쪽과 판 쪽을 좌우로 나눠 같은 사건의 두 얼굴을 보여요." } },
        { kind: "quiz", c: ["d4"], quiz: { type: "mcq", q: "1,000원 풋옵션이 505,000원이 됐어요. 1일 수익률은?", opts: ["504배", "505배", "50.4배", "5,040배"], a: 0, why: "(505,000 − 1,000) ÷ 1,000 = 504배(50,400%). 505배는 처음 낸 돈까지 센 함정이에요. p.11.", hint: "수익률 = 번 돈 ÷ 처음 낸 돈" } }
      ]
    }, {
      title: "콜옵션 만기 가치", pages: [15, 16], band: ["주가가 아무리 떡락해도", "0원 밑으론 안 간다고?"], next: "다음 편: 반대로 '팔 권리' 풋옵션은 어디서 꺾일까?",
      hookTitle: "주가가 아무리 떡락해도\n콜옵션 만기 가치는\n{{0원}} 아래로 안 감",
      concepts: [
        { id: "d5", name: "콜옵션 만기 가치", pages: [15, 16], what: "만기 주가가 행사가격보다 높으면 ST − K, 아니면 0이에요.", hook: "3만 원에 사는 권리, 주가 4만 원이면?", hookType: "예측", answer: "CT = max(ST − K, 0)이라 0 아래로 안 가요 (p.15)", keep: "CT = max(ST − K, 0)", def: "CT = max[ ST − K, 0 ]", weight: 3, trap: "주가가 K보다 낮으면 콜옵션 가치가 음수가 된다", analogy: "중고거래 '3만 원에 넘길게' 약속: 시세 4만이면 1만 이득", limit: "그 약속은 공짜지만, 콜은 프리미엄 내고 사요" }
      ],
      shorts: [
        { kind: "concept", c: ["d5"], hook: "3만 원에 사는 권리, 주가 4만 원이면?", title: "콜 가치 = 하키스틱", cmts: ["하키스틱 그래프 이제야 이해함","K 넘으면 1:1로 오르는 거 ㅇㅈ"], lines: ["K보다 오르면 ==ST − K==만큼 이득", "K 이하면 권리 포기가 국룰, 만기 가치 0"], analogy: { t: "중고거래 '3만 원에 넘길게' 약속: 시세 4만이면 1만 이득", limit: "그 약속은 공짜지만, 콜은 프리미엄 내고 사요" }, keep: "CT = max(ST − K, 0)", visual: { svg: CALL_SVG, alt: "가로축 만기 주가, K 30,000까지는 0에 붙은 선, K에서 꺾여 1:1로 올라가는 하키스틱 모양 그래프. 4만 원이면 1만 원" }, source: { page: 15, quote: "CT = max[ ST − K, 0 ]" }, think: { what: "max 공식은 꺾인 그래프로 보면 외울 필요가 없어요.", how: "평평한 구간과 꺾이는 점, 올라가는 구간을 차례로 그려요." } },
        { kind: "concept", c: ["d5"], hook: "주가 20,000원이면 −10,000원일까?", title: "마이너스는 없다", cmts: ["max 빼먹어서 틀린 사람 손ㅋㅋ","0에서 딱 멈추는 거 개념 정리 끝"], lines: ["K = 30,000원 콜, 만기 주가 20,000원이면", "max(−10,000, 0) = ==0원==, 음수는 컷"], keep: "ST ≤ K → 만기 가치 0", visual: { type: "calc", rows: [{ t: "ST 60,000 − 30,000 = 30,000", n: "깊은 내가격" }, { t: "ST 40,000 − 30,000 = 10,000", n: "내가격" }, { t: "ST 30,000 → max(0, 0) = 0", n: "등가격" }, { t: "ST 20,000 → max(−10,000, 0) = 0", n: "외가격" }], ans: "CT = max(ST − K, 0)" }, source: { page: 16, quote: "ST ≤ K 구간에서는 가치가 0" }, think: { what: "교재 p.16 표의 숫자를 그대로 한 줄씩 풀어요.", how: "음수가 0으로 바뀌는 줄이 핵심이라 마지막에 둬요." } },
        { kind: "quiz", c: ["d5"], quiz: { type: "mcq", q: "K = 30,000원인 콜옵션, 만기 주가가 20,000원이면 만기 가치는?", opts: ["0원", "−10,000원", "10,000원", "20,000원"], a: 0, why: "max(20,000 − 30,000, 0) = 0. −10,000원은 max를 빼먹은 함정! 손실은 이미 낸 프리미엄까지(p.15~16).", hint: "max 안 두 값 중 큰 쪽이에요." } }
      ]
    }]
  };
  var EXS = [
    DERIV_EX,
    {
      id: "tgx1", kicker: "예시 · 대학 전공 교재", series: "공급사슬관리 9강 · EOQ", after: "주문비와 보관비가 반대로 움직이는 이유 말하기 / EOQ 공식으로 주문량 계산하기",
      eps: [{
        title: "경제적 주문량(EOQ)", pages: [17, 18, 19],
        /* ops #24 (12/3): the 9강 opening line, the two cost words in blue */
        hookTitle: "자주 시키면 {{배달비}}가,\n왕창 사면 {{창고비}}가 늘어요.\n딱 맞는 주문량은 몇 개일까요?",
        concepts: [
          { id: "e1", name: "주문비와 보관비", pages: [17], what: "자주 주문하면 주문비가, 많이 사 두면 보관비가 늘어요.", hook: "자주 시키면 배달비가, 왕창 사면 창고비가 늘어요. 딱 맞는 주문량은 몇 개일까요?", hookType: "예측", keep: "두 비용의 합이 가장 낮은 곳", def: "주문비용과 재고유지비용의 합이 최소가 되는 주문량", weight: 3, answer: "두 비용을 더한 합계가 가장 낮은 주문량, 예시에서는 200개예요" },
          { id: "e2", name: "EOQ 공식", pages: [18], what: "두 비용의 합이 가장 작아지는 주문량을 구하는 공식이에요.", keep: "EOQ = √(2DS ÷ H)", def: "EOQ = √(2DS/H)", weight: 3, trap: "S가 4배면 EOQ도 4배라고 보기" }
        ],
        shorts: [
          { kind: "concept", c: ["e1"], title: "두 비용은 반대로 움직여요", lines: ["주문량을 늘리면 ==주문비==는 줄고 보관비는 늘어요.", "둘을 더한 합계가 가장 낮은 곳이 답이에요."], visual: { svg: EOQ_SVG, alt: "주문량이 늘수록 주문비 곡선은 내려가고 보관비 직선은 올라간다. 두 비용을 더한 합계 곡선이 가장 낮은 점에 EOQ 표시" }, think: { what: "주문비와 보관비는 시소처럼 반대로 움직여요. 한쪽만 줄이면 다른 쪽이 커져요.", how: "두 선과 합계 곡선을 한 그래프에 겹쳐 그리면, 가장 낮은 점이 왜 답인지 바로 보여요." }, source: { page: 17, quote: "주문비용과 재고유지비용의 합이 최소가 되는 주문량" }, tag: "시험 포인트" },
          { kind: "concept", c: ["e2"], title: "EOQ 공식", lines: ["기호 세 개만 알면 돼요.", "S는 루트 안 ==위쪽==, H는 아래쪽이에요."], visual: { svg: EOQ_F_SVG, alt: "EOQ = √(2DS ÷ H) 공식과 D, S, H 세 기호의 뜻" }, think: { what: "공식의 기호마다 뜻을 붙여 두면 외우지 않아도 읽혀요.", how: "공식을 맨 위에 두고 기호를 하나씩 풀어서, 어디가 분자이고 분모인지 남겨요." }, source: { page: 18, quote: "EOQ = √(2DS/H)" } },
          { kind: "concept", c: ["e2"], title: "숫자로 풀어 봐요", lines: ["D 1,000개 · S 20,000원 · H 1,000원", "한 번에 ==200개==씩 주문하면 돼요."], visual: { type: "calc", rows: [{ t: "2 × 1,000 × 20,000 = 40,000,000", n: "2DS" }, { t: "40,000,000 ÷ 1,000 = 40,000", n: "÷ H" }, { t: "√40,000 = 200", n: "루트" }], ans: "EOQ = 200개" }, think: { what: "공식은 숫자를 넣어 한 줄씩 풀어 볼 때 남아요.", how: "계산을 한 줄에 한 단계씩, 마지막 답만 크게 보여 줘요." }, source: { page: 18, quote: "연간 수요 1,000개, 1회 주문비 20,000원, 단위당 연간 유지비 1,000원" } },
          { kind: "quiz", c: ["e2"], quiz: { type: "mcq", q: "한 번 주문할 때 드는 비용 S가 4배가 되면 EOQ는?", opts: ["2배가 돼요", "4배가 돼요", "그대로예요", "절반이 돼요"], a: 0, why: "S는 루트 안에 있어요. √4 = 2라서 EOQ는 2배가 돼요.", hint: "공식에서 S가 어디에 들어 있는지 보세요." } }
        ]
      }]
    },
    {
      id: "tgx2", kicker: "예시 · 자격증 민법", series: "민법 제245조 · 점유취득시효", after: "점유취득시효의 요건 네 가지 말하기 / 등기가 왜 필요한지 설명하기",
      eps: [{
        title: "점유취득시효", pages: [],
        concepts: [
          { id: "l1", name: "점유취득시효의 요건", pages: [], what: "20년, 소유의 의사, 평온, 공연. 네 가지를 채워야 해요.", hook: "남의 땅도 20년 쓰면 내 것이 될까요?", hookType: "착각", keep: "20년 · 소유의 의사 · 평온 · 공연", def: "20년간 소유의 의사로 평온, 공연하게 부동산을 점유하는 자는 등기함으로써 그 소유권을 취득한다.", weight: 3, answer: "네 요건을 채우고 등기까지 해야 내 것이 돼요" },
          { id: "l2", name: "등기", pages: [], what: "조건을 채운 뒤 등기를 해야 소유권을 얻어요.", keep: "등기해야 소유권 취득", weight: 3, trap: "20년이 지나면 바로 소유권을 얻는다" }
        ],
        shorts: [
          { kind: "concept", c: ["l1"], title: "네 가지 조건", lines: ["네 칸을 다 채운 다음", "==등기==까지 해야 내 것이 돼요."], visual: { svg: LAW_SVG, alt: "20년, 소유의 의사, 평온, 공연 네 칸이 채워지고 화살표가 등기로, 등기에서 소유권으로 이어진다" }, think: { what: "요건 네 개와 마지막 절차(등기)를 따로 기억해야 해요.", how: "네 칸을 체크리스트처럼 채운 뒤 한 단계 더 내려가게 그려서 순서를 남겨요." }, source: { page: 1, quote: LAW245 }, tag: "조문" },
          { kind: "concept", c: ["l2"], title: "흔한 착각", lines: ["20년이 지나도 바로 내 땅은 아니에요.", "==등기==를 마쳐야 소유권을 얻어요."], visual: { svg: LAW_CHAT_SVG, alt: "나: 20년 넘게 살았으니 벌써 내 땅이죠? 선배: 아직이에요. 등기를 마쳐야 소유권을 얻어요." }, think: { what: "기간만 채우면 끝이라고 착각하기 쉬워요.", how: "친구와 나누는 대화로 착각을 그대로 보여 주고 바로 바로잡아요." }, source: { page: 1, quote: LAW245 } },
          { kind: "quiz", c: ["l2"], quiz: { type: "mcq", q: "점유취득시효로 소유권을 얻으려면 마지막에 꼭 해야 하는 것은?", opts: ["등기", "20년치 세금 내기", "이웃의 동의 받기", "법원의 허가 받기"], a: 0, why: "제245조 ①은 '등기함으로써' 소유권을 취득한다고 적어요.", hint: "조문의 끝 '…함으로써' 앞을 보세요." } }
        ]
      }]
    }
  ];
  /* 12/18 owner: "기존에 만든 예시 채널들은 전부 없애고, 새로 만든거만 3개" (tg/ex1218.js) */
  if (W.ST_EX1218 && W.ST_EX1218.length) EXS = W.ST_EX1218.slice();
  else if (X && X.packs) {
    var ORDER = ["kor", "bio", "math", "eng", "hist", "law", "econ", "voca"];
    EXS.push({
      id: "tgx3", kicker: "예시 · 8과목 맛보기", series: "8과목 맛보기 · 자료마다 다른 그림", after: "같은 엔진이 과목마다 다른 그림을 설계하는지 보기",
      eps: ORDER.filter(function (k) { return X.packs[k]; }).map(function (k) {
        var pk = X.packs[k];
        return { title: pk.plan.title, label: pk.label, pages: [], concepts: pk.plan.concepts, shorts: pk.shorts, plan: pk.plan };
      })
    });
  }
  var exMemo = null;
  function buildExamples() {
    if (exMemo) return exMemo;
    exMemo = EXS.map(function (s) {
      var decks = s.eps.map(function (ep) {
        /* 12/11: an example kept in today's story form (the page writer's own answer: open + scenes + quiz), so a
           tested story can be saved as example material exactly as the app drew it */
        if (ep.read) {
          var raw = ep.read, rd = null;
          try { rd = E.cleanPage(Object.assign({}, raw, { scenes: [raw.open].concat(raw.scenes || []).filter(Boolean) }), ep.pages[0], ep.text || ""); } catch (e) { console.warn("[tg example]", e && (e.message || e.code)); }
          if (rd && rd.scenes && rd.scenes.length) {
            var dk = readDeck({ nums: [ep.pages[0]], done: {}, seed: s.seed || 1, title: s.series, meta: null }, ep.pages[0], rd, ep.pages);
            if (ep.title) dk.title = clip(ep.title, 40);
            return ST.normalizeDeck(Object.assign(dk, { ex: true }), ep.pages);
          }
        }
        var plan = ep.plan || { title: s.series, design: { world: "" }, concepts: ep.concepts };
        var shorts = E.validate(ep.shorts).deck.shorts;
        var deck = toDeck(shorts, ep.concepts, plan, ep.pages, { ex: true, hookTitle: ep.hookTitle, next: ep.next, band: ep.band, board: s.board || "" });
        deck.title = clip(ep.title, 40);
        if (s.id === "tgx2") deck.cards.forEach(function (c) { c.src = "민법 제245조 ①"; c.srcText = LAW245; delete c.p; });
        return ST.normalizeDeck(Object.assign(deck, { ex: true }), ep.pages);
      });
      var lines = ["SERIES " + s.series, "AFTER " + s.after];
      decks.forEach(function (d, i) {
        lines.push("SHORT " + (i + 1) + " | " + d.title.replace(/[|\n]/g, " ") + " | concept=" + d.title.replace(/[|\n]/g, " "));
        lines.push("STEP 1 " + (d.hook || "오늘의 질문").replace(/[|\n=>]/g, " ") + " => 질문으로 시작");
        lines.push("STEP 2 핵심을 그림으로 => 이 자료에 맞춘 그림");
        lines.push("STEP 3 확인 문제 => 바로 풀기");
      });
      return { id: s.id, kicker: s.kicker, planText: lines.join("\n") + "\n", decks: decks, raws: decks.map(ST.rawOf) };
    });
    return exMemo;
  }
  ST.exampleSeries = buildExamples;
  /* a page (a test artifact) can add its own example: {id: "tgx5", kicker, series, after, pdf?, slide?, eps: [{title, pages, read, text}]} */
  TG.addExample = function (spec, first) {
    if (!spec || !/^tgx\d$/.test(spec.id || "") || !Array.isArray(spec.eps)) return false;
    EXS = EXS.filter(function (x) { return x.id !== spec.id; });
    if (first) EXS.unshift(spec); else EXS.push(spec);
    exMemo = null;
    if (spec.pdf && ST.exPdf) ST.exPdf[spec.id] = spec.pdf;
    if (spec.slide && ST.heroSlides) { ST.heroSlides = ST.heroSlides.filter(function (x) { return x.src !== spec.id; }); if (first) ST.heroSlides.unshift(spec.slide); else ST.heroSlides.push(spec.slide); }
    return true;
  };
  ST.exampleDeck = function (id) {
    var m = /^(tgx\d)(?:-(\d+))?$/.exec(String(id || ""));
    if (!m) return null;
    var s = buildExamples().filter(function (x) { return x.id === m[1]; })[0];
    return s ? s.decks[(+m[2] || 1) - 1] || s.decks[0] : null;
  };
  ST.heroSlides = [
    { src: "tgx4", deck: "tgx4", href: "#w-tgx4-1", name: "파생증권론 · 옵션", tag: "대학 전공 교재 · 예시", head: "수강철회,\n그거 사실 옵션임", body: "1,000원이 하루 만에 505,000원이 된 실제 사례까지, 비유와 그림으로 꽂아요." },
    { src: "tgx1", deck: "tgx1", href: "#w-tgx1-1", name: "공급사슬관리 9강 EOQ", tag: "대학 전공 교재 · 예시", head: "자주 시키면 배달비가,\n왕창 사면 창고비가 늘어요", body: "딱 맞는 주문량은 몇 개일까요? 그래프 한 장으로 풀어 줘요." },
    { src: "tgx3", deck: "tgx3-2", href: "#w-tgx3-2", name: "광합성", tag: "고등 생명과학 · 예시", head: "과정은 흐름으로,\n움직이며 보여 줘요", body: "그래프, 표, 그림, 공식, 대화 중 이 자료에 맞는 것만 골라요." },
    { src: "tgx2", deck: "tgx2", href: "#w-tgx2-1", name: "민법 제245조 점유취득시효", tag: "자격증 · 민법 · 예시", head: "딱딱한 조문이\n네 칸으로 남아요", body: "지어낸 말 대신, 내 자료 원문을 짚어 설명해요." }
  ];
  if (W.ST_EX1218_HERO && W.ST_EX1218_HERO.length) ST.heroSlides = W.ST_EX1218_HERO.slice();

  /* How it works (demo side panel): the engine pipeline in plain words */
  ST.hiwSteps = [
    { t: "0. 자료 읽기 (이 기기)", d: "PDF를 이 기기에서 쪽마다 글자로 읽어요. 파일은 서버에 보내지 않고, 고른 범위의 글자만 보내요." },
    { t: "1. 이 자료만을 위한 설계 (생각 단계)", d: "AI가 자료 전체를 먼저 읽고, 고를 메뉴 없이 이 자료에 맞는 시각 언어를 처음부터 정해요. 그래프, 표, 그림, 공식, 대화 중 무엇이 맞는지, 개념마다 무엇을 그리고 어떻게 움직일지 적어요. 만드는 화면에서 이 설계가 실시간으로 보여요." },
    { t: "2. 편마다 그림 그리기", d: "개념 2~3개를 1분 안팎의 한 편으로 묶고, 설계대로 개념마다 그림(SVG)을 직접 그려요. 쉬운 해요체, 한 장에 생각 하나, 일상 비유, 핵심어 형광펜, 헷갈리는 점을 찌르는 확인 문제까지 함께 써요." },
    { t: "3. 화면에 맞추기 (엔진)", d: "글자 위치·크기·색·등장 순서는 엔진이 정해요. 제목은 넘치면 줄이고, 그림 속 글자는 13px 아래로 내려가지 않아요. 그림은 읽는 순서대로 약 2.4초 안에 그려지고, 돌아온 카드는 완성된 모습으로 보여요. 라이트·다크 모두 같은 규칙이에요." },
    { t: "비용과 시간", d: "설계에 한 번, 편마다 한 번 Claude를 불러요. 첫 편은 보통 1분 안팎이면 나오고, 나머지는 보는 동안 계속 만들어요." }
  ];

  /* ======================= dev-only mock sample (?mock=1) ======================= */
  if (MOCK) {
    var prevClaude = W.claude;
    var lastPlan = null;
    var sleep = function (ms, sig) { return new Promise(function (res, rej) { var t = setTimeout(res, ms); if (sig) sig.addEventListener("abort", function () { clearTimeout(t); rej({ code: "cancelled" }); }, { once: true }); }); };
    var stream = async function (text, o, think) {
      o = o || {};
      await sleep(think, o.signal);
      var step = Math.max(40, Math.ceil(text.length / 24)), out = "";
      for (var i = 0; i < text.length; i += step) { out += text.slice(i, i + step); if (o.onText) try { o.onText({ text: out, delta: text.slice(i, i + step) }); } catch (e) {} await sleep(qs.get("fast") === "1" ? 5 : 90, o.signal); }
      return out;
    };
    var words = function (t) {
      var seen = {};
      return String(t).split(/\s+/).map(function (w) { return w.replace(/[^가-힣A-Za-z0-9]/g, "").replace(/(은|는|이|가|을|를|의|에|와|과|도|로|으로|에서|이다|이며|하고|한다|해요)$/, ""); })
        .filter(function (w) { if (w.length < 2 || w.length > 7 || !/[가-힣]/.test(w) || seen[w]) return false; seen[w] = 1; return true; });
    };
    var HT = ["착각", "숫자", "장면", "예측", "결과", "썰", "POV"];
    /* list-shaped page: many short "term - meaning" / "term | meaning" lines */
    var listRows = function (text) { return String(text).split("\n").map(function (l) { return l.trim(); }).filter(function (l) { return /^[^\s].{0,24}\s(?:[-:|=]|–)\s.+/.test(l) || /\s\|\s/.test(l); }).map(function (l) { var m = l.split(/\s(?:[-:|=]|–)\s/); return { w: m[0].trim().slice(0, 18), m: m.slice(1).join(" ").trim().slice(0, 24) }; }); };
    var mockPlan = function (prompt) {
      var parts = String(prompt).split(/\n\[p\.(\d+)\][^\n]*\n/);
      var pages = [];
      for (var i = 1; i < parts.length; i += 2) pages.push({ n: +parts[i], text: String(parts[i + 1] || "").split(/\n\n\[p\./)[0] });
      var concepts = [];
      /* 그림 쪽: a page with no text is only taught when its photo came along ([p.N 그림]); &uncite=5,7 drops pages on purpose */
      var uncite = (qs.get("uncite") || "").split(",").map(Number).filter(Boolean);
      pages = pages.filter(function (p) { return uncite.indexOf(p.n) < 0 && (p.text.trim() || prompt.indexOf("[p." + p.n + " 그림]") >= 0); });
      pages.forEach(function (p) { if (!p.text.trim()) p.text = "p." + p.n + " 그림 내용\n첨부한 사진 [p." + p.n + " 그림]에서 읽은 도식의 이름표와 사례를 정리해요."; });
      /* 12/9: a page with nothing to learn goes to skip; a page with several '■' sections gives one concept per section */
      var skip = [], units = [];
      pages.forEach(function (p) {
        var hd = p.text.slice(0, 80);
        if (/목\s*차|머리말|시험 안내|이 책의 구성/.test(hd) || p.text.replace(/\s/g, "").length < 40) { skip.push({ p: p.n, why: (hd.match(/목\s*차|머리말|시험 안내|이 책의 구성/) || ["표지"])[0] }); return; }
        var secs = p.text.split(/\n(?=■)/).slice(1);
        if (secs.length >= 2) secs.forEach(function (x) { units.push({ n: p.n, text: x.replace(/^■\s*/, "") }); });
        else units.push(p);
      });
      units.slice(0, 40).forEach(function (p, j) {
        var lines = p.text.split("\n").map(function (l) { return l.trim(); }).filter(Boolean);
        var head = (lines[0] || "").replace(/^[\d.\s]+/, "");
        var name = head.slice(0, 16) || "개념 " + (j + 1);
        var rows = listRows(p.text);
        var sent = (lines.slice(1).join(" ").split(/(?<=[.다요])\s/)[0] || head).slice(0, 70);
        var star = /★|시험|중요|기출/.test(p.text);
        var w = words(lines.slice(1).join(" "));
        var trapL = ((p.text.match(/(?:함정|오답|착각)[^\n]*?[:：]\s*([^\n]{6,80})/) || [])[1] || "").replace(/\s*[(（][^)）]*[)）]?/g, "").replace(/[.。]\s*$/, "").slice(0, 40);
        var starL = ((p.text.match(/(?:★|시험 포인트|중요)[^\n:：]*[:：]\s*([^\n.]{6,60})/) || [])[1] || "").trim();
        var cut = function (t, n) { t = String(t || "").replace(/\s+/g, " ").trim(); if (t.length <= n) return t; var k = t.lastIndexOf(" ", n); return t.slice(0, k > 6 ? k : n); };
        var c = { id: "c" + (concepts.length + 1), name: name, full: head.length > 16 ? head.slice(0, 60) : "", pages: [p.n], weight: star ? 3 : 2, hook: "", hookType: HT[concepts.length % 5], answer: sent.slice(0, 48), what: sent, def: sent.slice(0, 110), keep: cut(starL || sent.split(/[,，]|(?<=[고며])\s/)[0], 22) || name, confuse: (w[1] || "비슷한 말") + "과 헷갈려요", trap: trapL || (star ? (w[0] || name) + "만 있으면 끝이라고 생각하기 쉬워요" : ""), exam: "", fun: "", analogy: j % 2 ? "" : "줄 서서 차례로 들어가는 버스 같아요", limit: j % 2 ? "" : "실제로는 순서를 건너뛰는 경우도 있어요", how: "핵심 낱말 세 개를 흐름으로 이어 보여 줘요", visual: (w.slice(0, 3).join(" → ") || head) + " 흐름 그림", motion: "등장만", qs: [], span: "", _w: w };
        var HK = { "착각": (w[0] || name) + "만 보면 끝? 아니에요", "숫자": "핵심은 딱 " + Math.min(3, Math.max(2, w.length)) + "단계예요", "장면": "시험 전날 밤, 이 그림 하나면 돼요", "예측": "먼저 찍어 보세요: 마지막은 " + (w[2] ? "무엇?" : "어디?"), "결과": "결과는 " + (w[2] || "하나") + ", 이유는 지금부터" };
        c.hook = HK[c.hookType];
        if (rows.length >= 5) { c.span = rows[0].w + "~" + rows[rows.length - 1].w; c.count = rows.length; c._rows = rows; c.keep = rows.length + "개, 헷갈리는 짝부터"; c.trap = rows[0].w + "와 " + rows[1].w + "를 바꿔 쓰기 쉬워요"; c.hook = "비슷하게 생긴 " + rows.length + "개, 짝으로 외워요"; c.hookType = "숫자"; c.analogy = ""; c.limit = ""; }
        concepts.push(c);
      });
      var R = { title: (concepts[0] && concepts[0].name) || "학습 자료", material: { what: "쪽마다 개념 하나를 설명하는 일반 교양 자료예요.", who: "처음 배우는 대학생", form: "강의 자료", goal: "개념마다 핵심을 한 줄로 말할 수 있어요.", order: "자료 순서를 따라가요." }, hard: ["비슷한 용어를 헷갈려요"], fun: ["흐름이 눈에 보이면 쉬워요"], design: { world: "개념마다 낱말 상자가 차례로 이어지는 흐름 지도", style: "상자와 화살표, 핵심은 노란 형광", terms: "용어는 상자 안에", formulas: "", examples: "자료 속 예만", quotes: "", dialogue: "쓰지 않아요", quizStyle: "헷갈리는 짝을 고르는 객관식과 OX", motion: "상자가 하나씩 나타나요", tone: "다정하게" }, concepts: concepts }
      R.skip = skip;
      return R;
    };
    var flowSvg = function (w, name, j) {
      var a = esc(w[0] || name), b = esc(w[1] || "핵심"), c = esc(w[2] || "결과");
      if (j % 2) return '<svg viewBox="0 0 360 280"><circle cx="180" cy="140" r="58" class="accent" data-step="1" data-anim="pop"/><text x="180" y="146" class="t-label on-accent mid b" data-step="1">' + esc(name.slice(0, 7)) + '</text>' +
        '<line x1="132" y1="104" x2="84" y2="64" class="s-muted" data-step="2"/><rect x="12" y="30" width="132" height="44" rx="14" class="surface" data-step="2"/><text x="78" y="58" class="t-label mid" data-step="2">' + a + '</text>' +
        '<line x1="228" y1="104" x2="276" y2="64" class="s-muted" data-step="3"/><rect x="216" y="30" width="132" height="44" rx="14" class="surface" data-step="3"/><text x="282" y="58" class="t-label mid" data-step="3">' + b + '</text>' +
        '<line x1="180" y1="198" x2="180" y2="222" class="s-muted" data-step="4"/><rect x="104" y="222" width="152" height="46" rx="14" class="hl" data-step="4" data-loop="pulse"/><text x="180" y="251" class="t-label on-hl mid b" data-step="4">' + c + "</text></svg>";
      return '<svg viewBox="0 0 360 300"><rect x="20" y="16" width="320" height="64" rx="18" class="surface" data-step="1"/><text x="180" y="55" class="t-label mid b" data-step="1">' + a + '</text>' +
        '<path d="M180 84 V112" class="s-accent thick" data-step="2" data-anim="draw"/><rect x="20" y="118" width="320" height="64" rx="18" class="accent-soft" data-step="2"/><text x="180" y="157" class="t-label accent mid b" data-step="2">' + b + '</text>' +
        '<path d="M180 186 V214" class="s-accent thick" data-step="3" data-anim="draw"/><rect x="20" y="220" width="320" height="64" rx="18" class="accent" data-step="3" data-loop="pulse"/><text x="180" y="259" class="t-label on-accent mid b" data-step="3">' + c + "</text></svg>";
    };
    var mockBatch = function (prompt) {
      var ids = ((String(prompt).match(/\[\[TGE1203:BATCH ids=([^\]]+)\]\]/) || [])[1] || "").split(",");
      var plan = lastPlan || { concepts: [] };
      var cs = ids.map(function (id) { return plan.concepts.filter(function (c) { return c.id === id; })[0] || (W.__mockPlans || {})[id] || { id: id, name: "개념", pages: [1], what: "", _w: [] }; });
      var out = [];
      cs.forEach(function (c, j) {
        var w = c._w || [];
        if (c._rows) {
          /* list concept: at most 4 items a card, alternating reveal list → contrast pair → quick match */
          for (var r = 0; r < c._rows.length; r += 4) {
            var grp = c._rows.slice(r, r + 4), mode = (r / 4) % 2;
            if (mode === 0) out.push({ kind: "concept", c: [c.id], hook: r ? "" : c.hook, title: c._rows.length > 4 ? grp[0].w + " ~ " + grp[grp.length - 1].w : c.name, lines: ["뜻을 먼저 떠올리고 탭해요."], keep: r ? "" : c.keep, visual: { type: "vocab", items: grp.map(function (x) { return { w: x.w, m: x.m }; }) }, think: { what: c.what, how: "4개씩 끊어 떠올리게 해요" }, source: { page: c.pages[0], quote: grp[0].w + " " + grp[0].m } });
            else out.push({ kind: "concept", c: [c.id], hook: "이 둘이 가장 헷갈려요", title: grp[0].w + " vs " + (grp[1] || grp[0]).w, lines: ["==" + grp[0].w + "==: " + grp[0].m, (grp[1] || grp[0]).w + ": " + (grp[1] || grp[0]).m], visual: { svg: '<svg viewBox="0 0 360 200"><rect x="12" y="20" width="160" height="150" rx="16" class="accent-soft" data-step="1"/><text x="92" y="100" class="t-label accent mid b" data-step="1">' + esc(grp[0].w.slice(0, 9)) + '</text><rect x="188" y="20" width="160" height="150" rx="16" class="surface" data-step="2"/><text x="268" y="100" class="t-label mid b" data-step="2">' + esc((grp[1] || grp[0]).w.slice(0, 9)) + '</text><text x="180" y="196" class="t-cap mid" data-step="3">VS</text></svg>', alt: "두 항목 대비" }, think: { what: c.confuse, how: "두 항목을 나란히 놓아요" }, source: { page: c.pages[0], quote: grp[0].w + " " + grp[0].m } });
          }
          var pr = c._rows.slice(0, 4).map(function (x) { return [x.w.slice(0, 12), x.m.slice(0, 18)]; });
          if (pr.length >= 3) out.push({ kind: "quiz", c: [c.id], quiz: { type: "match", q: "짝을 이어 보세요", pairs: pr, src: "자료" } });
          return;
        }
        var sh = { kind: "concept", c: [c.id], hook: j === 0 ? "" : c.hook, title: c.name, lines: [c.what.slice(0, 36), (w[0] || c.name) + "에서 ==" + (w[2] || "결과") + "==까지 이어져요."], keep: c.keep, visual: { svg: flowSvg(w, c.name, j), alt: c.name + " 흐름 그림" }, think: { what: c.what, how: c.how }, source: { page: c.pages[0] || 1, quote: c.what.slice(0, 90) }, tag: j === 0 ? "핵심" : "" };
        if (c.analogy) sh.analogy = { t: c.analogy, limit: c.limit };
        if (j === 1) sh.extra = "다른 교재에서는 단계를 더 잘게 나누기도 해요";
        out.push(sh);
      });
      var c0 = cs.filter(function (c) { return !c._rows; })[0];
      if (!c0) return { shorts: out };
      var other = plan.concepts.filter(function (c) { return c.id !== c0.id; }).map(function (c) { return c.name; });
      if (qs.get("quiz") === "mid" && out.length > 1) out.splice(1, 0, { kind: "quiz", c: [c0.id], quiz: { type: "mcq", q: "그림에서 맨 위 상자는?", opts: [(c0._w || [])[0] || c0.name, "결과", "하늘"], a: 0, why: "흐름은 맨 위 상자에서 시작해요.", ex: ["", "결과는 맨 아래예요.", "하늘은 가운데예요."], src: "자료" }, visual: { svg: '<svg viewBox="0 0 360 160"><rect x="20" y="20" width="320" height="50" rx="14" class="accent-soft"/><text x="180" y="52" class="t-label mid b">?</text><rect x="20" y="90" width="320" height="50" rx="14" class="surface"/></svg>' } });
      var t = hash(ids.join()) % 3;
      if (c0.trap) out.push({ kind: "quiz", c: [c0.id], quiz: { type: "ox", q: c0.trap, a: false, why: "흔한 함정이에요. " + (c0.keep || c0.what).slice(0, 40), hint: "기억할 것을 떠올려 보세요.", src: "자료" } });
      else if (t === 0) out.push({ kind: "quiz", c: [c0.id], quiz: { type: "mcq", q: "'" + c0.what.slice(0, 40) + "' 이 설명에 맞는 개념은?", opts: [c0.name].concat(other.slice(0, 2)), a: 0, why: c0.name + "의 뜻이에요.", hint: "방금 본 첫 상자를 떠올려 보세요.", src: "자료" } });
      else if (t === 1) out.push({ kind: "quiz", c: [c0.id], quiz: { type: "ox", q: c0.name + "은(는) " + ((c0._w || [])[0] || "핵심") + "에서 시작해요.", a: true, why: "흐름 그림의 첫 상자가 " + ((c0._w || [])[0] || "핵심") + "이었어요.", hint: "그림의 맨 위 상자를 떠올려 보세요.", src: "자료" } });
      else out.push({ kind: "quiz", c: [c0.id], quiz: { type: "blank", t: "흐름의 마지막은 [[" + ((c0._w || [])[2] || "결과") + "]]이에요.", why: "흐름: " + ((c0._w || [])[0] || "처음") + " → " + ((c0._w || [])[1] || "핵심") + " → " + ((c0._w || [])[2] || "결과"), src: "자료" } });
      return { shorts: out };
    };
    /* test hook: what each call received (images + their [p.N 그림] labels), read by test/fig.js */
    var mockLog = function (kind, prompt, o) {
      var imgs = (o && o.images) || [], labels = String(prompt).match(/\[p\.\d+ 그림\]/g) || [];
      var ids = (String(prompt).match(/BATCH ids=([^\]]+)\]/) || [])[1] || "";
      var rec = { kind: kind, ids: ids, model: (o && o.model) || "", tier: (o && o.modelTier) || "", images: imgs.length, types: imgs.map(function (b) { return (b && b.type) || "?"; }), bytes: imgs.map(function (b) { return (b && b.size) || 0; }), labels: labels.filter(function (x, i) { return labels.indexOf(x) === i; }), figRule: /그림 쪽\(|그림 쪽인데/.test(prompt) };
      (W.__mockCalls = W.__mockCalls || []).push(rec);
      try { console.info("[mock] " + JSON.stringify(rec)); } catch (e) {}
    };
    var mockSample = async function (input, o) {
      var prompt = typeof input === "string" ? input : (input || []).map(function (m) { return m.content; }).join("\n");
      if (/\[\[TGE1203:(PLAN|BATCH|OCR)/.test(prompt)) mockLog((prompt.match(/\[\[TGE1203:(PLAN|BATCH|OCR)/) || [])[1], prompt, o);
      if (/\[\[TGE1203:OCR\]\]/.test(prompt)) { var ps = ((prompt.match(/학습 자료의 ([^쪽]+)쪽/) || [])[1] || "").match(/\d+/g) || []; return { text: JSON.stringify({ pages: ps.map(function (n) { return { p: +n, text: "[그림: p." + n + " 도식]\n설계상 결함 → 대체설계\n유형 | 판단 기준" }; }) }), truncated: false }; }
      if (/\[\[TGE1203:PLAN\]\]/.test(prompt)) { lastPlan = mockPlan(prompt); var pi = +((prompt.match(/너는 (\d+)번째로/) || [])[1] || 0); W.__mockPlans = W.__mockPlans || {}; lastPlan.concepts.forEach(function (c) { W.__mockPlans[(pi ? "p" + pi : "") + c.id] = c; }); return { text: await stream(JSON.stringify(lastPlan), o, 700), truncated: false }; }
      if (/\[\[TGE1203:BATCH/.test(prompt)) {
        mockSample.calls = (mockSample.calls || 0) + 1;
        if (qs.get("fail") === "every") { await sleep(300, o && o.signal); throw { code: qs.get("code") || "upstream_error", message: "mock failure" }; }
        if (qs.get("fail") === "batch" && !mockSample._failed) { mockSample._failed = 1; await sleep(400, o && o.signal); throw { code: "rate_limited", message: "mock rate limit" }; }
        return { text: await stream(JSON.stringify(mockBatch(prompt)), o, 600), truncated: false };
      }
      if (prevClaude && prevClaude.use) { var f = await prevClaude.use("sample"); if (f) return f(input, o); }
      return { text: "{}", truncated: false };
    };
    mockSample.json = async function (input, o) { return JSON.parse((await mockSample(input, o)).text); };
    mockSample.limits = async function () { return { maxPromptBytes: 262144, images: { maxCount: +qs.get("imgmax") || 5, maxBytes: 20000000, mediaTypes: ["image/png", "image/jpeg"] }, modelTiers: ["quick", "default", "complex"] }; };
    mockSample.mock = true;
    W.claude = { use: async function (n) { return n === "sample" ? mockSample : prevClaude && prevClaude.use ? prevClaude.use(n) : null; } };
  }
})();
