/* StudyTok TEXT: claude.ai 아티팩트의 window.claude.use("sample")를 Vercel 배포에서 흉내 내는 작은 shim.
 * window.claude가 이미 있으면(claude.ai 안) 아무것도 하지 않는다.
 * sample(input, {onText, signal, images, modelTier, effort}) → {text, truncated, modelApplied}
 *   POST /api/text/sample, 답은 NDJSON({t}…{done}) 또는 SSE(data: …) 줄로 흘러온다. onText({text, delta}): text는 지금까지 받은 답 전체.
 * sample.json(input, opts) → 파싱한 값 (```json 펜스 허용, 실패하면 {code:'invalid_json', text})
 * sample.limits() → {images:{maxCount,maxBytes,mediaTypes}, maxCount, maxBytes, maxPromptBytes, modelTiers}
 * 오류는 {code, message}를 단 Error로 거절한다: not_granted(키 없음) · rate_limited(429) · prompt_too_large · image_rejected · cancelled · network_error · upstream_error
 */
(function () {
  "use strict";
  if (typeof window === "undefined" || window.claude) return;

  var ENDPOINT = "/api/text/sample";
  var QS = new URLSearchParams(location.search);
  var nativeFetch = window.fetch.bind(window); // app.js가 나중에 window.fetch를 감싸므로 지금 잡아 둔다
  var MAX_COUNT = 8;
  var MAX_BYTES = 5000000; // 사진 한 장 (서버 검사와 같음)
  var BODY_IMAGE_BUDGET = 3200000; // Vercel 요청 본문 4.5MB 안: base64 사진 전체 몫
  var MEDIA = ["image/jpeg", "image/png", "image/webp"];

  function err(code, message, extra) {
    var e = new Error(message || code);
    e.code = code;
    if (extra) for (var k in extra) e[k] = extra[k];
    return e;
  }
  var cancelled = function () { return err("cancelled", "취소했어요", { name: "AbortError" }); };

  function toBase64(blob) {
    return blob.arrayBuffer().then(function (buf) {
      var u = new Uint8Array(buf), s = "", CH = 0x8000;
      for (var i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
      return btoa(s);
    });
  }

  function canvasTo(blob, scale, quality) {
    return createImageBitmap(blob).then(function (bm) {
      var w = Math.max(1, Math.round(bm.width * scale)), h = Math.max(1, Math.round(bm.height * scale));
      var c = document.createElement("canvas");
      c.width = w; c.height = h;
      var g = c.getContext("2d");
      g.fillStyle = "#fff"; g.fillRect(0, 0, w, h);
      g.drawImage(bm, 0, 0, w, h);
      if (bm.close) bm.close();
      return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(err("image_rejected", "사진을 바꾸지 못했어요")); }, "image/jpeg", quality); });
    });
  }

  /** 형식이 맞고 target 바이트 안이면 그대로, 아니면 JPEG로 줄인다 */
  function fitImage(blob, target) {
    if (!(blob instanceof Blob)) return Promise.reject(err("image_rejected", "사진 형식이 잘못됐어요"));
    var scale = 1, tries = 0;
    function next(b) {
      if (MEDIA.indexOf(b.type) >= 0 && b.size <= target) return b;
      if (tries++ >= 6) throw err("image_rejected", "사진이 너무 커요");
      if (b.size > target) scale *= Math.min(0.85, Math.sqrt(target / b.size) * 0.95);
      return canvasTo(blob, scale, 0.82).then(next);
    }
    return Promise.resolve(blob).then(next);
  }

  function packImages(list) {
    if (!list || !list.length) return Promise.resolve(undefined);
    if (list.length > MAX_COUNT) return Promise.reject(err("image_rejected", "사진은 한 번에 " + MAX_COUNT + "장까지 보낼 수 있어요"));
    var per = Math.min(MAX_BYTES, Math.floor(BODY_IMAGE_BUDGET / 1.37 / list.length));
    return Promise.all(list.map(function (b) {
      return fitImage(b, per).then(function (f) { return toBase64(f).then(function (data) { return { type: f.type, data: data }; }); });
    }));
  }

  function httpError(res) {
    return res.text().then(function (t) {
      var j = null;
      try { j = JSON.parse(t); } catch (e) {}
      var code = j && j.code, msg = j && j.message;
      if (res.status === 503 && (!code || code === "NO_KEY")) code = "not_granted";
      if (code === "not_granted" && !msg) msg = "AI 키가 아직 설정되지 않았어요";
      if (res.status === 429) { code = "rate_limited"; msg = msg || "요청이 많아요. 잠시 뒤 다시 시도해 주세요"; }
      if (res.status === 413 && !code) code = "prompt_too_large";
      return err(code || "upstream_error", msg || "AI 서버 오류 (" + res.status + ")", { status: res.status });
    });
  }

  /* 12/18 발표 끝: 새로 만들기를 닫는다. 누르면 "Claude 콘솔 크레딧이 부족해요" 안내만 띄우고 AI를 부르지 않는다.
   * 예시 채널·미리 만든 쇼츠는 그대로 볼 수 있다. 서버(/api/text/sample 등)도 같은 이유로 402를 돌려준다 (middleware.ts). 다시 열려면 CLOSED = false */
  var CLOSED = true;
  var CREDIT_MSG = "Claude 콘솔 크레딧이 부족해서 지금은 새 숏폼을 만들 수 없어요";
  function creditNotice() {
    try {
      if (document.getElementById("st-credit")) return;
      if (!document.getElementById("st-credit-css")) {
        var css = document.createElement("style");
        css.id = "st-credit-css";
        css.textContent = "#st-credit{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(17,24,39,.55)}" +
          "#st-credit .box{width:100%;max-width:360px;background:#fff;color:#191f28;border-radius:22px;padding:26px 22px 18px;box-shadow:0 20px 60px rgba(0,0,0,.25);font-family:var(--f-body,Pretendard,system-ui,-apple-system,sans-serif);text-align:center}" +
          "#st-credit .ic{font-size:34px;line-height:1;margin-bottom:12px}#st-credit h3{margin:0 0 8px;font-size:19px;font-weight:800;line-height:1.35;word-break:keep-all}" +
          "#st-credit p{margin:0 0 18px;font-size:15px;line-height:1.55;color:#4e5968;word-break:keep-all}" +
          "#st-credit button{width:100%;border:0;border-radius:14px;padding:14px 0;font-size:16px;font-weight:700;background:#3182f6;color:#fff;cursor:pointer;font-family:inherit}";
        document.head.appendChild(css);
      }
      var o = document.createElement("div");
      o.id = "st-credit";
      o.setAttribute("role", "alertdialog");
      o.setAttribute("aria-modal", "true");
      o.innerHTML = '<div class="box"><div class="ic">🪫</div><h3>Claude 콘솔 크레딧이 부족해요</h3>' +
        '<p>그래서 지금은 새 숏폼을 만들 수 없어요.<br>예시 채널과 미리 만든 쇼츠는 계속 볼 수 있어요.</p><button type="button">확인</button></div>';
      var close = function () { if (o.parentNode) o.parentNode.removeChild(o); };
      o.addEventListener("click", function (e) { if (e.target === o || e.target.tagName === "BUTTON") close(); });
      document.body.appendChild(o);
      var b = o.querySelector("button");
      if (b) b.focus();
    } catch (e) {}
  }
  if (CLOSED) {
    window.__stCreditClosed = true;
    // 만들기 버튼은 React가 받기 전에 가로챈다 (document 캡처 단계가 React 루트보다 먼저)
    document.addEventListener("click", function (e) {
      var t = e.target && e.target.closest ? e.target.closest("button") : null;
      if (!t || t.disabled || t.closest("#st-credit")) return;
      var label = (t.textContent || "").replace(/\s+/g, " ").trim();
      if (/숏폼 만들기$/.test(label) || label === "다시 시도하기") {
        e.preventDefault();
        e.stopImmediatePropagation();
        creditNotice();
      }
    }, true);
  }

  function sample(input, opts) {
    opts = opts || {};
    if (CLOSED) { creditNotice(); return Promise.reject(err("upstream_error", CREDIT_MSG)); }
    var signal = opts.signal;
    if (signal && signal.aborted) return Promise.reject(cancelled());
    if (typeof input !== "string") {
      // claude.ai sample은 글 하나를 받는다: 혹시 다른 모양이면 글로 바꿔 보낸다
      input = Array.isArray(input) ? input.map(function (m) { return typeof m === "string" ? m : m && typeof m.content === "string" ? m.content : JSON.stringify(m); }).join("\n\n") : String(input == null ? "" : input);
    }
    var onText = typeof opts.onText === "function" ? opts.onText : null;
    return packImages(opts.images).then(function (images) {
      var body = { input: input, modelTier: opts.modelTier || "default" };
      // 시험용: 주소에 ?plan=haiku|sonnet|gemini (설계), ?make=haiku|sonnet (제작) — 서버는 Opus를 주소로 받지 않는다
      var pick = (body.modelTier === "complex" ? QS.get("plan") : QS.get("make")) || "";
      if (/^(haiku|sonnet)$/.test(pick)) body.model = "claude-" + pick + "-5-5";
      // 앱이 고른 모델(예: 긴 자료를 나눠 설계하는 Sonnet 3명). 서버는 Sonnet·Haiku만 받고 Opus는 서버 기본값으로 정한다
      else if (opts.model === "claude-sonnet-5-5" || opts.model === "claude-haiku-5-5") body.model = opts.model;
      // 시험용: ?plan=gemini 이면 설계를 Gemini로 (서버에 GEMINI_API_KEY가 있을 때만, 없으면 Claude로 그대로)
      if (body.modelTier === "complex" && pick === "gemini") body.provider = "gemini";
      if (opts.effort) body.effort = opts.effort;
      if (images) body.images = images;
      return nativeFetch(ENDPOINT, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/x-ndjson, text/event-stream" },
        body: JSON.stringify(body),
        signal: signal,
      });
    }).catch(function (e) {
      if ((signal && signal.aborted) || (e && e.name === "AbortError")) throw cancelled();
      if (e && e.code) throw e;
      throw err("network_error", "AI 서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요");
    }).then(function (res) {
      if (!res.ok) return httpError(res).then(function (e) { throw e; });
      if (!res.body || !res.body.getReader) {
        return res.text().then(function (t) { return finish(parseAll(t)); });
      }
      var reader = res.body.getReader(), dec = new TextDecoder(), buf = "", st = { text: "", done: null, error: null };
      function line(l) {
        l = l.replace(/\r$/, "");
        if (/^(event|id|retry):/.test(l) || l.charAt(0) === ":") return; // SSE 머리줄·주석
        if (l.indexOf("data:") === 0) l = l.slice(5).trim();
        if (!l.trim() || l === "[DONE]") return;
        var o;
        try { o = JSON.parse(l); } catch (e) { return; }
        if (o.error) { st.error = o.error; return; }
        var d = typeof o.t === "string" ? o.t : typeof o.delta === "string" ? o.delta : "";
        if (d) {
          st.text += d;
          if (onText) try { onText({ text: st.text, delta: d }); } catch (e) {}
        }
        if (o.done) st.done = o;
      }
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) { buf += dec.decode(); if (buf) line(buf); buf = ""; return finish(st); }
          buf += dec.decode(r.value, { stream: true });
          var i;
          while ((i = buf.indexOf("\n")) >= 0) { line(buf.slice(0, i)); buf = buf.slice(i + 1); }
          if (st.error) { try { reader.cancel(); } catch (e) {} return finish(st); }
          return pump();
        });
      }
      function parseAll(t) { t.split("\n").forEach(line); return st; }
      return pump().catch(function (e) {
        if ((signal && signal.aborted) || (e && e.name === "AbortError")) throw cancelled();
        if (e && e.code) throw e;
        throw err("network_error", "답을 받다가 연결이 끊겼어요");
      });
    });
    function finish(st) {
      if (signal && signal.aborted) throw cancelled();
      if (st.error) throw err(st.error.code || "upstream_error", st.error.message || "AI 서버 오류");
      if (!st.done) throw err("network_error", "답이 끝나기 전에 연결이 끊겼어요", { text: st.text });
      /* 12/9: the server says why design did not go to Gemini (no key, or Gemini failed) — shown once per page load */
      if (st.done.note) { try { console.warn("[설계] " + st.done.note); if (!window.__stGemNote) { window.__stGemNote = 1; var T = window.StudyTok && window.StudyTok.toast; T && T("설계가 Claude로 갔어요 · " + st.done.note); } } catch (e) {} }
      if (st.done.usage && typeof opts.onUsage === "function") try { opts.onUsage(st.done.usage, st.done.model); } catch (e) {}
      return { text: st.text, truncated: !!st.done.truncated, modelApplied: st.done.model, usage: st.done.usage || null };
    }
  }

  function parseLoose(t) {
    t = String(t == null ? "" : t).trim();
    try { return JSON.parse(t); } catch (e) {}
    var f = t.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (f) { try { return JSON.parse(f[1]); } catch (e) {} }
    var a = t.search(/[\[{]/);
    if (a >= 0) {
      var close = t.charAt(a) === "{" ? "}" : "]", b = t.lastIndexOf(close);
      if (b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch (e) {} }
    }
    throw err("invalid_json", "AI 답을 읽지 못했어요", { text: t });
  }

  sample.json = function (input, opts) {
    return sample(input, opts).then(function (r) {
      try { return parseLoose(r.text); }
      catch (e) { if (r.truncated) e.truncated = true; throw e; }
    });
  };
  sample.limits = function () {
    return Promise.resolve({
      images: { maxCount: MAX_COUNT, maxBytes: MAX_BYTES, mediaTypes: MEDIA.slice() },
      maxCount: MAX_COUNT,
      maxBytes: MAX_BYTES,
      maxPromptBytes: 262144,
      modelTiers: ["quick", "default", "complex"],
    });
  };
  sample.shim = true;

  window.claude = {
    use: function (name) { return Promise.resolve(name === "sample" ? sample : null); },
  };
})();
