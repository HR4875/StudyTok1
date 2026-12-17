/* StudyTok Text: blog view (12/17 owner).
 * "굳이 화면 나눠서 시각적인거 위에 띄우기 보다는, 차라리 블로그처럼. 재밌는 썰 쭉 푸는 블로그. 중간 중간에 이미지,
 *  그래프 등 있는거지 스크롤하다보면. 맨 끝까지 스크롤 하면 퀴즈 나오는거고."
 * "맨 아래 버튼들 그냥 없애자 … 대신 채널 프로필 사진이랑 채널명. 목소리 및 설정 등은 오른쪽 위 설정에서.
 *  공유, 저장 버튼만 오른쪽 하단에 쇼츠 위에 반투명하게 … 속이 비어있는 공유버튼, 속이 비어있는 저장 버튼."
 *
 * When a short (one episode of the feed) is opened, its scenes are laid out one after another as one article that
 * scrolls like a page: each scene's picture, then its lines, which pop in (about 0.1 s) as they come into view. The
 * episode's quiz is at the bottom, then the next episode. Nothing plays by time.
 * On by default on studytok-text (note mode); ?blog=0 turns it off, ?blog=1 turns it on anywhere. */
(function () {
  "use strict";
  var W = window, D = document, ST = W.StudyTok;
  if (!ST) return;
  var ON = (function () {
    var q = location.search, v = null;
    try { if (/[?&]blog=1\b/.test(q)) localStorage.setItem("st.blog", "1"); else if (/[?&]blog=0\b/.test(q)) localStorage.setItem("st.blog", "0"); v = localStorage.getItem("st.blog"); } catch (e) {}
    return v ? v === "1" : !!(ST.noteMode && ST.noteMode());
  })();
  ST.blogMode = function () { return ON; };
  if (!ON) return;
  D.documentElement.classList.add("st-blog");

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function plain(s) { return String(s == null ? "" : s).replace(/==|\*\*|\{\{|\}\}/g, "").replace(/\[\[(.+?)\]\]/g, "$1").replace(/\s+/g, " ").trim(); }
  var IC = {
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.9" fill="currentColor"/><circle cx="12" cy="12" r="1.9" fill="currentColor"/><circle cx="19" cy="12" r="1.9" fill="currentColor"/></svg>',
    share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 5l7 7-7 7v-4c-6 0-9 2-11 5 1-6 4-10 11-11V5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    save: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4.2-6 4.2v-17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    saved: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12v17l-6-4.2-6 4.2v-17z" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'
  };

  var box = null, key = "", io = null, curInfo = null;

  function chOf(sid) {
    var cs = []; try { cs = ST.channels ? ST.channels() : []; } catch (e) {}
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i]; if (c.sid === sid) return c;
      if ((c.units || []).some(function (u) { return (u.items || []).some(function (it) { return it.sid === sid; }); })) return c;
    }
    return null;
  }
  /* the feed's pages of one episode, and the first page of the next one */
  function feedPages(el) {
    var sc = el && el.parentNode; if (!sc) return { same: [], next: null };
    var ep = el.dataset.ep, same = [], next = null, seen = false;
    Array.prototype.forEach.call(sc.children, function (s) {
      if (s.dataset.ep === ep && s.dataset.sid === el.dataset.sid) { same.push(s); seen = true; }
      else if (seen && !next && s.dataset.kind) next = s;
    });
    return { same: same, next: next };
  }

  function close() {
    if (io) { io.disconnect(); io = null; }
    if (box) { box.remove(); box = null; }
    key = "";
  }

  function sheet(items) {
    var old = box && box.querySelector(".tgb-sheet"); if (old) { old.remove(); return; }
    var s = D.createElement("div");
    s.className = "tgb-sheet";
    s.innerHTML = '<div class="tgb-sheet-bg"></div><div class="tgb-sheet-in" role="menu">' + items.map(function (it, i) { return '<button type="button" role="menuitem" data-i="' + i + '">' + esc(it.t) + "</button>"; }).join("") + "</div>";
    s.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-i]");
      s.remove();
      if (b) try { items[+b.dataset.i].go(); } catch (x) {}
    });
    box.appendChild(s);
  }

  function railClick(act) { var b = D.querySelector('.tgrail .tgr-b[data-act="' + act + '"]'); if (b) { b.click(); return true; } return false; }

  function build(info) {
    var sid = info.sid, k = info.k;
    var deck = ST.feedDeck ? ST.feedDeck(sid, k) : null;
    if (!deck || !deck.cards || !deck.cards.length) return;
    var host = info.el.closest(".wcol") || info.el.parentNode.parentNode;
    close();
    key = sid + ":" + k;
    var ch = chOf(sid), chName = ch ? ch.name : "내 채널", emo = ch && ST.channelEmoji ? ST.channelEmoji(ch) : "📚";
    var cards = deck.cards.filter(function (c) { return c && c.tge; });
    var title = plain((cards[0] && cards[0].tge && (cards[0].tge.title || cards[0].tge.name)) || cards[0].title || "");
    var hook = plain(cards[0] && cards[0].tge && cards[0].tge.hook || "");
    var p = cards[0] && cards[0].p != null ? cards[0].p : null;
    box = D.createElement("div");
    box.className = "tgb";
    box.innerHTML =
      '<header class="tgb-top"><button type="button" class="tgb-ic tgb-back" aria-label="뒤로">' + IC.back + "</button>" +
      '<a class="tgb-ch" href="' + (ch ? "#ch-" + esc(ch.sid) : "#mine") + '"><span class="tgb-av" aria-hidden="true">' + esc(emo) + '</span><b>' + esc(chName) + "</b></a>" +
      '<button type="button" class="tgb-ic tgb-more" aria-label="설정">' + IC.more + "</button></header>" +
      '<div class="tgb-scroll"><article class="tgb-art">' +
      '<div class="tgb-head">' + (hook ? '<p class="tgb-hook">' + esc(hook) + "</p>" : "") + "<h1>" + esc(title) + "</h1>" + (p != null ? '<p class="tgb-meta">원문 p.' + esc(p) + " · 썰로 정리한 노트</p>" : "") + "</div>" +
      '<div class="tgb-body"></div><div class="tgb-end"></div></article></div>' +
      '<div class="tgb-fab"><button type="button" class="tgb-f" data-act="share" aria-label="공유">' + IC.share + '</button><button type="button" class="tgb-f" data-act="save" aria-label="저장">' + IC.save + "</button></div>";
    host.appendChild(box);
    var body = box.querySelector(".tgb-body"), keep = null;
    cards.forEach(function (c, i) {
      var sec = D.createElement("section");
      sec.className = "tgb-sec tgb-in";
      var holder = D.createElement("div");
      holder.className = "tgb-card";
      sec.appendChild(holder);
      body.appendChild(sec);
      try { if (W.TG && W.TG.renderCard) W.TG.renderCard(c, holder, { deck: deck, index: deck.cards.indexOf(c), count: deck.cards.length, rich: function (s) { return esc(plain(s)); } }); } catch (e) { console.warn("[tg-blog]", e); }
      var sh = holder.querySelector(".short");
      if (sh) { sh.classList.remove("pre", "play"); sh.classList.add("done"); }
      if (sh && !sh.classList.contains("rd-short")) sec.classList.add("tgb-classic");   /* older card-style shorts (the examples) keep their white card */
      var sum = holder.querySelector(".rd-sum"); if (sum && !keep) keep = sum.cloneNode(true);
    });
    /* the line to keep, once, under the story */
    var end = box.querySelector(".tgb-end");
    /* 12/17 owner ("왜 빼먹어?"): what the writer read off the page, picture labels included, as it is. Nothing it read is
       left off the screen even when the story dropped it. */
    var facts = [];
    cards.forEach(function (c) { (c.tge && c.tge.facts || []).forEach(function (f) { f = plain(f); if (f && facts.indexOf(f) < 0) facts.push(f); }); });
    if (facts.length) {
      var fx = D.createElement("section"); fx.className = "tgb-facts tgb-in";
      fx.innerHTML = '<p class="tgb-fk">📌 교재 그대로 핵심' + (p != null ? " · p." + esc(p) : "") + "</p><ul>" + facts.map(function (f) {
        var m = /^([^:：]{1,20})[:：]\s*(.+)$/.exec(f);
        return "<li>" + (m ? "<b>" + esc(m[1]) + "</b> " + esc(m[2]) : esc(f)) + "</li>";
      }).join("") + "</ul>";
      end.appendChild(fx);
    }
    if (keep) {
      var kt = function (sel) { var x = keep.querySelector(sel); return x ? plain(x.textContent) : ""; };
      var kw = D.createElement("div"); kw.className = "tgb-keep tgb-in";
      kw.innerHTML = '<p class="tgb-kk"><span>' + esc(kt(".rd-sum-k span") || "핵심 정리") + "</span><i>" + esc(kt(".rd-sum-k i")) + '</i></p><p class="tgb-kh">' + esc(kt(".rd-sum-h b")) + '</p><p class="tgb-kd">' + esc(kt(".rd-sum-h span")) + "</p>";
      end.appendChild(kw);
    }
    /* the quiz at the bottom */
    var q = null; try { q = ST.quizOf ? ST.quizOf(sid, k) : null; } catch (e) {}
    if (q && q.q && q.choices && q.choices.length) {
      var qz = D.createElement("section");
      qz.className = "tgb-quiz tgb-in";
      qz.innerHTML = '<p class="tgb-qk">끝까지 읽었으면 한 문제</p><h2>' + esc(plain(q.q)) + "</h2>" +
        q.choices.map(function (o, j) { return '<button type="button" class="tgb-opt" data-j="' + j + '"><i>' + "①②③④⑤⑥"[j] + "</i><span>" + esc(plain(o)) + "</span></button>"; }).join("") +
        '<p class="tgb-why" hidden></p>';
      qz.addEventListener("click", function (e) {
        var b = e.target.closest(".tgb-opt"); if (!b || qz.classList.contains("done")) return;
        var ok = +b.dataset.j === (q.answer | 0);
        qz.classList.add("done");
        Array.prototype.forEach.call(qz.querySelectorAll(".tgb-opt"), function (x) { if (+x.dataset.j === (q.answer | 0)) x.classList.add("ok"); });
        if (!ok) b.classList.add("no");
        var w = qz.querySelector(".tgb-why"); w.hidden = false; w.innerHTML = "<b>" + (ok ? "정답!" : "아깝다") + "</b> " + esc(plain(q.why || ""));
        try { if (ST.quizHit) ST.quizHit(ok); } catch (x) {}
      });
      end.appendChild(qz);
    }
    /* then the next episode */
    var fp = feedPages(info.el), nx = fp.next;
    var nb = D.createElement("button");
    nb.type = "button"; nb.className = "tgb-next";
    if (nx) {
      var nd = ST.feedDeck ? ST.feedDeck(nx.dataset.sid, +nx.dataset.k) : null, nc = nd && nd.cards && nd.cards[0];
      var nt = nc ? plain((nc.tge && (nc.tge.title || nc.tge.name)) || nc.title || "") : "";
      nb.innerHTML = "<span>다음 편</span><b>" + esc(nt || "이어서 보기") + "</b>";
      nb.addEventListener("click", function () { try { if (ST.savePos) ST.savePos(nx.dataset.sid, +nx.dataset.k, 0); } catch (e) {} location.hash = "#w-" + nx.dataset.sid + "-" + nx.dataset.k; });
    } else {
      nb.innerHTML = "<span>마지막 편</span><b>채널로 돌아가기</b>";
      nb.addEventListener("click", function () { location.hash = ch ? "#ch-" + ch.sid : "#mine"; });
    }
    end.appendChild(nb);

    /* lines pop in as they come into view (note mode keeps the pop near 0.1 s) */
    var sc = box.querySelector(".tgb-scroll");
    if ("IntersectionObserver" in W) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (en) {
          if (!en.isIntersecting) return;
          var s = en.target; io.unobserve(s); s.classList.add("tgb-on");
          var sh = s.querySelector(".short"); if (sh) { sh.classList.remove("done"); sh.classList.add("play"); setTimeout(function () { sh.classList.remove("play"); sh.classList.add("done"); }, 900); }
        });
      }, { root: sc, threshold: 0.15 });
      Array.prototype.forEach.call(box.querySelectorAll(".tgb-in"), function (s) { io.observe(s); });
    } else Array.prototype.forEach.call(box.querySelectorAll(".tgb-in"), function (s) { s.classList.add("tgb-on"); });

    /* top bar and the two floating buttons */
    box.querySelector(".tgb-back").addEventListener("click", function () { location.hash = ch ? "#ch-" + ch.sid : "#mine"; });
    box.querySelector(".tgb-more").addEventListener("click", function () {
      sheet([
        { t: "원문 보기", go: function () { if (!railClick("src")) ST.toast && ST.toast("원문을 열 수 없어요"); } },
        { t: "쇼츠맵", go: function () { if (!railClick("map")) location.hash = ch ? "#ch-" + ch.sid : "#mine"; } },
        { t: "영상형으로 보기 (목소리·자막)", go: function () { try { localStorage.setItem("st.blog", "0"); localStorage.setItem("st.note", "0"); } catch (e) {} location.reload(); } }
      ]);
    });
    var saveB = box.querySelector('.tgb-f[data-act="save"]');
    var paint = function () { var on = ST.isSaved && ST.isSaved(sid, k, 0); saveB.innerHTML = on ? IC.saved : IC.save; saveB.setAttribute("aria-pressed", on ? "true" : "false"); };
    paint();
    saveB.addEventListener("click", function () {
      if (!ST.toggleSaved) return;
      var on = ST.toggleSaved({ sid: sid, k: k, ci: 0, card: cards[0] });
      paint(); ST.toast && ST.toast(on ? "저장했어요" : "저장을 뺐어요");
    });
    box.querySelector('.tgb-f[data-act="share"]').addEventListener("click", function () {
      var text = [title].concat(Array.prototype.map.call(body.querySelectorAll(".rd-text .ln"), function (l) { return plain(l.textContent); })).filter(Boolean).join("\n") + "\n— StudyTok";
      var done = function () { ST.toast && ST.toast("글을 복사했어요"); };
      try { if (navigator.share) { navigator.share({ title: title || "StudyTok", text: text }).catch(function () {}); return; } } catch (x) {}
      try { navigator.clipboard.writeText(text).then(done, done); } catch (x) { done(); }
    });
    /* the feed under the article must not take keys or wheel turns */
    ["wheel", "touchmove", "pointerdown", "pointerup", "keydown"].forEach(function (ev) { box.addEventListener(ev, function (e) { e.stopPropagation(); }, { passive: true }); });
  }

  W.addEventListener("st-feed-page", function (e) {
    var info = e.detail || null;
    curInfo = info;
    if (!/^#w-/.test(location.hash)) { close(); return; }
    if (!info || !info.el || !info.sid || (info.kind !== "card" && info.kind !== "quiz")) return;
    if (key === info.sid + ":" + info.k && box && box.isConnected) return;
    try { build(info); } catch (err) { console.warn("[tg-blog]", err); }
  });
  W.addEventListener("hashchange", function () { if (!/^#w-/.test(location.hash)) close(); else if (box) { close(); } });
})();
