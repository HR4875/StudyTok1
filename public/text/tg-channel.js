/* ---------- 채널 탭: 과목 채널 · 오답노트 (12/11 owner) ----------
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
  /* 12/11 owner: "썸네일이 다 똑같은 흰색 배경이라 지루하다. 각 쇼츠의 하이라이트(주로 시각적인 파트)를 자동으로
     썸네일로 … 비용이 발생 안 되게". No model is asked: the scenes are already in the browser, so a rule picks the
     scene with the richest picture and that scene is drawn small with the engine's own renderer. */
  var VW = { bars: 5, chart: 5, svg: 5, scene: 5, vs: 4, gauge: 4, table: 4, receipt: 4, eq: 4, flow: 4, steps: 3, timeline: 3, big: 3, formula: 3, term: 2, list: 1, chat: 1, stamp: 0, emoji: 0 };
  function visW(c) { var t = (c && c.tge) || {}, v = (t.scene && t.scene.v) || t.v; if (!v || !v.type) return -1; return VW[v.type] != null ? VW[v.type] : 2; }
  function hiOf(cards, at, n) { var best = -1, bw = 0; for (var i = at; i < Math.min(cards.length, at + Math.max(1, n)); i++) { var c = cards[i]; if (!c || c.pend) continue; var w = visW(c); if (w > bw) { bw = w; best = i; } } return best; }
  function shortsOf(deck) {
    var out = [];
    ((deck && deck.cards) || []).forEach(function (c, i) {
      if (!c || c.pend) return;
      var t = c.tge || {};
      if (t.scene) { if (!t.sn || t.sn[0] === 1) out.push({ at: i, hook: plain(t.hook), title: plain(t.title || c.title), name: plain(t.cname), pal: t.pal, p: c.p != null ? c.p : t.src && t.src.p, n: t.sn ? t.sn[1] : 1 }); }
      else if (c.k === "concept") out.push({ at: i, hook: plain(t.hook), title: plain(c.title || t.title), name: plain(t.keep || ""), pal: t.pal, p: c.p != null ? c.p : t.src && t.src.p, n: 1 });
    });
    out.forEach(function (x) { x.hi = hiOf(deck.cards, x.at, x.n); });
    return out;
  }
  /* 12/11 owner: "내가 말한 1장 2장은 범위야. 단원이라고!! 당연히 쇼츠들을 묶어야지 해당 단원에 맞게."
     The unit of a page is read from the material itself: a heading like "제2장 …", "Chapter 3", "5강", "Unit 2" at the
     top of the page. A page without one belongs to the unit before it. A material with no such heading (one lecture
     file = one unit) is a single group with no numbers made up for it. */
  var UNIT_KO = /(?:^|[\s\[(])(?:제\s*)?(\d{1,2})\s*(장|강|단원|주차)(?=[\s.:·\-\])]|$)[\s.:·\-\])]*([^\n]{0,28})/;
  var UNIT_EN = /(?:^|[\s\[(])(chapter|ch\.?|unit|lecture|lec\.?|part|week)\s*(\d{1,2})(?=[\s.:·\-\])]|$)[\s.:·\-\])]*([^\n]{0,28})/i;
  /* ① ② … section headings (12/13 owner: AI 단어 200 PDF, "단원 나누고") */
  var UNIT_CI = /(?:^|\n)\s*([\u2460-\u2473])\s*([^\n]{2,40})/;
  var EN_KO = { chapter: "장", ch: "장", unit: "단원", lecture: "강", lec: "강", part: "부", week: "주차" };
  function unitAt(text) {
    var all = String(text || ""), head = all.slice(0, 140);
    if ((all.match(new RegExp(UNIT_KO.source, "g")) || []).length + (all.match(new RegExp(UNIT_EN.source, "gi")) || []).length > 3) return null;   /* a contents page lists them all */
    var m = UNIT_KO.exec(head); if (m) return { n: +m[1], w: m[2], t: plain(m[3]).replace(/[|│].*$/, "").trim() };
    if ((all.match(/(?:^|\n)\s*[\u2460-\u2473]\s*\S/g) || []).length <= 3) { m = UNIT_CI.exec(head); if (m) return { n: m[1], w: "", t: plain(m[2]).replace(/\(\s*\d+\s*개\s*\)\s*$/, "").replace(/[|│].*$/, "").trim().slice(0, 28) }; }
    m = UNIT_EN.exec(head); if (m) return { n: +m[2], w: EN_KO[m[1].toLowerCase().replace(".", "")] || "장", t: plain(m[3]).replace(/[|│].*$/, "").trim() };
    return null;
  }
  function unitMap(sid) {
    var out = {};
    try {
      var doc = ST.docOf ? ST.docOf(sid) : "", saved = doc && ST.getText ? ST.getText(doc) : null, pg = (saved && saved.pages) || {};
      var cur = null, nums = Object.keys(pg).map(Number).filter(function (n) { return n > 0; }).sort(function (a, b) { return a - b; });
      var raw = {}; nums.forEach(function (n) { var v = pg[n]; raw[n] = unitAt(typeof v === "string" ? v : v && (v.text || v.t)); });
      /* a material with real units (7장, 3강) uses ① ② only for sections inside one: those are not tabs of their own
         (a tab that read just "2" next to "7장") */
      var real = nums.some(function (n) { return raw[n] && raw[n].w; });
      nums.forEach(function (n) {
        var u = raw[n]; if (real && u && !u.w) u = null;
        if (u && (!cur || u.n !== cur.n || u.w !== cur.w)) cur = u; else if (u && cur && !cur.t && u.t) cur.t = u.t;
        if (cur) out[n] = cur;
      });
      /* the pages before the first heading (cover, contents, 들어가며) belong to the first unit */
      var ks = Object.keys(out).map(Number).sort(function (x, y) { return x - y; });
      if (ks.length) Object.keys(pg).map(Number).forEach(function (n) { if (n > 0 && n < ks[0]) out[n] = out[ks[0]]; });
    } catch (e) {}
    return out;
  }
  ST.unitAt = unitAt;
  var JK = "st.tg.chjoin", JP = "st.tg.chjoin.pend";
  function planEps(s) {
    var out = [];
    String(s.planText || "").split("\n").forEach(function (l) {
      var m = /^SHORT\s+(\d+)\s*\|([^|]*)\|?(.*)$/.exec(l); if (!m) return;
      var c = /concept=([^|]*)/.exec(m[3] || ""), p = /src=p?(\d+)/.exec(m[3] || "");
      out.push({ k: +m[1], title: plain(m[2]), name: plain(c ? c[1] : "").split(/\s*[,·]\s*/)[0], p: p ? +p[1] : null });
    });
    return out;
  }
  function channels() {
    var out = [], names = ls(NK) || {};
    var making = ""; try { making = ST.makingName ? ST.makingName() : ""; } catch (e) {}
    var add = function (sid, name, eps, mine, file) {
      /* eps: [{k, deck, plan}] in order. A skipped page (cover, contents) has a deck with no short: it is left out. */
      var ums = {}, groups = [], byKey = {}, total = 0, wait = 0, joined = eps.some(function (e) { return e.sid && e.sid !== sid; });
      var umOf = function (x) { if (!mine) return {}; if (!ums[x]) ums[x] = unitMap(x); return ums[x]; };
      eps.forEach(function (ep) {
        var sh = ep.deck ? shortsOf(ep.deck) : [];
        var p = ep.deck && ep.deck.pages && ep.deck.pages[0] != null ? ep.deck.pages[0] : ep.plan ? ep.plan.p : null;
        if (ep.deck && !sh.length) return;
        if (!ep.deck) { if (!ep.plan) return; sh = [{ at: 0, name: ep.plan.name || ep.plan.title, title: ep.plan.title, p: p, wait: true }]; wait++; }
        else total += sh.length;
        var es = ep.sid || sid, u = p != null ? umOf(es)[p] : null, key = (joined ? es + ":" : "") + (u ? u.n + u.w : "_");
        /* a channel that holds several files (자료 이어서 올리기): each file is its own block, named by the file */
        var g = byKey[key]; if (!g) { g = byKey[key] = { key: key, label: u ? u.n + u.w : joined ? (ep.fname || "자료") : "", title: u ? (joined && ep.fname ? ep.fname + " · " : "") + u.t : "", items: [] }; groups.push(g); }
        sh.forEach(function (x) { g.items.push({ sid: es, k: ep.k, s: x }); });
      });
      if (!groups.length && !mine) return;
      var first = null; groups.forEach(function (g) { g.items.forEach(function (it) { if (!first && !it.s.wait) first = it; }); });
      out.push({ sid: sid, name: names[sid] || name, units: groups, total: total, wait: wait, mine: mine, file: file || "", making: !!(mine && making && file === making),
        first: first, pal: (first && first.s.pal) || PN[hashN(sid) % PN.length] });
    };
    var seenFile = {}, join = ls(JK) || {}, jp = ls(JP) || {}, jdirty = false, liveIn = {};
    try {
      var made = ls("film.made"), ser = ((made && made.series) || []).filter(function (x) { return x && x.id; }), ids = {};
      var fileOf = function (x) { return String(x.file || (ST.fileOf && ST.fileOf(x.id)) || ""); };
      var nice = function (f) { return f.replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_]+/g, " ").trim(); };
      ser.forEach(function (x) { ids[x.id] = 1; });
      /* a file sent from inside a channel joins that channel as soon as its series exists */
      ser.forEach(function (x) { var f = fileOf(x), par = jp[f]; if (par && !join[x.id] && par !== x.id && ids[par]) { join[x.id] = par; delete jp[f]; jdirty = true; } });
      if (jdirty) { ls(JK, join); ls(JP, jp); }
      var rootOf = function (id) { var n = 0; while (join[id] && ids[join[id]] && n++ < 20) id = join[id]; return id; };
      var epsOf = function (x) {
        var out = [], fn = nice(fileOf(x)).slice(0, 24);
        planEps(x).slice(0, 120).forEach(function (pl) { var d = null; try { d = ST.feedDeck ? ST.feedDeck(x.id, pl.k) : ST.deckOf ? ST.deckOf(x.id, pl.k) : null; } catch (e) {} out.push({ sid: x.id, k: pl.k, deck: d, plan: pl, fname: fn }); });
        return out;
      };
      ser.slice().reverse().forEach(function (x) {
        var file = fileOf(x); seenFile[file] = 1;
        if (rootOf(x.id) !== x.id) return;
        var eps = epsOf(x), kids = ser.filter(function (y) { return y.id !== x.id && rootOf(y.id) === x.id; });
        kids.forEach(function (y) { eps = eps.concat(epsOf(y)); if (making && fileOf(y) === making) liveIn[x.id] = 1; });
        add(x.id, (nice(file) || "내 자료").slice(0, 30), eps, true, file);
        out[out.length - 1].files = 1 + kids.length;
      });
      /* a joined file that is still being read or waits its turn shows on its channel, not as a new one */
      Object.keys(jp).forEach(function (f) { if (ids[jp[f]] && (f === making || (ST.uploadQueue ? ST.uploadQueue() : []).indexOf(f) >= 0)) { liveIn[jp[f]] = 1; seenFile[f] = 2; } });
      out.forEach(function (c) { if (liveIn[c.sid]) c.making = true; });
    } catch (e) { console.warn("[tg-channel]", e); }
    /* a file that is being read (no series yet) and a file that waits its turn: they are channels already */
    var pend = [];
    if (making && !seenFile[making]) pend.push({ soon: "read", name: making });
    try { (ST.uploadQueue ? ST.uploadQueue() : []).forEach(function (q) { if (seenFile[q] !== 2) pend.push({ soon: "wait", name: q }); }); } catch (e) {}
    pend.slice().reverse().forEach(function (x) { out.unshift({ sid: "", soon: x.soon, name: x.name.replace(/\.[A-Za-z0-9]{2,5}$/, "").replace(/[_]+/g, " ").trim().slice(0, 30), units: [], total: 0, wait: 0, mine: true, file: x.name, pal: PN[hashN(x.name) % PN.length] }); });
    try {
      (ST.exampleSeries ? ST.exampleSeries() : []).forEach(function (s) {
        var nm = String(s.kicker || "예시").replace(/^예시\s*·\s*/, "").trim() || "예시";
        add(s.id, nm, (s.decks || []).map(function (d, i) { return { k: i + 1, deck: d, plan: null }; }), false, "");
      });
    } catch (e) { console.warn("[tg-channel]", e); }
    return out;
  }

  /* ---- views ---- */
  /* 12/11 owner: "실제 쇼츠 첫부분(하얀 배경에 그 제목있는거)을 썸네일로 삼고, 핵심 간단 개념 하나를 왼쪽 하단 정렬로
     유튜브 쇼츠 제목처럼": the thumbnail is the short's own opening card (white, board line, hook and title), and the
     concept's name sits bottom left over a soft shade. */
  function thumb(ch, it, i) {
    var s = it.s, nm = s.name || s.title || "쇼츠", hook = s.hook || "", tt = s.title || nm;
    if (hook === tt) hook = "";
    return '<button type="button" class="tgsc-th cov' + (s.wait ? " wait" : "") + '" data-sid="' + esc(it.sid || "") + '" data-k="' + it.k + '" data-at="' + (s.at || 0) + '" aria-label="' + esc(nm) + (s.wait ? " · 아직 만드는 중" : " 쇼츠 보기") + '">' +
      (!s.wait && s.hi >= 0 ? '<span class="tgsc-mini" data-hi="' + s.hi + '" aria-hidden="true"></span>' : "") +
      '<span class="tgsc-cv"><span class="bd"><span>📚</span><i>|</i>공부 썰 게시판<i>›</i></span><span class="tt">' + (hook ? esc(hook) + "<br>" : "") + esc(tt) + "</span></span>" +
      '<span class="tgsc-cn">' + esc(s.wait ? (ch.making ? "만드는 중 · " : "아직 안 만듦 · ") + nm : nm) + "</span></button>";
  }
  /* 12/11 owner: "채널 아이콘을 글자 말고 해당 과목과 가장 근접한 이모티콘으로". The subject is read from the channel's
     name, its file name and its first concept words; the first rule that fits wins, most specific first. */
  var EMO = [
    [/파생|옵션|선물|헤지|스왑|derivativ/i, "📈"], [/회계|재무제표|분개|결산|원가|accounting|\bais\b/i, "🧾"], [/재무|투자|증권|금융|자본|채권|주식|financ|invest/i, "💹"],
    [/세법|세무|조세|\btax/i, "💰"], [/품질|식스시그마|quality/i, "✅"], [/공급사슬|물류|scm|재고|운영관리|생산|operations|logistic/i, "🚚"],
    [/인적자원|인사|조직|리더십|\bhrm?\b|human resource/i, "🧑‍🤝‍🧑"], [/마케팅|소비자|브랜드|광고|marketing/i, "📣"], [/경영전략|전략|strategy/i, "♟️"], [/경영|비즈니스|business|management/i, "💼"],
    [/미시|거시|경제|economics/i, "🏦"], [/민법|형법|헌법|상법|행정법|법학|법률|판례|\blaw\b/i, "⚖️"], [/통계|확률|회귀|statistic|probabil/i, "📊"],
    [/미적분|선형대수|대수|해석학|수학|calculus|algebra|\bmath/i, "📐"], [/자료구조|알고리즘|프로그래밍|코딩|파이썬|자바|컴퓨터|소프트웨어|운영체제|algorithm|programming|python|java|computer/i, "💻"],
    [/데이터베이스|데이터|머신러닝|인공지능|딥러닝|\bai\b|machine learning|database|data/i, "🤖"], [/네트워크|보안|통신|network|security/i, "🌐"],
    [/유기|무기|화학|chemistry/i, "🧪"], [/물리|역학|전자기|열역학|physics/i, "⚛️"], [/생물|생명|유전|세포|biology/i, "🧬"], [/해부|생리|약리|간호|의학|병리|임상|anatomy|medic|nursing/i, "🩺"],
    [/지구과학|천문|지질|기상|astronom|geolog/i, "🌍"], [/전기|전자|회로|반도체|circuit|electr/i, "🔌"], [/기계|재료|유체|동역학|mechanic/i, "⚙️"], [/건축|토목|구조역학|도시|architect|civil/i, "🏗️"],
    [/심리|상담|psycholog/i, "🧠"], [/교육|교수법|학습이론|pedagog|education/i, "🍎"], [/사회학|사회복지|정치|행정|외교|sociolog|politic/i, "🏛️"],
    [/한국사|세계사|역사|histor/i, "🏺"], [/철학|윤리|논리|philosoph|ethic/i, "🤔"], [/국문|문학|소설|시론|글쓰기|작문|literature|writing/i, "✍️"],
    [/영어|영문|토익|토플|english|toeic|toefl/i, "🔤"], [/일본어|중국어|스페인어|프랑스어|독일어|언어학|linguist/i, "🗣️"],
    [/미술|디자인|색채|드로잉|\bart\b|design/i, "🎨"], [/음악|화성학|작곡|music/i, "🎵"], [/체육|운동|스포츠|sport/i, "🏃"], [/영양|식품|조리|food|nutrition/i, "🥗"], [/환경|생태|기후|environment|ecolog/i, "🌱"],
    [/미디어|언론|방송|커뮤니케이션|media|communication/i, "🎬"], [/관광|호텔|여행|touris/i, "✈️"], [/자격증|기출|모의고사|시험|과목/i, "📝"]
  ];
  function emojiOf(ch) {
    var words = []; (ch.units || []).forEach(function (u) { if (u.title) words.push(u.title); (u.items || []).slice(0, 12).forEach(function (it) { if (it.s && (it.s.name || it.s.title)) words.push(it.s.name || it.s.title); }); });
    var tiers = [ch.name || "", ch.file || "", words.join(" ")];
    for (var t = 0; t < tiers.length; t++) for (var i = 0; i < EMO.length; i++) if (EMO[i][0].test(tiers[t])) return EMO[i][1];
    return "📘";
  }
  ST.channelEmoji = emojiOf;
  function avatar(ch, big) { return '<span class="tgsc-av emo' + (big ? " big" : "") + '" aria-hidden="true">' + emojiOf(ch) + "</span>"; }
  function key(ch) { return /^[A-Za-z0-9-]+$/.test(ch.sid) ? ch.sid : null; }
  function stateLine(ch) {
    if (ch.soon === "read") return "자료를 읽고 있어요 · 눌러서 보기";
    if (ch.soon === "wait") return "앞 자료가 끝나면 바로 시작해요";
    if (ch.making) return "쇼츠 " + ch.total + "개 · 만드는 중";
    return "쇼츠 " + ch.total + "개" + (ch.mine ? "" : " · 예시");
  }
  function listHTML(list) {
    var mine = list.filter(function (c) { return c.mine; }), ex = list.filter(function (c) { return !c.mine; });
    var row = function (ch) {
      var href = ch.soon === "read" ? "#make" : ch.soon ? "" : "#ch-" + (key(ch) || "i" + list.indexOf(ch));
      var inner = avatar(ch) + '<span class="tgsc-rt"><b>' + esc(ch.name) + "</b><span" + (ch.soon || ch.making ? ' class="live"' : "") + ">" + esc(stateLine(ch)) + "</span></span>" + (href ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>' : "");
      return href ? '<a class="tgsc-row" href="' + esc(href) + '">' + inner + "</a>" : '<div class="tgsc-row off">' + inner + "</div>";
    };
    return '<header class="tgsc-top"><h1>채널</h1></header>' +
      (mine.length ? mine.map(row).join("") : '<div class="tgsc-empty"><b>아직 내 채널이 없어요</b><span>홈에서 강의자료를 올리면 그 과목의 채널이 생겨요</span></div>') +
      (ex.length ? '<h2 class="tgsc-h">예시 채널</h2>' + ex.map(row).join("") : "");
  }
  function chanHTML(ch, tab) {
    /* 12/11 owner: "채널 내에도 우측 상단 등 디데이 넣고", "만드는 중인 쇼츠 모두 한꺼번에 전체 만들기 버튼 … 00 크레딧 소모",
       "단원 옆 버튼 하나 클릭하면 배울 개념들 리스트로 한눈에" */
    var kk = key(ch), exd = kk ? (ls("st.tg.exam") || {})[kk] : "", dd = kk ? dday(exd) : "";
    var waits = [], pgs = {}; ch.units.forEach(function (u) { u.items.forEach(function (it) { if (it.s.wait) { waits.push(it); pgs[(it.sid || ch.sid) + ":" + (it.s.p != null ? it.s.p : "k" + it.k)] = 1; } }); });
    var credits = Object.keys(pgs).length;
    var head = '<div class="tgsc-bar"><a class="tgsc-back" href="#shorts" aria-label="채널 목록으로"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>' +
"</div>" +
      '<header class="tgsc-hd">' + avatar(ch, true) + '<div class="tgsc-ht"><h1>' + esc(ch.name) + '</h1><p class="tgsc-meta"><span>쇼츠 ' + ch.total + "개</span>" + (ch.mine ? '<button type="button" class="tgsc-ren">이름 바꾸기</button>' : "<span>예시</span>") + "</p></div>" +
      (kk ? '<label class="dd tgsc-dd' + (dd ? " on" : "") + (dd === "시험 끝" ? " end" : "") + '"><span>' + (dd || "시험일 +") + '</span><input type="date" data-sid="' + kk + '" value="' + esc(exd || "") + '" aria-label="시험 날짜"></label>' : "") + "</header>" +
      (ch.making ? '<a class="tgsc-live" href="#make"><b>쇼츠를 만들고 있어요</b><span>' + ch.total + "개 완성 · 눌러서 만드는 화면 보기</span></a>" : "") +
      (ch.first ? '<button type="button" class="tgsc-play">처음부터 보기</button>' : "") +
      (ch.mine && waits.length && !ch.making ? '<button type="button" class="tgsc-all">남은 쇼츠 ' + waits.length + '개 전체 만들기<small>' + credits + " 크레딧 사용 · 1쪽에 1크레딧</small></button>" : "") +
      (ch.mine && key(ch) ? '<label class="tgsc-up tgsc-more">자료 이어서 올리기<small>다음 주차 자료를 올리면 이 채널에 이어 붙어요</small><input type="file" multiple accept="application/pdf,.pdf,.pptx,.ppt,.docx,.hwp,.hwpx,.txt,image/*" hidden></label>' : "");
    var many = ch.units.length > 1;
    return head +
      (many ? '<div class="tgsc-chips" role="group" aria-label="단원으로 이동"><button type="button" class="on" data-go="">전체</button>' + ch.units.map(function (u) { return '<button type="button" data-go="' + esc(u.key) + '">' + esc(u.label || "기타") + "</button>"; }).join("") + "</div>" : "") +
      ch.units.map(function (u) {
        return '<section class="tgsc-sec" data-u="' + esc(u.key) + '">' + (many || u.label ? "<h2><b>" + esc(u.label || "기타") + "</b><span>" + esc(u.title || "") + "</span></h2>" : "") + '<div class="tgsc-grid">' + u.items.map(function (it, i) { return thumb(ch, it, i); }).join("") + "</div></section>";
      }).join("") +
      (!ch.units.length ? '<div class="tgsc-empty"><b>아직 쇼츠가 없어요</b><span>만들어지는 대로 여기에 떠요</span></div>' : "") +
      (ch.mine ? '<p class="tgsc-foot"><button type="button" class="tgsc-mng">채널 관리 · 지우기</button></p>' : "");
  }
  /* ---- 오답노트 (12/11 owner: "내 시리즈는 없애고, 거기에 오답노트를") ---- */
  function wrongs() {
    /* 12/16 red team (GPT): only questions whose latest answer is wrong. The review store keeps every answered short
       (a right answer also starts the 1·3·7 schedule), so it can't tell right from wrong. film.seen[sid-k].quiz holds
       the latest result per question (true/false), the same record the finish screen counts. film.more = extra sets. */
    var out = [];
    try {
      var seen = ls("film.seen") || {}, rv = (ls("film.study") || {}).review || {};
      Object.keys(seen).forEach(function (key0) {
        var m = /^([a-z0-9]{1,24})-(\d{1,3})$/.exec(key0), rec = seen[key0];
        if (!m || !rec || !Array.isArray(rec.quiz) || rec.quiz.indexOf(false) < 0) return;
        var sid = m[1], k = +m[2], d = null; try { d = ST.feedDeck ? ST.feedDeck(sid, k) : null; } catch (e) {}
        if (!d || !Array.isArray(d.quiz)) return;
        var cs = (d.tge && d.tge.cs) || [], due = (rv[key0] && rv[key0].due) || 0;
        d.quiz.forEach(function (q, i) {
          if (!q || !q.q || rec.quiz[i] !== false) return;
          var ans = Array.isArray(q.choices) && q.choices[q.answer] != null ? q.choices[q.answer] : Array.isArray(q.opts) ? q.opts[q.answer || 0] : "";
          out.push({ sid: sid, k: k, name: plain((cs[0] && cs[0].name) || d.title), q: plain(q.q), a: plain(ans), why: plain(q.why), due: due });
        });
      });
      var more = ls("film.more") || {};
      Object.keys(more).forEach(function (sid) {
        (Array.isArray(more[sid]) ? more[sid] : []).forEach(function (set) {
          (set && Array.isArray(set.qs) ? set.qs : []).forEach(function (q) {
            if (!q || !q.q || q.got !== false) return;
            var ans = Array.isArray(q.choices) && q.choices[q.answer] != null ? q.choices[q.answer] : "";
            var k = Math.max(1, +q.k || 1), d = null; try { d = ST.feedDeck ? ST.feedDeck(sid, k) : null; } catch (e) {}
            var cs = (d && d.tge && d.tge.cs) || [];
            out.push({ sid: sid, k: k, name: plain((cs[0] && cs[0].name) || (d && d.title) || ""), q: plain(q.q), a: plain(ans), why: plain(q.why), due: set.at || 0 });
          });
        });
      });
    } catch (e) {}
    return out.sort(function (a, b) { return b.due - a.due; });
  }
  function wrongHTML() {
    var w = wrongs();
    return '<header class="tgsc-top"><h1>오답노트</h1></header>' +
      (w.length ? '<a class="tgsc-up solid" href="#r-today">틀린 문제 ' + w.length + "개 다시 풀기</a>" + w.map(function (x) {
        return '<article class="tgsc-wr"><p class="tgsc-wn">' + esc(x.name) + '</p><h2>' + esc(x.q) + "</h2>" + (x.a ? '<p class="tgsc-wa"><b>정답</b>' + esc(x.a) + "</p>" : "") + (x.why ? '<p class="tgsc-ww">' + esc(x.why) + "</p>" : "") + '<a href="#w-' + esc(x.sid) + "-" + x.k + '">이 쇼츠 다시 보기</a></article>';
      }).join("") : '<div class="tgsc-empty"><b>틀린 문제가 없어요</b><span>쇼츠 끝의 문제를 틀리면 여기에 모여요</span></div>');
  }

  var root = null, curList = [], curCh = null, curTab = "shorts";
  function route() { var h = String(location.hash || "").replace(/^#/, ""); if (h === "shorts") return { v: "list" }; if (h === "wrong") return { v: "wrong" }; var m = /^ch-(.+)$/.exec(h); return m ? { v: "ch", id: m[1] } : null; }
  function open(sid, k, at) {
    try { if (ST.savePos) ST.savePos(sid, k, at || 0); } catch (e) {}
    location.hash = "#w-" + sid + "-" + k;
  }
  var lastHTML = "", passS = "";
  /* "전체 만들기": the stories behind the first five may be written (TG.unlockAll), and the app's own "나머지 N개 이어서
     만들기" on the making screen is pressed for the learner (the bundle owns the queue; nothing else can restart it). */
  var allBusy = false;
  function makeAll(ch) {
    if (allBusy) return; allBusy = true;
    var sids = {}; sids[ch.sid] = 1; ch.units.forEach(function (u) { u.items.forEach(function (it) { if (it.sid) sids[it.sid] = 1; }); });
    try { Object.keys(sids).forEach(function (x) { if (W.TG && W.TG.unlockAll) W.TG.unlockAll(x); }); } catch (e) {}
    var back = "#ch-" + ch.sid, t0 = Date.now();
    location.hash = "#make";
    (function tick() {
      var tw = D.querySelector("#app .twait"), link = tw && tw.querySelector('a[href^="#s-"]'), sid = link ? link.getAttribute("href").slice(3) : "";
      var btn = tw && sids[sid] ? Array.prototype.filter.call(tw.querySelectorAll("button"), function (b) { return /이어서 만들기|눌러서 만들기/.test(b.textContent); })[0] : null;
      if (btn) { btn.click(); allBusy = false; try { ST.toast && ST.toast("남은 쇼츠를 모두 만들기 시작했어요"); } catch (e) {} setTimeout(function () { location.hash = back; }, 500); return; }
      if (Date.now() - t0 > 4000) { allBusy = false; location.hash = back; try { ST.toast && ST.toast("지금은 한꺼번에 이어 만들 수 없어요. 쇼츠를 열면 그 쇼츠부터 만들어요"); } catch (e) {} return; }
      setTimeout(tick, 150);
    })();
  }
  var miniIO = null;
  function drawMini(m) {
    if (m.dataset.done) return; m.dataset.done = "1";
    try {
      var E = W.TGE1203, th = m.closest(".tgsc-th"); if (!E || !E.renderShort || !th || !curCh) return;
      var deck = ST.feedDeck(th.dataset.sid || curCh.sid, +th.dataset.k), card = deck && deck.cards && deck.cards[+m.dataset.hi]; if (!card || !card.tge) return;
      var src = Object.assign({}, card.tge, { kind: card.tge.k, visual: card.tge.v, source: card.tge.src }); delete src.k; delete src.v; delete src.src;
      var sh = E.validate([src]).deck.shorts[0]; if (!sh) return;
      var sec = E.renderShort(sh, 0, { example: true }); sec.classList.remove("pre"); sec.classList.add("done");
      var w = D.createElement("span"); w.className = "tge tgew"; w.style.transform = "scale(" + (th.clientWidth / 360).toFixed(4) + ")";
      w.appendChild(sec); m.appendChild(w); th.classList.add("has-mini");
      try { if (E.fit) E.fit(sec); } catch (e2) {}
    } catch (e) { m.textContent = ""; }
  }
  function fillMinis() {
    if (!root) return;
    var list = root.querySelectorAll(".tgsc-mini:not([data-done])"); if (!list.length) return;
    if (!("IntersectionObserver" in W)) { Array.prototype.forEach.call(list, drawMini); return; }
    if (!miniIO) miniIO = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { miniIO.unobserve(e.target); drawMini(e.target); } }); }, { rootMargin: "300px" });
    Array.prototype.forEach.call(list, function (m) { miniIO.observe(m); });
  }
  W.addEventListener("resize", function () { if (!root) return; Array.prototype.forEach.call(root.querySelectorAll(".tgsc-mini > .tge"), function (w) { var th = w.closest(".tgsc-th"); if (th) w.style.transform = "scale(" + (th.clientWidth / 360).toFixed(4) + ")"; }); });
  /* the same picture is not drawn twice (a refresh while something is being made must not reset a scroll or a chip) */
  function setHTML(html, keep) { if (keep && html === lastHTML && root.firstChild) return; var st = keep ? root.scrollTop : 0; lastHTML = html; root.innerHTML = html; root.scrollTop = st; }
  function render(keep) {
    keep = keep === true;
    var r = route();
    D.documentElement.classList.toggle("tgsc-on", !!r);
    if (!r) { if (root) { root.remove(); root = null; } paintTab(); return; }
    var host = D.querySelector(".toss .film .wrap") || D.querySelector(".film") || D.body;
    if (!root || !root.isConnected) {
      root = D.createElement("div"); root.className = "tgsc"; root.setAttribute("role", "main"); root.setAttribute("aria-label", "쇼츠 채널");
      root.addEventListener("click", function (e) {
        var th = e.target.closest(".tgsc-th");
        if (th && curCh) { open(th.dataset.sid || curCh.sid, +th.dataset.k, +th.dataset.at); return; }
        if (e.target.closest(".tgsc-play") && curCh && curCh.first) { open(curCh.first.sid || curCh.sid, curCh.first.k, 0); return; }
        if (e.target.closest(".tgsc-mng") && curCh) { passS = curCh.sid; location.hash = "#s-" + curCh.sid; return; }
        if (e.target.closest(".tgsc-ren") && curCh) { renameBox(curCh); return; }
        if (e.target.closest(".tgsc-all") && curCh) { makeAll(curCh); return; }
        var cb = e.target.closest(".tgsc-chips button");
        if (cb) {
          Array.prototype.forEach.call(root.querySelectorAll(".tgsc-chips button"), function (x) { x.classList.toggle("on", x === cb); });
          var k = cb.dataset.go;
          Array.prototype.forEach.call(root.querySelectorAll(".tgsc-sec"), function (x) { x.hidden = !!k && x.dataset.u !== k; });
        }
      });
      root.addEventListener("change", function (e) {
        var inp = e.target;
        if (inp && inp.type === "date" && inp.dataset.sid) { var em = ls("st.tg.exam") || {}; if (inp.value) em[inp.dataset.sid] = inp.value; else delete em[inp.dataset.sid]; ls("st.tg.exam", em); try { inp.blur(); } catch (er) {} homeSig = ""; setTimeout(function () { render(true); }, 0); return; }
        if (!inp || inp.type !== "file" || !inp.files || !inp.files.length) return;
        if (curCh && key(curCh) && inp.closest(".tgsc-more")) {
          var jp = ls(JP) || {}; Array.prototype.forEach.call(inp.files, function (f) { jp[f.name] = curCh.sid; }); ls(JP, jp);
          try { ST.toast && ST.toast("이 채널에 이어서 만들어요"); } catch (er) {}
        }
        if (ST.uploadFiles) ST.uploadFiles(inp.files); inp.value = "";
        setTimeout(function () { render(true); }, 400);
      });
    }
    if (root.parentNode !== host) host.appendChild(root);
    root.setAttribute("aria-label", r.v === "wrong" ? "오답노트" : "채널");
    if (r.v === "wrong") { curCh = null; delete root.dataset.sid; setHTML(wrongHTML(), keep); paintTab(); return; }
    curList = channels();
    if (r.v === "ch") {
      curCh = curList.filter(function (c) { return key(c) === r.id; })[0] || (/^i\d+$/.test(r.id) ? curList[+r.id.slice(1)] : null) || null;
      if (!curCh) { location.hash = "#shorts"; return; }
      setHTML(chanHTML(curCh, curTab), keep && root.dataset.sid === curCh.sid); root.dataset.sid = curCh.sid; fillMinis();
    } else { curCh = null; delete root.dataset.sid; setHTML(listHTML(curList), keep); }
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
      var lab = a.querySelector("span:not(.ti)"); if (lab && lab.textContent !== "채널") lab.textContent = "채널";
      var m = nav.querySelector('a[href="#mine"], a[href="#wrong"]');
      if (m) { if (m.getAttribute("href") !== "#wrong") m.setAttribute("href", "#wrong"); var ml = m.querySelector("span:not(.ti)"); if (ml && ml.textContent !== "오답노트") ml.textContent = "오답노트"; m.classList.toggle("tgsc-a2", true); }
      var rt = route(); nav.classList.toggle("tgsc-cur2", !!rt && rt.v === "wrong"); on = !!rt && rt.v !== "wrong";
      /* a series page is still the app's old "내 시리즈" tab, which is now 오답노트: it lit 오답노트. A series lives in a channel */
      if (!rt && m && m.getAttribute("aria-current") === "page") on = true;
      var ti = a.querySelector(".ti"); if (ti && !ti.dataset.tgsc) { ti.dataset.tgsc = "1"; ti.innerHTML = ICON; }
      nav.classList.toggle("tgsc-cur", on); a.classList.toggle("tgsc-a", true);
    });
  }
  /* 12/11 owner: "홈 화면 아래쪽 빈 공간에 채널들 프로필 사진만 둥글게 해서 선택할 수 있게. 채널명은 4글자 정도만 적고 .. 으로".
     A row of round channel pictures at the foot of the home screen; it is appended (never put between the app's own
     nodes) and placed with CSS order. */
  function short4(n) { var a = Array.from(String(n || "").trim()); return a.length > 4 ? a.slice(0, 4).join("").trim() + ".." : a.join(""); }
  var homeSig = "", EK = "st.tg.exam";
  /* 12/11 owner: "오른쪽 쇼츠 개수는 없애고 … 시험 날짜를 적게 할까?": the right end of a row is the exam date of that
     channel. Empty it says 시험일 +, set it counts down (D-12). A real date input lies over the chip, so the
     device's own date picker opens on a tap (showPicker is refused inside the artifact frame). */
  function dday(v) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ""); if (!m) return "";
    var t = new Date(), a = new Date(t.getFullYear(), t.getMonth(), t.getDate()), b = new Date(+m[1], +m[2] - 1, +m[3]);
    var n = Math.round((b - a) / 864e5);
    return n > 0 ? "D-" + n : n === 0 ? "D-DAY" : "시험 끝";
  }
  function fitHome(home, row) {
    /* the list never runs under the tab bar: it is as tall as the room above the bar, and scrolls inside */
    if (home.classList.contains("fresh")) { row.style.maxHeight = ""; return; }
    var nav = D.querySelector(".tpill"), sc = D.scrollingElement || D.documentElement;
    var top = row.getBoundingClientRect().top + (sc ? sc.scrollTop : 0), lim = nav ? nav.getBoundingClientRect().top : W.innerHeight;
    /* 12/17: in PC 웹 the column is CSS-zoomed; screen px → the row's own px */
    var zf = row.offsetHeight ? row.getBoundingClientRect().height / row.offsetHeight : 1; if (!(zf > 0.2 && zf < 5)) zf = 1;
    var h = Math.max(112, Math.min(360, Math.round((lim - top) / zf - 14)));
    if (row.style.maxHeight !== h + "px") row.style.maxHeight = h + "px";
  }
  function paintHome() {
    var home = D.querySelector(".thome"); if (!home) { homeSig = ""; return; }
    var row = home.querySelector(":scope > .tghch"), chs = [];
    try { chs = channels(); } catch (e) {}
    if (!chs.length) { if (row) row.remove(); homeSig = ""; return; }
    var ex = ls(EK) || {};
    var html = chs.map(function (ch) {
      var k = key(ch), d = k ? dday(ex[k]) : "";
      /* an example channel is not the student's subject: no exam date for it, just a mark that it is an example */
      var end = !k ? '<span class="st">' + (ch.soon === "wait" ? "대기 중" : "읽는 중") + "</span>"
        : !ch.mine ? '<span class="st ex">예시</span>'
        : '<label class="dd' + (d ? " on" : "") + (d === "시험 끝" ? " end" : "") + '"><span>' + (d || "시험일 +") + '</span><input type="date" data-sid="' + k + '" value="' + esc(ex[k] || "") + '" aria-label="' + esc(ch.name) + ' 시험 날짜"></label>';
      return '<div class="tghch-i"><a class="go" href="' + (k ? "#ch-" + k : "#make") + '">' + avatar(ch) + '<span class="nm">' + esc(ch.name) + "</span></a>" + end + "</div>";
    }).join("");
    if (!row) {
      row = D.createElement("nav"); row.className = "tghch"; row.setAttribute("aria-label", "채널 바로가기"); home.appendChild(row); homeSig = "";
      row.addEventListener("scroll", function () { row.classList.toggle("more", row.scrollTop + row.clientHeight < row.scrollHeight - 4); }, { passive: true });
      row.addEventListener("change", function (e) {
        var inp = e.target.closest("input[data-sid]"); if (!inp) return;
        var m = ls(EK) || {}; if (inp.value) m[inp.dataset.sid] = inp.value; else delete m[inp.dataset.sid]; ls(EK, m);
        try { inp.blur(); } catch (er) {}
        homeSig = ""; setTimeout(paintHome, 0);
      });
    }
    if (homeSig !== html && !(D.activeElement && row.contains(D.activeElement) && D.activeElement.tagName === "INPUT")) { homeSig = html; row.innerHTML = html; }
    fitHome(home, row);
    row.classList.toggle("more", row.scrollHeight > row.clientHeight + 2 && row.scrollTop + row.clientHeight < row.scrollHeight - 4);
  }
  W.addEventListener("resize", function () { paintHome(); });
  var mo = new MutationObserver(function () { paintTab(); paintHome(); if (route() && root && !root.isConnected) render(); });
  function boot() { mo.observe(D.body, { childList: true, subtree: true }); render(); }
  W.addEventListener("hashchange", function () {
    /* the old series list ("내 시리즈", the long list page) is the channel now; only 채널 관리 still opens it */
    var h = String(location.hash || ""), m = /^#s-([A-Za-z0-9-]+)$/.exec(h);
    if (h === "#mine") { location.replace("#shorts"); return; }
    if (m && passS !== m[1]) { location.replace("#ch-" + m[1]); return; }
    if (!m) passS = "";
    setTimeout(render, 0);
  });
  /* 12/17 owner: "게임하다가 시리즈 보기 버튼 누르면 … '쇼츠 1편 보기'로 바로 쇼츠로 가게. 사용자가 버튼 하나라도 덜 클릭하게.
     텍스트 잔뜩 있는 그 화면은 쓸모가 없어". The making screen's button is renamed and opens the first ready short; any
     other link to the old text list goes to the channel (thumbnails) instead. 채널 관리 still opens the list (passS). */
  function firstOf(sid) { try { var l = channels(); for (var i = 0; i < l.length; i++) if (l[i].sid === sid && l[i].first) return l[i].first; } catch (e) {} return null; }
  function fixWaitBtns() {
    var as = D.querySelectorAll('a[href^="#s-"]');
    for (var i = 0; i < as.length; i++) if ((as[i].textContent || "").trim() === "시리즈 보기") { as[i].textContent = "쇼츠 1편 보기"; as[i].setAttribute("data-go1", "1"); }
  }
  D.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#s-"]'); if (!a) return;
    var sid = a.getAttribute("href").slice(3); if (!sid || passS === sid) return;
    e.preventDefault(); e.stopPropagation();
    var f = a.getAttribute("data-go1") ? firstOf(sid) : null;
    if (f) open(f.sid || sid, f.k, f.s && f.s.at || 0); else location.hash = "#ch-" + sid;
  }, true);
  function noOldList() { var m = /^#s-([A-Za-z0-9-]+)$/.exec(String(location.hash || "")); if (m && passS !== m[1]) location.replace("#ch-" + m[1]); }
  new MutationObserver(function () { fixWaitBtns(); noOldList(); }).observe(D.documentElement, { childList: true, subtree: true });
  W.addEventListener("st-upload-queue", function () { setTimeout(function () { render(true); }, 50); });
  setInterval(function () { if (!route() || !root || D.hidden) return; var busy = false; try { busy = (ST.genBusy && ST.genBusy()) || (ST.uploadQueued && !!ST.uploadQueued()) || (ST.makingName && !!ST.makingName()); } catch (e) {} if (busy || wasBusy) render(true); wasBusy = busy; }, 2500);
  var wasBusy = false;
  ST.channels = channels;
  if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", function () { setTimeout(boot, 0); }); else setTimeout(boot, 0);
  W.addEventListener("load", function () { setTimeout(render, 300); });
  setInterval(function () { if (!D.hidden) paintHome(); }, 2500);
})();
