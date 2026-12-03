"use client";
// 원본 PDF 모션그래픽 편의 재생기. 피드의 다른 편과 같은 PlayerApi / PlayerView 를 따른다:
// 재생 막대의 칸(장면마다), 꾹 누르면 멈춤, 왼쪽 두 번 탭 5초 전, 끌어서 옮기기, 끝나면 다음 장으로.
import type { FilmInfo } from "@/lib/film";
import { epLabel, getPrefs, markSeen, pdfmOf, setPrefs, type Prefs } from "@/lib/film/store";
import { hiresUrl, pageTextsOf } from "@/lib/film/pages";
import { wordsOf, type PdfmPage, type PdfmShort } from "@/lib/film/pdfm";
import { EMPTY_VIEW, spanOf, type PlayerApi, type PlayerEls, type PlayerView } from "../PlayerEngine";
import { fmtT } from "../format";
import type { IconName } from "../icons";
import { createStage } from "./stage";
import "./pdfm.css";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

/** 편에 쓸 쪽들: 큰 쪽 그림과 단어 자리 (대본의 번호와 같은 순서) */
export async function loadPdfmPages(doc: string, pages: number[]): Promise<Record<number, PdfmPage>> {
  const texts = await pageTextsOf(doc);
  const out: Record<number, PdfmPage> = {};
  for (const n of pages) {
    const img = await hiresUrl(doc, n);
    if (!img) continue;
    const h = (1000 * img.h) / img.w;
    out[n] = { img: img.url, w: 1000, h, words: wordsOf(texts[n] || [], img.h / img.w) };
  }
  return out;
}

export function createPdfmPlayer(o: { sid: string; k: number; pdfm: PdfmShort; els: PlayerEls; onView: (v: PlayerView) => void; onClose: () => void }): PlayerApi {
  const { sid, k, els } = o;
  els.box.classList.add("pmbox");
  const host = document.createElement("div");
  host.className = "pm-host";
  els.box.insertBefore(host, els.box.firstChild);
  const stage = createStage(host);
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
    const v: PlayerView = { info, started, playing, ended, hold: false, ask: null, beat, menu: null, flash };
    if ((Object.keys(v) as (keyof PlayerView)[]).every((key) => v[key] === view[key])) return;
    view = v;
    if (alive) o.onView(v);
  };

  function fit() {
    const r = els.wrap.getBoundingClientRect();
    const w = Math.max(120, Math.min(r.width - 16, (r.height * 9) / 16));
    els.box.style.width = w + "px";
    els.box.style.height = (w * 16) / 9 + "px";
    host.style.setProperty("--pm-s", String(w / 1080));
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
    stage.draw(Math.min(t, info.dur - 0.001) * speed);
    paint();
  };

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
    const nt = baseT + (now() - baseNow) / 1000;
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
    stage.draw(info.dur * speed - 0.001);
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
    const was = playing || (started && !userPaused && !ended) || !started;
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

  /** 대본을 싣는다 (속도가 바뀌면 같은 자리에서 다시) */
  function setInfo(T: number, beats: { t0: number; dur: number; say: string }[], warn: string[]) {
    const B = beats.map((b) => ({ t0: b.t0 / speed, dur: b.dur / speed, say: b.say }));
    const dur = T / speed;
    info = { dur, DUR: T, speed, skin: "pdfm", beats: B, T: [0, ...B.map((b) => b.t0), dur], hook: { t0: 0, len: 0 }, end: { t0: dur }, asks: [], warn };
  }

  els.segs.setAttribute("aria-valuenow", "0");
  const ro = new ResizeObserver(fit);
  ro.observe(els.wrap);
  fit();
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", onVis);
  const pm = pdfmOf(sid);
  void (pm ? loadPdfmPages(pm.doc, o.pdfm.pages) : Promise.resolve({} as Record<number, PdfmPage>)).then((pages) => {
    if (!alive) return;
    if (!Object.keys(pages).length) {
      host.innerHTML = '<div class="pm-missing">이 기기에서 원본 PDF 쪽 그림을 찾지 못했어요.<br>자료를 다시 올리면 볼 수 있어요.</div>';
      return;
    }
    // 영상 안에도 몇 번째 편인지 ("2/6편")
    const r = stage.build(pages, o.pdfm.script, { badge: epLabel(sid, k).split(" · ")[0] || undefined });
    if (r.log.length) console.info("[film pdfm] 뺀 장면", sid, k, r.log);
    if (!r.beats.length) {
      host.innerHTML = '<div class="pm-missing">이 편의 장면을 그리지 못했어요.<br>목록에서 다시 만들어 주세요.</div>';
      return;
    }
    setInfo(r.T, r.beats, r.log);
    stage.draw(0);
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
        suspendResume = playing;
        if (playing) pause(false);
        return;
      }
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
        const beats = info.beats.map((b) => ({ t0: b.t0 * info!.speed, dur: b.dur * info!.speed, say: b.say }));
        setInfo(info.DUR, beats, info.warn);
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
      play();
    },
    refreshFills() {
      fills = Array.from(els.segs.querySelectorAll<HTMLElement>(":scope > .seg > i"));
      paint();
    },
    destroy() {
      alive = false;
      halt();
      endScrub?.();
      ro.disconnect();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
      stage.destroy();
      host.remove();
      els.box.classList.remove("pmbox");
    },
  };
}
