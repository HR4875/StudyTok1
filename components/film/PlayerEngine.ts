"use client";
// 재생기의 움직이는 부분. 매 프레임 하는 일(그리기, 진행 막대, 시각)은 React를 거치지 않고 DOM에 바로 쓰고,
// 드물게 바뀌는 것(시작했는지, 멈췄는지, 끝났는지, 열린 메뉴)만 onView로 알린다.
import { createDirector, W, H, type AskRect, type FilmInfo, type Script } from "@/lib/film";
import { BRAND, getPrefs, getSeries, markSeen, setPrefs, setShortSkin, skinFor, type Prefs } from "@/lib/film/store";
import { isV2 } from "@/lib/film/core";
import { barsFor } from "@/lib/film/skins";
import { fmtT } from "./format";
import type { IconName } from "./icons";
import { releasePlayback } from "@/lib/iosAudio";
import { blip, bufferOf, createVoice, forgetBuffer, openAudio, prepareBuffer } from "./PlayerAudio";

export type PlayerMenu = "skin" | "speed" | null;

/** 답을 기다리는 영상 속 질문. 그림은 무대(SVG)가 그리고, 누르기와 초점은 이 정보로 만든 진짜 단추가 받는다 */
export interface AskView {
  n: number;
  q: string;
  choices: string[];
  /** 보기 단추의 자리 (무대 좌표 1080×1920) */
  rects: AskRect[];
}

export interface PlayerView {
  info: FilmInfo | null;
  started: boolean;
  playing: boolean;
  ended: boolean;
  /** 영상 속 질문에서 답을 기다리는 중 */
  hold: boolean;
  /** 기다리는 질문 (hold일 때만) */
  ask: AskView | null;
  /** 지금 장면 (0부터, 시작 전에는 -1). 장면의 문장을 글로도 알리는 데 쓴다 */
  beat: number;
  menu: PlayerMenu;
  /** 화면 가운데에 잠깐 뜨는 표시. n이 바뀔 때마다 다시 뜬다 */
  flash: { name: IconName; n: number } | null;
}

/** 진행 막대에서 j번째 장면이 맡는 구간(초). 맨 앞의 제목 훅은 첫 장면에, 맨 끝의 끝 카드는 마지막 장면에 붙여서 막대가 영상 전체 길이를 빈틈없이 덮는다. */
export const spanOf = (info: FilmInfo, j: number): [number, number] => [j === 0 ? 0 : info.beats[j].t0, j === info.beats.length - 1 ? info.dur : info.beats[j + 1].t0];

export const EMPTY_VIEW: PlayerView = { info: null, started: false, playing: false, ended: false, hold: false, ask: null, beat: -1, menu: null, flash: null };

export interface PlayerEls {
  svg: SVGSVGElement;
  wrap: HTMLDivElement;
  box: HTMLDivElement;
  segs: HTMLDivElement;
  time: HTMLSpanElement;
}

export interface PlayerApi {
  play(): void;
  /** 재생 단추: 시작 전이면 시작, 아니면 멈춤과 재생을 오간다 */
  playPause(): void;
  onStage(clientX: number, clientY: number): void;
  /** 화면을 길게 누르는 동안 멈추고, 떼면 이어서 튼다 */
  pressHold(on: boolean): void;
  /** v2: 원문·쉽게 풀어보기 시트가 떠 있는 동안 멈추고 글쇠도 받지 않는다. 닫히면 멈추기 전에 돌던 경우만 이어서 튼다 */
  suspend(on: boolean): void;
  /** 몇 초 앞(-)이나 뒤(+)로 옮긴다 (왼쪽 두 번 탭: 5초 전) */
  skip(sec: number, quiet?: boolean): void;
  /** 기다리는 질문 n에 choice(0부터)로 답한다 */
  answer(n: number, choice: number): void;
  scrubStart(e: PointerEvent): void;
  toggleMenu(kind: "skin" | "speed"): void;
  pick(change: Partial<Prefs>): void;
  toggleSound(): void;
  replay(): void;
  /** 진행 막대의 칸이 새로 그려진 뒤 부른다 */
  refreshFills(): void;
  destroy(): void;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

/** 표지와 정지 화면에 쓸 시각: 질문 바로 앞, 질문이 없으면 그림이 가장 많이 찬 무렵 */
export const posterTime = (info: FilmInfo): number => {
  const a = info.asks[0];
  return clamp(a ? info.beats[a.beat].t0 - 0.6 : info.dur * 0.62, 0, Math.max(0, info.dur - 0.5));
};

/** v2로 만든 편인가 (§1.6: 막대는 평평하게). 대본에 v2 표기가 있거나, 시리즈가 1단계 목록(ledger)으로 만들어졌다 */
export const isV2Short = (sid: string, script: Script): boolean => isV2(script) || !!getSeries(sid)?.plan?.ledger;

const loadOpts = (sid: string, k: number, script: Script) => {
  const p = getPrefs();
  const skin = skinFor(sid, k);
  return { skin, speed: p.speed, interactive: true, fancy: true, brand: BRAND, bars: barsFor(skin, isV2Short(sid, script)) };
};

export function createPlayer(o: { sid: string; k: number; script: Script; els: PlayerEls; onView: (v: PlayerView) => void; onClose: () => void }): PlayerApi {
  const { sid, k, script, els } = o;
  const dir = createDirector(els.svg, { fancy: true, interactive: true });
  const voice = createVoice();
  let alive = true;
  let raf = 0;
  let info: FilmInfo | null = null;
  // t는 재생 시각(초). 재생 중에는 baseT와 baseNow에서 계산한다
  let t = 0;
  let baseT = 0;
  let baseNow = 0;
  let started = false;
  let playing = false;
  let ended = false;
  let hold = false;
  let ask: AskView | null = null;
  let beat = -1;
  let userPaused = false;
  let answers: Record<number, number> = {};
  let askRight: boolean | null = null;
  let menu: PlayerMenu = null;
  let flash: PlayerView["flash"] = null;
  // 대본을 싣는 중에는 입력을 받지 않는다 (엔진의 시간표가 반쯤 바뀐 상태라서)
  let loading = true;
  let loadSeq = 0;
  let resumeAfter = false;
  let waitKey = "";
  let fills: HTMLElement[] = [];
  let endScrub: (() => void) | null = null;
  let view = EMPTY_VIEW;
  // 시트(원문·쉽게 풀어보기)가 떠 있는 동안: 입력을 받지 않고, 닫히면 돌던 경우만 이어서 튼다
  let suspended = false;
  let suspendResume = false;

  /** 답을 기다리는 질문. 같은 질문이면 같은 것을 돌려준다 (화면을 다시 그리지 않게) */
  function askNow(): AskView | null {
    if (!hold || ended || !info) return null;
    const p = dir.pendingAsk(t);
    if (!p) return null;
    if (ask && ask.n === p.n) return ask;
    const a = info.asks.find((x) => x.n === p.n);
    return a ? { n: p.n, q: info.beats[a.beat]?.say ?? "", choices: a.choices, rects: p.rects } : null;
  }
  const emit = () => {
    ask = askNow();
    const v: PlayerView = { info, started, playing, ended, hold, ask, beat, menu, flash };
    if ((Object.keys(v) as (keyof PlayerView)[]).every((key) => v[key] === view[key])) return;
    view = v;
    if (alive) o.onView(v);
  };

  // ---------- 그리기 ----------
  function fit() {
    const r = els.wrap.getBoundingClientRect();
    const w = Math.max(120, Math.min(r.width - 16, (r.height * 9) / 16));
    els.box.style.width = w + "px";
    els.box.style.height = (w * 16) / 9 + "px";
  }
  function paint() {
    if (!info) return;
    const B = info.beats;
    const at = started ? t : 0;
    let i = -1;
    if (started) for (let j = 0; j < B.length; j++) if (B[j].t0 <= at + 1e-3) i = j;
    beat = i;
    if (fills.length === B.length) for (let i = 0; i < B.length; i++) { const [s0, s1] = spanOf(info, i); fills[i].style.width = (clamp((at - s0) / (s1 - s0), 0, 1) * 100).toFixed(1) + "%"; }
    const text = fmtT(at) + " / " + fmtT(info.dur);
    // 보이는 글자는 남은 시간 하나만 (12/1 재생바 A안). 화면 낭독기는 전체 시간을 읽는다
    const left = "-" + fmtT(Math.max(0, info.dur - at));
    if (els.time.textContent !== left) els.time.textContent = left;
    els.segs.setAttribute("aria-valuenow", String(Math.round(at)));
    els.segs.setAttribute("aria-valuetext", text);
  }
  const draw = () => {
    if (!info) return;
    dir.seek(Math.min(t, info.dur - 0.001));
    paint();
  };
  const waiting = () => {
    const p = info ? dir.pendingAsk(t) : null;
    return !!(p && t >= p.hold - 1e-6);
  };

  // ---------- 소리 ----------
  const audioKey = () => {
    const p = getPrefs();
    return `${sid}-${k}|${skinFor(sid, k)}|${p.speed}`;
  };
  function ensureAudio() {
    if (!getPrefs().sound || !info) return;
    if (!openAudio()) return;
    const key = audioKey();
    if (bufferOf(key) || waitKey === key) return;
    waitKey = key;
    void prepareBuffer(key, dir.score(), info.dur).then(() => {
      if (waitKey === key) waitKey = "";
      if (alive && playing && audioKey() === key) startAudio();
    });
  }
  function startAudio() {
    voice.stop();
    const buf = bufferOf(audioKey());
    if (!getPrefs().sound || !buf || !playing) return;
    const off = baseT + (now() - baseNow) / 1000;
    if (off >= buf.duration - 0.05) return;
    voice.start(buf, off);
  }

  // ---------- 재생 ----------
  function halt() {
    playing = false;
    cancelAnimationFrame(raf);
    raf = 0;
  }
  function pause(byUser: boolean) {
    halt();
    voice.stop();
    if (byUser) userPaused = true;
    emit();
  }
  function play() {
    if (!info || !alive || loading) return;
    if (ended || t >= info.dur - 0.02) {
      t = 0;
      ended = false;
    }
    menu = null;
    started = true;
    userPaused = false;
    if (waiting()) {
      hold = true;
      halt();
      draw();
      emit();
      return;
    }
    hold = false;
    playing = true;
    baseT = t;
    baseNow = now();
    ensureAudio();
    startAudio();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
    emit();
  }
  function tick() {
    if (!playing || !info) return;
    const prev = t;
    const nt = baseT + (now() - baseNow) / 1000;
    for (const a of info.asks) {
      if (answers[a.n] == null && prev <= a.hold && nt >= a.hold) {
        t = a.hold;
        draw();
        hold = true;
        pause(false);
        return;
      }
    }
    if (nt >= info.dur) {
      t = info.dur;
      draw();
      finish(true);
      return;
    }
    t = nt;
    draw();
    if (beat !== view.beat) emit(); // 장면이 넘어갔다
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
    } else if (!hold || !waiting()) {
      play();
      showFlash("play");
    }
  }
  function seekTo(nt: number) {
    if (!info) return;
    t = clamp(nt, 0, info.dur);
    ended = false;
    hold = false;
    started = true;
    if (t >= info.dur - 0.01) {
      halt();
      draw();
      finish(false);
      return;
    }
    if (waiting()) {
      hold = true;
      draw();
      pause(false);
      return;
    }
    if (!userPaused) play();
    else {
      halt();
      voice.stop();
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
  let heldPause = false;
  function pressHold(on: boolean) {
    if (!info || loading || ended || suspended) return;
    if (on) {
      if (!playing) return;
      heldPause = true;
      pause(false);
    } else if (heldPause) {
      heldPause = false;
      if (!userPaused && !(hold && waiting())) play();
    }
  }
  function skip(sec: number, quiet = false) {
    if (!info || loading) return;
    if (!quiet) showFlash(sec < 0 ? "prev" : "next");
    seekTo(t + sec);
  }
  function answerAsk(hit: { n: number; choice: number }) {
    const r = dir.answer(hit.n, hit.choice);
    if (!r) return;
    answers[hit.n] = hit.choice;
    if (askRight == null) askRight = r.correct;
    t = Math.max(t, r.resume);
    hold = false;
    userPaused = false;
    play();
    blip(r.correct);
  }
  function finish(natural: boolean) {
    if (!info) return;
    halt();
    // 끝까지 흘러간 배경음은 마지막 울림을 남겨 두고, 건너뛰어 끝낸 경우만 끊는다
    if (!natural) voice.stop();
    ended = true;
    hold = false;
    dir.seek(Math.max(0, info.dur - 0.001)); // 끝 화면 뒤에는 영상의 끝 카드가 남는다
    paint();
    markSeen(sid, k, { done: true, ask: askRight, at: Date.now() });
    emit();
  }

  // ---------- 입력 ----------
  function onStage(clientX: number, clientY: number) {
    if (!info || loading || suspended) return;
    if (menu) {
      menu = null;
      emit();
      return;
    }
    if (!started) {
      play();
      return;
    }
    const r = els.box.getBoundingClientRect();
    const x = ((clientX - r.left) / r.width) * W;
    const y = ((clientY - r.top) / r.height) * H;
    const hit = ended ? null : dir.hitAsk(t, x, y);
    if (hit) {
      answerAsk(hit);
      return;
    }
    if (x < W * 0.26) {
      jump(-1);
      return;
    }
    if (hold && waiting()) return; // 질문은 답을 기다린다
    if (x > W * 0.74) {
      jump(1);
      return;
    }
    toggle();
  }
  function scrubStart(e: PointerEvent) {
    if (!info || loading || endScrub) return;
    e.preventDefault();
    const segs = els.segs;
    try {
      segs.setPointerCapture(e.pointerId);
    } catch {
      /* 포인터를 붙잡지 못해도 끌기는 된다 */
    }
    const was = playing || (started && !userPaused && !ended) || !started;
    halt();
    voice.stop();
    const mv = (ev: PointerEvent) => {
      if (!info) return;
      const r = segs.getBoundingClientRect();
      t = clamp((ev.clientX - r.left) / r.width, 0, 1) * info.dur;
      started = true;
      ended = false;
      hold = false;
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
    if (suspended) return; // 글쇠는 위에 뜬 시트의 것이다 (Escape로 재생기 전체가 닫히지 않게)
    if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (e.key === "Escape") {
      if (menu) {
        menu = null;
        emit();
      } else o.onClose();
      return;
    }
    if (!info || loading) return;
    // 끝 화면이 올라와 있으면 글쇠는 끝 화면의 것이다 (스페이스로 내려 읽다가 영상이 처음부터 다시 도는 일이 없게)
    if (ended) return;
    const tag = e.target instanceof HTMLElement ? e.target.tagName : "";
    // 단추와 링크는 제 할 일을 한다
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
      if (!(hold && waiting())) jump(1);
    } else if (/^[1-4]$/.test(e.key) && !ended) {
      const p = dir.pendingAsk(t);
      const c = Number(e.key);
      if (p && c <= p.rects.length) answerAsk({ n: p.n, choice: c - 1 });
    }
  }
  function suspend(on: boolean) {
    if (on === suspended) return;
    suspended = on;
    if (on) {
      suspendResume = playing;
      if (playing) pause(false);
      return;
    }
    const again = suspendResume;
    suspendResume = false;
    if (again && info && !loading && !ended && !userPaused && !(hold && waiting())) play();
  }
  function onVis() {
    if (document.hidden && playing) pause(false);
  }

  // ---------- 디자인과 속도 ----------
  /** 대본을 다시 싣는다. 자리는 대본 자체의 시계로 지키고, 이미 한 답은 다시 넣는다 */
  async function reload(change: Partial<Prefs>): Promise<boolean> {
    // 처음 싣기가 끝나기 전에 고른 것도 받는다 (그 싣기는 버려진다)
    const was = playing || resumeAfter;
    const inner = info ? t * info.speed : 0;
    const seq = ++loadSeq;
    resumeAfter = was;
    loading = true;
    halt();
    voice.stop();
    const { skin, ...rest } = change;
    if (skin) setShortSkin(sid, k, skin);
    if (Object.keys(rest).length) setPrefs(rest);
    emit();
    let ni: FilmInfo;
    try {
      ni = await dir.load(script, loadOpts(sid, k, script));
    } catch {
      if (alive && seq === loadSeq) loading = false;
      return false;
    }
    if (!alive || seq !== loadSeq) return false;
    loading = false;
    resumeAfter = false;
    info = ni;
    for (const [n, c] of Object.entries(answers)) dir.answer(Number(n), c);
    t = clamp(inner / ni.speed, 0, ni.dur);
    if (!started) {
      dir.seek(posterTime(ni));
      paint();
    } else if (was) play();
    else {
      draw();
      if (waiting()) hold = true;
    }
    emit();
    return true;
  }

  // ---------- 시작 ----------
  els.segs.setAttribute("aria-valuenow", "0");
  const ro = new ResizeObserver(fit);
  ro.observe(els.wrap);
  fit();
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", onVis);
  const first = ++loadSeq;
  dir
    .load(script, loadOpts(sid, k, script))
    .then((ni) => {
      if (!alive || first !== loadSeq) return;
      loading = false;
      info = ni;
      dir.seek(posterTime(ni));
      emit();
    })
    .catch(() => {
      /* 싣지 못한 대본은 표지만 남는다 */
    });

  return {
    play,
    playPause() {
      if (!started) play();
      else toggle();
    },
    onStage,
    pressHold,
    suspend,
    skip,
    answer(n, choice) {
      if (!info || loading || ended) return;
      const p = dir.pendingAsk(t);
      if (p && p.n === n && choice >= 0 && choice < p.rects.length) answerAsk({ n, choice });
    },
    scrubStart,
    toggleMenu(kind) {
      menu = menu === kind ? null : kind;
      emit();
    },
    pick(change) {
      menu = null;
      emit();
      void reload(change);
    },
    toggleSound() {
      const on = !getPrefs().sound;
      setPrefs({ sound: on });
      if (on) {
        ensureAudio();
        if (playing) startAudio();
      } else {
        voice.stop();
        releasePlayback();
      }
    },
    replay() {
      t = 0;
      ended = false;
      answers = {};
      askRight = null;
      void reload({}).then((ok) => {
        if (ok) play();
      });
    },
    refreshFills() {
      fills = Array.from(els.segs.querySelectorAll<HTMLElement>(":scope > .seg > i"));
      paint();
    },
    destroy() {
      alive = false;
      halt();
      voice.stop();
      if (waitKey) forgetBuffer(waitKey);
      endScrub?.();
      ro.disconnect();
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVis);
    },
  };
}
