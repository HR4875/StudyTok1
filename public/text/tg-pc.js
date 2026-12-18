/* StudyTok 12/9 — PC 웹 버전 (owner): on a laptop the original PDF opens big on the left and the shorts run in the
   phone column on the right. Turning a card moves the left page to that card's page and marks the sentence it came from.
   A switch at the top picks 모바일 (the demo frame with How it works / 디버그) or PC 웹. Saved on this device only. */
(function () {
  "use strict";
  var W = window, D = document, ST = W.StudyTok || (W.StudyTok = {});
  var KEY = "st.pcmode";
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  var qs = new URLSearchParams(location.search);
  var mode = qs.get("pc") === "1" ? "pc" : qs.get("pc") === "0" ? "m" : (ls(KEY) || "pc");
  var pane = null, body = null, head = null, last = "", cur = null;

  function wide() { return W.matchMedia && W.matchMedia("(min-width: 1100px)").matches; }
  function apply() {
    var on = mode === "pc" && wide();
    D.documentElement.classList.toggle("pcweb", on);
    sw && Array.prototype.forEach.call(sw.querySelectorAll("button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-m") === mode)); });
    if (on) { ensurePane(); render(cur, true); }
    try { if (typeof renderTop === "function") renderTop(cur); } catch (e) {}
    /* the 모바일/PC 웹 switch sits in the source pane's header in PC 웹 (one window), and floats bottom-left otherwise */
    fitPhone();
    if (sw) { var host = on && head ? head : D.body; if (sw.parentNode !== host) host.appendChild(sw); sw.classList.toggle("in-h", !!(on && head)); }
  }
  /* 12/17: zoom the 390×844 shorts column to fit the window (see tg-pc.css). Leaves the PDF pane at least 420px. */
  function fitPhone() {
    var ph = D.getElementById("phone"); if (!ph) return;
    if (!D.documentElement.classList.contains("pcweb")) { ph.style.removeProperty("--pz"); return; }
    var z = Math.min((W.innerHeight - 32) / 844, (W.innerWidth - 32 - 420) / 390);
    ph.style.setProperty("--pz", String(Math.max(0.4, Math.round(z * 1000) / 1000)));
  }
  W.addEventListener("resize", fitPhone);
  var sw = null;
  function mountSwitch() {
    sw = D.createElement("div");
    sw.className = "pcsw"; sw.setAttribute("role", "group"); sw.setAttribute("aria-label", "보기 방식");
    sw.innerHTML = '<button type="button" data-m="m">📱 모바일</button><button type="button" data-m="pc">💻 PC 웹</button>';
    sw.addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; mode = b.getAttribute("data-m"); ls(KEY, mode); apply(); });
    D.body.appendChild(sw);
  }
  function ensurePane() {
    if (pane && pane.isConnected) return;
    pane = D.createElement("section");
    pane.id = "pcpane"; pane.setAttribute("aria-label", "원문 PDF");
    pane.innerHTML = '<header class="pcp-h"><b>원문</b><span class="pcp-t"></span><span class="pcp-p"></span></header><div class="pcp-b tgm-body"></div>';
    var phone = D.getElementById("phone");
    D.body.insertBefore(pane, phone || D.body.firstChild);
    head = pane.querySelector(".pcp-h"); body = pane.querySelector(".pcp-b");
    last = "";
  }
  function empty() {
    /* owner 12/9: once a PDF is open, the left side always shows the original, even before any short exists */
    var d = ST.curDoc && ST.curDoc();
    if (d && ST.renderSrc) { var pg = manual || 1; head.querySelector(".pcp-t").textContent = ""; head.querySelector(".pcp-p").textContent = "p." + pg; ST.renderSrc(body, { doc: d, bare: true, deck: {}, card: { p: pg } }); return; }
    body.innerHTML = '<div class="pcp-empty"><p class="pcp-k">StudyTok PC 웹</p><h2>원문은 크게, 숏폼은 옆에서</h2>' +
      '<ol><li><b>PDF를 올리고 숏폼을 만들어요</b><span>오른쪽 휴대폰 화면에서 바로 시작해요.</span></li>' +
      '<li><b>숏폼을 넘기면 여기 원문이 따라와요</b><span>그 카드가 나온 쪽으로 넘어가고, 가져온 문장에 노란 표시가 붙어요.</span></li>' +
      '<li><b>확대해서 직접 확인해요</b><span>−, +, 맞춤 버튼이나 Ctrl+휠로 크게 볼 수 있어요.</span></li></ol>' +
      '<p class="pcp-tip">숏폼 넘기기: 휠 또는 ↓ 키 · 원문 쪽 넘기기: 원문 위에서 휠 · 원문·왜? 노트: ← → 키</p></div>';
    head.querySelector(".pcp-t").textContent = ""; head.querySelector(".pcp-p").textContent = "";
  }
  function render(info, force) {
    if (!pane || !D.documentElement.classList.contains("pcweb")) return;
    if (!info || !(info.kind === "card" || info.kind === "quiz")) { var ek = "empty:" + ((ST.curDoc && ST.curDoc()) || ""); if (last !== ek || force) { last = ek; empty(); } return; }
    var card = info.card, tge = card && card.tge || {};
    var p = card ? (card.p != null ? card.p : tge.src && tge.src.p) : info.quiz && info.quiz.p;
    var key = info.sid + ":" + info.k + ":" + (info.ci != null ? info.ci : "q") + ":" + p;
    if (key === last && !force) return;
    var keepScroll = last.split(":").slice(0, 2).join(":") === key.split(":").slice(0, 2).join(":") && last.split(":")[3] === String(p);
    last = key;
    head.querySelector(".pcp-t").textContent = (info.deck && info.deck.title) || "";
    head.querySelector(".pcp-p").textContent = p != null ? "p." + p : "";
    var st = body.scrollTop;
    try { ST.renderSrc && ST.renderSrc(body, info); } catch (e) { empty(); }
    if (keepScroll) body.scrollTop = st;
    body.classList.remove("pcp-flash"); void body.offsetWidth; body.classList.add("pcp-flash");
  }
  W.addEventListener("st-feed-page", function (e) { cur = e.detail || null; manual = null; render(cur); });

  /* owner 12/9: "PC 웹에서 원본 PDF에 스크롤하면 원본 PDF가 넘어가게". Wheel on the source pane scrolls the page as usual;
     at the bottom (or top) of a page the next wheel turns to the next (or previous) PDF page. Ctrl+wheel stays zoom.
     The page is fetched first, so the wheel stops quietly at the last page. A new card brings the pane back to its page. */
  var manual = null, busy = false, lockT = 0, acc = 0;
  function docNow() { return (cur && (cur.doc || (ST.docOf && cur.sid ? ST.docOf(cur.sid) : ""))) || (ST.curDoc && ST.curDoc()) || ""; }
  function pageNow() {
    if (manual != null) return manual;
    var c = cur && cur.card, t = c && c.tge || {};
    var p = c ? (c.p != null ? c.p : t.src && t.src.p) : cur && cur.quiz && cur.quiz.p;
    return p != null ? +p : 1;
  }
  function turn(dir) {
    var doc = docNow(), from = pageNow(), to = from + dir;
    if (!doc || to < 1 || busy || !ST.pageImage) return;
    busy = true;
    Promise.resolve(ST.pageImage(doc, to)).then(function (img) {
      busy = false;
      if (!img || !img.url) return; /* past the last page */
      manual = to; last = "manual:" + to;
      head.querySelector(".pcp-p").textContent = "p." + to;
      ST.renderSrc(body, { doc: doc, sid: cur && cur.sid, bare: true, deck: (cur && cur.deck) || {}, card: { p: to } });
      var im = body.querySelector("img");
      var place = function () { body.scrollTop = dir > 0 ? 0 : body.scrollHeight; };
      place(); setTimeout(place, 60); setTimeout(place, 250);
    }).catch(function () { busy = false; });
  }
  function onWheel(e) {
    if (e.ctrlKey || !body || !D.documentElement.classList.contains("pcweb")) return;
    var dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? body.clientHeight : 1);
    var atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 2, atTop = body.scrollTop <= 1;
    if (!((dy > 0 && atEnd) || (dy < 0 && atTop))) { acc = 0; return; } /* still scrolling inside the page */
    e.preventDefault();
    var now = Date.now();
    if (now < lockT) return;
    acc += dy;
    if (Math.abs(acc) >= 60) { turn(acc > 0 ? 1 : -1); acc = 0; lockT = now + 450; }
  }
  D.addEventListener("wheel", function (e) { if (body && body.contains(e.target)) onWheel(e); }, { passive: false });
  if (W.matchMedia) { var mq = W.matchMedia("(min-width: 1100px)"); (mq.addEventListener ? mq.addEventListener.bind(mq, "change") : mq.addListener.bind(mq))(apply); }

  /* ---------- 12/11 모바일: the original PDF page stays at the top of the screen (owner: "모바일 화면에서는 화면 상단에
     원본 pdf가 보여지면 좋겠어. 교재가 수직으로 긴 실제 책 같은 비율이면, ppt 비율로 잘라서 지금 설명하고 있는 개념에
     맞게"). A slide (wide page) is shown whole. A book page (tall) is cut to a 16:9 window, a little enlarged, placed on
     the sentence the scene on screen came from; the window glides when the next scene quotes another part of the page.
     The short is laid out in the room under it (tg-feed.js reads ST.topH). Tap the strip to open the whole page. */
  var top = null, topKey = "", topTok = 0, topImg = null;
  function topOn() { return !D.documentElement.classList.contains("pcweb") && (!!ST.pref && ST.pref("topsrc") === true); }   /* 12/11 owner: the strip is gone, the original opens with a left swipe */
  function setTopH(px) {
    px = Math.max(0, Math.round(px || 0));
    if (ST.topH === px) return;
    ST.topH = px;
    try { W.dispatchEvent(new CustomEvent("st-pref", { detail: { k: "toph", v: px } })); } catch (e) {}
  }
  function hideTop() { topKey = ""; topTok++; if (top) { top.remove(); top = null; } topImg = null; setTopH(0); }
  function srcOf(info) {
    var c = info && info.card, t = (c && c.tge) || {};
    var p = c ? (c.p != null ? c.p : t.src && t.src.p != null ? t.src.p : ((info.deck && info.deck.pages) || [])[0]) : info && info.quiz && info.quiz.p;
    var q = c ? String((t.src && t.src.q) || c.quote || "").replace(/==|\*\*/g, "") : "";
    return { p: p, q: q };
  }
  function placeTop(box) {
    if (!top || !topImg || !topImg.naturalWidth) return;
    var wcol = top.parentNode; if (!wcol) return;
    var Wd = wcol.clientWidth, Hd = wcol.clientHeight, a = topImg.naturalWidth / topImg.naturalHeight;
    var maxH = Math.round(Hd * 0.34), wide = a >= 1.15;
    var Hs = Math.min(maxH, Math.round(wide ? Wd / a : (Wd * 9) / 16));
    var z = wide ? Math.min(1, (Hs * a) / Wd) : 1.3;            /* a slide: whole page; a book page: a little closer */
    var iw = Wd * z, ih = iw / a;
    var cx = box && !wide ? (box[0] + box[2]) / 2 : 0.5, cy = box ? (box[1] + box[3]) / 2 : wide ? 0.5 : 0.22;
    var x = Math.min(0, Math.max(Wd - iw, Wd / 2 - cx * iw)), y = Math.min(0, Math.max(Hs - ih, Hs / 2 - cy * ih));
    if (iw <= Wd) x = (Wd - iw) / 2;
    if (ih <= Hs) y = (Hs - ih) / 2;
    var inn = top.querySelector(".tgtop-in");
    inn.style.width = iw.toFixed(1) + "px"; inn.style.height = ih.toFixed(1) + "px";
    inn.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
    var mk = top.querySelector(".tgtop-mk");
    if (box) { mk.hidden = false; mk.style.left = (box[0] * 100).toFixed(2) + "%"; mk.style.top = (box[1] * 100).toFixed(2) + "%"; mk.style.width = ((box[2] - box[0]) * 100).toFixed(2) + "%"; mk.style.height = ((box[3] - box[1]) * 100).toFixed(2) + "%"; }
    else mk.hidden = true;
    top.style.height = Hs + "px";
    setTopH(Hs);
  }
  function renderTop(info) {
    if (!topOn() || !info || !info.el || !(info.kind === "card" || info.kind === "quiz")) { hideTop(); return; }
    var wcol = info.el.closest(".wcol"), doc = info.doc || (ST.docOf && info.sid ? ST.docOf(info.sid) : "") || "";
    var s = srcOf(info);
    /* edge-to-edge phones only: a card floating in a wide window already has the original beside it or a tap away */
    var g = wcol && ST.feedGeom ? ST.feedGeom(wcol.clientWidth, wcol.clientHeight) : null;
    var ex = !!(info.deck && info.deck.ex), exP = ex && ST.exPageOf ? ST.exPageOf(info, s.p, "") : null;   /* an example from a real textbook shows that textbook's page */
    if (!wcol || s.p == null || !g || !g.full || (ex ? !exP : !doc || !ST.pageImage)) { hideTop(); return; }
    if (!top || top.parentNode !== wcol) {
      if (top) top.remove();
      top = D.createElement("div"); top.className = "tgtop"; top.setAttribute("role", "button"); top.setAttribute("tabindex", "0");
      top.innerHTML = '<div class="tgtop-in"><img alt=""><i class="tgtop-mk" hidden aria-hidden="true"></i></div><span class="tgtop-p"></span>';
      var openSrc = function (e) { e.stopPropagation(); var b = wcol.querySelector('.tgr-b[data-act="src"]'); if (b) b.click(); };
      top.addEventListener("click", openSrc);
      top.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openSrc(e); } });
      ["pointerdown", "pointerup", "touchstart"].forEach(function (ev) { top.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
      wcol.appendChild(top); topKey = ""; topImg = null;
    }
    try { var fb = wcol.closest(".watch") && wcol.closest(".watch").querySelector(".fbar"); var gap = fb ? fb.getBoundingClientRect().bottom - wcol.getBoundingClientRect().top : 0; top.style.top = (gap > 0 && gap < 140 ? Math.round(gap) : 0) + "px"; } catch (e) {}
    top.setAttribute("aria-label", "원문 " + s.p + "쪽 크게 보기");
    top.querySelector(".tgtop-p").textContent = "원문 p." + s.p;
    var key = (ex ? "ex:" + info.sid : doc) + ":" + s.p, my = ++topTok;
    var find = function () {
      if (ex) { if (!s.q) { placeTop(null); return; } Promise.resolve(ST.exPageOf(info, s.p, s.q)).then(function (r) { if (my === topTok) placeTop(r && r.box ? r.box : null); }, function () { if (my === topTok) placeTop(null); }); return; }
      if (!s.q || !ST.findBox) { placeTop(null); return; }
      Promise.resolve(ST.findBox(doc, s.p, s.q)).then(function (r) { if (my === topTok) placeTop(r && r.box ? r.box : null); }, function () { if (my === topTok) placeTop(null); });
    };
    if (key === topKey && topImg) { find(); return; }
    topKey = key;
    /* room is kept at once (16:9 of the width), so the short does not jump when the picture arrives */
    if (!ST.topH) { var h0 = Math.min(Math.round(wcol.clientHeight * 0.34), Math.round((wcol.clientWidth * 9) / 16)); top.style.height = h0 + "px"; setTopH(h0); }
    Promise.resolve(ex ? exP : ST.pageImage(doc, s.p)).then(function (img) {
      if (my !== topTok || !top) return;
      if (!img || !img.url) { hideTop(); return; }
      var im = top.querySelector("img");
      topImg = im;
      var go = function () { if (my === topTok) { top.classList.add("on"); find(); } };
      im.onload = go; im.src = img.url; if (im.complete && im.naturalWidth) go();
    }, function () { if (my === topTok) hideTop(); });
  }
  W.addEventListener("st-feed-page", function (e) { try { renderTop(e.detail || null); } catch (x) { hideTop(); } });
  W.addEventListener("resize", function () { if (top && cur) try { renderTop(cur); } catch (x) {} });
  W.addEventListener("st-pref", function (e) { if (e.detail && e.detail.k === "topsrc") try { renderTop(cur); } catch (x) {} });
  function boot() { mountSwitch(); apply(); }
  /* a PDF opened in the app: redraw the empty pane so page 1 shows up right away */
  setInterval(function () { if (pane && last.indexOf("empty:") === 0 && last !== "empty:" + ((ST.curDoc && ST.curDoc()) || "")) render(cur); }, 1200);
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
