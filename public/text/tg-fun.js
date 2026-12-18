/* StudyTok · tg-fun.js — zero-token dopamine layer for the shorts feed (12/9 owner: "도파민, 재미가 제일 중요",
 * "짧주 채널 편집 기법을 거의 그대로").
 *
 * Nothing here calls the AI. Every effect is triggered by fields the deck already has:
 *   - 썰 목소리: the browser's own speech voice (0원), on by default (보기 설정 '썰 목소리', speed 1.1~1.4×). Each page is
 *     read phrase by phrase with a burned-in caption (white, heavy black stroke) like 썰 channels. The page then stops:
 *     nothing auto-advances, the viewer scrolls when they are done reading.
 *   - 베댓 투표: on a 자주 틀려요 card, the material's trap shows up as a 'best comment' question with a 1-tap vote.
 *   - 숫자 펀치인 + 효과음 자막("두둥", "띠용?"), quiz reaction captions, 다음 편 예고 after the episode quiz.
 *   - 쇼츠 폰트 (주아 · 도현 · 검은고딕 · 기본) from 보기 설정.
 * Calm cards (tragedy cases) get no memes, sfx or reactions.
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
  function pref(k) { try { return ST.pref ? ST.pref(k) : null; } catch (e) { return null; } }

  /* ---------- 쇼츠 폰트 ---------- */
  function applyFont() { D.documentElement.setAttribute("data-tgfont", pref("font") || "jua"); }
  applyFont();

  var cur = null;          /* last feed page info */
  var seen = {};           /* page key → reacted once per session */
  var teased = {};         /* episode → next-episode teaser shown once */
  function keyOf(info) { return info ? [info.sid, info.k, info.kind, info.ci].join(":") : ""; }
  function host(info) { var el = info && info.el; if (!el) return null; return el.querySelector(".tgpage") || el; }
  function isCalm(info) { return !!(info && info.card && info.card.tge && info.card.tge.calm); }
  function clearFx(el) { if (!el) return; el.querySelectorAll(".tgcmt, .tgsfx, .tgcap2").forEach(function (n) { n.remove(); }); }

  function sfx(info, text, delay, cls) {
    var el = host(info); if (!el || reduce()) return;
    setTimeout(function () {
      if (!cur || keyOf(cur) !== keyOf(info)) return;
      var n = D.createElement("div"); n.className = "tgsfx" + (cls ? " " + cls : ""); n.textContent = text; n.setAttribute("aria-hidden", "true");
      el.appendChild(n); setTimeout(function () { n.remove(); }, 1300);
      try { if (ST.sound) ST.sound(text, cls); } catch (e) {}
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
  function lineText(card) { var t = card.tge || {}; return [].concat(t.lines || card.lines || []).join(" "); }

  /* 베댓 투표: the material's 흔한 착각 shown as a pinned 'best comment'; the trap is always the wrong belief */
  function trapVote(info, c) {
    var el = host(info); if (!el) return;
    var old = el.querySelector(".tgcmt"); if (old) old.remove();
    var n = D.createElement("div"); n.className = "tgcmt";
    n.innerHTML = '<p class="tgcmt-h"><b>베스트 댓글</b><span>· 시험 단골 착각</span></p><p class="tgcmt-t">근데 ' + esc(clip(c.trap, 42)) + ' 아님?</p><div class="tgcmt-v"><button type="button" data-v="1">ㅇㅈ 맞아</button><button type="button" data-v="0">아니야</button></div>';
    el.appendChild(n);
    var idle = setTimeout(function () { if (n.isConnected && !n.classList.contains("ok") && !n.classList.contains("no")) { n.classList.add("out"); setTimeout(function () { n.remove(); }, 400); } }, 9000);
    n.addEventListener("click", function (e) {
      var bt = e.target.closest("button"); if (!bt) return;
      clearTimeout(idle);
      e.stopPropagation();
      var ok = bt.dataset.v === "0";
      n.classList.add(ok ? "ok" : "no");
      n.querySelector(".tgcmt-v").outerHTML = '<p class="tgcmt-r">' + (ok ? "정답! 그건 <b>함정</b>이에요" : "땡! 이게 바로 시험 단골 <b>함정</b>") + (c.pages && c.pages.length ? " <small>원문 p." + esc(c.pages[0]) + "</small>" : "") + "</p>";
      buzz(ok ? 10 : [20, 40, 20]);
      setTimeout(function () { n.classList.add("out"); setTimeout(function () { n.remove(); }, 400); }, 2600);
    });
    ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { n.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
  }

  function onCard(info) {
    var deck = info.deck, card = info.card; if (!card) return;
    var t = card.tge || {};
    if (t.calm) return;                                     /* tragedy: facts only */
    if (t.scene) return;                                    /* 12/9 text-type scene: its own motion is the show */
    var k = keyOf(info), first = !seen[k]; seen[k] = 1;
    var txt = lineText(card);
    var num = /==[^=]*\d[^=]*==/.test(txt) || /==[^=]*\d[^=]*==/.test(card.title || "");
    var hook = plain(t.hook || "");
    if (/^(근데|반전|그런데)/.test(hook)) sfx(info, "띠용?", 350);
    if (num) { punch(info, 1300); sfx(info, "두둥", 1300); }
    if (!first) return;
    var c = conceptOf(deck, card);
    if (card.k === "concept" && t.tag === "자주 틀려요" && c && c.trap) setTimeout(function () { if (cur && keyOf(cur) === k) trapVote(info, c); }, 2200);
  }

  /* ---------- 다음 편 예고 (after the episode quiz, or on an end page) ---------- */
  function nextText(info) {
    var deck = ST.feedDeck ? ST.feedDeck(info.sid, info.k) : null;
    var t = deck && deck.next ? String(deck.next) : "";
    if (!t) { var nx = ST.feedDeck ? ST.feedDeck(info.sid, info.k + 1) : null; var h0 = nx && nx.cards && nx.cards[0]; if (h0 && h0.title) t = String(h0.title).replace(/\n/g, " "); }
    return t.replace(/^다음 편\s*[:·]\s*/, "");
  }
  function teaser(info, float) {
    var el = info.el; if (!el || el.querySelector(".tgnext")) return;
    var t = nextText(info); if (!t) return;
    var big = esc(t).replace(/\{\{(.+?)\}\}/g, "<b>$1</b>").replace(/(\d[\d,.]*\s*(?:원|%|배))/g, "<b>$1</b>");
    var n = D.createElement("div"); n.className = "tgnext";
    n.innerHTML = '<p class="tgnext-k">다음 편 예고</p><p class="tgnext-t">' + big + '</p><p class="tgnext-s">↑ 올리면 바로 이어져요</p>';
    if (float) { n.classList.add("float"); (host(info) || el).appendChild(n); return; }
    var slot = el.querySelector(".tgrslot, .tfin, .fend");
    if (slot && slot.parentNode) slot.parentNode.insertBefore(n, slot); else (el.firstElementChild || el).appendChild(n);
  }

  /* ---------- 썰 목소리: the browser's built-in speech (Web Speech API), 0원 ---------- */
  var SS = W.speechSynthesis;
  function voOn() { return !!pref("tts9"); }
  function rate() { var r = +pref("vrate"); return r >= 0.8 && r <= 1.8 ? r : 1.4; }   /* 12/18 owner: 쇼츠 속도감 (clips are read at 1.25: 1.12x) */
  var koVoice = null;
  function pickVoice() {
    if (!SS) return null;
    var vs = SS.getVoices() || [];
    var ko = vs.filter(function (v) { return /^ko/i.test(v.lang); });
    var want = pref("vname");
    koVoice = (want && ko.filter(function (v) { return v.name === want; })[0]) || ko.filter(function (v) { return /Google|Yuna|SunHi|Heami|InJoon|Neural|Natural|Online/i.test(v.name); })[0] || ko[0] || null;
    return koVoice;
  }
  if (SS) { pickVoice(); try { SS.addEventListener("voiceschanged", function () { pickVoice(); paintVo(); }); } catch (e) {} }
  function sayable(s) {
    return plain(s).replace(/\n/g, ". ").replace(/ㅇㅈ\?/g, "인정?").replace(/ㅇㅈ/g, "인정").replace(/ㄹㅇ/g, "리얼").replace(/ㅋ+/g, "").replace(/ㅠ+/g, "")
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
      else if (t.scene) {
        if (t.hook) { out.push(t.hook); out.push(t.title || c.title); }
        (t.scene.lines || []).forEach(function (l) { out.push(String((l && l.t) || l || "").replace(/^\((.+)\)$/, "$1")); });
        if (t.keep) out.push("기억할 것. " + t.keep);
      }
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
    return "";
  }
  /* 썰 채널식: spoken phrase by phrase, each phrase as a burned-in caption at the bottom */
  function chunks(text) {
    var out = [];
    String(text || "").split(/(?<=[.?!])\s+/).forEach(function (sent) {
      var words = sent.split(" "), line = "";
      words.forEach(function (w) { if (line && (line + " " + w).length > 15) { out.push(line); line = w; } else line = line ? line + " " + w : w; });
      if (line) out.push(line);
    });
    return out.filter(function (x) { return x.replace(/[.\s]/g, ""); });
  }
  var spk = 0;
  function vev(d) { try { W.dispatchEvent(new CustomEvent("st-voice", { detail: d })); } catch (e) {} }
  function caption(txt) {
    var el = cur && host(cur); if (!el) return;
    if (txt && cur.card && cur.card.tge && cur.card.tge.scene) return;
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
    if (!voOn() || !text) return;
    chunks(text).forEach(function (ph, i, all) {
      var u = new SpeechSynthesisUtterance(ph);
      u.lang = "ko-KR"; if (koVoice) u.voice = koVoice;
      u.rate = rate(); u.pitch = 1.06;
      u.onstart = function () { if (my === spk) { caption(ph); vev({ i: i, n: all.length }); } };
      if (i === all.length - 1) u.onend = function () { if (my === spk) { vev({ done: true }); setTimeout(function () { if (my === spk) caption(""); }, 700); } };
      try { SS.speak(u); } catch (e) {}
    });
  }
  /* the feed's own 읽어 주기 hook (tg-shell ST.speak) is replaced: this layer reads, with captions */
  ST.speak = function () {};
  ST.hush = function () { speak(""); };

  var voBtn = null;
  function paintVo() {
    if (!voBtn) return;
    var on = voOn();
    voBtn.hidden = !canSpeak();
    voBtn.setAttribute("aria-pressed", on ? "true" : "false");
    voBtn.setAttribute("aria-label", "목소리 고르기");
    voBtn.innerHTML = '<span class="tgr-c"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" class="f"/>' + (on ? '<path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" class="w"/>' : '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" class="w"/>') + '</svg></span><span class="tgr-l">' + "목소리" + "</span>";
  }
  function mountVo(info) {
    var col = info && info.el && info.el.closest(".wcol"); if (!col) return;
    mountVol(col);
    var rail = col.querySelector(".tgrail"); if (!rail || rail.hidden) return;
    if (voBtn && rail.contains(voBtn)) { paintVo(); return; }
    if (!voBtn) {
      voBtn = D.createElement("button"); voBtn.type = "button"; voBtn.className = "tgr-b tgvo";
      voBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        /* 12/11 owner: "목소리 버튼을 누르면 목소리를 선택할 수 있게 … 설정 내에서 목소리 on off" */
        stopPlay(); openCompare();
      });
      ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { voBtn.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
    }
    rail.insertBefore(voBtn, rail.children[2] || null); paintVo();
  }
  /* 12/11 owner: "볼륨은 오른쪽 위에". One round button; a tap opens a short slider under it. */
  var volEl = null;
  function volIcon(v) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/>' + (v <= 0 ? '<path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>' : '<path d="M16 8.500a5 5 0 0 1 0 7' + (v > 0.5 ? "M18.500 6a8.500 8.500 0 0 1 0 12" : "") + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>') + "</svg>"; }
  function mountVol(col) {
    if (volEl && col.contains(volEl)) return;
    if (!volEl) {
      volEl = D.createElement("div"); volEl.className = "tgvol";
      volEl.innerHTML = '<button type="button" class="tgvol-b" aria-label="볼륨" aria-expanded="false">' + volIcon(vol()) + '</button><div class="tgvol-p" hidden><input type="range" min="0" max="100" step="5" aria-label="볼륨" value="' + Math.round(vol() * 100) + '"></div>';
      var b = volEl.querySelector("button"), pn = volEl.querySelector(".tgvol-p"), inp = volEl.querySelector("input");
      b.addEventListener("click", function (e) { e.stopPropagation(); pn.hidden = !pn.hidden; b.setAttribute("aria-expanded", pn.hidden ? "false" : "true"); });
      inp.addEventListener("input", function () { var v = +inp.value / 100; ST.pref("vvol", v); b.innerHTML = volIcon(v); if (PL && PL.audio) try { PL.audio.volume = v; } catch (e) {} });
      ["pointerdown", "pointerup", "pointermove", "touchstart", "touchmove", "touchend", "click"].forEach(function (ev) { volEl.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      D.addEventListener("pointerdown", function (e) { if (!pn.hidden && !volEl.contains(e.target)) { pn.hidden = true; b.setAttribute("aria-expanded", "false"); } }, true);
    }
    col.appendChild(volEl);
  }
  W.addEventListener("st-pref", function (e) {
    var d = e.detail || {};
    if (d.k === "font") applyFont();
    if (d.k === "tts9") { paintVo(); if (!d.v) { speak(""); try { if (TTS) TTS.stop(); } catch (x) {} } }
    if (d.k === "vkind" || d.k === "vrate") { if (PL && voOn()) startPlay(cur); }
  });
  ST.voice = {
    on: voOn, say: function (s) { speak(sayable(s)); },
    /* the voices this device can use right now (debug panel) */
    kinds: function () {
      var k = vkind(), out = [];
      out.push({ v: "server", l: "남자1", on: k === "server" });
      if (SS) out.push({ v: "device", l: "기기 목소리" + (koVoice ? " (" + koVoice.name.replace(/\s*\(.*$/, "").slice(0, 18) + ")" : ""), on: k === "device" });
      return out;
    },
    test: function () { if (!voOn()) ST.pref("tts9", true); },
    /* 12/11 owner: "한국어 목소리 비교 해서 선택할 수 있게": every voice this device can use, one row each */
    list: function () {
      var k = vkind(), out = [{ id: "server", label: "남자1", sub: "기본 목소리", on: k === "server" }];
      if (SS) (SS.getVoices() || []).filter(function (v) { return /^ko/i.test(v.lang); }).forEach(function (v) {
        out.push({ id: "device:" + v.name, label: v.name.replace(/^Microsoft\s+/, "").replace(/\s*(Online|\(.*)$/, "").replace(/\s*-\s*Korean.*$/, ""), sub: "이 기기의 목소리", on: k === "device" && koVoice && koVoice.name === v.name });
      });
      return out;
    },
    sample: function (id, text, done) {
      stopPlay(); try { if (SS) SS.cancel(); } catch (e) {} try { if (smp) smp.pause(); } catch (e) {}
      text = text || VC_TEXT; done = done || function () {};
      if (/^device:/.test(id)) {
        if (!SS) return done();
        var nm = id.slice(7), v = (SS.getVoices() || []).filter(function (x) { return x.name === nm; })[0];
        var u = new SpeechSynthesisUtterance(text); u.lang = "ko-KR"; if (v) u.voice = v; u.rate = rate(); u.pitch = 1.06; u.volume = vol();
        u.onend = u.onerror = function () { done(); };
        try { SS.speak(u); } catch (e) { done(); }
        return;
      }
      var play = function () {
        var c = clipOf(text); if (!c) { done(false); return; }
        smp = new Audio(c.u); smp.volume = vol(); smp.onended = function () { done(true); }; smp.onerror = function () { done(false); };
        try { var pr = smp.play(); if (pr && pr.catch) pr.catch(function () { done(false); }); } catch (e) { done(false); }
      };
      if (clipOf(text)) return play();
      ttsFetch([text]); var w = ttsReq[h32(text)];
      if (w && w.then) w.then(play, play); else done(false);
    },
    stopSample: function () { try { if (SS) SS.cancel(); } catch (e) {} try { if (smp) smp.pause(); } catch (e) {} },
    choose: function (id) {
      if (/^device:/.test(id)) { ST.pref("vname", id.slice(7)); pickVoice(); ST.pref("vkind", "device"); }
      else ST.pref("vkind", "server");
      if (!voOn()) ST.pref("tts9", true);
    },
    compare: function () { openCompare(); },
    /* the lines a drawn scene card will say (the clip renderer reads these) */
    lines: function (el) { var sh = el && el.querySelector ? (el.matches && el.matches(".rd-short") ? el : el.querySelector(".rd-short")) : null; if (!sh || !sh._short || !sh._short.scene) return []; var S = sh._short; return stepsOf(S, !S.sn || S.sn[0] === 1).map(function (x) { return x.say; }); },
    hash: h32
  };
  var smp = null;
  var VC_TEXT = "3,000만 원 주식이 0원 됐는데, 나는 살았음. 풋옵션은 주식에 들어 두는 보험이야.";
  var SFX_KO = { boom: "쿵 (반전)", dudung: "두둥", swish: "휙 (첫 컷)", whoosh: "슉 (컷 전환)", pop: "뽁", tick: "틱 (자막)", ding: "띵 (개념 한마디)", cash: "차칭 (돈)", scratch: "끽 (비교)", riser: "상승음 (그래프)", shutter: "찰칵", tada: "짜잔 (공식)", boing: "띠용", buzz: "오답", heart: "하트", sub: "알림" };
  function openCompare() {
    var old = D.querySelector(".tgvc"); if (old) old.remove();
    var box = D.createElement("div"); box.className = "tgvc";
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
    var paint = function () {
      var vs = ST.voice.list(), off = !voOn();
      var rows = vs.map(function (v, i) {
        var on = v.on && !off;
        return '<button type="button" class="tgvc-row' + (on ? " on" : "") + '" data-i="' + i + '" aria-pressed="' + (on ? "true" : "false") + '"><span class="tgvc-n"><b>' + esc(v.label) + "</b><span>" + esc(v.sub) + '</span></span><span class="tgvc-ck" aria-hidden="true">' + (on ? "사용 중" : "듣고 고르기") + "</span></button>";
      }).join("");
      box.innerHTML = '<div class="tgvc-sheet" role="dialog" aria-label="목소리 고르기"><div class="tgvc-h"><b>목소리</b><button type="button" class="tgvc-x" aria-label="닫기">닫기</button></div>' + rows + '<p class="tgvc-s">누르면 한 문장을 들려주고 그 목소리로 바꿔요. 끄기는 보기 설정에 있어요.</p></div>';
      box._vs = vs;
    };
    paint();
    box.addEventListener("click", function (e) {
      var t = e.target;
      if (t === box || t.closest(".tgvc-x")) { ST.voice.stopSample(); box.remove(); if (cur && shortOf(cur) && shortOf(cur)._short && shortOf(cur)._short.scene) startPlay(cur); return; }
      var row = t.closest(".tgvc-row"), v = row ? box._vs[+row.dataset.i] : null;
      if (v) { ST.voice.choose(v.id); paint(); ST.voice.sample(v.id, null, function (ok) { if (ok === false && v.id === "server" && box.isConnected) { var n = box.querySelector('.tgvc-row[data-i="0"] .tgvc-n span'); if (n) n.textContent = "지금은 불러올 수 없어요 · 배포된 사이트에서 나와요"; } }); }
    });
    D.body.appendChild(box);
    if (SS && !(SS.getVoices() || []).length) setTimeout(function () { if (box.isConnected) paint(); }, 600);
  }
  W.addEventListener("pagehide", function () { stopPlay(); try { SS && SS.cancel(); } catch (e) {} });
  D.addEventListener("visibilitychange", function () {
    if (D.hidden) { var was = PL && PL.info; stopPlay(); try { SS && SS.cancel(); } catch (e) {} if (was) D.addEventListener("visibilitychange", function back() { if (D.hidden) return; D.removeEventListener("visibilitychange", back); if (cur === was && !PL) startPlay(was); }); }
  });

  /* ---------- 12/11 영상식 재생 (owner: "그냥 영상 보듯이 쭉 보는게 낫겠다" · "쇼츠 자막 처럼, 차례로 넘어가게") ----------
     A text-type scene used to show all its story lines at once and wait for a tap. Now a scene plays like a cut of a
     video: its lines come one short phrase at a time in the caption band (the picture takes the room the other lines
     left), read by the voice when it is on and at reading pace when it is off, and when the scene has been read the
     next scene cuts in by itself. It stops at the quiz. Holding a finger down pauses, a tap still turns the scene.
     Voice: Claude's own voice where the page runs as an artifact (the tts capability), else the device's Korean voice. */
  var TTS = null, ttsDead = false;
  try { if (W.claude && W.claude.use) W.claude.use("tts").then(function (t) { TTS = t || null; if (TTS) { paintVo(); if (cur) mountVo(cur); } }, function () {}); } catch (e) {}
  var CL_VOICES = [["buttery", "Claude 부드러운"], ["airy", "Claude 가벼운"], ["glassy", "Claude 또렷한"], ["rounded", "Claude 둥근"]];
  /* 12/11 owner: "Claude 아티팩트 내부에서만 들을 수 있는 목소리 사용 안돼". Two kinds only, both of which sound the
     same on the Vercel site: the site's own voice (남자1, the default) and a Korean voice of the device, when picked. */
  function vkind() { return pref("vkind") === "device" && SS ? "device" : "server"; }
  function vol() { var v = pref("vvol"); return typeof v === "number" && v >= 0 && v <= 1 ? v : 1; }
  var toldMute = false;
  function tellMute() { if (toldMute) return; toldMute = true; try { if (ST.toast) ST.toast("목소리를 불러오지 못해 자막만 보여요 · 목소리 버튼에서 다른 목소리를 고를 수 있어요"); } catch (e) {} }
  function canSpeak() { return true; }
  function autoOn() { return pref("auto") !== false; }
  function sfxPlay(n) { try { if (ST.sfx) ST.sfx(n); } catch (e) {} }

  /* pausable timers: everything the player waits for goes through here, so a held finger freezes the whole scene */
  function Clock() { this.list = []; this.paused = false; this.k = 1; }
  Clock.prototype.scale = function (k) { var was = this.paused; this.pause(); this.list.forEach(function (t) { t.left *= k; }); this.k *= k; if (!was) this.resume(); };
  Clock.prototype.after = function (ms, fn) {
    var me = this, t = { left: Math.max(0, ms * me.k), fn: fn, t0: Date.now(), id: 0 };
    t.run = function () { var i = me.list.indexOf(t); if (i >= 0) me.list.splice(i, 1); fn(); };
    if (!me.paused) t.id = setTimeout(t.run, t.left);
    me.list.push(t); return t;
  };
  Clock.prototype.drop = function (t) { if (!t) return; clearTimeout(t.id); var i = this.list.indexOf(t); if (i >= 0) this.list.splice(i, 1); };
  Clock.prototype.clear = function () { this.list.forEach(function (t) { clearTimeout(t.id); }); this.list = []; };
  Clock.prototype.pause = function () { if (this.paused) return; this.paused = true; var n = Date.now(); this.list.forEach(function (t) { clearTimeout(t.id); t.left = Math.max(0, t.left - (n - t.t0)); }); };
  Clock.prototype.resume = function () { if (!this.paused) return; this.paused = false; var n = Date.now(); this.list.forEach(function (t) { t.t0 = n; t.id = setTimeout(t.run, t.left); }); };

  /* one story line → short caption phrases (about 6–14 letters, never cut inside a word), highlights kept */
  var CAP_MAX = 13;
  function phrasesOf(line) {
    var raw = String((line && line.t) || line || ""), tone = (line && line.tone) || "";
    raw = raw.replace(/^\((.+)\)$/, "$1").replace(/\*\*/g, "").replace(/\$/g, "").trim();
    /* words keep what is glued to them: "주식(==기초자산==)이" is one word with a highlighted middle */
    var words = [], cur = [], hl = false, buf = "";
    function seg() { if (buf) { cur.push({ t: buf, hl: hl }); buf = ""; } }
    function word() { seg(); if (cur.length) words.push(cur); cur = []; }
    for (var i = 0; i < raw.length; i++) {
      if (raw[i] === "=" && raw[i + 1] === "=") { seg(); hl = !hl; i++; }
      else if (/\s/.test(raw[i])) word();
      else buf += raw[i];
    }
    word();
    if (!words.length) return [];
    var L = words.map(function (w) { return w.reduce(function (a, x) { return a + x.t.length; }, 0); });
    var total = L.reduce(function (a, x) { return a + x; }, 0) + words.length - 1;
    var n = Math.min(words.length, Math.max(1, Math.ceil(total / CAP_MAX)));
    /* the cuts that make the phrases most even (no two-letter leftovers): cost = sum of (length - target)^2 */
    var W = words.length, target = total / n, best = [], INF = 1e9;
    var len = function (a, b) { var t = b - a - 1; for (var q = a; q < b; q++) t += L[q]; return t; };
    for (var k = 0; k <= n; k++) { best.push([]); for (var e = 0; e <= W; e++) best[k].push({ c: INF, p: -1 }); }
    best[0][0].c = 0;
    for (k = 1; k <= n; k++) for (e = k; e <= W; e++) for (var st = k - 1; st < e; st++) {
      if (best[k - 1][st].c >= INF) continue;
      var d = len(st, e) - target, c = best[k - 1][st].c + d * d + (len(st, e) < 4 ? 30 : 0);
      if (c < best[k][e].c) best[k][e] = { c: c, p: st };
    }
    var cuts = [], e2 = W; for (k = n; k > 0; k--) { cuts.unshift([best[k][e2].p, e2]); e2 = best[k][e2].p; }
    return cuts.map(function (ab) {
      var ws = words.slice(ab[0], ab[1]), html = "", text = "";
      ws.forEach(function (w, wi) {
        var prevHl = wi > 0 && ws[wi - 1][ws[wi - 1].length - 1].hl, gap = wi ? " " : "";
        /* a highlight that runs over a space stays one mark */
        if (wi && prevHl && w[0].hl) html = html.replace(/<\/mark>$/, "") + " " + esc(w[0].t) + "</mark>" + w.slice(1).map(function (x) { return x.hl ? '<mark class="hl">' + esc(x.t) + "</mark>" : esc(x.t); }).join("");
        else html += gap + w.map(function (x) { return x.hl ? '<mark class="hl">' + esc(x.t) + "</mark>" : esc(x.t); }).join("");
        text += gap + w.map(function (x) { return x.t; }).join("");
      });
      return { html: html, text: text, len: text.replace(/\s/g, "").length, tone: tone, say: sayable(text) };
    });
  }
  function shortOf(info) { var el = info && info.el; return el ? el.querySelector(".rd-short") : null; }
  /* a scene card enters the play look: its lines leave the band, one caption line takes their place */
  function dress(sh) {
    if (!sh || !sh._short || !sh._short.scene) return null;
    if (NOTE) return null;   /* note mode keeps every line of the scene on the card */
    var tx = sh.querySelector(".rd-text");
    if (!tx) return null;
    var now = tx.querySelector(".rd-now");
    if (!now) {
      tx.innerHTML = '<p class="ln rd-now" aria-live="off"></p>';
      now = tx.firstChild;
      sh.classList.add("rd-play");
      try { sh.dispatchEvent(new Event("tg:refit")); } catch (e) {}
    }
    return now;
  }
  function dressAround(info) {
    var sc = info && info.el && info.el.parentNode; if (!sc) return;
    Array.prototype.forEach.call(sc.querySelectorAll(".rd-short:not(.rd-play)"), function (sh) { try { dress(sh); } catch (e) {} });
  }
  function pip() {}
  /* the play bar: where the story is, as a fraction of all its scenes */
  function barSet(sh, f) {
    var b = sh && sh.querySelector(".rd-bar"); if (!b) return;
    var i = +b.dataset.i || 1, n = +b.dataset.n || 1, v = Math.max(0, Math.min(1, (i - 1 + Math.max(0, Math.min(1, f))) / n)) * 100;
    var fill = b.querySelector("i"), knob = b.querySelector("b");
    if (fill) fill.style.width = v.toFixed(2) + "%"; if (knob) knob.style.left = v.toFixed(2) + "%";
    b.setAttribute("aria-valuenow", String(Math.round(v)));
  }

  var PL = null;
  /* note mode: studytok-text (the experiment site), or ?note=1 / ?note=0 anywhere */
  var NOTE = (function () {
    var q = location.search, v = null;
    try { if (/[?&]note=1\b/.test(q)) localStorage.setItem("st.note", "1"); else if (/[?&]note=0\b/.test(q)) localStorage.setItem("st.note", "0"); v = localStorage.getItem("st.note"); } catch (e) {}
    return v ? v === "1" : /^studytok-text/.test(location.hostname);
  })();
  ST.noteMode = function () { return NOTE; };
  if (NOTE) D.documentElement.classList.add("st-note");
  function stopPlay() {
    if (!PL) return;
    var p = PL; PL = null; p.dead = true; p.clock.clear(); if (!fastHold) speedMul = 1;   /* 12/17: a held 2x carries over to the next scene */
    if (p.sh) p.sh.classList.remove("rd-fast", "rd-slow");
    try { if (SS) SS.cancel(); } catch (e) {}
    try { if (TTS && p.tts) TTS.stop(); } catch (e) {}
    try { if (p.audio) { p.audio.onended = p.audio.onerror = null; p.audio.pause(); p.audio = null; } } catch (e) {}
    if (p.sh) p.sh.classList.remove("rd-paused");
  }
  /* what a scene says, line by line (the headline first on a story's first scene when a voice reads) */
  function stepsOf(S, head) {
    var out = [], sc = S.scene;
    if (head) out.push({ say: sayable([S.hook, S.title].filter(Boolean).join(". ")), ph: [] });
    (sc.lines || []).forEach(function (l) { var ph = phrasesOf(l); if (ph.length) out.push({ say: ph.map(function (x) { return x.say; }).join(" "), ph: ph }); });
    return out;
  }
  /* 12/11 owner: "남자1로 고정": lines read ahead of time by the chosen Korean voice (Supertonic 2, M1) and shipped as
     small audio files, so the artifact and the Vercel site sound the same with no key and no call. tts/m1.js lists
     them as StudyTok.voiceClips = { base, rate, d: { <hash of the line>: ms } }. A line with no clip is read by the
     device's voice. */
  function h32(s) { var h = 2166136261; s = String(s || ""); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
  function clips() { var c = ST.voiceClips; return c && c.d ? c : null; }
  function clipOf(say) { var c = clips(); if (!c) return null; var k = h32(say), d = c.d[k]; return d ? { u: c.a && c.a[k] ? "data:audio/mpeg;base64," + c.a[k] : c.base + k + ".mp3", d: d, rate: c.rate || 1.25 } : null; }
  /* 12/11 owner: "처음 접속한 사람들도 부드럽게, 알아서 남자1 목소리" · "학생들이 본인들 pdf도 넣고 할텐데". A short made
     just now has no ready clips, so its lines are sent to the site's own voice function (api/tts.py, the same M1 voice)
     and the clips come back in a second or two; nothing is downloaded to the device. Where that function does not exist
     (the test artifact, a static copy) the probe fails once and the device's voice reads, as before. */
  var ttsReq = {}, ttsOn = null, ttsUrl = function () { return ST.ttsUrl || "/api/tts"; };
  /* three requests at once (owner 12/16 "쇼츠가 중간중간에 멈추지 않게"): one at a time, a batch of 6 lines took 7 s and the
     story caught up with it, so a line sat waiting for its voice. Slots are handed out in the order asked, so the line on
     screen is still asked first */
  var ttsBusy = 0, ttsWait = [], ttsHi = [];
  function ttsSlot(job, now) {
    return new Promise(function (res) { (now ? ttsHi : ttsWait).push(function () { ttsBusy++; Promise.resolve().then(job).then(res, function () { res(false); }).then(function () { ttsBusy--; ttsNext(); }); }); ttsNext(); });
  }
  /* the lines of the scene being played go before everything asked ahead of time */
  function ttsNext() { while (ttsBusy < 3 && (ttsHi.length || ttsWait.length)) (ttsHi.length ? ttsHi : ttsWait).shift()(); }
  function ttsProbe() {
    if (ttsOn !== null) return ttsOn;
    ttsOn = fetch(ttsUrl(), { method: "GET" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { return !!(j && j.voice); }, function () { return false; });
    return ttsOn;
  }
  function ttsFetch(says, now) {
    var c0 = clips(), need = [];
    says.forEach(function (t) { var k = h32(t); if (t && !(c0 && c0.d[k]) && !ttsReq[k] && need.indexOf(t) < 0) need.push(t); });
    if (!need.length) return;
    /* the first line alone (about 1.3 s, three lines took 3.4 s and the short sat silent that long), then bigger batches
       that are ready before the lines ahead of them have been read out */
    for (var b = 0, sz = 1; b < need.length; b += sz, sz = Math.min(3, sz + 1)) (function (part) {
      /* at most three requests at a time, started in the order asked: the scene on screen is never behind the ones after it */
      var pr = ttsSlot(function () { return Promise.resolve(ttsProbe()).then(function (ok) {
        if (!ok) return false;
        return fetch(ttsUrl(), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lines: part, speed: 1.25 }) }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
          if (!j || !Array.isArray(j.clips)) return false;
          var c = ST.voiceClips = ST.voiceClips && ST.voiceClips.d ? ST.voiceClips : { base: "", rate: 1.25, d: {}, a: {} };
          c.a = c.a || {};
          j.clips.forEach(function (x, i) { if (x && x.a && x.ms > 0 && part[i]) { var k = h32(part[i]); c.d[k] = x.ms; c.a[k] = x.a; } });
          return true;
        });
      }); }, now).catch(function () { return false; });
      part.forEach(function (t) { ttsReq[h32(t)] = pr; });
      pr.then(function (ok) { if (!ok) part.forEach(function (t) { ttsReq[h32(t)] = false; }); });
    })(need.slice(b, b + sz));
  }
  /* every line of the story this page belongs to (this scene first), asked for once */
  function ttsStory(info) {
    try {
      if (!voOn() || !info || !info.deck) return;
      var cards = info.deck.cards || [], at = cards.indexOf(info.card), says = [];
      var add = function (c) { var t = c && c.tge; if (!t || !t.scene) return; stepsOf(t, !t.sn || t.sn[0] === 1).forEach(function (s) { says.push(s.say); }); };
      add(info.card);
      cards.forEach(function (c, i) { if (i > at && i <= at + 12) add(c); });
      if (says.length) ttsFetch(says);
      /* the next short's first scenes too (owner 12/16 "쇼츠가 중간중간에 멈추지 않게"): it used to ask for them only once it
         opened, and sat 6 to 7 s on its first line */
      if (info.sid && info.k != null && ST.feedDeck) {
        var nd = ST.feedDeck(info.sid, +info.k + 1), nsay = [];
        if (nd && nd.cards) nd.cards.slice(0, 3).forEach(function (c) { var t = c && c.tge; if (!t || !t.scene) return; stepsOf(t, !t.sn || t.sn[0] === 1).forEach(function (s) { nsay.push(s.say); }); });
        if (nsay.length) ttsFetch(nsay);
      }
    } catch (e) {}
  }
  /* a series page: its first short's opening lines are asked for before "1편부터 보기" is pressed, so the first short does
     not open on a silent line while its voice is being made */
  function warmSeries() {
    try {
      var m = /^#(?:s|ch)-(.+)$/.exec(location.hash || ""); if (!m || !ST.feedDeck || !voOn() || !canSpeak() || vkind() === "device") return;
      var d = ST.feedDeck(decodeURIComponent(m[1]), 1), says = [];
      if (d && d.cards) d.cards.slice(0, 3).forEach(function (c) { var t = c && c.tge; if (!t || !t.scene) return; stepsOf(t, !t.sn || t.sn[0] === 1).forEach(function (s) { says.push(s.say); }); });
      if (says.length) ttsFetch(says, true);
    } catch (e) {}
  }
  addEventListener("hashchange", function () { setTimeout(warmSeries, 300); });
  setTimeout(warmSeries, 1500);
  /* ask once, early, whether the site has its voice function, so the first short does not wait for that answer too */
  setTimeout(function () { try { ttsProbe(); } catch (e) {} }, 1200);
  ST.ttsWarm = function () { Promise.resolve(ttsProbe()).then(function (ok) { if (ok) ttsFetch(["준비됐어요"]); }); };
  var pendFrac = null;   /* a drag of the bar that ended in another scene: {i: that scene, f: how far into it} */
  var pendSeek = null;   /* a ±5 s jump that crossed into the next or the previous scene: where that scene starts */
  function startPlay(info, from) {
    if (NOTE) return false;   /* note mode: nothing plays, the page is read */
    var frac = null; if (from && typeof from === "object") { frac = from.f; from = 1; }   /* a place on the bar, as a share of the scene */
    stopPlay(); spk++;
    try { if (SS) SS.cancel(); } catch (e) {}
    var sh = shortOf(info);
    if (!sh || !sh._short || !sh._short.scene) return false;
    var S = sh._short, sc = S.scene;
    var P = PL = { info: info, sh: sh, clock: new Clock(), dead: false, tts: false, step: 0, shown: 0, total: 0 };
    /* 12/17 owner: "2배속 누르고 있으면 쭉 부드럽게 안 끊기고 가야해": the finger is still down, so this scene starts at 2x */
    if (speedMul !== 1) { P.clock.k = 1 / speedMul; sh.classList.toggle("rd-fast", speedMul >= 2); sh.classList.toggle("rd-fast3", speedMul === 3); sh.classList.toggle("rd-slow", speedMul === 0.5); }
    var first = !S.sn || S.sn[0] === 1;
    if (from == null) { var vt = sc.v && (sc.v.type || sc.v.t), CUT = { term: "ding", receipt: "cash", vs: "scratch", bars: "riser", line: "riser", gauge: "riser", donut: "riser", stamp: "boom", quote: "shutter", cast: "shutter", eq: "tada" }; sfxPlay(first ? "swish" : CUT[vt] || "whoosh"); }
    var voice = voOn() && canSpeak();
    P.steps = stepsOf(S, first && voice);
    if (voice) { ttsFetch(P.steps.map(function (x) { return x.say; }), true); ttsStory(info); }
    P.total = P.steps.reduce(function (a, s) { return a + s.ph.length; }, 0);
    var r = rate();
    var est = function (ph) { return voice ? 90 + ph.len * 185 / r : 600 + ph.len * 70; };
    /* the scene's own timeline (estimated): where each story line starts, for the ±5 s jumps */
    var tAcc = voice && first ? 1800 : 0;
    P.steps.forEach(function (s, i) { s.t0 = i === 0 && !s.ph.length ? 0 : tAcc; s.ph.forEach(function (x) { x.t0 = tAcc; x.si = i; tAcc += est(x); }); });
    P.len = tAcc; P.now = 0; P.si = 0;
    /* the bar does not jump from caption to caption: it glides toward where the story is, a little every frame */
    P.pos = 0; P.shownAt = 0; P.phLen = 0;
    var lastF = 0, glide = function (ts) {
      if (P.dead || PL !== P) return;
      var dt = lastF ? Math.min(100, ts - lastF) : 16; lastF = ts;
      if (!P.drag) {
        if (P.ended) P.pos += (P.len - P.pos) * Math.min(1, dt / 160);
        else if (!P.held && !P.tog && P.shownAt) {
          var tgt = Math.min(P.now + Math.min(P.phLen, (performance.now() - P.shownAt) * speedMul), P.len);
          P.pos += (tgt - P.pos) * Math.min(1, dt / 140);
        }
        barSet(P.sh, P.len ? P.pos / P.len : 0);
      }
      requestAnimationFrame(glide);
    };
    requestAnimationFrame(glide);
    if (frac != null) from = Math.max(1, frac * P.len);
    var i0 = 0;
    if (typeof from === "number") {
      var tt = from < 0 ? Math.max(0, P.len + from) : from;
      P.steps.forEach(function (s, i) { if (s.t0 <= tt) i0 = i; });
      if (i0 === 0 && P.steps.length > 1 && !P.steps[0].ph.length && tt > 0) i0 = 1;   /* not back onto the headline */
    }
    for (var q = 0; q < i0; q++) P.shown += P.steps[q].ph.length;
    pip(sh, P.total ? P.shown / P.total : 0);
    var live = function () { return !P.dead && PL === P && cur === info; };
    /* the card of this page can be drawn again while it plays (its details arrived): the caption line is found anew */
    var line = function () { var s2 = shortOf(info); if (s2 && s2 !== P.sh) { P.sh = s2; } return dress(P.sh); };
    var show = function (ph) {
      var now = line(); if (!now) return;
      now.className = "ln rd-now" + (ph.tone ? " t-" + ph.tone : "");
      now.innerHTML = ph.html;
      now.classList.remove("in"); void now.offsetWidth; now.classList.add("in");
      P.shown++; pip(P.sh, P.total ? P.shown / P.total : 1);
      P.now = ph.t0 || 0; P.si = ph.si || 0; P.shownAt = performance.now(); P.phLen = est(ph);
      if (P.pos > P.now + 400 || P.pos < P.now - 3000) P.pos = P.now;
      /* the reference short's edit: the picture jumps a little closer when a caption beat starts and holds there;
         the decisive line jumps further, with a hit */
      var hot = ph.tone === "red" || ph.tone === "big";
      var inn = P.sh.querySelector(".rd-in");
      if (inn) { P.beat = ph.si === P.zsi ? (P.beat || 0) + 1 : 0; P.zsi = ph.si; inn.style.setProperty("--pzz", hot ? "1.06" : P.beat ? String(Math.min(1.05, 1 + P.beat * 0.025)) : P.shown > 1 ? "1.02" : "1"); }
      /* 12/11 owner: the stock sounds of shorts, quiet. One hit per decisive line (the first of a scene is the deep
         boom), a soft pop when a new story line starts, a typing tick on the phrases in between */
      if (hot) { sfxPlay(P.hits ? "dudung" : "boom"); P.hits = (P.hits || 0) + 1; }
      else if (P.shown > 1 && P.beat === 0) sfxPlay("pop");
      else if (P.shown > 1) sfxPlay("tick");
    };
    var end = function () {
      if (!live()) return;
      pip(P.sh, 1); P.ended = true;
      if (autoOn()) P.clock.after(voice ? 420 : 260, function () { if (live() && ST.feedStep) ST.feedStep(1); });
    };
    /* captions of one step by the clock: used with no voice, and under a voice that reports no word positions */
    var capT = null;
    var caps = function (s, k, done) {
      if (!live()) return;
      if (k >= s.ph.length) { if (done) done(); return; }
      show(s.ph[k]);
      capT = P.clock.after(est(s.ph[k]), function () { if (k + 1 < s.ph.length || done) caps(s, k + 1, done); });
    };

    /* each story line picks its own reader: a ready (or coming) clip of the fixed voice, else the device's voice, else
       captions at reading pace when the device has no voice either */
    var run = function (i) {
      if (!live()) return;
      if (i >= P.steps.length) return end();
      var s = P.steps[i];
      var dev = vkind() === "device";
      if (!dev && (clipOf(s.say) || (ttsReq[h32(s.say)] && !s.waited))) return clip(i);
      if (dev && SS && !P.noDev) return device(i);
      /* a line whose voice is only late reads as captions and the voice comes back on the next line; "could not load the
         voice" is said only when the voice really failed (12/16: it popped up in a demo run over one slow line) */
      if (!dev && ttsReq[h32(s.say)] === false) tellMute();
      caps(s, 0, function () { run(i + 1); });
    };
    /* (a) no voice: reading pace */
    var silent = function (i) {
      if (!live()) return;
      if (i >= P.steps.length) return end();
      caps(P.steps[i], 0, function () { silent(i + 1); });
    };
    /* (b) the device's voice: one utterance per story line (a whole sentence sounds better than chopped phrases) */
    var device = function (i) {
      if (!live()) return;
      if (i >= P.steps.length) return end();
      if (!SS) return silent(i);
      var s = P.steps[i], u = new SpeechSynthesisUtterance(s.say), started = false, done = false, byWord = false, at = -1;
      u.lang = "ko-KR"; if (koVoice) u.voice = koVoice; u.rate = Math.max(0.5, Math.min(3, r * speedMul)); u.pitch = 1.04; u.volume = vol();
      var offs = [], o = 0; s.ph.forEach(function (x) { offs.push(o); o += x.say.length + 1; });
      var begin = function () { if (started || !live()) return; started = true; P.clock.drop(guard); if (s.ph.length) caps(s, 0, null); at = 0; };
      var next = function () { if (done || !live()) return; done = true; P.clock.drop(capT); P.clock.drop(guard); P.clock.drop(cap2); if (!started && s.ph.length) show(s.ph[s.ph.length - 1]); run(i + 1); };
      u.onstart = begin;
      u.onboundary = function (e) {
        if (!live() || done || typeof e.charIndex !== "number") return;
        var k = 0; for (var j = 0; j < offs.length; j++) if (e.charIndex >= offs[j]) k = j;
        if (!byWord) { byWord = true; P.clock.drop(capT); }
        if (k > at && s.ph[k]) { at = k; show(s.ph[k]); }
      };
      /* a voice that fails, or "ends" at once without having spoken (no voice installed, speech blocked until a tap):
         the scene must not race through its lines, so it goes on at reading pace */
      var tU = Date.now(), mute = function () { if (done || !live()) return; done = true; P.clock.drop(capT); P.clock.drop(guard); P.clock.drop(cap2); try { SS.cancel(); } catch (x) {} P.noDev = true; run(i); };
      u.onend = function () { if (!started && Date.now() - tU < Math.min(600, need * 0.3)) mute(); else next(); };
      u.onerror = function (e) { if (e && (e.error === "interrupted" || e.error === "canceled")) return; mute(); };
      var need = s.ph.reduce(function (a, x) { return a + est(x); }, 0) || (s.say.length * 185 / r);
      var guard = P.clock.after(2500, begin);                      /* a voice that never reports its start */
      var cap2 = P.clock.after(need * 2 + 5000, next);             /* …or its end */
      try { SS.speak(u); } catch (e) { next(); }
    };
    /* (d) the fixed voice: one ready-made audio clip per story line; captions are spread over the clip's length */
    var clip = function (i) {
      if (!live()) return;
      if (i >= P.steps.length) return end();
      var s = P.steps[i], c = clipOf(s.say);
      if (!c) {
        /* its clip is on the way (a short made a moment ago): a short wait beats changing voices in mid-story */
        var wt = ttsReq[h32(s.say)];
        if (wt && !s.waited) { s.waited = 1; var doneW = false, goW = function () { if (doneW) return; doneW = true; if (live()) run(i); }; wt.then(goW, goW); P.clock.after(5000, goW); return; }
        s.waited = 1; return run(i);
      }
      var a = new Audio(c.u), base = Math.max(0.6, Math.min(1.6, r / c.rate)), started = false, done = false;
      a._base = base; a.volume = vol(); a.playbackRate = base * speedMul; try { a.preservesPitch = true; } catch (e) {}
      P.audio = a;
      /* 12/11 owner: "목소리로는 들리는데 자막에서는 3천만원이 안 보인다. 이런 오류가 생기면 안 돼". The captions used to
         run on timers beside the clip, so a clip that started late, stalled or ended early could leave its last phrase
         unseen. Now the clip itself is the clock: each phrase has a start inside the clip (by how long it takes to SAY,
         not how many letters it shows: "3,000만 원" is short to read and long to hear), the caption follows
         audio.currentTime, and a line never ends before its last phrase has been on screen for a moment. */
      var wts = s.ph.map(function (x) { return String(x.say || x.text || "").replace(/\s/g, "").length + 1; });
      var tot = wts.reduce(function (n, x) { return n + x; }, 0) || 1, th = [], acc = 0;
      wts.forEach(function (w) { th.push(c.d * acc / tot); acc += w; });
      var at = -1, lastAt = 0, tick = 0;
      var sync = function (all) {
        if (done || !live()) return;
        var ms = all ? 1e9 : a.currentTime * 1000, k = at;
        while (k + 1 < s.ph.length && ms >= th[k + 1] - 40) k++;
        if (k < 0 && s.ph.length) k = 0;
        if (all && k > at + 1) at = k - 1;                 /* a clip cut short: the last phrase is still shown */
        while (at < k) { at++; show(s.ph[at]); lastAt = Date.now(); }
      };
      var stopTick = function () { clearInterval(tick); tick = 0; };
      var fin = function (f) { if (done) return; done = true; stopTick(); P.clock.drop(g2); if (P.audio === a) P.audio = null; f(); };
      var next = function () {
        if (done || !live()) { stopTick(); return; }
        sync(true);
        var seen = Date.now() - lastAt, hold = s.ph.length ? Math.max(0, 480 - seen) : 0;
        stopTick();
        if (hold > 30) P.clock.after(hold, function () { if (live()) fin(function () { run(i + 1); }); });
        else fin(function () { run(i + 1); });
      };
      var fail = function () { if (done || !live()) { stopTick(); return; } var st = started; try { a.pause(); } catch (e) {} if (st) next(); else { delete (ST.voiceClips && ST.voiceClips.d || {})[h32(s.say)]; s.waited = 1; fin(function () { run(i); }); } };
      a.onplaying = function () {
        if (!live()) return;
        if (!started) { started = true; sync(false); }
        if (!tick) tick = setInterval(function () { if (done || !live()) return stopTick(); sync(false); }, 40);
      };
      a.onended = next; a.onerror = fail;
      var g2 = P.clock.after(c.d / base * 2 + 6000, next);
      try { var pr = a.play(); if (pr && pr.catch) pr.catch(fail); } catch (e) { fail(); }
    };
    /* (c) Claude's voice (artifact): the whole scene is one reading, a line per story line */
    var claude = function () {
      P.tts = true;
      var v = vkind(), lines = P.steps.map(function (s, i) { return { text: s.say, id: "s" + i, voice: v, language: "ko" }; }).slice(i0);
      var curStep = -1, th = [];
      var offL = null, offP = null;
      var onLine = function (e) {
        if (!live()) return;
        var i = e && e.id != null ? +String(e.id).slice(1) : (e && typeof e.line === "number" ? e.line + i0 : Math.max(curStep, i0 - 1) + 1);
        if (!(i >= 0) || i === curStep || !P.steps[i]) return;
        curStep = i; P.clock.drop(capT);
        var acc = 0; th = P.steps[i].ph.map(function (x) { var a = acc; acc += est(x); return a; });
        P.at = 0; if (P.steps[i].ph.length) show(P.steps[i].ph[0]);
      };
      var onPos = function (e) {
        if (!live() || curStep < 0 || !e || typeof e.ms !== "number") return;
        var ph = P.steps[curStep].ph, k = P.at;
        while (k + 1 < ph.length && e.ms >= th[k + 1]) k++;
        if (k > P.at) { P.at = k; show(ph[k]); }
      };
      try { offL = TTS.onLine(onLine); offP = TTS.onPosition(onPos); } catch (e) {}
      var off = function () { [offL, offP].forEach(function (f) { try { if (typeof f === "function") f(); } catch (e) {} }); };
      var fallback = function (err) {
        off(); P.tts = false;
        if (!live()) return;
        var code = err && err.code, why = err && err.reason;
        if (code === "stopped" && (why === "stopped" || why === "replaced" || why === "hidden")) return;   /* ours */
        if (code === "not_granted" || why === "not_granted") { ttsDead = true; paintVo(); }
        if (why === "viewer_stopped") ST.pref("tts9", false);                                                 /* their Stop: the voice stays off */
        /* the reading did not happen (no tap yet, busy, a limit, the viewer's choice): the scene goes on as captions at
           reading pace. The device's voice is not used in its place: one short should not change voices half-way. */
        voice = false; silent(Math.max(i0, curStep));
      };
      var pr;
      try { pr = TTS.speak(lines, { voice: v, rate: Math.max(0.7, Math.min(1.5, r)), language: "ko" }); } catch (e) { return fallback(e); }
      Promise.resolve(pr).then(function () { off(); if (!live()) return; var l = P.steps[P.steps.length - 1]; if (curStep < 0 && l && l.ph.length) show(l.ph[l.ph.length - 1]); end(); }, fallback);
    };

    var go = function () {
      if (!live()) return;
      if (!P.steps.length) { P.clock.after(2600, end); return; }
      if (!voice) return silent(i0);
      run(i0);
    };
    /* the first scene opens on its headline card: with no voice the captions wait for the picture */
    P.clock.after(i0 ? 60 : voice ? 200 : first ? 1250 : 320, go);
    return true;
  }
  /* ±5 s (owner: "왼쪽 더블탭 5초 전, 오른쪽 더블탭 5초 후"). A scene is read line by line, so a jump lands on the start of
     the story line at that time; past the end it is the next scene, before the start the end of the scene before. */
  function seekPlay(sec) {
    var P = PL; if (!P || P.dead || !cur) return false;
    /* 12/11: counted from where the story really is (P.pos), not from the start of the caption on screen (P.now),
       which made a jump shorter than asked. A story is voiced line by line, so the jump lands on the start of the
       line that holds "5 s from here", and always moves at least one line. */
    var info = P.info, here = Math.max(P.now, Math.min(P.pos || 0, P.len)), t = here + sec * 1000, sh = P.sh;
    flashSeek(sh, sec);
    var at = function (ms) { var k = 0; P.steps.forEach(function (st, i) { if (st.t0 <= ms) k = i; }); return k; };
    /* the line whose start is nearest to the asked time, among lines lo..hi */
    var near = function (ms, lo, hi) { var k = -1, d = 1e12; for (var i = lo; i <= hi; i++) { var dd = Math.abs(P.steps[i].t0 - ms); if (dd < d) { d = dd; k = i; } } return k; };
    var curI = at(here + 1);
    if (sec > 0) {
      if (t >= P.len - 300) { pendSeek = null; if (!ST.feedStep || !ST.feedStep(1)) startPlay(info, P.len); return true; }
      var fi = curI + 1 < P.steps.length ? near(t, curI + 1, P.steps.length - 1) : P.steps.length;
      if (fi >= P.steps.length) { pendSeek = null; if (!ST.feedStep || !ST.feedStep(1)) startPlay(info, P.len); return true; }
      startPlay(info, P.steps[fi].t0 + 1); return true;
    }
    if (t < -400) { pendSeek = t; if (!ST.feedStep || !ST.feedStep(-1)) { pendSeek = null; startPlay(info, 0); } return true; }
    var bi = near(Math.max(0, t), 0, here - P.steps[curI].t0 < 1500 ? Math.max(0, curI - 1) : curI);
    startPlay(info, bi > 0 ? P.steps[bi].t0 + 1 : 0); return true;
  }
  /* 12/11 owner: "더블탭 하고 유튜브처럼 시각적인 피드백 … 화면 왼쪽에 하얀색으로": the tapped half lights up as a
     white round-edged panel with three arrows running that way and "5초"; more double taps add up on the label. */
  var seekSum = 0, seekAt = 0;
  function flashSeek(sh, sec) {
    var c = sh; if (!c) return;   /* the whole scene, not the small summary card inside it */
    var o = c.querySelector(".tgseek"), dir = sec > 0 ? "fw" : "bk", now = Date.now();
    seekSum = o && o.classList.contains(dir) && now - seekAt < 900 ? seekSum + Math.abs(sec) : Math.abs(sec); seekAt = now;
    if (o) o.remove();
    o = D.createElement("div"); o.className = "tgseek " + dir; o.setAttribute("aria-hidden", "true");
    var tri = '<svg viewBox="0 0 24 24"><path d="M7 4.500v15l12-7.500z"/></svg>';
    o.innerHTML = '<span class="ar">' + tri + tri + tri + "</span><b>" + seekSum + "초 " + (sec > 0 ? "앞으로" : "뒤로") + "</b>";
    c.appendChild(o); setTimeout(function () { if (o.parentNode) o.remove(); }, 720);
  }
  ST.playSeek = seekPlay;
  ST.playing = function () { return !!(PL && !PL.dead); };
  function pausePlay(on) {
    var P = PL; if (!P || P.dead) return;
    if (on) { P.clock.pause(); try { if (P.audio) P.audio.pause(); else if (P.tts && TTS) TTS.pause(); else if (SS) SS.pause(); } catch (e) {} P.sh.classList.add("rd-paused"); }
    else { P.tog = false; var pp = P.sh && P.sh.querySelector(".tgpp.ps"); if (pp) pp.remove(); P.clock.resume(); try { if (P.audio) { var pr = P.audio.play(); if (pr && pr.catch) pr.catch(function () {}); } else if (P.tts && TTS) TTS.resume(); else if (SS) SS.resume(); } catch (e) {} P.sh.classList.remove("rd-paused"); }
    P.held = !!on;
    if (on) P.pausedAt = performance.now(); else if (P.pausedAt) { P.shownAt += performance.now() - P.pausedAt; P.pausedAt = 0; }
  }
  /* 12/11 owner: one tap = stop, the next tap = go on. undo: the tap turned out to be the first of a double tap */
  ST.playToggle = function (undo) {
    var P = PL; if (!P || P.dead || P.ended) return false;
    /* a short press (about 0.3 to 0.45 s) already turned 2x on: letting go only ends 2x, it does not stop the scene too */
    if (!undo && fastEnd && Date.now() - fastEnd < 400) { fastEnd = 0; return true; }
    if (undo) { if (P.tapAt && Date.now() - P.tapAt < 400) { var was = P.tog; P.tog = !was; pausePlay(!was); P.held = false; } return true; }
    P.tapAt = Date.now();
    if (P.tog) { P.tog = false; pausePlay(false); }
    else { pausePlay(true); P.tog = true; P.held = false; }
    var c = P.sh && P.sh.querySelector(".card");
    if (c) { var o = c.querySelector(".tgpp"); if (o) o.remove(); o = D.createElement("div"); o.className = "tgpp " + (P.tog ? "ps" : "pl"); o.setAttribute("aria-hidden", "true"); c.appendChild(o); if (!P.tog) setTimeout(function () { o.remove(); }, 500); }
    return true;
  };
  /* hold the right edge, top or bottom (owner 12/9: "오른쪽 상단 꾹 누르면 2배속 … 오른쪽 아래도"): twice as fast while held */
  var speedMul = 1, fastEnd = 0, fastHold = false;
  function fastPlay(k) {
    k = k === 2 || k === 3 || k === 0.5 ? k : 1;
    var P = PL; if (!P || P.dead || speedMul === k) return;
    P.clock.scale(speedMul / k);
    speedMul = k;
    P.sh.classList.toggle("rd-fast", k >= 2); P.sh.classList.toggle("rd-fast3", k === 3); P.sh.classList.toggle("rd-slow", k === 0.5);
    try { if (P.audio) P.audio.playbackRate = (P.audio._base || 1) * k; } catch (e) {}
    try { if (P.tts && TTS && TTS.setRate) TTS.setRate(Math.max(0.7, Math.min(1.5, rate() * (k === 3 ? 1.4 : k === 2 ? 1.2 : k === 0.5 ? 0.6 : 1)))); } catch (e) {}
  }
  /* hold to pause, like a short: a finger (or the mouse) resting on the scene for a moment freezes it until it lifts */
  var holdT = 0;
  D.addEventListener("pointerdown", function (e) {
    clearTimeout(holdT);
    if (!PL || !cur || !cur.el || !e.target.closest || !cur.el.contains(e.target) || e.target.closest("button, a, [role=button], .tgrail")) return;
    var bx = cur.el.getBoundingClientRect(), fx = (e.clientX - bx.left) / bx.width, fy = (e.clientY - bx.top) / bx.height;
    /* planning lead 12/3 (Reels 식): 오른쪽 아래 꾹 = 빨리, 왼쪽 아래 꾹 = 느리게. owner 12/9: 오른쪽 위도 2배속 */
    /* 12/11 owner: "탭 하면 정지로 바꿨으니, 화면 전체 어디든 꾹 누르면 2배속" */
    if (e.target.closest(".rd-bar")) return;
    /* 12/18 owner: "화면 절반 위쪽 꾹 누르면 3배속" — upper half 3x, lower half 2x as before */
    var mul = fy < 0.5 ? 3 : 2;
    holdT = setTimeout(function () { if (!PL || PL.tog || PL.drag) return; fastPlay(mul); fastHold = speedMul === mul; }, 320);
  }, { capture: true, passive: true });
  ["pointerup", "pointercancel"].forEach(function (ev) { D.addEventListener(ev, function () { clearTimeout(holdT); fastHold = false; if (PL && PL.held) pausePlay(false); if (speedMul !== 1) { fastEnd = Date.now(); if (PL) fastPlay(1); else speedMul = 1; } }, { capture: true, passive: true }); });
  /* the play bar is dragged like a video's: inside this scene it lands on the story line at that time, in another scene
     it opens that scene (the feed moves one scene per step) */
  var scrub = null;
  function scrubAt(e) {
    var b = scrub.bar, r = b.getBoundingClientRect(), f = Math.max(0, Math.min(0.9999, (e.clientX - r.left) / Math.max(1, r.width)));
    var n = +b.dataset.n || 1, k = Math.floor(f * n) + 1, within = f * n - (k - 1);
    scrub.k = k; scrub.within = within;
    var fill = b.querySelector("i"), knob = b.querySelector("b"); if (fill) fill.style.width = (f * 100).toFixed(2) + "%"; if (knob) knob.style.left = (f * 100).toFixed(2) + "%";
  }
  D.addEventListener("pointerdown", function (e) {
    var b = e.target.closest && e.target.closest(".rd-bar"); if (!b || !PL || !cur || !cur.el || !cur.el.contains(b)) return;
    e.preventDefault(); e.stopPropagation();
    scrub = { bar: b, id: e.pointerId, i: +b.dataset.i || 1 }; PL.drag = true; b.classList.add("drag");
    try { b.setPointerCapture(e.pointerId); } catch (x) {}
    scrubAt(e);
  }, { capture: true });
  D.addEventListener("pointermove", function (e) { if (scrub && e.pointerId === scrub.id) { e.preventDefault(); e.stopPropagation(); scrubAt(e); } }, { capture: true });
  ["pointerup", "pointercancel"].forEach(function (ev) {
    D.addEventListener(ev, function (e) {
      if (!scrub || e.pointerId !== scrub.id) return;
      e.preventDefault(); e.stopPropagation();
      var sc = scrub; scrub = null; sc.bar.classList.remove("drag");
      var P = PL; if (!P || P.dead) return;
      P.drag = false;
      var d = sc.k - sc.i;
      if (!d) { startPlay(P.info, Math.max(0, sc.within * P.len)); return; }
      pendSeek = null; pendFrac = { i: sc.k, f: sc.within };
      var step = function (left) { if (!left || !ST.feedStep) return; if (ST.feedStep(d > 0 ? 1 : -1) === false) return; if (left > 1) setTimeout(function () { step(left - 1); }, 30); };
      step(Math.abs(d));
    }, { capture: true });
  });
  ["click", "touchstart"].forEach(function (ev) { D.addEventListener(ev, function (e) { if (e.target.closest && e.target.closest(".rd-bar")) e.stopPropagation(); }, { capture: true, passive: true }); });
  /* a page whose scene is still being written: it starts playing when the scene lands */
  var waitT = 0;
  function watchScene(info) {
    clearInterval(waitT);
    waitT = setInterval(function () {
      if (cur !== info) { clearInterval(waitT); return; }
      dressAround(info);
      if (PL && PL.info === info && shortOf(info) === PL.sh) return;
      var sh = shortOf(info);
      if (sh && sh._short && sh._short.scene && (!PL || PL.info !== info)) { speak(""); startPlay(info); }
    }, 400);
  }

  W.addEventListener("st-feed-page", function (e) {
    var info = e.detail || null;
    if (cur && cur.el) clearFx(host(cur));
    cur = info;
    stopPlay(); clearInterval(waitT);
    if (!info) { speak(""); return; }
    try {
      setTimeout(function () { if (cur === info) mountVo(info); }, 0);
      dressAround(info);
      var scene = info.kind === "card" && info.card && info.card.k !== "quiz" && info.card.k !== "hook" && info.card.k !== "recap";
      /* 12/17 owner (StudyTok Text): "영상 형식이 아니라, 텍스트로 0.1초만에 좌르륵 … 시험 내용을 썰 형식으로 정리한 노트".
         In note mode a scene is never played as captions: its whole text stands at once and a tap turns the page. */
      if (NOTE) { speak(""); if (info.kind === "card") onCard(info); return; }
      if (scene) {
        /* the card may mount a beat after the page event */
        var tries = 0, kick = function () { if (cur !== info) return; dressAround(info); var ps = pendSeek; if (ps == null && pendFrac) { var s0 = shortOf(info), n0 = s0 && s0._short && s0._short.sn ? s0._short.sn[0] : 1; if (n0 === pendFrac.i) ps = { f: pendFrac.f }; } if (startPlay(info, ps == null ? undefined : ps)) { pendSeek = null; if (ps && typeof ps === "object") pendFrac = null; return; } if (tries++ < 10) setTimeout(kick, 120); else if (voOn()) speak(scriptOf(info)); };
        speak(""); kick(); watchScene(info);
      }
      /* 12/11 owner: "문제 파트에서는 목소리 ㄴㄴ": a question is read in silence */
      else if (voOn() && info.kind !== "quiz" && !(info.card && info.card.k === "quiz")) setTimeout(function () { if (cur === info) speak(scriptOf(info)); }, 350);
      else speak("");
      if (info.kind === "card") onCard(info);
      else if (info.kind === "end") setTimeout(function () { if (cur === info) teaser(info); }, 80);
    } catch (err) { console.warn("[tg-fun]", err); }
  });

  /* quiz reactions: a big caption pop (no mascot), then the next-episode teaser on the episode quiz page */
  var qh = ST.quizHit;
  if (qh) ST.quizHit = function (ok) {
    var r = qh.apply(this, arguments);
    try {
      if (cur && (cur.kind === "quiz" || cur.kind === "card") && !isCalm(cur)) {
        var lines = ok ? ["ㅇㅈ 정답!", "천재 아님?", "이 맛에 공부함"] : ["아깝다 ㅠ", "함정에 걸림!", "괜찮아, 다음엔 맞힘"];
        var say = lines[Math.floor(Math.random() * lines.length)];
        sfx(cur, say, 0, ok ? "ok big" : "no big");
      }
      if (cur && cur.kind === "quiz" && !teased[cur.sid + ":" + cur.k]) { var qi = cur; teased[qi.sid + ":" + qi.k] = 1; setTimeout(function () { if (cur === qi) teaser(qi, true); }, 1500); }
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
  /* 12/11 owner: "AIS 교재 넣고 만들고 있는데 홈화면 돌아가서 품질경영 교재 넣으니까 AIS로 넘어가네". The make screen
     belongs to one material at a time: while one is being made (or its "완성" screen is still up) it has no file box,
     so the second file was dropped without a word and the first material's screen came back. Now a finished screen is
     closed first, and a file picked while another is still being made waits its turn: the learner is told, and it
     starts by itself when the first one is done. A running job is never stopped for it. */
  var ST = W.StudyTok = W.StudyTok || {}, flying = 0, lastGen = 0, queued = [];   /* files waiting their turn, in the order they were picked */
  ["startTextGeneration", "generateEpisode"].forEach(function (k) {
    var f = ST[k]; if (typeof f !== "function" || f._tgq) return;
    var g = function () { flying++; lastGen = Date.now(); var done = function () { flying = Math.max(0, flying - 1); lastGen = Date.now(); }; var r; try { r = f.apply(this, arguments); } catch (e) { done(); throw e; } Promise.resolve(r).then(done, done); return r; };
    g._tgq = 1; ST[k] = g;
  });
  ST.genBusy = function () { return flying > 0 || Date.now() - lastGen < 6000; };
  ST.uploadQueued = function () { return queued.length ? queued[0].name : ""; };
  ST.uploadQueue = function () { return queued.map(function (q) { return q.name; }); };
  var nowName = "", nowAt = 0;
  /* the file being made right now (the 채널 tab shows it and leads back to its screen) */
  ST.makingName = function () { return nowName && (busy || ST.genBusy() || Date.now() - nowAt < 8000) ? nowName : ""; };
  function say(t) { try { if (ST.toast) ST.toast(t); } catch (e) {} }
  function hold(dt, name, front) {
    if (front) queued.unshift({ dt: dt, name: name }); else { queued.push({ dt: dt, name: name }); say(queued.length > 1 ? "‘" + name + "’은 " + queued.length + "번째로 기다려요. 차례가 되면 바로 만들게요" : "지금 다른 자료를 만드는 중이에요. 끝나면 ‘" + name + "’을 바로 만들게요"); }
    try { W.dispatchEvent(new CustomEvent("st-upload-queue", { detail: { name: name } })); } catch (e) {}
    if (/^#make/.test(location.hash)) location.hash = "#shorts";
  }
  function startWith(files, again) {
    if (!files || !files.length || busy) return;
    var dt = again || new DataTransfer(); if (!again) Array.prototype.forEach.call(files, function (f) { dt.items.add(f); });
    var name = (dt.files[0] && dt.files[0].name) || "새 자료";
    if (ST.genBusy()) return hold(dt, name, !!again);
    busy = true;
    nowName = name; nowAt = Date.now();
    location.hash = "#make";
    var closed = 0;
    wait(function () {
      var inp = Array.prototype.filter.call(D.querySelectorAll('#app input[type=file]'), function (x) { return !x.closest('.tgdrop') && !x.closest('.tgsc'); })[0];
      if (inp) return inp;
      /* only the make screen's own X: on other screens .tib is the colour-setting button, and clicking that used up the tries */
      var x = location.hash === "#make" ? D.querySelector("#app .twait button.tib") : null;
      if (x) {
        var lab = x.getAttribute("aria-label") || "";
        if (/그만/.test(lab)) return "running";                       /* still being made: never stopped for a new file */
        if (closed < 3) { closed++; x.click(); }                       /* the finished material's screen: closed */
      }
      return null;
    }, 6000).then(function (inp) {
      if (inp === "running" || !inp) { busy = false; if (inp === "running") hold(dt, name, !!again); else say("만들기 화면을 열지 못했어요. 한 번 더 올려 주세요"); return; }
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change", { bubbles: true }));
      return wait(function () {
        var b = Array.prototype.filter.call(D.querySelectorAll("#app button"), function (x) { return /^숏폼 만들기$/.test(x.textContent.trim()); })[0];
        return b && !b.disabled ? b : null;
      }, 15000).then(function (b) { if (b && !D.querySelector(".tgsug")) b.click(); busy = false; }); /* a long material stops at the "24–34쪽 공부해 볼까요?" proposal */
    }).catch(function () { busy = false; });
  }
  ST.uploadFiles = function (files) { startWith(files); };
  /* the waiting file starts when the material before it is done and the learner is not in the middle of a short */
  setInterval(function () {
    if (!queued.length || busy || ST.genBusy()) return;
    if (/^#(w-|r-)/.test(location.hash)) return;
    var q2 = queued.shift();
    say("‘" + q2.name + "’을 만들기 시작해요");
    startWith(q2.dt.files, q2.dt);
  }, 2500);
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
