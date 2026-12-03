"use client";
// 새 엔진(lib/pdfm/player)으로 만든 시리즈 편(pdfm.v = 2)의 피드 재생기. 피드의 PlayerApi / PlayerView를 그대로 따른다:
// 재생 막대의 칸(장면마다), 꾹 누르면 멈춤, 왼쪽 두 번 탭 5초 전, 끌어서 옮기기. 무대·장면 꾸밈은 한 편 숏폼(components/pdfm)과 같은 .pdfm 스타일.
// 퀴즈는 영상 안에서 답을 고를 때까지 기다린다 (10초 뒤 "답 보기": 넘긴 문제는 틀린 문제처럼 복습에). 답은 편의 확인 문제로 남긴다 (markSeen · recordReview).
import type { FilmInfo } from "@/lib/film";
import { epLabel, getPrefs, markSeen, pdfmOf, seenOf, setPrefs, titleOf, type Prefs } from "@/lib/film/store";
import { recordLoose, recordReview } from "@/lib/film/study";
import { episodePages, quizzesOf } from "@/lib/film/pdfm2";
import type { PdfmShort } from "@/lib/film/pdfm";
import { createPlayer } from "@/lib/pdfm/player";
import { covOf, type Cov, type CovBy, type Pages, type PdfmScript } from "@/lib/pdfm/types";
import { EMPTY_VIEW, spanOf, type PlayerApi, type PlayerEls, type PlayerView } from "../PlayerEngine";
import { fmtT } from "../format";
import type { IconName } from "../icons";
import "@/components/pdfm/pdfm.css";
import "./pdfm.css";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();
/** 퀴즈에서 이만큼 기다리면 "답 보기" (시간을 세는 표시는 없다) */
const REVEAL_MS = 10_000;

type Gate = { t: number; picked: number; ans: number; q?: string };
type Built = { T: number; log: string[]; scenes?: { type: string; t0: number; t1: number; pages?: number[] }[]; coverage?: Record<string, number[]>; coverageBy?: Record<string, CovBy> };
/** 끝 화면 체크리스트(components/pdfm Original)에 넘길 것 */
export interface Built2 {
  pages: Pages;
  coverage: Record<string, Cov>;
}

export function createPdfm2Player(o: { sid: string; k: number; pdfm: PdfmShort; els: PlayerEls; onView: (v: PlayerView) => void; onClose: () => void; onBuilt?: (b: Built2) => void }): PlayerApi {
  const { sid, k, els } = o;
  els.box.classList.add("pmbox");
  const host = document.createElement("div");
  host.className = "pdfm pm2";
  host.innerHTML = '<div class="stage"><div class="tag"></div><div class="win"><div class="pin"></div></div><div class="dim"></div><div class="lay"></div></div><button type="button" class="pm2-reveal" data-nostage hidden>답 보기</button>';
  els.box.insertBefore(host, els.box.firstChild);
  const stageEl = host.querySelector(".stage") as HTMLElement;
  const tagEl = host.querySelector(".tag") as HTMLElement;
  const revealBtn = host.querySelector(".pm2-reveal") as HTMLButtonElement;
  const script = o.pdfm.script as unknown as PdfmScript;
  // 첫 객관식은 편의 확인 문제(목록·복습)로 남긴다. 둘째부터는 한 편 숏폼처럼 문제째 따로 남겨(film.loose) 복습에 넣는다:
  // 키 = "q"+시리즈 id, 번호 = 편×10+문제 순서 (시리즈 번호 규칙 안: 편은 100 미만). 넘긴 문제·틀린 문제 모두 같은 규칙
  const qs = quizzesOf(script);
  const firstQ = String(qs[0]?.q || "");
  const xsid = ("q" + sid).replace(/[^a-z0-9]/g, "").slice(0, 24);
  const done = new Set<object>();
  const keep = (g: Gate, ok: boolean) => {
    if (done.has(g)) return;
    done.add(g);
    const gq = String(g.q || "");
    const j = qs.findIndex((x) => String(x.q || "") === gq);
    if (!firstQ || j === 0) {
      const prev = seenOf(sid, k)?.quiz || [];
      markSeen(sid, k, { quiz: [ok, ...prev.slice(1)] });
      recordReview(sid, k, ok, false);
      return;
    }
    const x = qs[j];
    if (!x || !Array.isArray(x.choices) || !Number.isInteger(x.answer) || k >= 100) return;
    recordLoose(xsid, k * 10 + j, { q: gq, choices: x.choices.map(String), answer: x.answer as number, why: x.why ? String(x.why) : undefined, title: `${titleOf(sid, k)} · 문제 ${j + 1}` }, ok);
  };
  let waiting: Gate | null = null;
  let revealT = 0;
  const pl = createPlayer({
    pin: host.querySelector(".pin") as HTMLElement,
    lay: host.querySelector(".lay") as HTMLElement,
    dim: host.querySelector(".dim") as HTMLElement,
    onAnswer: (ok: boolean, g: object) => {
      keep(g as Gate, ok);
      showFlash(ok ? "check" : "close");
      try {
        navigator.vibrate?.(ok ? 15 : [20, 40, 20]);
      } catch {
        /* 진동 없음 */
      }
      if (waiting === g) unwait(true);
    },
  });
  let alive = true;
  let raf = 0;
  let info: FilmInfo | null = null;
  let speed = getPrefs().speed || 1;
  let t = 0;
  let baseT = 0;
  let baseNow = 0;
  let started = false;
  let playing = false;
  let ended = false;
  let beat = -1;
  let userPaused = false;
  let flash: PlayerView["flash"] = null;
  let fills: HTMLElement[] = [];
  let endScrub: (() => void) | null = null;
  let view = EMPTY_VIEW;
  let suspended = false;
  let suspendResume = false;
  let heldPause = false;

  const emit = () => {
    const v: PlayerView = { info, started, playing, ended, hold: !!waiting, ask: null, beat, menu: null, flash };
    if ((Object.keys(v) as (keyof PlayerView)[]).every((key) => v[key] === view[key])) return;
    view = v;
    if (alive) o.onView(v);
  };

  function fit() {
    const r = els.wrap.getBoundingClientRect();
    const w = Math.max(120, Math.min(r.width - 16, (r.height * 9) / 16));
    els.box.style.width = w + "px";
    els.box.style.height = (w * 16) / 9 + "px";
    stageEl.style.transform = `scale(${w / 1080})`;
  }
  function paint() {
    if (!info) return;
    const B = info.beats;
    const at = started ? t : 0;
    let i = -1;
    if (started) for (let j = 0; j < B.length; j++) if (B[j].t0 <= at + 1e-3) i = j;
    beat = i;
    if (fills.length === B.length)
      for (let j = 0; j < B.length; j++) {
        const [s0, s1] = spanOf(info, j);
        fills[j].style.width = (clamp((at - s0) / (s1 - s0), 0, 1) * 100).toFixed(1) + "%";
      }
    const left = "-" + fmtT(Math.max(0, info.dur - at));
    if (els.time.textContent !== left) els.time.textContent = left;
    els.segs.setAttribute("aria-valuenow", String(Math.round(at)));
    els.segs.setAttribute("aria-valuetext", fmtT(at) + " / " + fmtT(info.dur));
  }
  const draw = () => {
    if (!info) return;
    pl.draw(Math.min(t, info.dur - 0.001) * speed);
    paint();
  };

  // ── 퀴즈 기다리기: 화면에 있고 멈추지 않은 동안 10초가 지나면 "답 보기" ──
  function armReveal() {
    window.clearTimeout(revealT);
    if (!waiting || suspended || !alive) return;
    revealT = window.setTimeout(() => {
      if (waiting && !suspended && alive) revealBtn.hidden = false;
    }, REVEAL_MS);
  }
  function wait(g: Gate) {
    if (waiting !== g) {
      waiting = g;
      revealBtn.hidden = true;
      armReveal();
    }
    halt();
    draw();
    emit();
  }
  function unwait(go: boolean) {
    waiting = null;
    window.clearTimeout(revealT);
    revealBtn.hidden = true;
    if (go && !userPaused) play();
    else emit();
  }
  revealBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const g = waiting;
    if (!g) return;
    // 보기 번호가 아닌 값: 정답 칸과 해설이 같이 보이고 "내 답"은 없다. 넘긴 문제는 틀린 문제와 똑같이 남긴다
    g.picked = 99;
    keep(g, false);
    showFlash("next");
    unwait(true);
  });

  function halt() {
    playing = false;
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function pause(byUser: boolean) {
    halt();
    if (byUser) userPaused = true;
    emit();
  }
  function play() {
    if (!info || !alive) return;
    if (ended || t >= info.dur - 0.02) {
      t = 0;
      ended = false;
      pl.reset();
      done.clear();
    }
    started = true;
    userPaused = false;
    playing = true;
    baseT = t;
    baseNow = now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
    emit();
  }
  function tick() {
    if (!playing || !info) return;
    const nt = Math.min(info.dur, baseT + (now() - baseNow) / 1000);
    const g = pl.gate(t * speed, nt * speed) as Gate | null;
    if (g) {
      t = g.t / speed;
      wait(g);
      return;
    }
    if (nt >= info.dur) {
      t = info.dur;
      draw();
      finish();
      return;
    }
    t = nt;
    draw();
    if (beat !== view.beat) emit();
    raf = requestAnimationFrame(tick);
  }
  function showFlash(name: IconName) {
    flash = { name, n: (flash ? flash.n : 0) + 1 };
    emit();
  }
  function toggle() {
    if (playing) {
      pause(true);
      showFlash("pause");
    } else {
      play();
      showFlash("play");
    }
  }
  function seekTo(nt: number) {
    if (!info) return;
    t = clamp(nt, 0, info.dur);
    ended = false;
    started = true;
    if (waiting) unwait(false);
    if (t >= info.dur - 0.01) {
      halt();
      draw();
      finish();
      return;
    }
    if (!userPaused) play();
    else {
      halt();
      draw();
      emit();
    }
  }
  function jump(d: number) {
    if (!info) return;
    const B = info.beats;
    let i = 0;
    for (let j = 0; j < B.length; j++) if (B[j].t0 <= t + 1e-3) i = j;
    showFlash(d < 0 ? "prev" : "next");
    seekTo(d < 0 ? (t - B[i].t0 > 1 ? B[i].t0 : B[Math.max(0, i - 1)].t0) : i >= B.length - 1 ? info.dur : B[i + 1].t0);
  }
  function finish() {
    if (!info) return;
    halt();
    ended = true;
    pl.draw(info.DUR - 0.001);
    paint();
    markSeen(sid, k, { done: true, at: Date.now() });
    emit();
  }

  function onStage(clientX: number) {
    if (!info || suspended) return;
    if (!started) {
      play();
      return;
    }
    const r = els.box.getBoundingClientRect();
    const x = (clientX - r.left) / r.width;
    if (x < 0.26) jump(-1);
    else if (x > 0.74) jump(1);
    else toggle();
  }
  function scrubStart(e: PointerEvent) {
    if (!info || endScrub) return;
    e.preventDefault();
    const segs = els.segs;
    try {
      segs.setPointerCapture(e.pointerId);
    } catch {
      /* 붙잡지 못해도 끌기는 된다 */
    }
    const was = playing || (started && !userPaused && !ended) || !started || !!waiting;
    halt();
    const mv = (ev: PointerEvent) => {
      if (!info) return;
      const r = segs.getBoundingClientRect();
      t = clamp((ev.clientX - r.left) / r.width, 0, 1) * info.dur;
      started = true;
      ended = false;
      draw();
      emit();
    };
    const off = () => {
      segs.removeEventListener("pointermove", mv);
      segs.removeEventListener("pointerup", up);
      segs.removeEventListener("pointercancel", up);
      endScrub = null;
    };
    const up = () => {
      off();
      userPaused = !was;
      seekTo(t);
    };
    segs.addEventListener("pointermove", mv);
    segs.addEventListener("pointerup", up);
    segs.addEventListener("pointercancel", up);
    endScrub = off;
    mv(e);
  }
  function onKey(e: KeyboardEvent) {
    if (suspended || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.key === "Escape") {
      o.onClose();
      return;
    }
    if (!info || ended) return;
    const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
    if ((tag === "BUTTON" || tag === "A") && (e.key === " " || e.key === "Enter")) return;
    if (e.key === " " || e.key === "k") {
      e.preventDefault();
      if (!started) play();
      else toggle();
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      jump(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      jump(1);
    }
  }
  const onVis = () => {
    if (document.hidden && playing) pause(false);
  };

  /** 장면 눈금을 싣는다 (속도가 바뀌면 같은 자리에서 다시). beat마다 원문 쪽(pages)도 싣는다: 피드의 "원문 p.N" */
  let raw: { t0: number; dur: number; say: string; pages?: number[] }[] = [];
  let DUR = 0;
  let warn: string[] = [];
  function setInfo() {
    const B = raw.map((b) => ({ t0: b.t0 / speed, dur: b.dur / speed, say: b.say, ...(b.pages ? { pages: b.pages } : {}) }));
    const dur = DUR / speed;
    info = { dur, DUR, speed, skin: "pdfm", beats: B, T: [0, ...B.map((b) => b.t0), dur], hook: { t0: 0, len: 0 }, end: { t0: dur }, asks: [], warn };
  }

  els.segs.setAttribute("aria-valuenow", "0");
  const ro = new ResizeObserver(fit);
  ro.observe(els.wrap);
  fit();
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", onVis);
  const pm = pdfmOf(sid);
  void (pm ? episodePages(pm.doc, o.pdfm.pages) : Promise.resolve(null)).then((pages) => {
    if (!alive) return;
    if (!pages) {
      host.insertAdjacentHTML("beforeend", '<div class="pm-missing">이 기기에서 원본 PDF 쪽을 찾지 못했어요.<br>자료를 다시 올리면 볼 수 있어요.</div>');
      return;
    }
    // 영상 위 꼬리표: 몇 번째 편인지 ("2/6편") · 원문 쪽
    const badge = epLabel(sid, k).split(" · ")[0] || "";
    const ps = o.pdfm.pages;
    tagEl.textContent = [badge, `원문 PDF p.${ps[0]}${ps.length > 1 ? "~" + ps[ps.length - 1] : ""}`].filter(Boolean).join(" · ");
    let r: Built;
    try {
      r = pl.build(pages, script) as Built;
    } catch (e) {
      console.warn("[film pdfm2] 조립 실패", sid, k, e);
      r = { T: 0, log: [] };
    }
    // 영상 속 퀴즈 칸의 누름은 피드 무대의 손짓이 아니다
    host.querySelectorAll(".quiz").forEach((q) => q.setAttribute("data-nostage", ""));
    const sc = r.scenes || [];
    if (!sc.length || r.T < 1) {
      host.insertAdjacentHTML("beforeend", '<div class="pm-missing">이 편의 장면을 그리지 못했어요.<br>목록에서 다시 만들어 주세요.</div>');
      return;
    }
    DUR = r.T;
    warn = r.log;
    const hook = String((script.scenes || []).find((x) => x && x.type === "intro")?.hook || "");
    raw = sc.map((x, i) => ({ t0: x.t0, dur: (i + 1 < sc.length ? sc[i + 1].t0 : r.T) - x.t0, say: x.type === "intro" ? hook : "", ...(x.pages?.length ? { pages: x.pages } : {}) }));
    if (raw[0].t0 > 0.01) raw[0] = { ...raw[0], dur: raw[0].dur + raw[0].t0, t0: 0 };
    setInfo();
    o.onBuilt?.({ pages, coverage: covOf(r.coverage, r.coverageBy) });
    pl.draw(0);
    emit();
  });

  return {
    play,
    playPause() {
      if (!started) play();
      else toggle();
    },
    onStage: (x) => onStage(x),
    pressHold(on) {
      if (!info || ended || suspended) return;
      if (on) {
        if (!playing) return;
        heldPause = true;
        pause(false);
      } else if (heldPause) {
        heldPause = false;
        if (!userPaused) play();
      }
    },
    suspend(on) {
      if (on === suspended) return;
      suspended = on;
      if (on) {
        window.clearTimeout(revealT);
        suspendResume = playing;
        if (playing) pause(false);
        return;
      }
      if (waiting && revealBtn.hidden) armReveal();
      const again = suspendResume;
      suspendResume = false;
      if (again && info && !ended && !userPaused) play();
    },
    skip(sec, quiet = false) {
      if (!info) return;
      if (!quiet) showFlash(sec < 0 ? "prev" : "next");
      seekTo(t + sec);
    },
    answer() {},
    scrubStart,
    toggleMenu() {},
    pick(change: Partial<Prefs>) {
      if (change.speed && info) {
        const inner = t * speed;
        setPrefs({ speed: change.speed });
        speed = change.speed;
        setInfo();
        t = clamp(inner / speed, 0, info.dur);
        if (playing) play();
        else draw();
        emit();
      } else if (Object.keys(change).length) setPrefs(change);
    },
    toggleSound() {
      setPrefs({ sound: !getPrefs().sound });
    },
    replay() {
      t = 0;
      ended = false;
      pl.reset();
      done.clear();
      play();
    },
    refreshFills() {
      fills = Array.from(els.segs.querySelectorAll<HTMLElement>(":scope > .seg > i"));
      paint();
    },
    destroy() {
      alive = false;
      halt();
      window.clearTimeout(revealT);
      endScrub?.();
      ro.disconnect();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
      pl.clear();
      host.remove();
      els.box.classList.remove("pmbox");
    },
  };
}
