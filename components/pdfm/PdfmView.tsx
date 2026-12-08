"use client";
// 원본 PDF 모션그래픽 재생기 (#m-<id>, 예시는 #m-ex). 손동작: 탭 재생/멈춤 · 꾹 누르는 동안 멈춤 · 두 번 탭 5초 뒤로
// · 아래쪽 오른편 꾹 = 누르는 동안 2배, 아래쪽 왼편 꾹 = 누르는 동안 0.5배 (인스타 릴스 방식).
// 퀴즈 장면에서는 답을 고를 때까지 멈춰 기다리고(10초 뒤 "답 보기": 정답+해설, 넘긴 문제는 틀린 문제처럼 복습에), 끝나면 원본 쪽 + 체크리스트 → 마무리 화면(점수 · 다음 할 일).
// 막 만든 영상은 재생 전에 완성 화면(원문 확인 한 줄)을 한 번 보인다. 재생 중에는 장면마다 작은 "원문 p.N"만.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPlayer } from "@/lib/pdfm/player";
import { SAMPLE } from "@/lib/pdfm/prompt";
import { getVideo, loadExamplePages, markResult, setDebug } from "@/lib/pdfm/store";
import { covOf, doneOf, listed, type Concept, type Cov, type CovBy, type Pages, type PdfmScript } from "@/lib/pdfm/types";
import { filteredOf, filterLine, pagesOfScene, srcLabel, type Filtered } from "@/lib/film/store";
import { looseSid, recordLoose } from "@/lib/film/study";
import SideView, { type SideLoaded } from "./SideView";
import "./pdfm.css";

interface Loaded {
  pages: Pages;
  script: PdfmScript;
  tag: string;
  title: string;
  /** 방금 만든 영상: 재생 전에 완성 화면을 한 번 보인다 */
  fresh?: boolean;
}
type P = ReturnType<typeof createPlayer>;
/** player.build()의 반환값 (장면 눈금 · 빠진 장면 수 · 쪽마다 쓴 단어 번호) */
interface Built {
  T: number;
  log: string[];
  /** pages: 그 장면이 쓴 원문 쪽 (엔진이 주면) */
  scenes?: { type: string; t0: number; t1: number; pages?: number[] }[];
  dropped?: number;
  /** 코드 검사에서 빠진 장면 (i = 원래 대본 장면 번호). 길이 컷은 여기 없다 */
  fails?: { i?: number; type?: string; pages?: number[] }[];
  coverage?: Record<string, number[]>;
  /** 쪽마다 들어 올린(fly)·칠하기만 한(hl) 번호 (없으면 coverage만) */
  coverageBy?: Record<string, CovBy>;
}
type Gate = { t: number; picked: number; ans: number };
interface Res {
  right: number;
  total: number;
  skip: number;
}

const TIP_KEY = "st.pdfm.tip2";
/** 꾹 누르기로 보는 시간 (탭·두 번 탭과 겹치지 않게) */
const HOLD_MS = 250;
/** 퀴즈에서 이만큼 기다리면 "답 보기"를 띄운다 */
const REVEAL_MS = 10_000;
/** 만든 지 이만큼 안에 처음 열면 완성 화면부터 */
const FRESH_MS = 5 * 60_000;
const freshKey = (id: string) => "st.pdfm.made." + id;

export default function PdfmView({ id }: { id: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
  const [side, setSide] = useState<SideLoaded | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        if (id === "ex") {
          const pages = await loadExamplePages();
          if (live) setData({ pages, script: SAMPLE.script, tag: "공급사슬관리 9강 · 원문 PDF p.17~19", title: SAMPLE.script.title });
          return;
        }
        const v = await getVideo(id);
        if (!live) return;
        if (!v) {
          setErr("이 숏폼을 이 기기에서 찾지 못했어요.");
          return;
        }
        if (v.side) {
          setSide({ id, file: v.file, title: v.script.title || v.side.script.title || v.file, pages: v.pages, side: v.side, ...(v.series ? { series: v.series } : {}) });
          return;
        }
        if (v.stats) setDebug({ stats: v.stats, script: v.script, note: "" });
        let fresh = Date.now() - v.created < FRESH_MS;
        try {
          if (fresh && localStorage.getItem(freshKey(id))) fresh = false;
        } catch {
          /* storage blocked */
        }
        setData({ pages: v.pages, script: v.script, tag: `${v.file} · 원문 PDF p.${Object.keys(v.pages).join(", ")}`, title: v.script.title || v.file, fresh });
      } catch {
        if (live) setErr("숏폼을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.");
      }
    })();
    return () => {
      live = false;
    };
  }, [id]);

  // 재생기가 떠 있는 동안 뒤 화면이 스크롤되지 않게
  useEffect(() => {
    const o = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = o;
    };
  }, []);

  if (side) return <SideView key={side.id} data={side} />;
  return (
    <div className="pdfm" role="dialog" aria-modal="true" aria-label={data?.title || "숏폼"}>
      {data ? (
        <Stage key={id} id={id} data={data} />
      ) : (
        <>
          <Top title="" />
          <div className="pmid">
            <p className="ploading">{err || "불러오는 중…"}</p>
          </div>
        </>
      )}
    </div>
  );
}

const close = () => {
  window.location.hash = "#home";
};

function Top({ title, speed, onSpeed }: { title: string; speed?: number; onSpeed?: () => void }) {
  return (
    <header className="ptop">
      <button type="button" className="pib" aria-label="닫기" onClick={close}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <span className="pt">{title}</span>
      {onSpeed ? (
        <button type="button" className="pchip" onClick={onSpeed} aria-label="재생 속도">
          {speed === 1 ? "1x" : speed + "x"}
        </button>
      ) : null}
    </header>
  );
}

/** 원문에서 확인이 안 돼 뺀 장면 (길이 컷은 빼고). fails가 없는 예전 엔진이면 로그로 센다 */
function filteredIn(r: Built, script: PdfmScript, pages: Pages): Filtered[] {
  const win = Object.keys(pages).map(Number).sort((a, b) => a - b);
  const sc = script.scenes || [];
  if (Array.isArray(r.fails)) return r.fails.map((f) => filteredOf(f.pages?.length ? f : f.i != null && f.i >= 0 ? sc[f.i] : null, win));
  const n = Math.max(0, (r.dropped || 0) - r.log.filter((x) => x.startsWith("길이:")).length);
  return Array.from({ length: n }, () => filteredOf(null, win));
}
/** 남은 장면마다 원문 쪽: 조립 결과의 pages, 없으면 빠진 장면을 지운 대본과 종류로 차례 맞추기 */
function scenePagesOf(r: Built, script: PdfmScript): number[][] {
  const out = (r.scenes || []).map((x) => pagesOfScene(x));
  if (out.every((x) => x.length)) return out;
  const gone = new Set((r.fails || []).map((f) => f.i));
  const rest = (script.scenes || []).map((s, i) => ({ s, i })).filter((x) => !gone.has(x.i));
  let j = 0;
  return (r.scenes || []).map((x, n) => {
    if (out[n].length) return out[n];
    const at = rest.findIndex((y, m) => m >= j && y.s.type === x.type);
    if (at < 0) return [];
    j = at + 1;
    return pagesOfScene(rest[at].s);
  });
}

function Stage({ id, data }: { id: string; data: Loaded }) {
  const mid = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const lay = useRef<HTMLDivElement>(null);
  const dim = useRef<HTMLDivElement>(null);
  const flashEl = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLElement>(null);
  const knob = useRef<HTMLElement>(null);
  const player = useRef<P | null>(null);
  // rate: 꾹 누르는 동안의 배속 (0이면 없음) · gate: 지금 기다리는 퀴즈 · gateAt: 기다리기 시작한 시각
  const st = useRef({ now: 0, playing: true, held: false, rate: 0, last: null as number | null, speed: 1, ended: false, gate: null as Gate | null, gateAt: 0, src: "" });
  const answers = useRef(new Map<object, boolean>());
  const skipped = useRef(new Set<object>());
  const [speed, setSpeed] = useState(1);
  const [T, setT] = useState(1);
  const [quizMarks, setQuizMarks] = useState<number[]>([]);
  const [ticks, setTicks] = useState<number[]>([]);
  const [finish, setFinish] = useState<null | Res>(null);
  const [orig, setOrig] = useState(false);
  const [coverage, setCoverage] = useState<Record<string, Cov>>({});
  // 완성 화면 (막 만든 영상만, 재생 전): 원문 확인 한 줄
  const [made, setMade] = useState(!!data.fresh);
  const [check, setCheck] = useState("");
  // 장면 눈금과 장면마다 원문 쪽 · 지금 보이는 출처 표시
  const spans = useRef<{ t0: number; t1: number; ps: number[] }[]>([]);
  const [src, setSrc] = useState("");
  const [tip, setTip] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [reveal, setReveal] = useState(false);
  const [hold, setHold] = useState(0);
  // 푼 퀴즈(넘긴 것 포함)를 복습에 남긴다: 시리즈가 없으니 문제를 같이 남겨 오늘 복습(#r-today)에 나오게
  const keep = useRef<(g: Gate, ok: boolean) => void>(() => {});
  keep.current = (g: Gate, ok: boolean) => {
    const sc = data.script.scenes || [];
    const i = sc.findIndex((x) => x.type === "quiz" && String(x.q || "") === String((g as Gate & { q?: string }).q || ""));
    const x = sc[i];
    if (!x || !Array.isArray(x.choices) || x.choices.length < 2 || !Number.isInteger(x.answer)) return;
    recordLoose(looseSid(id), i + 1, { q: String(x.q), choices: x.choices.map(String), answer: x.answer, why: x.why ? String(x.why) : undefined, title: data.title }, ok);
  };

  // 무대를 화면에 맞춘다 (9:16, 남는 곳은 어둡게)
  useLayoutEffect(() => {
    const fit = () => {
      const m = mid.current;
      if (!m || !wrap.current || !stage.current) return;
      const k = Math.min(m.clientWidth / 1080, m.clientHeight / 1920);
      stage.current.style.transform = `scale(${k})`;
      wrap.current.style.width = 1080 * k + "px";
      wrap.current.style.height = 1920 * k + "px";
    };
    fit();
    const ro = new ResizeObserver(fit);
    if (mid.current) ro.observe(mid.current);
    return () => ro.disconnect();
  }, []);

  const flash = useRef<(s: string) => void>(() => {});
  flash.current = (s: string) => {
    const f = flashEl.current;
    if (!f) return;
    f.textContent = s;
    f.style.opacity = "1";
    window.clearTimeout((f as unknown as { _t?: number })._t);
    (f as unknown as { _t?: number })._t = window.setTimeout(() => (f.style.opacity = "0"), 650);
  };

  useEffect(() => {
    const p = createPlayer({
      pin: pin.current!,
      lay: lay.current!,
      dim: dim.current!,
      onAnswer: (ok: boolean, g: object) => {
        if (!answers.current.has(g)) {
          answers.current.set(g, ok);
          keep.current(g as Gate, ok);
        }
        skipped.current.delete(g);
        flash.current(ok ? "정답이에요" : "아쉬워요");
        try {
          navigator.vibrate?.(ok ? 15 : [20, 40, 20]);
        } catch {
          /* no vibration */
        }
      },
    });
    player.current = p;
    const r = p.build(data.pages, data.script) as Built;
    setT(r.T);
    setQuizMarks((p.gates as Gate[]).map((g) => g.t / r.T));
    setTicks((r.scenes || []).map((x) => x.t0 / r.T).filter((k) => k > 0.01 && k < 0.99));
    setCoverage(covOf(r.coverage, r.coverageBy));
    setCheck(filterLine(filteredIn(r, data.script, data.pages)));
    const sp = scenePagesOf(r, data.script);
    spans.current = (r.scenes || []).map((x, i) => ({ t0: x.t0, t1: x.t1, ps: sp[i] || [] }));
    const s = st.current;
    s.now = 0;
    s.playing = !data.fresh;
    try {
      if (!localStorage.getItem(TIP_KEY)) {
        setTip("탭 멈춤 · 두 번 탭 5초 뒤로 · 아래 오른쪽 꾹 2배 · 왼쪽 꾹 0.5배");
        localStorage.setItem(TIP_KEY, "1");
        window.setTimeout(() => setTip(""), 6000);
      }
    } catch {
      /* storage blocked */
    }
    let raf = 0;
    const loop = (ts: number) => {
      if (s.last !== null && (s.playing || s.rate) && !s.held && !s.ended) {
        const next = Math.min(r.T, s.now + ((ts - s.last) / 1000) * (s.rate || s.speed));
        const g = p.gate(s.now, next) as Gate | null;
        s.now = g ? g.t : next;
        if (g) {
          if (s.gate !== g) {
            s.gate = g;
            s.gateAt = ts;
          }
          if (ts - s.gateAt >= REVEAL_MS) setReveal((v) => v || true);
        } else if (s.gate) {
          s.gate = null;
          setReveal(false);
        }
        setWaiting((w) => (w === !!g ? w : !!g));
        if (s.now >= r.T) {
          s.ended = true;
          s.rate = 0;
          setHold(0);
          const gs = p.gates as Gate[];
          const res: Res = {
            right: gs.filter((x) => answers.current.get(x) === true).length,
            total: gs.length,
            skip: gs.filter((x) => skipped.current.has(x) && !answers.current.has(x)).length,
          };
          markResult(id, { right: res.right, total: res.total }, true);
          setFinish(res);
          setOrig(true);
        }
      }
      s.last = ts;
      p.draw(s.now);
      // 지금 장면의 원문 쪽 (퀴즈를 기다리는 중·끝난 뒤에는 숨긴다)
      const cur = s.gate || s.ended ? undefined : spans.current.find((x) => s.now >= x.t0 && s.now < x.t1);
      const lb = cur ? srcLabel(cur.ps) : "";
      if (lb !== s.src) setSrc((s.src = lb));
      const k = s.now / r.T;
      if (fill.current) fill.current.style.width = k * 100 + "%";
      if (knob.current) knob.current.style.left = k * 100 + "%";
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      p.clear();
    };
  }, [data, id]);

  // 손동작: 탭 재생/멈춤 · 꾹(250ms) 누르는 동안 멈춤 · 두 번 탭 5초 뒤로
  // 아래 1/3 높이의 오른쪽 1/4 꾹 = 2배, 왼쪽 1/4 꾹 = 0.5배 (손을 떼면 고른 속도로). 퀴즈에서 기다리는 중에는 배속 없음.
  useEffect(() => {
    const el = stage.current!;
    const s = st.current;
    let downAt = 0,
      holdT = 0,
      tapT = 0,
      lastTap = 0;
    const toggle = () => {
      s.playing = !s.playing;
      flash.current(s.playing ? "▶" : "❚❚");
    };
    const zoneOf = (e: PointerEvent): number => {
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top + (r.height * 2) / 3) return 0;
      if (e.clientX <= r.left + r.width / 4) return 0.5;
      if (e.clientX >= r.right - r.width / 4) return 2;
      return 0;
    };
    const endHold = () => {
      if (s.rate) {
        s.rate = 0;
        setHold(0);
        return true;
      }
      if (s.held) {
        s.held = false;
        s.last = null;
        return true;
      }
      return false;
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      if (e.button > 0) return;
      downAt = performance.now();
      const z = zoneOf(e);
      window.clearTimeout(holdT);
      holdT = window.setTimeout(() => {
        if (s.ended) return;
        if (z && !s.gate) {
          s.rate = z;
          setHold(z);
        } else if (s.playing) {
          s.held = true;
          flash.current("❚❚ 누르는 동안 멈춤");
        }
      }, HOLD_MS);
    };
    const up = () => {
      if (!downAt) return;
      window.clearTimeout(holdT);
      const dur = performance.now() - downAt;
      downAt = 0;
      if (endHold()) return;
      if (dur >= HOLD_MS) return;
      const t = performance.now();
      if (t - lastTap < 300) {
        window.clearTimeout(tapT);
        lastTap = 0;
        s.now = Math.max(0, s.now - 5);
        s.ended = false;
        flash.current("⏪ 5초");
        return;
      }
      lastTap = t;
      tapT = window.setTimeout(toggle, 300);
    };
    const cancel = () => {
      window.clearTimeout(holdT);
      endHold();
      downAt = 0;
    };
    const ctx = (e: Event) => e.preventDefault();
    const key = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      } else if (e.code === "ArrowLeft") s.now = Math.max(0, s.now - 5);
      else if (e.code === "Escape") close();
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("contextmenu", ctx);
    window.addEventListener("keydown", key);
    // 마우스를 무대 밖에서 떼거나 창이 포커스를 잃어도 꾹 누르기(멈춤·배속)가 풀리게
    window.addEventListener("pointerup", up);
    window.addEventListener("blur", cancel);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("contextmenu", ctx);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("blur", cancel);
      window.clearTimeout(holdT);
      window.clearTimeout(tapT);
    };
  }, []);

  // 재생 막대 끌기
  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const s = st.current;
    s.now = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * T;
    s.ended = false;
  };

  /** 퀴즈 "답 보기": 정답을 보여 주고 이어서 재생 (점수에서는 넘긴 문제) */
  const showAnswer = () => {
    const s = st.current;
    const g = s.gate;
    if (!g) return;
    g.picked = 99; // 보기 번호가 아닌 값: 정답 칸과 해설(why)이 같이 보이고 "내 답"은 없다
    if (!answers.current.has(g) && !skipped.current.has(g)) {
      skipped.current.add(g);
      keep.current(g, false);
    }
    s.playing = true;
    s.gate = null;
    setReveal(false);
    setWaiting(false);
    flash.current("정답을 확인해요");
  };

  const restart = (at = 0) => {
    const s = st.current;
    player.current?.reset();
    answers.current.clear();
    skipped.current.clear();
    s.now = at;
    s.ended = false;
    s.playing = true;
    s.last = null;
    s.gate = null;
    setReveal(false);
    setFinish(null);
    setOrig(false);
  };
  const firstMiss = (): number | null => {
    const gs = (player.current?.gates || []) as Gate[];
    for (const g of gs) if (answers.current.get(g) === false || (skipped.current.has(g) && !answers.current.has(g))) return Math.max(0, g.t - 1.8);
    return null;
  };

  return (
    <>
      <Top
        title={data.title}
        speed={speed}
        onSpeed={() => {
          const v = speed === 1 ? 1.5 : speed === 1.5 ? 0.75 : 1;
          st.current.speed = v;
          setSpeed(v);
        }}
      />
      <div className="pmid" ref={mid}>
        <div className="pwrap" ref={wrap}>
          <div className="stage" ref={stage} aria-label="모션그래픽 화면">
            <div className="tag">{data.tag}</div>
            <div className="win">
              <div className="pin" ref={pin} />
            </div>
            <div className="dim" ref={dim} />
            <div className="lay" ref={lay} />
            <div className="flash" ref={flashEl} />
          </div>
          {hold ? (
            <div className="phold" role="status">
              {hold === 2 ? "2x ▶▶" : "0.5x ▶"}
            </div>
          ) : null}
          {waiting ? (
            <div className="pwait">
              {/* "보기를 누르면 이어서 재생돼요"는 퀴즈 칸 안에 이미 있다. 여기에는 10초 뒤 "답 보기"만 (시간을 세는 표시 없음) */}
              {reveal ? (
                <button type="button" className="preveal" onClick={showAnswer}>
                  답 보기
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      <div className="pbot">
        <div
          className="pbar"
          role="slider"
          aria-label="재생 위치"
          aria-valuemin={0}
          aria-valuemax={Math.round(T)}
          aria-valuenow={0}
          tabIndex={0}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons) seek(e);
          }}
        >
          <span className="tr">
            <i ref={fill} />
            {ticks.map((m, i) => (
              <s key={"s" + i} style={{ left: m * 100 + "%" }} />
            ))}
            {quizMarks.map((m, i) => (
              <u key={i} style={{ left: m * 100 + "%" }} />
            ))}
            <b ref={knob} />
          </span>
        </div>
        <div className="prow">
          <p className="ptip">{tip}</p>
          {src && !tip ? <span className="psrc">{src}</span> : null}
        </div>
      </div>
      {made ? (
        <Made
          title={data.title}
          line={check}
          onGo={() => {
            try {
              localStorage.setItem(freshKey(id), "1");
            } catch {
              /* storage blocked */
            }
            setMade(false);
            st.current.playing = true;
            st.current.last = null;
          }}
        />
      ) : null}
      {finish && orig ? <Original pages={data.pages} coverage={coverage} onDone={() => setOrig(false)} /> : null}
      {finish && !orig ? (
        <Finish
          script={data.script}
          res={finish}
          onAgain={() => restart(0)}
          onOrig={() => setOrig(true)}
          onRetry={firstMiss() != null ? () => restart(firstMiss()!) : null}
        />
      ) : null}
    </>
  );
}

// ───────────────────────── 끝 화면 1: 원본 쪽 + 체크리스트 ─────────────────────────

interface Item {
  key: string;
  p: string;
  c: Concept;
  /** 쪽 좌표 상자 */
  b: { x: number; y: number; w: number; h: number };
  done: boolean;
}
/** 원본 보기 최대 배율 (저장된 쪽 그림 해상도 안에서) */
const MAXZ = 4;
const KIND: Record<string, string> = { term: "용어", equation: "식", table: "표", figure: "그림", example: "예제", goal: "학습목표", heading: "제목", box: "상자", point: "구절", rule: "규칙" };

/** 개념 지도 → 체크리스트 항목. 제목·구절·학습목표는 빼고(listed), 다뤘나는 doneOf (용어는 한 자리 전부, 식은 들어 올림, 표·그림·예제는 절반) */
function itemsOf(pages: Pages, coverage: Record<string, Cov>, extra: Record<string, Concept[]>): Item[] {
  const out: Item[] = [];
  for (const p of Object.keys(pages)) {
    const d = pages[p];
    const cs = d.concepts ?? extra[p] ?? [];
    const cov = coverage[p] || { all: new Set<number>() };
    for (const c of cs) {
      if (!listed(c)) continue;
      const ws = c.ids.map((i) => d.words[i]).filter(Boolean);
      if (!ws.length) continue;
      const x0 = Math.min(...ws.map((w) => w[0])),
        y0 = Math.min(...ws.map((w) => w[1])),
        x1 = Math.max(...ws.map((w) => w[2])),
        y1 = Math.max(...ws.map((w) => w[3]));
      const pad = Math.max(1.5, (y1 - y0) * 0.04);
      out.push({ key: p + ":" + c.id, p, c, b: { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad }, done: doneOf(c, cov) });
    }
  }
  return out;
}

export function Original({ pages, coverage, onDone }: { pages: Pages; coverage: Record<string, Cov>; onDone: () => void }) {
  const keys = useMemo(() => Object.keys(pages), [pages]);
  // 예전에 저장한 영상(개념 지도 없음): 글꼴 없이 크기·번호·캡션 규칙으로만 찾아 본다. 그래도 없으면 확대 보기만
  const [extra, setExtra] = useState<Record<string, Concept[]>>({});
  useEffect(() => {
    if (keys.every((k) => pages[k].concepts)) return;
    let live = true;
    import("@/lib/pdfm/read")
      .then((m) => {
        const o: Record<string, Concept[]> = {};
        for (const k of keys)
          if (!pages[k].concepts) {
            try {
              o[k] = m.conceptsOf(pages[k]);
            } catch {
              o[k] = [];
            }
          }
        if (live) setExtra(o);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [keys, pages]);
  const items = useMemo(() => itemsOf(pages, coverage, extra), [pages, coverage, extra]);
  const nDone = items.filter((x) => x.done).length;
  const nTodo = items.length - nDone;

  const vp = useRef<HTMLDivElement>(null);
  const cnt = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [pop, setPop] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [cur, setCur] = useState(0);
  const [focus, setFocus] = useState("");
  const tf = useRef({ s: 1, x: 0, y: 0 });
  const anim = useRef(0);

  useEffect(() => {
    const t = window.setTimeout(() => setPop(false), 2500);
    return () => window.clearTimeout(t);
  }, []);

  useLayoutEffect(() => {
    const el = vp.current;
    if (!el) return;
    const f = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    f();
    const ro = new ResizeObserver(f);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 쪽 배치 (화면 너비에 맞춰 위아래로 쌓는다)
  const GAP = 14,
    PADX = 12;
  const lay = useMemo(() => {
    const pw = Math.max(100, size.w - 2 * PADX);
    let y = GAP;
    const ps = keys.map((k) => {
      const d = pages[k];
      const k_ = pw / d.w;
      const o = { k, x: PADX, y, w: pw, h: d.h * k_, sc: k_ };
      y += o.h + GAP;
      return o;
    });
    return { ps, H: y };
  }, [keys, pages, size.w]);
  const L = useRef(lay);
  L.current = lay;
  const S = useRef(size);
  S.current = size;

  const clampT = useCallback((s: number, x: number, y: number) => {
    const { w: vw, h: vh } = S.current;
    const cw = vw * s,
      ch = L.current.H * s;
    x = cw <= vw ? (vw - cw) / 2 : Math.min(0, Math.max(vw - cw, x));
    y = ch <= vh ? 0 : Math.min(0, Math.max(vh - ch, y));
    return { s, x, y };
  }, []);
  const apply = useCallback((t: { s: number; x: number; y: number }) => {
    tf.current = clampT(t.s, t.x, t.y);
    const c = cnt.current;
    if (c) {
      c.style.transform = `translate(${tf.current.x}px,${tf.current.y}px) scale(${tf.current.s})`;
      // 칩은 확대해도 덜 커지게 (배율의 제곱근만큼만)
      c.style.setProperty("--is", String(1 / Math.sqrt(tf.current.s)));
      c.classList.toggle("z", tf.current.s >= 1.6);
    }
    // 지금 보는 쪽: 화면 가운데 줄이 걸린 쪽
    const cy = (S.current.h / 2 - tf.current.y) / tf.current.s;
    const ps = L.current.ps;
    let i = ps.findIndex((p) => cy < p.y + p.h + GAP / 2);
    if (i < 0) i = ps.length - 1;
    setCur((v) => (v === i ? v : i));
  }, [clampT]);
  const animTo = useCallback(
    (to: { s: number; x: number; y: number }, ms = 260) => {
      cancelAnimationFrame(anim.current);
      const from = { ...tf.current };
      const end = clampT(to.s, to.x, to.y);
      const t0 = performance.now();
      const step = (ts: number) => {
        const q = Math.min(1, (ts - t0) / ms);
        const e = 1 - Math.pow(1 - q, 3);
        apply({ s: from.s + (end.s - from.s) * e, x: from.x + (end.x - from.x) * e, y: from.y + (end.y - from.y) * e });
        if (q < 1) anim.current = requestAnimationFrame(step);
      };
      anim.current = requestAnimationFrame(step);
    },
    [apply, clampT],
  );
  useLayoutEffect(() => {
    apply(tf.current);
  }, [size, lay, apply]);

  /** 화면 점(px, py)을 중심으로 배율 s로 */
  const zoomAt = useCallback(
    (s: number, px: number, py: number, animate = true) => {
      const t = tf.current;
      const cx = (px - t.x) / t.s,
        cy = (py - t.y) / t.s;
      const to = { s, x: px - cx * s, y: py - cy * s };
      if (animate) animTo(to);
      else apply(to);
    },
    [animTo, apply],
  );

  const goItem = useCallback(
    (it: Item) => {
      const p = L.current.ps.find((q) => q.k === it.p);
      if (!p) return;
      const { w: vw, h: vh } = S.current;
      const bx = p.x + it.b.x * p.sc,
        by = p.y + it.b.y * p.sc,
        bw = it.b.w * p.sc,
        bh = it.b.h * p.sc;
      const s = Math.max(1, Math.min(MAXZ, (vw * 0.86) / bw, (vh * 0.42) / bh));
      animTo({ s, x: vw / 2 - (bx + bw / 2) * s, y: vh * 0.38 - (by + bh / 2) * s }, 380);
      setFocus(it.key);
      setSheet(false);
      window.setTimeout(() => setFocus((f) => (f === it.key ? "" : f)), 1800);
    },
    [animTo],
  );
  const goPage = (i: number) => {
    const p = L.current.ps[Math.max(0, Math.min(L.current.ps.length - 1, i))];
    if (!p) return;
    const s = tf.current.s;
    animTo({ s, x: tf.current.x, y: -(p.y - GAP) * s }, 320);
  };

  // 손동작: 한 손가락 끌기(관성) · 두 손가락 집기 확대 · 두 번 탭 확대/되돌리기 · 휠(ctrl/⌘ = 확대)
  useEffect(() => {
    const el = vp.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let pan: null | { x0: number; y0: number; tx: number; ty: number; t0: number; moved: number } = null;
    let pinch: null | { d0: number; s0: number; cx: number; cy: number } = null;
    let vel = { x: 0, y: 0, t: 0 };
    let lastTap = { t: 0, x: 0, y: 0 };
    let inert = 0;
    const rel = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const startPan = (q: { x: number; y: number }) => {
      pan = { x0: q.x, y0: q.y, tx: tf.current.x, ty: tf.current.y, t0: performance.now(), moved: 0 };
      vel = { x: 0, y: 0, t: performance.now() };
    };
    const startPinch = () => {
      const [a, b] = [...pts.values()];
      const t = tf.current;
      const mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: t.s, cx: (mx - t.x) / t.s, cy: (my - t.y) / t.s };
      pan = null;
    };
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      cancelAnimationFrame(anim.current);
      cancelAnimationFrame(inert);
      el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, rel(e));
      if (pts.size === 1) startPan(rel(e));
      else if (pts.size === 2) startPinch();
    };
    const move = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      const q = rel(e);
      pts.set(e.pointerId, q);
      if (pinch && pts.size >= 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const s = Math.max(1, Math.min(MAXZ, (pinch.s0 * d) / pinch.d0));
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;
        apply({ s, x: mx - pinch.cx * s, y: my - pinch.cy * s });
      } else if (pan) {
        const dx = q.x - pan.x0,
          dy = q.y - pan.y0;
        pan.moved = Math.max(pan.moved, Math.hypot(dx, dy));
        const now = performance.now(),
          dt = Math.max(1, now - vel.t);
        const prev = tf.current;
        apply({ s: prev.s, x: pan.tx + dx, y: pan.ty + dy });
        vel = { x: (0.8 * (tf.current.x - prev.x)) / dt + 0.2 * vel.x, y: (0.8 * (tf.current.y - prev.y)) / dt + 0.2 * vel.y, t: now };
      }
    };
    const tap = (e: PointerEvent, q: { x: number; y: number }) => {
      setPop(false);
      const now = performance.now();
      if (now - lastTap.t < 300 && Math.hypot(q.x - lastTap.x, q.y - lastTap.y) < 30) {
        lastTap = { t: 0, x: 0, y: 0 };
        const s = tf.current.s;
        zoomAt(s > 1.05 ? 1 : 2.5, q.x, q.y);
        return;
      }
      lastTap = { t: now, x: q.x, y: q.y };
      const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-k]") as HTMLElement | null;
      if (hit) {
        const k = hit.dataset.k!;
        setFocus(k);
        window.setTimeout(() => setFocus((f) => (f === k ? "" : f)), 1800);
      }
    };
    const up = (e: PointerEvent) => {
      if (!pts.has(e.pointerId)) return;
      const q = rel(e);
      pts.delete(e.pointerId);
      if (pinch) {
        if (pts.size === 1) {
          pinch = null;
          startPan([...pts.values()][0]);
          pan!.moved = 99; // 집기 뒤 남은 손가락은 탭이 아니다
        } else if (pts.size === 0) pinch = null;
        return;
      }
      if (!pan || pts.size) return;
      const p = pan;
      pan = null;
      if (p.moved < 8 && performance.now() - p.t0 < 300) {
        tap(e, q);
        return;
      }
      // 관성
      if (performance.now() - vel.t > 80) return;
      let vx = vel.x,
        vy = vel.y,
        last = performance.now();
      const step = (ts: number) => {
        const dt = Math.max(1, ts - last);
        last = ts;
        vx *= Math.pow(0.94, dt / 16);
        vy *= Math.pow(0.94, dt / 16);
        const t = tf.current;
        apply({ s: t.s, x: t.x + vx * dt, y: t.y + vy * dt });
        if (Math.abs(vx) + Math.abs(vy) > 0.02) inert = requestAnimationFrame(step);
      };
      inert = requestAnimationFrame(step);
    };
    const cancel = (e: PointerEvent) => {
      pts.delete(e.pointerId);
      if (!pts.size) {
        pan = null;
        pinch = null;
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(inert);
      const q = rel(e);
      const t = tf.current;
      if (e.ctrlKey || e.metaKey) zoomAt(Math.max(1, Math.min(MAXZ, t.s * Math.exp(-e.deltaY / 200))), q.x, q.y, false);
      else apply({ s: t.s, x: t.x - e.deltaX, y: t.y - e.deltaY });
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("wheel", wheel);
      cancelAnimationFrame(inert);
      cancelAnimationFrame(anim.current);
    };
  }, [apply, zoomAt]);

  // 직접 확인할 것: ★ 필수 개념을 먼저 (같은 묶음 안에서는 쪽·읽는 차례 그대로)
  const todo = items.filter((x) => !x.done).sort((a, b) => Number(!!b.c.star) - Number(!!a.c.star));
  const done = items.filter((x) => x.done);
  const row = (it: Item) => (
    <li key={it.key}>
      <button type="button" onClick={() => goItem(it)}>
        <span className={"ochk" + (it.done ? " on" : "")}>{it.done ? "✓" : "!"}</span>
        <span className="olb">
          {it.c.star ? "★ " : ""}
          {it.c.label}
        </span>
        <span className="okd">
          {KIND[it.c.kind] || ""} · p.{it.p}
        </span>
      </button>
    </li>
  );

  return (
    <div className="porig" role="dialog" aria-label="원본 확인">
      <header className="ohead">
        <span className="ot">원본 확인</span>
        {keys.length > 1 ? (
          <span className="opg">
            <button type="button" aria-label="이전 쪽" disabled={cur <= 0} onClick={() => goPage(cur - 1)}>
              ‹
            </button>
            p.{keys[cur]} · {cur + 1}/{keys.length}
            <button type="button" aria-label="다음 쪽" disabled={cur >= keys.length - 1} onClick={() => goPage(cur + 1)}>
              ›
            </button>
          </span>
        ) : (
          <span className="opg">p.{keys[0]}</span>
        )}
        <button type="button" className="oskip" onClick={onDone}>
          다 봤어요
        </button>
      </header>
      <div className="ovp" ref={vp}>
        <div className="ocnt" ref={cnt} style={{ height: lay.H }}>
          {lay.ps.map((p) => (
            <div key={p.k} className="opage" style={{ left: p.x, top: p.y, width: p.w, height: p.h }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pages[p.k].img} alt={`원문 p.${p.k}`} draggable={false} />
              {items
                .filter((it) => it.p === p.k)
                .map((it) => (
                  <div
                    key={it.key}
                    data-k={it.key}
                    className={"obox" + (it.done ? " on" : "") + (focus === it.key ? " focus" : "")}
                    style={{ left: it.b.x * p.sc, top: it.b.y * p.sc, width: it.b.w * p.sc, height: it.b.h * p.sc }}
                  >
                    <span className="ochip">{it.done ? "✓" : <><span className="d">!</span><span className="l">직접 확인</span></>}</span>
                    {focus === it.key ? <span className="otip">{it.c.label}</span> : null}
                  </div>
                ))}
            </div>
          ))}
        </div>
        {pop ? (
          <div className="opop" role="status" onClick={() => setPop(false)}>
            놓친 부분은 없는지 원본에서 확인해요!
          </div>
        ) : null}
      </div>
      <div className={"osheet" + (sheet ? " open" : "")}>
        {items.length ? (
          <button type="button" className="osum" aria-expanded={sheet} onClick={() => setSheet(!sheet)}>
            <span>
              이번 쇼츠에서 다룬 것 <b className="y">✓ {nDone}</b> · 직접 확인할 것 <b className="r">{nTodo}</b>
            </span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={sheet ? "M6 9l6 6 6-6" : "M6 15l6-6 6 6"} />
            </svg>
          </button>
        ) : (
          <p className="osum0">두 손가락으로 벌리거나 두 번 탭해서 크게 볼 수 있어요</p>
        )}
        {sheet && items.length ? (
          <div className="olist">
            {todo.length ? (
              <>
                <p className="oh">직접 확인할 것</p>
                <ul>{todo.map(row)}</ul>
              </>
            ) : null}
            {done.length ? (
              <>
                <p className="oh">이번 쇼츠에서 다룬 것</p>
                <ul>{done.map(row)}</ul>
              </>
            ) : null}
          </div>
        ) : null}
        <button type="button" className="btn primary" onClick={onDone}>
          다 봤어요
        </button>
      </div>
    </div>
  );
}

// ───────────────────────── 끝 화면 2: 마무리 ─────────────────────────

/** 이번 숏폼에서 본 공식·뜻을 세 줄 안으로 */
function learned(sc: PdfmScript): string[] {
  const out: string[] = [];
  for (const s of sc.scenes || []) {
    if (s.type === "derive" && Array.isArray(s.lines) && s.lines.length) out.push(String(s.lines[s.lines.length - 1]));
    else if (s.type === "explain" && s.say) out.push(String(s.say));
    else if (s.type === "tradeoff" && s.say) out.push(String(s.say));
  }
  return out.slice(0, 3);
}

function Finish({
  script,
  res,
  onAgain,
  onOrig,
  onRetry,
}: {
  script: PdfmScript;
  res: Res;
  onAgain: () => void;
  onOrig: () => void;
  onRetry: (() => void) | null;
}) {
  const L = learned(script);
  return (
    <div className="pfin" role="dialog" aria-label="다 봤어요">
      <div className="mid">
        <svg className="big" viewBox="0 0 96 96" aria-hidden="true">
          <circle cx="48" cy="48" r="44" />
          <path d="M30 49 l12 12 l24 -26" />
        </svg>
        {/* 다 맞혔을 때만 칭찬한다 (퀴즈가 없으면 그냥 끝 인사) */}
        <h2>{res.total && res.right === res.total ? "한 편 끝! 잘했어요" : "한 편 끝났어요"}</h2>
        <p className="sub">{script.title}</p>
        {res.total ? (
          <div className="score">
            <span className="sub">퀴즈</span>
            <b>
              {res.right} / {res.total}
            </b>
            {res.skip ? <span className="sub">답 보기로 넘긴 문제 {res.skip}개</span> : null}
          </div>
        ) : null}
        {L.length ? (
          <div className="learn">
            <p>오늘 본 것</p>
            <ul>
              {L.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
      <div className="dock">
        {onRetry ? (
          <button type="button" className="btn primary" onClick={onRetry}>
            {res.skip ? "틀리거나 넘긴 문제 다시 풀기" : "틀린 문제 다시 풀기"}
          </button>
        ) : (
          <a className="btn primary" href="#make">
            다른 자료로 만들기
          </a>
        )}
        <div className="row2">
          <button type="button" className="btn ghost" onClick={onAgain}>
            처음부터 다시 보기
          </button>
          <button type="button" className="btn ghost" onClick={onOrig}>
            원본 다시 보기
          </button>
        </div>
        <a className="textbtn" href="#home" style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>
          홈으로
        </a>
      </div>
    </div>
  );
}

// ───────────────────────── 완성 화면 (막 만든 영상, 재생 전 한 번) ─────────────────────────

/** "숏폼 한 편 완성됐어요" 밑에 원문 확인 한 줄 (재생 중에는 띄우지 않는다) */
function Made({ title, line, onGo }: { title: string; line: string; onGo: () => void }) {
  return (
    <div className="pfin pmade" role="dialog" aria-label="완성">
      <div className="mid">
        <svg className="big" viewBox="0 0 96 96" aria-hidden="true">
          <circle cx="48" cy="48" r="44" />
          <path d="M30 49 l12 12 l24 -26" />
        </svg>
        <h2>숏폼 한 편 완성됐어요</h2>
        <p className="sub">{title}</p>
        {line ? <p className="pcheck">{line}</p> : null}
      </div>
      <div className="dock">
        <button type="button" className="btn primary" onClick={onGo}>
          바로 보기
        </button>
      </div>
    </div>
  );
}
