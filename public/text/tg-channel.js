/* ---------- 쇼츠 탭: 과목 채널 (12/11 owner) ----------
   "만들기 탭 대신 '쇼츠' 탭을 두고, 아예 채널 레이아웃처럼" · "채널들은 사용자가 넣은 과목으로" · "클릭하면 1장: 쇼츠들 썸네일
   잔뜩, 수평으로는 3분할 되어서 쭉 아래로. 2장: 마찬가지로".
   One upload (one subject) is a channel. Inside it every episode is a chapter (1장, 2장 …) and every concept story of
   that chapter is one thumbnail in a three-column grid. A thumbnail opens the feed on that story. 만들기 itself is not
   touched: it is the "자료 올리기" button of this tab. Nothing here calls a model. */
(function () {
  "use strict";
  var W = window, D = document, ST = W.StudyTok = W.StudyTok || {};
  var PAL = {
    midnight: ["#1D2A5E", "#070A17", "#FFE14D", "#fff"], ember: ["#5A1A0A", "#130604", "#FFC857", "#FFF4EC"], paper: ["#FFF9EC", "#F4E8CF", "#D9480F", "#1E1810"],
    forest: ["#11452F", "#04110C", "#C5F86E", "#F1FFF8"], grape: ["#41207C", "#0E0720", "#FFD43B", "#FBF7FF"], ocean: ["#0C5580", "#041623", "#FFF07A", "#F2FBFF"],
    gold: ["#54420B", "#100C03", "#FFD43B", "#FFFBEA"], rose: ["#66143F", "#15050E", "#FFE14D", "#FFF5F9"], mint: ["#F1FFFA", "#D5F5E6", "#087F5B", "#0B2B22"],
    slate: ["#303644", "#0C0E12", "#FFD43B", "#fff"], sunset: ["#2B0F4A", "#9C3A2F", "#FFD36E", "#FFF7F0"], lime: ["#2A4A0D", "#080F03", "#D8FF7A", "#F8FFE9"]
  };
  var PN = Object.keys(PAL);
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}|\$/g, "").replace(/\s+/g, " ").trim(); }
  function ls(k, v) { try { if (arguments.length > 1) { localStorage.setItem(k, JSON.stringify(v)); return v; } return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  var NK = "st.tg.chname";
  function hashN(s) { var h = 0; s = String(s); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }

  /* ---- data: channels → chapters → shorts ---- */
  function shortsOf(deck) {
    var out = [];
    ((deck && deck.cards) || []).forEach(function (c, i) {
      if (!c || c.pend) return;
      var t = c.tge || {};
      if (t.scene) { if (!t.sn || t.sn[0] === 1) out.push({ at: i, hook: plain(t.hook), title: plain(t.title || c.title), name: plain(t.cname), pal: t.pal, p: c.p != null ? c.p : t.src && t.src.p, n: t.sn ? t.sn[1] : 1 }); }
      else if (c.k === "concept") out.push({ at: i, hook: plain(t.hook), title: plain(c.title || t.title), name: plain(t.keep || ""), pal: t.pal, p: c.p != null ? c.p : t.src && t.src.p, n: 1 });
    });
    return out;
  }
  function pagesLabel(d) { var p = (d && d.pages) || []; return p.length ? "p." + p[0] + (p.length > 1 ? "–" + p[p.length - 1] : "") : ""; }
  function channels() {
    var out = [], names = ls(NK) || {};
    var add = function (sid, name, decks, mine, file) {
      var chs = [], total = 0;
      decks.forEach(function (d, k) { if (!d) return; var sh = shortsOf(d); if (!sh.length) return; total += sh.length; chs.push({ k: k + 1, title: plain(d.title), pages: pagesLabel(d), shorts: sh }); });
      if (!chs.length) return;
      out.push({ sid: sid, name: names[sid] || name, chapters: chs, total: total, mine: mine, file: file || "", pal: chs[0].shorts[0].pal || PN[hashN(sid) % PN.length] });
    };
    try {
      var made = ls("film.made");
      ((made && made.series) || []).slice().reverse().forEach(function (s) {
        if (!s || typeof s.id !== "string") return;
        var n = (String(s.planText || "").match(/^SHORT /gm) || []).length, decks = [];
        for (var k = 1; k <= Math.min(n, 80); k++) { var d = null; try { d = ST.feedDeck ? ST.feedDeck(s.id, k) : ST.deckOf ? ST.deckOf(s.id, k) : null; } catch (e) {} decks.push(d); }
        var file = String(s.file || (ST.fileOf && ST.fileOf(s.id)) || "");
        var nm = file.replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_]+/g, " ").trim() || plain((decks.filter(Boolean)[0] || {}).title) || "내 자료";
        add(s.id, nm.slice(0, 30), decks, true, file);
      });
    } catch (e) { console.warn("[tg-channel]", e); }
    try {
      (ST.exampleSeries ? ST.exampleSeries() : []).forEach(function (s) {
        var nm = String(s.kicker || "예시").replace(/^예시\s*·\s*/, "").trim() || "예시";
        add(s.id, nm, s.decks || [], false, "");
      });
    } catch (e) { console.warn("[tg-channel]", e); }
    return out;
  }

  /* ---- views ---- */
  function thumb(ch, cp, s, i) {
    var pn = PAL[s.pal] ? s.pal : PAL[ch.pal] ? PN[(PN.indexOf(ch.pal) + (s.pal ? 0 : i + cp.k)) % PN.length] : PN[(hashN(ch.sid) + i) % PN.length], c = PAL[pn];
    var hook = s.hook && s.hook !== s.title ? s.hook : "";
    return '<button type="button" class="tgsc-th" data-k="' + cp.k + '" data-at="' + s.at + '" style="--c1:' + c[0] + ";--c2:" + c[1] + ";--ch:" + c[2] + ";--ci:" + c[3] + '" aria-label="' + esc(s.title) + ' 쇼츠 보기">' +
      '<span class="tgsc-tx">' + (hook ? '<i>' + esc(hook) + "</i>" : "") + "<b>" + esc(s.title || s.name || "쇼츠") + "</b></span>" +
      '<span class="tgsc-tn">' + (s.p != null ? "p." + esc(s.p) + " · " : "") + (s.n > 1 ? "장면 " + s.n + "개" : esc(s.name || "쇼츠")) + "</span></button>";
  }
  function avatar(ch, big) { var c = PAL[ch.pal] || PAL.midnight; return '<span class="tgsc-av' + (big ? " big" : "") + '" style="--c1:' + c[0] + ";--c2:" + c[1] + ";--ch:" + c[2] + '" aria-hidden="true">' + esc(Array.from(ch.name.replace(/^[^가-힣A-Za-z0-9]+/, ""))[0] || "S") + "</span>"; }
  function key(ch) { return /^[A-Za-z0-9-]+$/.test(ch.sid) ? ch.sid : null; }
  function listHTML(list) {
    var mine = list.filter(function (c) { return c.mine; }), ex = list.filter(function (c) { return !c.mine; });
    var row = function (ch) {
      var first = []; ch.chapters.forEach(function (cp) { cp.shorts.forEach(function (s, i) { if (first.length < 3) first.push(thumb(ch, cp, s, i)); }); });
      return '<section class="tgsc-card" data-sid="' + esc(ch.sid) + '"><a class="tgsc-row" href="#ch-' + esc(key(ch) || "i" + list.indexOf(ch)) + '">' + avatar(ch) + '<span class="tgsc-rt"><b>' + esc(ch.name) + "</b><span>쇼츠 " + ch.total + "개 · " + ch.chapters.length + "장" + (ch.mine ? "" : " · 예시") + '</span></span><span class="tgsc-go" aria-hidden="true">›</span></a><div class="tgsc-grid">' + first.join("") + "</div></section>";
    };
    return '<header class="tgsc-top"><h1>쇼츠</h1><p>올린 과목마다 채널이 하나씩 생겨요</p></header>' +
      (mine.length ? '<h2 class="tgsc-h">내 과목 채널</h2>' + mine.map(row).join("") : '<div class="tgsc-empty"><b>아직 내 채널이 없어요</b><span>강의자료를 올리면 그 과목의 쇼츠 채널이 생겨요</span></div>') +
      '<a class="tgsc-up" href="#make">자료 올려서 채널 만들기</a>' +
      (ex.length ? '<h2 class="tgsc-h">예시 채널</h2>' + ex.map(row).join("") : "");
  }
  /* 12/11 owner's reference (a channel page of a shorts app): profile block (round picture, big name, handle and
     counts on one line, one line of description), one wide pill button, tabs with an underline, a row of chips, then
     thumbnails edge to edge in three columns with hairline gaps and a small label on the bottom left. Ours keeps the
     app's own colours and type; the chips jump between chapters, and each chapter keeps its own heading. */
  function handle(ch) { return "@" + ch.name.replace(/[^가-힣A-Za-z0-9]+/g, "").slice(0, 16) + "썰"; }
  function chanHTML(ch, tab) {
    var wrong = 0; try { wrong = ST.wrongCount ? (ST.wrongCount(ch.sid) || 0) : 0; } catch (e) {}
    var scenes = 0; ch.chapters.forEach(function (cp) { cp.shorts.forEach(function (s) { scenes += s.n || 1; }); });
    var head = '<div class="tgsc-bar"><a class="tgsc-back" href="#shorts" aria-label="채널 목록으로"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a></div>' +
      '<header class="tgsc-hd">' + avatar(ch, true) + '<div class="tgsc-ht"><h1>' + esc(ch.name) + '</h1><p class="tgsc-meta"><b>' + esc(handle(ch)) + "</b><span>쇼츠 " + ch.total + "개</span><span>" + ch.chapters.length + "장</span></p></div></header>" +
      '<p class="tgsc-desc">' + (ch.file ? esc(ch.file) + "에서 만든 채널" : ch.mine ? "내가 올린 자료로 만든 채널" : "예시 채널 · 올린 자료가 이렇게 채널이 돼요") + (ch.mine ? ' <button type="button" class="tgsc-ren">이름 바꾸기</button>' : "") + "</p>" +
      '<button type="button" class="tgsc-play">처음부터 이어서 보기</button>' +
      '<nav class="tgsc-tabs" aria-label="채널 메뉴"><button type="button" data-tab="shorts"' + (tab !== "info" ? ' aria-current="true"' : "") + '>쇼츠</button><button type="button" data-tab="info"' + (tab === "info" ? ' aria-current="true"' : "") + ">채널 정보</button></nav>";
    if (tab === "info") {
      return head + '<div class="tgsc-info"><dl><div><dt>과목</dt><dd>' + esc(ch.name) + "</dd></div>" + (ch.file ? "<div><dt>자료</dt><dd>" + esc(ch.file) + "</dd></div>" : "") + "<div><dt>쇼츠</dt><dd>" + ch.total + "개 (장면 " + scenes + "개)</dd></div><div><dt>장</dt><dd>" + ch.chapters.map(function (cp) { return cp.k + "장 " + esc(cp.title) + (cp.pages ? " · " + esc(cp.pages) : ""); }).join("<br>") + "</dd></div>" + (wrong ? "<div><dt>오답</dt><dd>" + wrong + "개</dd></div>" : "") + '</dl><a class="tgsc-more" href="#make">이 과목 자료 더 올리기</a><a class="tgsc-more" href="#r-today">틀린 문제 복습하기</a></div>';
    }
    return head +
      '<div class="tgsc-chips" role="group" aria-label="장으로 이동"><button type="button" class="on" data-go="0">전체</button>' + ch.chapters.map(function (cp) { return '<button type="button" data-go="' + cp.k + '">' + cp.k + "장</button>"; }).join("") + "</div>" +
      ch.chapters.map(function (cp) {
        return '<section class="tgsc-sec" data-k="' + cp.k + '"><h2><b>' + cp.k + "장</b><span>" + esc(cp.title) + "</span><i>" + (cp.pages ? esc(cp.pages) + " · " : "") + "쇼츠 " + cp.shorts.length + '개</i></h2><div class="tgsc-grid">' + cp.shorts.map(function (s, i) { return thumb(ch, cp, s, i); }).join("") + "</div></section>";
      }).join("");
  }

  var root = null, curList = [], curCh = null, curTab = "shorts";
  function route() { var h = String(location.hash || "").replace(/^#/, ""); if (h === "shorts") return { v: "list" }; var m = /^ch-(.+)$/.exec(h); return m ? { v: "ch", id: m[1] } : null; }
  function open(sid, k, at) {
    try { if (ST.savePos) ST.savePos(sid, k, at || 0); } catch (e) {}
    location.hash = "#w-" + sid + "-" + k;
  }
  function render() {
    var r = route();
    D.documentElement.classList.toggle("tgsc-on", !!r);
    if (!r) { if (root) { root.remove(); root = null; } paintTab(); return; }
    var host = D.querySelector(".toss .film .wrap") || D.querySelector(".film") || D.body;
    if (!root || !root.isConnected) {
      root = D.createElement("div"); root.className = "tgsc"; root.setAttribute("role", "main"); root.setAttribute("aria-label", "쇼츠 채널");
      root.addEventListener("click", function (e) {
        var th = e.target.closest(".tgsc-th");
        if (th) { var card = th.closest("[data-sid]"); open(card ? card.dataset.sid : curCh.sid, +th.dataset.k, +th.dataset.at); return; }
        if (e.target.closest(".tgsc-play") && curCh) { var cp = curCh.chapters[0]; location.hash = "#w-" + curCh.sid + "-" + cp.k; return; }
        if (e.target.closest(".tgsc-ren") && curCh) { renameBox(curCh); return; }
        var tb = e.target.closest(".tgsc-tabs button");
        if (tb && curCh) { curTab = tb.dataset.tab; root.innerHTML = chanHTML(curCh, curTab); return; }
        var cb = e.target.closest(".tgsc-chips button");
        if (cb) {
          Array.prototype.forEach.call(root.querySelectorAll(".tgsc-chips button"), function (x) { x.classList.toggle("on", x === cb); });
          var k = +cb.dataset.go;
          Array.prototype.forEach.call(root.querySelectorAll(".tgsc-sec"), function (x) { x.hidden = !!k && +x.dataset.k !== k; });
        }
      });
    }
    if (root.parentNode !== host) host.appendChild(root);
    curList = channels();
    if (r.v === "ch") {
      curCh = curList.filter(function (c) { return key(c) === r.id; })[0] || (/^i\d+$/.test(r.id) ? curList[+r.id.slice(1)] : null) || null;
      if (!curCh) { location.hash = "#shorts"; return; }
      if (root.dataset.sid !== curCh.sid) curTab = "shorts"; root.innerHTML = chanHTML(curCh, curTab); root.dataset.sid = curCh.sid;
    } else { curCh = null; delete root.dataset.sid; root.innerHTML = listHTML(curList); }
    root.scrollTop = 0;
    paintTab();
  }
  /* the name of a channel is the learner's own word for the subject: an in-page box, no browser prompt */
  function renameBox(ch) {
    var hd = root.querySelector(".tgsc-desc"); if (!hd || root.querySelector(".tgsc-rf")) return;
    var f = D.createElement("form"); f.className = "tgsc-rf";
    f.innerHTML = '<input type="text" maxlength="30" aria-label="채널 이름" value="' + esc(ch.name) + '"><button type="submit">저장</button>';
    hd.parentNode.insertBefore(f, hd.nextSibling); var inp = f.querySelector("input"); inp.focus(); inp.select();
    f.addEventListener("submit", function (e) { e.preventDefault(); var v = inp.value.replace(/\s+/g, " ").trim().slice(0, 30); if (v) { var n = ls(NK) || {}; n[ch.sid] = v; ls(NK, n); } render(); });
  }

  /* ---- the tab: 만들기 → 쇼츠 ---- */
  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 2.8h9a3 3 0 0 1 3 3v12.4a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3V5.800a3 3 0 0 1 3-3zm2.700 5.900v6.600l5.600-3.300z" fill="currentColor" fill-rule="evenodd"/></svg>';
  function paintTab() {
    var on = !!route();
    Array.prototype.forEach.call(D.querySelectorAll(".tpill"), function (nav) {
      var a = nav.querySelector('a[href="#make"], a[href="#shorts"]'); if (!a) return;
      if (a.getAttribute("href") !== "#shorts") a.setAttribute("href", "#shorts");
      var lab = a.querySelector("span:not(.ti)"); if (lab && lab.textContent !== "쇼츠") lab.textContent = "쇼츠";
      var ti = a.querySelector(".ti"); if (ti && !ti.dataset.tgsc) { ti.dataset.tgsc = "1"; ti.innerHTML = ICON; }
      nav.classList.toggle("tgsc-cur", on); a.classList.toggle("tgsc-a", true);
    });
  }
  var mo = new MutationObserver(function () { paintTab(); if (route() && root && !root.isConnected) render(); });
  function boot() { mo.observe(D.body, { childList: true, subtree: true }); render(); }
  W.addEventListener("hashchange", function () { setTimeout(render, 0); });
  ST.channels = channels;
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 0); }); else setTimeout(boot, 0);
  W.addEventListener("load", function () { setTimeout(render, 300); });
})();
