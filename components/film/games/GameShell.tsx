"use client";
// 기다리는 동안의 게임 틀 (design-final §4.2 "Shell"). 진행은 lib/film/progress.ts 하나만 읽는다.
// 거리 막대 = 만들기 %, 뒤 배경 = 내 자료 쪽 그림, 최고 점수는 이 브라우저에만 (localStorage, 막혀 있어도 된다).
// 쪽 그림을 다 그린 뒤(읽기 단계가 끝난 뒤) 1.5초 "준비"를 세고 달린다. 화면이 숨으면 멈춘다. 소리는 없다.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useProgress } from "@/lib/film/progress";
import { ensurePage } from "@/lib/film/pages";
import { pagesIn } from "@/lib/film/plan";
import { useDraft } from "../makeDraft";
import { buildGates, GateDeck } from "./clues";
import { Runner, type RunnerEvent } from "./Runner";
import "./games.css";

const BEST_KEY = "film.runner.best";
const COUNT_MS = 1500;
const THUMB_H = 72;
const MAX_THUMBS = 6;

type Phase = "wait" | "count" | "run" | "over" | "finish";

function readBest(): number {
  try {
    const v = Number(window.localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
  } catch {
    return 0;
  }
}
function saveBest(n: number): void {
  try {
    window.localStorage.setItem(BEST_KEY, String(n));
  } catch {
    // 저장이 막혀 있으면 이번 화면에서만 기억한다
  }
}

/** 쪽 그림을 배경용으로 작게 줄여 둔다 (매 프레임 큰 그림을 줄이지 않게) */
async function thumbOf(doc: string, n: number): Promise<HTMLCanvasElement | null> {
  const img = await ensurePage(doc, n);
  if (!img) return null;
  try {
    const bmp = await createImageBitmap(img.blob);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const h = Math.round(THUMB_H * dpr);
    const w = Math.max(1, Math.round((bmp.width / bmp.height) * h));
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    return cv;
  } catch {
    return null;
  }
}

function useReducedMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setOn(mq.matches);
    const fn = () => setOn(mq.matches);
    mq.addEventListener?.("change", fn);
    return () => mq.removeEventListener?.("change", fn);
  }, []);
  return on;
}

/** 화면에 보이는지 (탭이 숨었거나 스크롤해서 게임이 안 보이면 false) */
function useShown(el: RefObject<HTMLElement | null>): boolean {
  const [tab, setTab] = useState(true);
  const [view, setView] = useState(true);
  useEffect(() => {
    const fn = () => setTab(document.visibilityState !== "hidden");
    fn();
    document.addEventListener("visibilitychange", fn);
    return () => document.removeEventListener("visibilitychange", fn);
  }, []);
  useEffect(() => {
    const node = el.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setView(e.isIntersecting), { threshold: 0.3 });
    io.observe(node);
    return () => io.disconnect();
  }, [el]);
  return tab && view;
}

export function GameShell() {
  const p = useProgress();
  const d = useDraft();
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const shown = useShown(box);

  const [phase, setPhase] = useState<Phase>("wait");
  const [round, setRound] = useState(0);
  // phones get "탭해서 점프"; a keyboard gets the keys
  const [touch, setTouch] = useState(true);
  useEffect(() => {
    try {
      setTouch(window.matchMedia("(pointer: coarse)").matches);
    } catch {}
  }, []);
  const [rest, setRest] = useState(false);
  const [coins, setCoins] = useState(0);
  const [best, setBest] = useState(0);
  const [score, setScore] = useState(0);
  const [clue, setClue] = useState("");
  const [say, setSay] = useState<{ text: string; ok: boolean } | null>(null);
  const [thumbs, setThumbs] = useState<readonly HTMLCanvasElement[]>([]);

  useEffect(() => setBest(readBest()), []);

  // ── 관문: 고른 쪽의 글 + 찾은 개념 이름 (개념이 늘 때마다 다시 만든다) ──
  const deck = useRef(new GateDeck()).current;
  const pages = useMemo(() => {
    const want = pagesIn(d.range);
    return (d.pages || []).filter((pg) => !want.size || want.has(pg.n));
  }, [d.pages, d.range]);
  const textPages = useMemo(() => (pages.length ? pages : d.paste.trim() ? [{ n: 1, text: d.paste }] : []), [pages, d.paste]);
  useEffect(() => {
    deck.set(buildGates(textPages, p.terms));
  }, [deck, textPages, p.terms]);

  // ── 시작: 읽기(쪽 그림 그리기)가 끝난 뒤 1.5초 준비 ──
  const readDone = p.stage !== "idle" && p.stage !== "read";
  useEffect(() => {
    if (phase !== "wait" || !readDone || p.stage === "done") return;
    setPhase("count");
  }, [phase, readDone, p.stage]);
  useEffect(() => {
    if (phase !== "count" || !shown) return;
    const id = window.setTimeout(() => setPhase("run"), reduced ? 600 : COUNT_MS);
    return () => window.clearTimeout(id);
  }, [phase, shown, reduced, round]);

  // ── 배경 쪽 그림: 그림 쪽·수식 쪽은 읽기 단계에서 이미 그려 두었다 ──
  useEffect(() => {
    if (!readDone || !d.doc || !d.kinds) return;
    const doc = d.doc;
    const want = pagesIn(d.range);
    const ns = d.kinds
      .filter((k) => (k.kind === "figure" || k.kind === "formula") && (!want.size || want.has(k.n)))
      .sort((a, b) => (a.kind === b.kind ? a.n - b.n : a.kind === "figure" ? -1 : 1))
      .slice(0, MAX_THUMBS)
      .map((k) => k.n);
    if (!ns.length) return;
    let alive = true;
    void (async () => {
      const out: HTMLCanvasElement[] = [];
      for (const n of ns) {
        const t = await thumbOf(doc, n);
        if (!alive) return;
        if (t) out.push(t);
      }
      if (out.length) setThumbs(out);
    })();
    return () => {
      alive = false;
    };
  }, [readDone, d.doc, d.kinds, d.range]);

  // ── 게임에서 온 알림 ──
  const sayTimer = useRef(0);
  const flash = useCallback((text: string, ok: boolean, ms: number) => {
    setSay({ text, ok });
    window.clearTimeout(sayTimer.current);
    sayTimer.current = window.setTimeout(() => setSay(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(sayTimer.current), []);

  const finishRun = useCallback((s: number) => {
    setScore(s);
    setBest((b) => {
      if (s > b) {
        saveBest(s);
        return s;
      }
      return b;
    });
  }, []);

  const onEvent = useCallback(
    (e: RunnerEvent) => {
      switch (e.type) {
        case "clue":
          setClue(e.gate.clue);
          break;
        case "gate":
          setClue("");
          if (!e.gate.wrong) flash(e.ok ? "개념 하나 주웠어요 +1" : "다음 개념을 주워 봐요", e.ok, 1000);
          else if (e.ok) flash("맞아요 +3", true, 1000);
          else flash(`정답은 ${e.gate.right}예요`, false, 1000);
          break;
        case "coins":
          setCoins(e.coins);
          break;
        case "hit":
          break;
        case "over":
          finishRun(e.score);
          setClue("");
          setPhase("over");
          break;
        case "finish":
          finishRun(e.score);
          setClue("");
          setPhase("finish");
          break;
      }
    },
    [finishRun, flash],
  );

  const again = () => {
    setCoins(0);
    setClue("");
    setSay(null);
    setRound((r) => r + 1);
    setPhase("count");
  };

  const stopped = p.stage === "paused" || p.stage === "error";
  const running = phase === "run" && shown && !rest && !stopped;
  const pct = Math.max(0, Math.min(100, Math.round(p.pct)));

  let veil: ReactNode = null;
  if (phase === "wait")
    veil = p.stage === "done" ? <b>다 만들었어요</b> : (
      <>
        <b>자료를 읽는 동안 잠깐만요</b>
        <span>다 읽으면 개념 러너가 시작돼요</span>
      </>
    );
  else if (phase === "count") veil = <b className="runner-count">준비</b>;
  else if (phase === "over")
    veil = (
      <>
        <b>{`괜찮아요! 점수 ${score}`}</b>
        <span>{score >= best && score > 0 ? "최고 점수예요" : `최고 점수 ${best}`}</span>
        {p.stage !== "done" ? (
          <button type="button" className="runner-btn" onClick={again}>
            다시 달리기
          </button>
        ) : null}
      </>
    );
  else if (phase === "finish")
    veil = (
      <>
        <b>결승선! 다 만들었어요</b>
        <span>{`점수 ${score} · 최고 ${best}`}</span>
      </>
    );
  else if (stopped) veil = <b>만들기가 멈춰서 게임도 쉬어요</b>;
  else if (rest)
    veil = (
      <button type="button" className="runner-btn" onClick={() => setRest(false)}>
        계속 달리기
      </button>
    );

  return (
    <div className="runner" ref={box}>
      <div className="runner-hud">
        <div className="runner-meter" aria-label={`만들기 ${pct}%`}>
          <i style={{ transform: `scaleX(${pct / 100})` }} />
          <span className="runner-flag" style={{ left: `${pct}%` }} aria-hidden="true" />
        </div>
        <span className="runner-stat">{`${pct}%`}</span>
        <span className="runner-stat">
          <span className="runner-coin" aria-hidden="true" />
          {coins}
        </span>
        <span className="runner-stat dim">{`최고 ${best}`}</span>
        {phase === "run" && !stopped ? (
          <button type="button" className="runner-rest" onClick={() => setRest((r) => !r)} aria-pressed={rest}>
            {rest ? "계속" : "쉬기"}
          </button>
        ) : null}
      </div>
      <div className="runner-stage">
        <Runner key={round} running={running} pace={reduced ? 0.7 : 1} shake={!reduced} finish={p.stage === "done"} thumbs={thumbs} deck={deck} onEvent={onEvent} />
        <div className="runner-say" aria-live="polite">
          {clue ? <span className="runner-clue">{clue}</span> : say ? <span className={say.ok ? "runner-ok" : "runner-no"}>{say.text}</span> : null}
        </div>
        {veil ? <div className="runner-veil">{veil}</div> : null}
      </div>
      <p className="runner-hint">{touch ? "탭해서 점프 · 위아래로 밀어 답이 있는 줄로 가요" : "스페이스로 점프 · ↑↓로 답이 있는 줄로 가요"}</p>
    </div>
  );
}

export default GameShell;
