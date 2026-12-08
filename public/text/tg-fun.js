/* StudyTok · tg-fun.js — zero-token dopamine layer for the shorts feed (12/9 owner: "도파민, 재미가 제일 중요").
 *
 * Nothing here calls the AI. Every effect is triggered by fields the deck already has:
 *   - 톡냥 (original mascot, plain SVG): reacts to the card (trap → 킹받음 + 1-tap 함정 투표, highlighted number → 충격,
 *     hook → 생각, recap → 뿌듯) and to quiz answers (정답 → 뿌듯, 오답 → 눈물). Never on a card marked calm
 *     (tragedy cases: no memes, facts only).
 *   - 숫자 펀치인: a highlighted number on the active card gives a short zoom punch, a caption ("두둥") and a tiny buzz.
 *   - 효과음 자막: hook starting with 근데/반전 → "띠용?".
 *   - 다음 편 예고: the episode end page shows deck.next (or the next episode's hook title) big, as a cliffhanger.
 * Listens to the feed's st-feed-page event (tg-feed.js) and wraps ST.quizHit (tg-shell.js).
 */
(function () {
  "use strict";
  var W = window, D = document, ST = W.StudyTok;
  if (!ST) return;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}/g, ""); }
  function clip(s, n) { s = plain(s).replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1) + "…" : s; }
  function reduce() { try { return W.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {} }

  /* ---------- 톡냥: one head, five faces ---------- */
  var FACE = {
    shock: '<circle cx="-9" cy="-2" r="5.2" class="ny-w"/><circle cx="9" cy="-2" r="5.2" class="ny-w"/><circle cx="-9" cy="-2" r="1.8" class="ny-k"/><circle cx="9" cy="-2" r="1.8" class="ny-k"/><ellipse cx="0" cy="11" rx="3.4" ry="4.4" class="ny-k"/><path d="M22 -14q4 6 0 9q-4-3 0-9z" class="ny-drop"/>',
    proud: '<path d="M-14 0q5-7 10 0M4 0q5-7 10 0" class="ny-l"/><circle cx="-15" cy="7" r="4" class="ny-blush"/><circle cx="15" cy="7" r="4" class="ny-blush"/><path d="M-5 9q5 5 10 0" class="ny-l"/>',
    cry: '<path d="M-14 -3h9M5 -3h9" class="ny-l"/><path d="M-10 -1v14M10 -1v14" class="ny-tear"/><path d="M-5 13q5-4 10 0" class="ny-l"/>',
    annoyed: '<path d="M-14 -2h9M5 -2h9" class="ny-l"/><path d="M-5 11h10" class="ny-l"/><path d="M14 -22l6 6M20 -22l-6 6M17 -24v10M12 -19h10" class="ny-mad"/>',
    think: '<path d="M-14 -1q5-4 9 0" class="ny-l"/><circle cx="9" cy="-2" r="4.6" class="ny-w"/><circle cx="10" cy="-2" r="1.8" class="ny-k"/><path d="M-3 10q4 2 7-1" class="ny-l"/><text x="20" y="-14" class="ny-q">?</text>'
  };
  function nyang(mood) {
    return '<svg class="ny" viewBox="-36 -40 72 72" aria-hidden="true"><path d="M-24 -8L-20 -34L-4 -22M24 -8L20 -34L4 -22" class="ny-ear"/>' +
      '<circle cx="0" cy="0" r="26" class="ny-head"/><path d="M-30 4h-8M-30 9l-7 3M30 4h8M30 9l7 3" class="ny-l thin"/>' +
      '<path d="M-2 4l2 2l2-2z" class="ny-k"/>' + (FACE[mood] || FACE.think) + "</svg>";
  }
  ST.nyang = nyang;

  var cur = null;          /* last feed page info */
  var seen = {};           /* page key → shown once per session */
  function keyOf(info) { return info ? [info.sid, info.k, info.kind, info.ci].join(":") : ""; }
  function host(info) {
    var el = info && info.el; if (!el) return null;
    return el.querySelector(".tgpage") || el;
  }
  function clearFx(el) { if (!el) return; el.querySelectorAll(".tgny, .tgsfx").forEach(function (n) { n.remove(); }); }

  function sticker(info, mood, say, opts) {
    var el = host(info); if (!el) return null;
    var old = el.querySelector(".tgny"); if (old) old.remove();
    var n = D.createElement("div");
    n.className = "tgny m-" + mood + (opts && opts.center ? " center" : "");
    n.innerHTML = nyang(mood) + (say ? '<div class="tgny-b"><p>' + say + "</p></div>" : "");
    el.appendChild(n);
    if (!(opts && opts.stay)) setTimeout(function () { n.classList.add("out"); setTimeout(function () { n.remove(); }, 400); }, (opts && opts.ms) || 3200);
    return n;
  }
  function sfx(info, text, delay) {
    var el = host(info); if (!el || reduce()) return;
    setTimeout(function () {
      if (!cur || keyOf(cur) !== keyOf(info)) return;
      var n = D.createElement("div"); n.className = "tgsfx"; n.textContent = text; n.setAttribute("aria-hidden", "true");
      el.appendChild(n); setTimeout(function () { n.remove(); }, 1300);
    }, delay || 0);
  }
  function punch(info, delay) {
    var box = info.el && info.el.querySelector(".tgcbox"); if (!box || reduce()) return;
    setTimeout(function () {
      if (!cur || keyOf(cur) !== keyOf(info)) return;
      box.classList.remove("tgpunch"); void box.offsetWidth; box.classList.add("tgpunch");
      buzz(15);
      setTimeout(function () { box.classList.remove("tgpunch"); }, 500);
    }, delay || 0);
  }

  function conceptOf(deck, card) {
    var cs = deck && deck.tge && deck.tge.cs; if (!cs || !card) return null;
    var ids = (card.tge && card.tge.c) || [];
    for (var i = 0; i < cs.length; i++) if (ids.indexOf(cs[i].id) >= 0) return cs[i];
    return null;
  }
  function lineText(card) {
    var t = card.tge || {};
    return [].concat(t.lines || card.lines || []).join(" ");
  }

  /* trap vote: 톡냥 asks the material's 흔한 착각 as a question; the trap is always the wrong belief */
  function trapVote(info, c) {
    var n = sticker(info, "annoyed", "", { stay: true });
    if (!n) return;
    var b = D.createElement("div"); b.className = "tgny-b vote";
    b.innerHTML = '<p><small>톡냥의 질문</small>근데 ' + esc(clip(c.trap, 40)) + '?</p><div class="tgny-v"><button type="button" data-v="1">맞아</button><button type="button" data-v="0">아니야</button></div>';
    n.appendChild(b);
    b.addEventListener("click", function (e) {
      var bt = e.target.closest("button"); if (!bt) return;
      e.stopPropagation();
      var ok = bt.dataset.v === "0";
      b.innerHTML = "<p>" + (ok ? "ㅇㅈ, 그건 <b>함정</b>이에요" : "땡! 그건 시험 단골 <b>함정</b>이에요") + (c.pages && c.pages.length ? " <small>p." + esc(c.pages[0]) + "</small>" : "") + "</p>";
      n.querySelector(".ny").outerHTML = nyang(ok ? "proud" : "cry");
      buzz(ok ? 10 : [20, 40, 20]);
      setTimeout(function () { n.classList.add("out"); setTimeout(function () { n.remove(); }, 400); }, 2600);
    });
    ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { b.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
  }

  function onCard(info) {
    var deck = info.deck, card = info.card; if (!card) return;
    var t = card.tge || {};
    if (t.calm) return;                                     /* tragedy: facts only */
    var k = keyOf(info), first = !seen[k]; seen[k] = 1;
    var txt = lineText(card);
    var num = /==[^=]*\d[^=]*==/.test(txt) || /==[^=]*\d[^=]*==/.test(card.title || "");
    var hook = plain(t.hook || "");
    if (/^(근데|반전|그런데)/.test(hook)) sfx(info, "띠용?", 350);
    if (num) { punch(info, 1300); sfx(info, "두둥", 1300); }
    if (!first) return;
    var c = conceptOf(deck, card);
    if (card.k === "concept" && t.tag === "자주 틀려요" && c && c.trap) { setTimeout(function () { if (cur && keyOf(cur) === k) trapVote(info, c); }, 1800); return; }
    if (num) { setTimeout(function () { if (cur && keyOf(cur) === k) sticker(info, "shock", "숫자 실화임?"); }, 1500); return; }
    if (card.k === "hook") { setTimeout(function () { if (cur && keyOf(cur) === k) sticker(info, "think", "오늘 이거 다 배움"); }, 900); return; }
    if (card.k === "recap") { setTimeout(function () { if (cur && keyOf(cur) === k) sticker(info, "proud", "여기까지 온 거 레전드"); }, 700); }
  }

  /* ---------- 다음 편 예고 (end page) ---------- */
  function teaser(info, float) {
    var el = info.el; if (!el || el.querySelector(".tgnext")) return;
    var deck = ST.feedDeck ? ST.feedDeck(info.sid, info.k) : null;
    var t = deck && deck.next ? String(deck.next) : "";
    if (!t) { var nx = ST.feedDeck ? ST.feedDeck(info.sid, info.k + 1) : null; var h0 = nx && nx.cards && nx.cards[0]; if (h0 && h0.title) t = "다음 편: " + String(h0.title).replace(/\n/g, " "); }
    if (!t) return;
    t = t.replace(/^다음 편\s*[:·]\s*/, "");
    var big = esc(t).replace(/\{\{(.+?)\}\}/g, "<b>$1</b>").replace(/(\d[\d,.]*\s*(?:원|%|배))/g, "<b>$1</b>");
    var n = D.createElement("div"); n.className = "tgnext";
    n.innerHTML = '<p class="tgnext-k">다음 편 예고</p><p class="tgnext-t">' + big + "</p>" + nyang("shock");
    if (float) { n.classList.add("float"); (host(info) || el).appendChild(n); if (voOn) speak(sayable("다음 편 예고. " + t)); return; }
    var slot = el.querySelector(".tgrslot, .tfin, .fend");
    if (slot && slot.parentNode) slot.parentNode.insertBefore(n, slot); else (el.firstElementChild || el).appendChild(n);
  }


  /* ---------- 썰 목소리: the browser's built-in speech (Web Speech API), 0원 ----------
     Off by default (owner rule: sound off until asked). One tap turns it on; then every page reads its hook, title,
     lines and keep like a 썰 narrator. Hidden when the browser has no speech or no Korean voice. */
  var SS = W.speechSynthesis, VK = "st.vo";
  var voOn = false; try { voOn = localStorage.getItem(VK) === "1"; } catch (e) {}
  var koVoice = null;
  function pickVoice() {
    if (!SS) return null;
    var vs = SS.getVoices() || [];
    var ko = vs.filter(function (v) { return /^ko/i.test(v.lang); });
    koVoice = ko.filter(function (v) { return /Google|Yuna|SunHi|Heami|InJoon|Neural|Natural/i.test(v.name); })[0] || ko[0] || null;
    return koVoice;
  }
  if (SS) { pickVoice(); try { SS.addEventListener("voiceschanged", function () { pickVoice(); paintVo(); }); } catch (e) {} }
  function sayable(s) {
    return plain(s).replace(/\n/g, ". ").replace(/ㅇㅈ\?/g, "인정?").replace(/ㄹㅇ/g, "리얼").replace(/ㅋ+/g, "").replace(/ㅠ+/g, "")
      .replace(/POV/g, "포브").replace(/→/g, ", ").replace(/[−–]\s?(?=\d)/g, "마이너스 ").replace(/ − /g, " 빼기 ").replace(/≤/g, " 이하 ")
      .replace(/\$|\\ce\{|\}|\{|[★✓·•]/g, " ").replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
  }
  function scriptOf(info) {
    if (!info) return "";
    if (info.kind === "card" && info.card) {
      var c = info.card, t = c.tge || {}, out = [];
      if (c.k === "hook") { out.push(c.title); (c.route && c.route.now || []).slice(0, 4).forEach(function (r, i) { if (i === 0) out.push("오늘 배울 것"); out.push(r.n); }); }
      else if (c.k === "quiz") { var q = t.quiz || {}; out.push("문제. " + (q.q || c.title)); (q.opts || []).slice(0, 4).forEach(function (o, i) { out.push((i + 1) + "번, " + o); }); }
      else if (c.k === "recap") { out.push("이것만 기억해요"); ((info.deck && info.deck.tge && info.deck.tge.cs) || []).slice(0, 4).forEach(function (x) { out.push(x.name + ". " + (x.keep || "")); }); }
      else {
        if (t.hook) out.push(t.hook);
        out.push(t.title || c.title);
        [].concat(t.lines || c.lines || []).forEach(function (l) { out.push(l); });
        var an = t.analogy || c.analogy; if (an && an.t) out.push("비유하자면, " + an.t);
        if (t.keep) out.push("기억할 것. " + t.keep);
      }
      return sayable(out.filter(Boolean).join(". "));
    }
    if (info.kind === "quiz" && info.quiz) return sayable("문제. " + info.quiz.q);
    if (info.kind === "end") { var nx = info.el && info.el.querySelector(".tgnext-t"); return nx ? sayable("다음 편 예고. " + nx.textContent) : ""; }
    return "";
  }
  /* 썰 채널식: the narration is spoken phrase by phrase and each phrase shows as a burned-in caption at the bottom */
  function chunks(text) {
    var out = [];
    String(text || "").split(/(?<=[.?!])\s+/).forEach(function (sent) {
      var words = sent.split(" "), line = "";
      words.forEach(function (w) {
        if (line && (line + " " + w).length > 15) { out.push(line); line = w; } else line = line ? line + " " + w : w;
      });
      if (line) out.push(line);
    });
    return out.filter(function (x) { return x.replace(/[.\s]/g, ""); });
  }
  var spk = 0;
  function caption(txt) {
    var el = cur && host(cur); if (!el) return;
    var c = el.querySelector(".tgcap2");
    if (!txt) { if (c) c.remove(); return; }
    if (!c) { c = D.createElement("div"); c.className = "tgcap2"; c.setAttribute("aria-hidden", "true"); el.appendChild(c); }
    c.textContent = txt.replace(/[.]$/, "");
  }
  function speak(text) {
    if (!SS) return;
    var my = ++spk;
    try { SS.cancel(); } catch (e) {}
    caption("");
    if (!voOn || !text) return;
    chunks(text).forEach(function (ph, i, all) {
      var u = new SpeechSynthesisUtterance(ph);
      u.lang = "ko-KR"; if (koVoice) u.voice = koVoice;
      u.rate = 1.15; u.pitch = 1.05;
      u.onstart = function () { if (my === spk) caption(ph); };
      if (i === all.length - 1) u.onend = function () { if (my === spk) setTimeout(function () { if (my === spk) caption(""); }, 600); };
      try { SS.speak(u); } catch (e) {}
    });
  }
  var voBtn = null;
  function paintVo() {
    if (!voBtn) return;
    voBtn.hidden = !SS || (!koVoice && SS.getVoices().length > 0);
    voBtn.setAttribute("aria-pressed", voOn ? "true" : "false");
    voBtn.setAttribute("aria-label", voOn ? "썰 목소리 끄기" : "썰 목소리 켜기");
    voBtn.innerHTML = '<span class="tgr-c"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" class="f"/>' + (voOn ? '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" class="w"/>' : '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" class="w"/>') + '</svg></span><span class="tgr-l">' + (voOn ? "목소리 켬" : "목소리") + "</span>";
  }
  function mountVo(info) {
    var col = info && info.el && info.el.closest(".wcol"); if (!col || !SS) return;
    var rail = col.querySelector(".tgrail"); if (!rail || rail.hidden) return;
    if (voBtn && rail.contains(voBtn)) return;
    if (!voBtn) {
      voBtn = D.createElement("button"); voBtn.type = "button"; voBtn.className = "tgr-b tgvo";
      voBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        voOn = !voOn; try { localStorage.setItem(VK, voOn ? "1" : "0"); } catch (er) {}
        paintVo();
        if (voOn) speak(scriptOf(cur)); else speak("");   /* first speak inside the tap: iOS needs the gesture */
      });
      ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { voBtn.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    }
    rail.insertBefore(voBtn, rail.children[2] || null); paintVo();
  }
  ST.voice = { on: function () { return voOn; }, say: function (s) { speak(sayable(s)); } };
  W.addEventListener("pagehide", function () { try { SS && SS.cancel(); } catch (e) {} });
  D.addEventListener("visibilitychange", function () { if (D.hidden) try { SS && SS.cancel(); } catch (e) {} });

  W.addEventListener("st-feed-page", function (e) {
    var info = e.detail || null;
    if (cur && cur.el) clearFx(host(cur));
    cur = info;
    if (!info) { speak(""); return; }
    try {
      setTimeout(function () { if (cur === info) mountVo(info); }, 0);
      if (voOn) setTimeout(function () { if (cur === info) speak(scriptOf(info)); }, info.kind === "end" ? 200 : 250);
      if (info.kind === "card") onCard(info);
      else if (info.kind === "end") setTimeout(function () { if (cur === info) teaser(info); }, 80);
    } catch (err) { console.warn("[tg-fun]", err); }
  });

  /* quiz reactions (feed quiz page + inline engine quiz cards both land in ST.quizHit) */
  var qh = ST.quizHit;
  if (qh) ST.quizHit = function (ok) {
    var r = qh.apply(this, arguments);
    try {
      if (cur && (cur.kind === "quiz" || cur.kind === "card")) {
        var calm = cur.card && cur.card.tge && cur.card.tge.calm;
        if (cur.kind === "quiz") { var qi = cur; setTimeout(function () { if (cur === qi) teaser(qi, true); }, 1400); }
        if (!calm) sticker(cur, ok ? "proud" : "cry", ok ? ["ㅇㅈ 정답!", "천재 아님?", "이 맛에 공부함"][Math.floor(Math.random() * 3)] : "괜찮아, 함정에 걸린 거임", { center: true, ms: 2200 });
      }
    } catch (e) {}
    return r;
  };
})();

/* ---------- 홈 화면 큰 업로드 박스 (12/9 owner: "버튼을 한 번만 눌러도 되게") ----------
   A big square drop box above '새 자료로 만들기'. Pick or drop a file once: the app moves to the 만들기 screen, hands the
   files to its own file input and presses '숏폼 만들기' as soon as it is ready. Nothing else changes in the make flow. */
(function () {
  "use strict";
  var W = window, D = document;
  var ACCEPT = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/*";
  var busy = false;
  function wait(fn, ms) {
    return new Promise(function (res) {
      var t0 = Date.now();
      (function tick() { var v = fn(); if (v) return res(v); if (Date.now() - t0 > ms) return res(null); setTimeout(tick, 120); })();
    });
  }
  function startWith(files) {
    if (!files || !files.length || busy) return;
    busy = true;
    var dt = new DataTransfer(); Array.prototype.forEach.call(files, function (f) { dt.items.add(f); });
    location.hash = "#make";
    wait(function () { return Array.prototype.filter.call(D.querySelectorAll('#app input[type=file]'), function (x) { return !x.closest('.tgdrop'); })[0]; }, 4000).then(function (inp) {
      if (!inp) { busy = false; return; }
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      return wait(function () {
        var b = Array.prototype.filter.call(D.querySelectorAll("#app button"), function (x) { return /^숏폼 만들기$/.test(x.textContent.trim()); })[0];
        return b && !b.disabled ? b : null;
      }, 15000).then(function (b) { if (b) b.click(); busy = false; });
    }).catch(function () { busy = false; });
  }
  function box() {
    var s = D.createElement("section");
    s.className = "tgdrop";
    s.innerHTML = '<label class="tgdrop-in"><input type="file" multiple accept="' + ACCEPT + '"><span class="tgdrop-ic" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M5 19h14"/></svg></span>' +
      '<b>PDF나 강의자료를 올려 주세요</b><span class="tgdrop-s">PDF · 워드 · 사진(PNG, JPG)</span><span class="tgdrop-go">눌러서 고르면 바로 숏폼을 만들어요</span></label>';
    var inp = s.querySelector("input");
    inp.addEventListener("change", function () { startWith(inp.files); });
    ["dragenter", "dragover"].forEach(function (ev) { s.addEventListener(ev, function (e) { e.preventDefault(); s.classList.add("over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { s.addEventListener(ev, function (e) { e.preventDefault(); s.classList.remove("over"); }); });
    s.addEventListener("drop", function (e) { if (e.dataTransfer && e.dataTransfer.files) startWith(e.dataTransfer.files); });
    return s;
  }
  function mount() {
    var home = D.querySelector(".thome"); if (!home) return;
    var row = Array.prototype.filter.call(home.querySelectorAll("a.trow"), function (a) { return /새 자료로 만들기/.test(a.textContent); })[0];
    var card = row && row.closest("section"); if (!card) return;
    if (card.previousElementSibling && card.previousElementSibling.classList.contains("tgdrop")) return;
    var old = home.querySelector(".tgdrop"); if (old) old.remove();
    card.parentNode.insertBefore(box(), card);
    /* the brand block's own blue upload button does the same thing: one upload door on home */
    Array.prototype.forEach.call(home.querySelectorAll(".tbrand button, .tbrand a"), function (b) { if (/PDF 올리고/.test(b.textContent)) b.classList.add("tgdrop-dup"); });
  }
  var q = 0;
  function soon() { if (q) return; q = requestAnimationFrame(function () { q = 0; try { mount(); } catch (e) {} }); }
  function boot() {
    var app = D.getElementById("app") || D.body;
    new MutationObserver(soon).observe(app, { childList: true, subtree: true });
    W.addEventListener("hashchange", soon); soon();
  }
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
