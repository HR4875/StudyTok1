"use client";
// 원본 PDF 모션그래픽 재생기 (#m-<id>, 예시는 #m-ex). 1202_C 손동작 그대로: 탭 재생/멈춤 · 꾹 누르는 동안 멈춤 · 두 번 탭 5초 뒤로.
// 퀴즈 장면에서는 답을 고를 때까지 멈춰 기다리고, 끝나면 마무리 화면(점수 · 다음 할 일)을 띄운다.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPlayer } from "@/lib/pdfm/player";
import { SAMPLE } from "@/lib/pdfm/prompt";
import { getVideo, loadExamplePages, markResult, setDebug } from "@/lib/pdfm/store";
import type { Pages, PdfmScript } from "@/lib/pdfm/types";
import "./pdfm.css";

interface Loaded {
  pages: Pages;
  script: PdfmScript;
  tag: string;
  title: string;
}
type P = ReturnType<typeof createPlayer>;

const TIP_KEY = "st.pdfm.tip";

export default function PdfmView({ id }: { id: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [err, setErr] = useState("");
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
        if (v.stats) setDebug({ stats: v.stats, script: v.script, note: "" });
        setData({ pages: v.pages, script: v.script, tag: `${v.file} · 원문 PDF p.${Object.keys(v.pages).join(", ")}`, title: v.script.title || v.file });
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
  const st = useRef({ now: 0, playing: true, held: false, last: null as number | null, speed: 1, ended: false });
  const answers = useRef(new Map<object, boolean>());
  const [speed, setSpeed] = useState(1);
  const [T, setT] = useState(1);
  const [quizMarks, setQuizMarks] = useState<number[]>([]);
  const [finish, setFinish] = useState<null | { right: number; total: number }>(null);
  const [tip, setTip] = useState("");
  const [waiting, setWaiting] = useState(false);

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
        if (!answers.current.has(g)) answers.current.set(g, ok);
        flash.current(ok ? "정답이에요" : "아쉬워요");
        try {
          navigator.vibrate?.(ok ? 15 : [20, 40, 20]);
        } catch {
          /* no vibration */
        }
      },
    });
    player.current = p;
    const r = p.build(data.pages, data.script) as { T: number };
    setT(r.T);
    setQuizMarks((p.gates as { t: number }[]).map((g) => g.t / r.T));
    const s = st.current;
    s.now = 0;
    s.playing = true;
    try {
      if (!localStorage.getItem(TIP_KEY)) {
        setTip("탭: 멈춤 · 꾹: 누르는 동안 멈춤 · 두 번 탭: 5초 뒤로");
        localStorage.setItem(TIP_KEY, "1");
        window.setTimeout(() => setTip(""), 5000);
      }
    } catch {
      /* storage blocked */
    }
    let raf = 0;
    const loop = (ts: number) => {
      if (s.last !== null && s.playing && !s.held && !s.ended) {
        const next = Math.min(r.T, s.now + ((ts - s.last) / 1000) * s.speed);
        const g = p.gate(s.now, next) as { t: number } | null;
        s.now = g ? g.t : next;
        setWaiting((w) => (w === !!g ? w : !!g));
        if (s.now >= r.T) {
          s.ended = true;
          const vals = [...answers.current.values()];
          const res = { right: vals.filter(Boolean).length, total: (p.gates as unknown[]).length };
          markResult(id, res, true);
          setFinish(res);
        }
      }
      s.last = ts;
      p.draw(s.now);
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

  // 손동작 (1202_C): 탭 재생/멈춤 · 꾹(350ms) 누르는 동안 멈춤 · 두 번 탭 5초 뒤로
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
    const down = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      downAt = performance.now();
      window.clearTimeout(holdT);
      holdT = window.setTimeout(() => {
        if (s.playing) {
          s.held = true;
          flash.current("❚❚ 누르는 동안 멈춤");
        }
      }, 350);
    };
    const up = () => {
      if (!downAt) return;
      window.clearTimeout(holdT);
      const dur = performance.now() - downAt;
      downAt = 0;
      if (s.held) {
        s.held = false;
        s.last = null;
        return;
      }
      if (dur >= 350) return;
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
      if (s.held) {
        s.held = false;
        s.last = null;
      }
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
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
      el.removeEventListener("contextmenu", ctx);
      window.removeEventListener("keydown", key);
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

  const restart = (at = 0) => {
    const s = st.current;
    player.current?.reset();
    answers.current.clear();
    s.now = at;
    s.ended = false;
    s.playing = true;
    s.last = null;
    setFinish(null);
  };
  const firstWrong = (): number | null => {
    const gs = (player.current?.gates || []) as { t: number }[];
    for (const g of gs) if (answers.current.get(g) === false) return Math.max(0, g.t - 1.8);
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
          {waiting ? <div className="ptoast">답을 고르면 이어서 재생돼요</div> : null}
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
            {quizMarks.map((m, i) => (
              <u key={i} style={{ left: m * 100 + "%" }} />
            ))}
            <b ref={knob} />
          </span>
        </div>
        <p className="ptip">{tip}</p>
      </div>
      {finish ? <Finish script={data.script} res={finish} onAgain={() => restart(0)} onRetry={firstWrong() != null ? () => restart(firstWrong()!) : null} /> : null}
    </>
  );
}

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

function Finish({ script, res, onAgain, onRetry }: { script: PdfmScript; res: { right: number; total: number }; onAgain: () => void; onRetry: (() => void) | null }) {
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
            틀린 문제 다시 풀기
          </button>
        ) : (
          <a className="btn primary" href="#make">
            다른 자료로 만들기
          </a>
        )}
        <button type="button" className="btn ghost" onClick={onAgain}>
          처음부터 다시 보기
        </button>
        <a className="textbtn" href="#home" style={{ display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none" }}>
          홈으로
        </a>
      </div>
    </div>
  );
}
