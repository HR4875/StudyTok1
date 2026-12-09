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
    /* the 모바일/PC 웹 switch sits in the source pane's header in PC 웹 (one window), and floats bottom-left otherwise */
    if (sw) { var host = on && head ? head : D.body; if (sw.parentNode !== host) host.appendChild(sw); sw.classList.toggle("in-h", !!(on && head)); }
  }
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
    if (d && ST.renderSrc) { head.querySelector(".pcp-t").textContent = ""; head.querySelector(".pcp-p").textContent = "p.1"; ST.renderSrc(body, { doc: d, bare: true, deck: {}, card: { p: 1 } }); return; }
    body.innerHTML = '<div class="pcp-empty"><p class="pcp-k">StudyTok PC 웹</p><h2>원문은 크게, 숏폼은 옆에서</h2>' +
      '<ol><li><b>PDF를 올리고 숏폼을 만들어요</b><span>오른쪽 휴대폰 화면에서 바로 시작해요.</span></li>' +
      '<li><b>숏폼을 넘기면 여기 원문이 따라와요</b><span>그 카드가 나온 쪽으로 넘어가고, 가져온 문장에 노란 표시가 붙어요.</span></li>' +
      '<li><b>확대해서 직접 확인해요</b><span>−, +, 맞춤 버튼이나 Ctrl+휠로 크게 볼 수 있어요.</span></li></ol>' +
      '<p class="pcp-tip">아래로 넘기기: 휠 또는 ↓ 키 · 원문·왜? 노트: ← → 키</p></div>';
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
  W.addEventListener("st-feed-page", function (e) { cur = e.detail || null; render(cur); });
  if (W.matchMedia) { var mq = W.matchMedia("(min-width: 1100px)"); (mq.addEventListener ? mq.addEventListener.bind(mq, "change") : mq.addListener.bind(mq))(apply); }
  function boot() { mountSwitch(); apply(); }
  /* a PDF opened in the app: redraw the empty pane so page 1 shows up right away */
  setInterval(function () { if (pane && last.indexOf("empty:") === 0 && last !== "empty:" + ((ST.curDoc && ST.curDoc()) || "")) render(cur); }, 1200);
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", boot); else boot();
})();
