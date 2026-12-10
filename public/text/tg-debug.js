/* StudyTok 12/9 owner: "아티팩트 오른쪽에 별도의 디버그 창" — a separate column on the right that shows, live:
   호출  every Claude call (썰 p.N · one per page since the 12/9 text-type short): waiting or done, seconds, size, cost, answer
   썰    each written page as a script (title, hook, every scene: its picture part and its lines with red / yellow tone)
   진행  the status lines the app shows while it works
   Data comes from window events 'st-ai' (engine1203.js askJSON) and 'st-dbg' (tg-bridge.js). Kept in this tab only. */
(function () {
  "use strict";
  var W = window, D = document;
  var KEY = "st.dbgpc";
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = String(text); return e; }
  function sec(ms) { return ms == null ? "" : (ms / 1000).toFixed(1) + "초"; }
  function usd(v) { return v ? "$" + (v < 0.01 ? v.toFixed(4) : v.toFixed(3)) : "$0"; }
  function kb(b) { return b ? (b / 1024).toFixed(1) + "KB" : ""; }
  function modelShort(m) { return String(m || "").replace(/^claude-/, "").replace(/-(\d)-(\d)$/, " $1.$2"); }
  /* a streamed call: when its first letter came and how fast it wrote after that */
  function speedOf(c) {
    if (!c.ttft) return "";
    var ms = (c.st === "run" ? c.msNow : c.ms) || 0, w = ms - c.ttft;
    return "첫 글자 " + sec(c.ttft) + (c.outTok && w > 800 ? " · " + Math.round(c.outTok / (w / 1000)) + "tok/초" : "");
  }

  /* open by default only where it has its own column; on a phone it would cover the app */
  function wide() { try { return W.innerWidth >= 1100; } catch (e) { return false; } }
  var S = { calls: [], byId: {}, shorts: [], msgs: [], t0: 0, open: ls(KEY) === "1" || (ls(KEY) == null && wide()), tab: "calls" };
  var root, sum, lists = {}, tabs = {}, btn, tick = null, dirty = false;

  /* ---------------- data ---------------- */
  function shortsOf(v) {
    if (!v || typeof v !== "object") return [];
    if (Array.isArray(v.scenes)) return [v];            /* 12/9 text type: one answer = one page of scenes */
    var a = Array.isArray(v) ? v : Array.isArray(v.shorts) ? v.shorts : [];
    return a.filter(function (x) { return x && typeof x === "object" && (Array.isArray(x.beats) || x.title || x.hook); });
  }
  function conceptsOf(v) { return v && typeof v === "object" && Array.isArray(v.concepts) ? v.concepts.filter(function (c) { return c && typeof c === "object"; }) : []; }
  W.addEventListener("st-ai", function (e) {
    var d = e.detail || {}; if (!d.id) return;
    if (!S.t0) S.t0 = Date.now();
    var c = S.byId[d.id];
    if (d.ev === "start") { c = { id: d.id, tag: d.tag || "호출", model: d.model, tier: d.tier, inBytes: d.inBytes, imgs: d.imgs, t: d.t || Date.now(), st: "run", stream: !!d.stream }; S.byId[d.id] = c; S.calls.push(c); }
    else if (c && d.ev === "text") {
      /* 12/10: an answer that is read while it is written says how far it is (first letter, tokens so far) */
      c.ttft = d.ttft; c.outTok = d.outTok; c.msNow = d.ms;
    }
    else if (c) {
      c.st = d.ev === "end" ? "ok" : "err"; c.ms = d.ms; c.usd = d.usd || 0; c.inTok = d.inTok; c.outTok = d.outTok || c.outTok; c.real = d.real;
      if (d.ttft) c.ttft = d.ttft;
      if (d.model) c.model = d.model;
      if (d.ev === "end") { c.out = d.out; shortsOf(d.out).forEach(function (s) { S.shorts.push({ tag: c.tag, at: Date.now(), s: s }); }); c.tagged = 1; }
      else { c.code = d.code; c.message = d.message; c.text = d.text; }
    }
    if (S.calls.length > 400) { var gone = S.calls.splice(0, S.calls.length - 400); gone.forEach(function (x) { delete S.byId[x.id]; }); }
    if (S.shorts.length > 120) S.shorts.splice(0, S.shorts.length - 120);
    soon();
  });
  W.addEventListener("st-dbg", function (e) {
    var m = e.detail && e.detail.msg; if (!m) return;
    if (!S.t0) S.t0 = Date.now();
    var last = S.msgs[S.msgs.length - 1];
    if (last && last.m === m) return;
    S.msgs.push({ t: Date.now(), m: m });
    if (S.msgs.length > 300) S.msgs.splice(0, S.msgs.length - 300);
    soon();
  });
  function soon() { if (dirty) return; dirty = true; (W.requestAnimationFrame || setTimeout)(function () { dirty = false; render(); }); }

  /* ---------------- view ---------------- */
  function mount() {
    root = el("aside"); root.id = "stdbg"; root.setAttribute("aria-label", "디버그 창");
    var h = el("header", "sd-h");
    h.appendChild(el("b", "", "디버그"));
    sum = el("span", "sd-sum"); h.appendChild(sum);
    var cp = el("button", "sd-b", "기록 복사"); cp.type = "button"; cp.addEventListener("click", copy);
    var cl = el("button", "sd-b", "지우기"); cl.type = "button"; cl.addEventListener("click", function () { S.calls = []; S.byId = {}; S.shorts = []; S.msgs = []; S.t0 = 0; render(); });
    var x = el("button", "sd-b sd-x", "닫기"); x.type = "button"; x.addEventListener("click", function () { setOpen(false); });
    h.appendChild(cp); h.appendChild(cl); h.appendChild(x);
    root.appendChild(h);
    var nav = el("nav", "sd-tabs"); nav.setAttribute("role", "tablist");
    [["calls", "AI 호출"], ["shorts", "썰 대본"], ["msgs", "진행"]].forEach(function (t) {
      var b = el("button", "sd-tab", t[1]); b.type = "button"; b.setAttribute("role", "tab");
      b.addEventListener("click", function () { S.tab = t[0]; render(); });
      tabs[t[0]] = b; nav.appendChild(b);
      lists[t[0]] = el("div", "sd-list");
    });
    root.appendChild(nav);
    var body = el("div", "sd-body");
    Object.keys(lists).forEach(function (k) { body.appendChild(lists[k]); });
    root.appendChild(body);
    D.body.appendChild(root);
    btn = el("button", "sd-open", "디버그"); btn.type = "button"; btn.addEventListener("click", function () { setOpen(true); });
    D.body.appendChild(btn);
    setOpen(S.open);
    tick = setInterval(function () { if (!S.open || !S.calls.some(function (c) { return c.st === "run"; })) return; summary(); S.calls.forEach(function (c) { if (c.st === "run" && c._ms) c._ms.textContent = sec(Date.now() - c.t); }); }, 1000);
  }
  function setOpen(on) { S.open = !!on; ls(KEY, on ? "1" : "0"); D.documentElement.classList.toggle("sd-on", S.open); render(); }

  function render() {
    if (!root || !S.open) return;
    summary();
    Object.keys(tabs).forEach(function (k) { tabs[k].setAttribute("aria-selected", String(S.tab === k)); lists[k].hidden = S.tab !== k; });
    tabs.calls.textContent = "AI 호출 " + S.calls.length; tabs.shorts.textContent = "썰 대본 " + S.shorts.length; tabs.msgs.textContent = "진행";
    if (S.tab === "calls") drawCalls(); else if (S.tab === "shorts") drawShorts(); else drawMsgs();
  }
  function summary() {
    var run = S.calls.filter(function (c) { return c.st === "run"; }).length;
    var tot = S.calls.reduce(function (a, c) { return a + (c.usd || 0); }, 0);
    var err = S.calls.filter(function (c) { return c.st === "err"; }).length;
    sum.textContent = "동시 " + run + " · 호출 " + S.calls.length + (err ? " · 실패 " + err : "") + " · " + usd(tot) + (S.t0 ? " · " + Math.round((Date.now() - S.t0) / 1000) + "초" : "");
  }
  var openRow = {}, rawOpen = {};
  function drawCalls() {
    var L = lists.calls, keep = L.scrollTop; L.textContent = "";
    if (!S.calls.length) { L.appendChild(el("p", "sd-empty", "자료를 올려 만들기를 누르면, Claude를 부를 때마다 여기에 한 줄씩 나와요.")); return; }
    S.calls.slice().reverse().forEach(function (c) {
      var row = el("div", "sd-call sd-" + c.st);
      var top = el("button", "sd-ct"); top.type = "button";
      top.appendChild(el("span", "sd-ic", c.st === "run" ? "⏳" : c.st === "ok" ? "✓" : "✗"));
      top.appendChild(el("span", "sd-tag", c.tag));
      c._ms = el("span", "sd-ms", c.st === "run" ? sec(Date.now() - c.t) : sec(c.ms)); top.appendChild(c._ms);
      top.appendChild(el("span", "sd-meta", [kb(c.inBytes) + (c.imgs ? " +사진" + c.imgs : ""), speedOf(c), c.outTok ? "출력 " + c.outTok + "tok" : "", c.st !== "run" ? usd(c.usd) + (c.real ? "" : " 추정") : "", modelShort(c.model)].filter(Boolean).join(" · ")));
      top.addEventListener("click", function () { openRow[c.id] = !openRow[c.id]; render(); });
      row.appendChild(top);
      if (openRow[c.id]) row.appendChild(detail(c));
      L.appendChild(row);
    });
    L.scrollTop = keep;
  }
  function detail(c) {
    var box = el("div", "sd-det");
    if (c.st === "err") { box.appendChild(el("p", "sd-err", (c.code || "오류") + (c.message ? " · " + c.message : ""))); if (c.text) box.appendChild(el("pre", "", c.text)); return box; }
    if (c.st === "run") { box.appendChild(el("p", "sd-empty", c.ttft ? "답을 받는 중 · " + speedOf(c) + (c.outTok ? " · 지금까지 " + c.outTok + "tok" : "") : "답을 기다리는 중")); return box; }
    var cs = conceptsOf(c.out), sh = shortsOf(c.out);
    if (cs.length) cs.forEach(function (k) {
      var d = el("div", "sd-con");
      d.appendChild(el("b", "", (k.name || "") + (k.pages ? "  p." + [].concat(k.pages).join(",") : "")));
      [["훅", k.hook], ["썰", k.story], ["재미", k.fun], ["비유", k.analogy], ["함정", k.trap]].forEach(function (f) { if (f[1]) d.appendChild(el("p", "", f[0] + " · " + (typeof f[1] === "string" ? f[1] : JSON.stringify(f[1])))); });
      box.appendChild(d);
    });
    else if (c.out && typeof c.out.skip === "string" && c.out.skip) box.appendChild(el("p", "sd-empty", "건너뜀 · " + c.out.skip));
    else if (c.out && Array.isArray(c.out.skip) && c.out.skip.length) box.appendChild(el("p", "sd-empty", "건너뜀 · " + c.out.skip.map(function (x) { return "p." + x.p + " " + (x.why || ""); }).join(", ")));
    if (sh.length) sh.forEach(function (s) { box.appendChild(script(s, c.tag)); });
    var raw = el("details", "sd-raw"); raw.appendChild(el("summary", "", "받은 JSON 그대로"));
    raw.open = !!rawOpen[c.id]; raw.addEventListener("toggle", function () { rawOpen[c.id] = raw.open; });
    var t = ""; try { t = JSON.stringify(c.out, function (k, v) { return k === "svg" && typeof v === "string" ? "<svg " + v.length + "자>" : v; }, 1); } catch (e) { t = String(c.out); }
    raw.appendChild(el("pre", "", t.length > 12000 ? t.slice(0, 12000) + "\n…" : t));
    box.appendChild(raw);
    return box;
  }
  var PART = { big: "큰 숫자", chat: "카톡", vs: "대결", bars: "막대", line: "꺾은선", donut: "도넛", eq: "식", flow: "흐름", list: "목록", table: "표", receipt: "영수증", scale: "저울", quote: "교재 문장", term: "용어", emoji: "이모지", cast: "등장인물", gauge: "게이지", timeline: "시간순", stamp: "도장", tree: "가지" };
  function lineOf(l) { return typeof l === "string" ? { t: l.replace(/^[!~#]\s*/, ""), tone: /^!/.test(l) ? "red" : /^~/.test(l) ? "yellow" : /^#/.test(l) ? "big" : "" } : { t: (l && (l.t || l.text)) || "", tone: (l && l.tone) || "" }; }
  function partOf(v) { return v && typeof v === "object" ? (PART[String(v.type || "")] || String(v.type || "그림")) : ""; }
  function script(s, tag) {
    var d = el("div", "sd-sc");
    var src = s.source && s.source.page ? "p." + s.source.page + " · " : tag ? String(tag).replace(/^썰\s*/, "") + " · " : "";
    d.appendChild(el("p", "sd-st", src + (s.name ? s.name + " · " : "") + (s.title || "(제목 없음)")));
    if (s.hook) d.appendChild(el("p", "sd-hk", "훅 · " + s.hook));
    if (Array.isArray(s.scenes)) {
      if (s.plot) d.appendChild(el("p", "", "줄거리 · " + s.plot));
      var os = el("ol", "sd-beats");
      /* 12/10: the first scene is written on its own ("open") before the rest */
      var all = s.open && typeof s.open === "object" ? [s.open].concat(s.scenes) : s.scenes;
      all.forEach(function (sc) {
        if (!sc || typeof sc !== "object") return;
        var li = el("li", ""), pv = partOf(sc.v || sc.visual);
        if (pv) li.appendChild(el("em", "", "[" + pv + (sc.after ? " · 글 다음" : "") + "] "));
        [].concat(sc.lines || sc.text || []).forEach(function (l, i) {
          var x = lineOf(l); if (!x.t) return;
          var sp = el("span", x.tone === "red" ? "t-red" : x.tone === "yellow" ? "t-yellow" : "", (i ? " / " : "") + x.t);
          li.appendChild(sp);
        });
        os.appendChild(li);
      });
      d.appendChild(os);
      if (s.quiz && s.quiz.q) d.appendChild(el("p", "", "퀴즈 · " + s.quiz.q + (Array.isArray(s.quiz.opts) ? " (정답: " + s.quiz.opts[0] + ")" : "")));
      if (s.easy) d.appendChild(el("p", "", "쉬운 말 · " + s.easy));
      if (s.keep) d.appendChild(el("p", "sd-hk", "기억 · " + s.keep));
      d.appendChild(el("p", "sd-n", "장면 " + all.length + "개"));
      return d;
    }
    var beats = Array.isArray(s.beats) ? s.beats : [];
    if (beats.length) {
      var ol = el("ol", "sd-beats");
      beats.forEach(function (b) {
        if (!b) return;
        var li = el("li", b.tone === "red" ? "t-red" : b.tone === "yellow" ? "t-yellow" : "");
        li.appendChild(el("span", "", b.cap || "(자막 없음)"));
        var tags = [b.big ? "큰 글자 " + b.big : "", b.svg ? "그림" : ""].filter(Boolean).join(" · ");
        if (tags) li.appendChild(el("em", "", tags));
        ol.appendChild(li);
      });
      d.appendChild(ol);
      d.appendChild(el("p", "sd-n", "장면 " + beats.length + "개 · 그림 " + beats.filter(function (b) { return b && b.svg; }).length + "개"));
    } else if (Array.isArray(s.lines)) d.appendChild(el("p", "", s.lines.join(" / ")));
    if (s.keep) d.appendChild(el("p", "sd-hk", "기억 · " + s.keep));
    return d;
  }
  function drawShorts() {
    var L = lists.shorts, keep = L.scrollTop; L.textContent = "";
    if (!S.shorts.length) { L.appendChild(el("p", "sd-empty", "숏폼이 한 편 써질 때마다 그 대본이 여기에 쌓여요. 빨강·노랑 줄은 강조 자막이에요.")); return; }
    S.shorts.slice().reverse().forEach(function (x) { L.appendChild(script(x.s, x.tag)); });
    L.scrollTop = keep;
  }
  function drawMsgs() {
    var L = lists.msgs; L.textContent = "";
    if (!S.msgs.length) { L.appendChild(el("p", "sd-empty", "앱이 지금 하는 일이 여기에 시간과 함께 쌓여요.")); return; }
    S.msgs.slice().reverse().forEach(function (m) {
      var r = el("div", "sd-msg");
      r.appendChild(el("span", "sd-ms", "+" + Math.round((m.t - S.t0) / 1000) + "초"));
      r.appendChild(el("span", "", m.m));
      L.appendChild(r);
    });
  }

  /* ---------------- copy ---------------- */
  function text() {
    var out = ["[StudyTok 디버그] " + new Date().toLocaleString("ko-KR")];
    out.push("", "## AI 호출");
    S.calls.forEach(function (c) { out.push([c.id, c.tag, c.st, c.st === "run" ? sec(Date.now() - c.t) : sec(c.ms), speedOf(c), kb(c.inBytes), c.outTok ? c.outTok + "tok" : "", usd(c.usd), modelShort(c.model), c.code || ""].filter(Boolean).join(" | ")); });
    out.push("", "## 썰 대본");
    S.shorts.forEach(function (x) {
      var s = x.s; out.push("", "### " + (s.source && s.source.page ? "p." + s.source.page + " " : x.tag ? String(x.tag).replace(/^썰\s*/, "") + " " : "") + (s.title || ""), s.hook ? "훅: " + s.hook : "");
      (s.beats || []).forEach(function (b, i) { if (b) out.push((i + 1) + ". " + (b.cap || "") + (b.tone ? " (" + b.tone + ")" : "") + (b.big ? " [큰 글자 " + b.big + "]" : "") + (b.svg ? " [그림]" : "")); });
      (s.open && typeof s.open === "object" ? [s.open] : []).concat(s.scenes || []).forEach(function (sc, i) { if (sc) out.push((i + 1) + ". " + (partOf(sc.v) ? "[" + partOf(sc.v) + "] " : "") + [].concat(sc.lines || []).map(function (l) { var x = lineOf(l); return x.t + (x.tone ? "(" + x.tone + ")" : ""); }).join(" / ")); });
      if (s.quiz && s.quiz.q) out.push("퀴즈: " + s.quiz.q);
    });
    out.push("", "## 진행");
    S.msgs.forEach(function (m) { out.push("+" + Math.round((m.t - S.t0) / 1000) + "s " + m.m); });
    return out.join("\n");
  }
  function copy(e) {
    var t = text(), b = e.currentTarget;
    function done(ok) { b.textContent = ok ? "복사했어요" : "아래 글을 복사해 주세요"; setTimeout(function () { b.textContent = "기록 복사"; }, 1800); }
    function fallback() {
      var ta = el("textarea", "sd-copy"); ta.value = t; ta.readOnly = true;
      var L = lists[S.tab]; L.insertBefore(ta, L.firstChild); ta.focus(); ta.select(); done(false);
    }
    try { navigator.clipboard.writeText(t).then(function () { done(true); }, fallback); } catch (err) { fallback(); }
  }

  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", mount); else mount();
})();
