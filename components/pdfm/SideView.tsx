"use client";
// 원문 나란히 보기 재생기 (12/7). 1080×1920 무대: 위쪽에 원본 쪽을 통째로 두고(자르지 않는다), 아래쪽 칸에 블록 원문 + 짧은 요약.
// 아래 칸만 넘어간다: 다음 장은 아래에서 올라오고 앞 장은 위로 사라진다. 위 쪽은 그대로 (쪽이 바뀔 때만 바뀐다).
// 손동작: 위로 밀기·휠·→/↓ = 다음 장, 아래로 밀기·←/↑ = 앞 장, 탭 = 멈춤/재생. 장마다 읽는 시간만큼 지나면 저절로 넘어간다.
// 쪽에는 지금 장의 줄을 노랗게, 이미 본 블록은 옅은 초록으로 칠하고, 오른쪽 위에 "이 쪽 n/m"을 둔다: 빠진 데가 없는지 눈으로 확인한다.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { boxesOf, panelSec, panelsOf, type Fit, type Panel, type SideData } from "@/lib/pdfm/side";
import { continueSide, canContinue } from "@/lib/pdfm/sideMake";
import { markResult } from "@/lib/pdfm/store";
import type { PageData, Pages } from "@/lib/pdfm/types";
import "./pdfm.css";

const W = 1080;
const H = 1920;
/** 쪽 창: 가로 1000, 세로는 쪽 비율대로 (세로 쪽은 높이 860에 맞춰 가운데) */
const WIN_X = 40;
const WIN_Y = 92;
const WIN_MAXH = 860;
const BOT_END = 1800;

export interface SideLoaded {
  id: string;
  file: string;
  title: string;
  pages: Pages;
  side: SideData;
}

/** 쪽마다 창 크기 (모든 쪽 중 가장 높은 것으로 아래 칸 시작을 하나로 맞춘다) */
function winOf(pages: Pages) {
  let hMax = 0;
  for (const p of Object.values(pages)) hMax = Math.max(hMax, Math.min(WIN_MAXH, (1000 * p.h) / p.w));
  return { h: Math.round(hMax), botY: Math.round(WIN_Y + hMax + 36) };
}

type Box = [number, number, number, number];
/** 앱이 정하는 그림·표 모션 (AI 비용 없음): 표 = 개념 지도의 표 자리, 그림 = 글이 적은 쪽(그래프 슬라이드)에서 제목 아래 영역 */
function figOf(pd: PageData, pn: Panel, firstOnPage: boolean): { box: Box; kind: "table" | "fig" } | null {
  const hl = new Set(pn.hl.flat());
  for (const c of pd.concepts || []) {
    if (c.kind !== "table" || !c.ids.some((i) => hl.has(i))) continue;
    const ws = c.ids.map((i) => pd.words[i]).filter(Boolean);
    if (ws.length < 4) continue;
    return { kind: "table", box: [Math.min(...ws.map((w) => w[0])) - 6, Math.min(...ws.map((w) => w[1])) - 6, Math.max(...ws.map((w) => w[2])) + 6, Math.max(...ws.map((w) => w[3])) + 6] };
  }
  if (!firstOnPage || !pd.words.length) return null;
  const area = pd.words.reduce((s, w) => s + (w[2] - w[0]) * (w[3] - w[1]), 0);
  if (area / (pd.w * pd.h) > 0.06) return null;
  // 제목(맨 위 줄) 아래부터 쪽 끝까지
  const top = Math.min(...pd.words.map((w) => w[1]));
  const head = pd.words.filter((w) => w[1] < top + (w[3] - w[1]) * 1.5);
  const y0 = Math.max(...head.map((w) => w[3])) + pd.h * 0.02;
  if (pd.h - y0 < pd.h * 0.35) return null;
  return { kind: "fig", box: [pd.w * 0.04, y0, pd.w * 0.96, pd.h * 0.97] };
}

const rich = (t: string) =>
  t.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") ? <b key={i}>{x.slice(2, -2)}</b> : <span key={i}>{x}</span>));

export default function SideView({ data }: { data: SideLoaded }) {
  const { pages, side } = data;
  const win = useMemo(() => winOf(pages), [pages]);
  const fit: Fit = useMemo(() => ({ qPer: 27, sPer: 16, qLine: 54, sLine: 84, room: BOT_END - win.botY - 60 }), [win.botY]);
  const panels = useMemo(() => panelsOf(side.blocks, side.script, pages, fit), [side, pages, fit]);
  const n = panels.length;
  const [i, setI] = useState(0); // n = 끝 장
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  const mid = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const flashEl = useRef<HTMLDivElement>(null);

  // 무대를 화면에 맞춘다
  useLayoutEffect(() => {
    const f = () => {
      const m = mid.current;
      if (!m || !wrap.current || !stage.current) return;
      const k = Math.min(m.clientWidth / W, m.clientHeight / H);
      stage.current.style.transform = `scale(${k})`;
      wrap.current.style.width = W * k + "px";
      wrap.current.style.height = H * k + "px";
    };
    f();
    const ro = new ResizeObserver(f);
    if (mid.current) ro.observe(mid.current);
    return () => ro.disconnect();
  }, []);

  const go = useCallback(
    (d: number) => {
      setDir(d);
      setI((x) => Math.max(0, Math.min(n, x + d)));
    },
    [n],
  );

  // 저절로 넘기기 (그림·표 모션이 있는 장은 3초 더)
  const extra = useRef(0);
  useEffect(() => {
    if (paused || i >= n) return;
    const t = window.setTimeout(() => go(1), (panelSec(panels[i]) + extra.current) * 1000);
    return () => window.clearTimeout(t);
  }, [i, paused, n, panels, go]);

  useEffect(() => {
    if (i >= n) markResult(data.id, { right: 0, total: 0 }, true);
  }, [i, n, data.id]);

  const flash = (s: string) => {
    const f = flashEl.current;
    if (!f) return;
    f.textContent = s;
    f.style.opacity = "1";
    window.clearTimeout((f as unknown as { _t?: number })._t);
    (f as unknown as { _t?: number })._t = window.setTimeout(() => (f.style.opacity = "0"), 650);
  };

  // 손동작: 세로로 밀기 = 넘기기, 탭 = 멈춤/재생
  const touch = useRef<{ y: number; x: number; t: number } | null>(null);
  const wheelAt = useRef(0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown") go(1);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") go(-1);
      else if (e.key === " ") setPaused((p) => !p);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [go]);

  const pn: Panel | null = i < n ? panels[i] : null;
  const p = pn ? pn.p : panels.length ? panels[panels.length - 1].p : Number(Object.keys(pages)[0]);
  const pd = pages[p];
  const k = pd ? Math.min(1000 / pd.w, WIN_MAXH / pd.h) : 1;
  const imgW = pd ? pd.w * k : 1000;
  const imgH = pd ? pd.h * k : win.h;
  const offX = (1000 - imgW) / 2;
  const seen = new Set(i < n ? pn!.blocks : side.blocks.map((b) => b.id));
  const pageBlocks = side.blocks.filter((b) => b.p === p);
  const cur = pn && pd ? boxesOf(pd, [...pn.quiet, ...pn.hl]) : [];
  const done = pd ? pageBlocks.filter((b) => seen.has(b.id)).flatMap((b) => boxesOf(pd, b.lines)) : [];
  // 그림·표 모션: 아래 칸에 남는 자리가 있을 때만 (글 장이 먼저)
  let fig: { box: Box; kind: "table" | "fig"; w: number; h: number } | null = null;
  if (pn && pd) {
    const f = figOf(pd, pn, i === 0 || panels[i - 1].p !== pn.p);
    if (f) {
      const used = (pn.quote ? Math.ceil(pn.quote.length / fit.qPer) * fit.qLine + 90 : 0) + pn.say.split("\n").filter(Boolean).reduce((s2, l) => s2 + Math.max(1, Math.ceil(l.length / fit.sPer)) * fit.sLine + 18, 0);
      const left = BOT_END - win.botY - used - 60;
      const bw = f.box[2] - f.box[0];
      const bh = f.box[3] - f.box[1];
      const sc = Math.min(1000 / bw, left / bh);
      if (left >= 260 && sc * bw >= 600) fig = { ...f, w: bw * sc, h: bh * sc };
    }
  }
  extra.current = fig ? 3 : 0;
  const pagesList = Object.keys(pages).map(Number).sort((a, b) => a - b);
  const filled = side.script.cards.filter((c) => c.filled).length;
  const dropped = Object.values(side.dropped || {}).flat().length;
  const rest = side.rest || [];

  return (
    <div className="pdfm side" role="dialog" aria-modal="true" aria-label={data.title}>
      <header className="ptop">
        <button type="button" className="pib" aria-label="닫기" onClick={() => (window.location.hash = "#home")}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <span className="pt">{data.title}</span>
        <span className="pchip sidecount">{i < n ? `${i + 1}/${n}` : "끝"}</span>
      </header>
      <div className="pmid" ref={mid}>
        <div className="pwrap" ref={wrap}>
          <div
            className="stage"
            ref={stage}
            onTouchStart={(e) => (touch.current = { y: e.touches[0].clientY, x: e.touches[0].clientX, t: Date.now() })}
            onTouchEnd={(e) => {
              const s = touch.current;
              touch.current = null;
              if (!s) return;
              const dy = e.changedTouches[0].clientY - s.y;
              if (Math.abs(dy) > 40) go(dy < 0 ? 1 : -1);
            }}
            onWheel={(e) => {
              const now = Date.now();
              if (Math.abs(e.deltaY) < 20 || now - wheelAt.current < 450) return;
              wheelAt.current = now;
              go(e.deltaY > 0 ? 1 : -1);
            }}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("button")) return;
              setPaused((x) => {
                flash(x ? "▶" : "❚❚");
                return !x;
              });
            }}
          >
            <div className="tag">
              {data.file} · 원문 p.{p}
            </div>
            <div className="sidechip" aria-label="이 쪽에서 본 블록">
              이 쪽 {pageBlocks.filter((b) => seen.has(b.id)).length}/{pageBlocks.length}
            </div>
            {/* 위: 원본 쪽 통째로 (고정) */}
            <div className="win sidewin" style={{ left: WIN_X, top: WIN_Y, height: win.h }}>
              {pd ? (
                <div key={p} className="sidepg" style={{ left: offX, top: (win.h - imgH) / 2, width: imgW, height: imgH }}>
                  <img src={pd.img} alt={`원문 ${p}쪽`} draggable={false} />
                  {done.map((b, j) => (
                    <i key={"d" + j} className="sdone" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4 }} />
                  ))}
                  {cur.map((b, j) => (
                    <i key={`c${i}-${j}`} className="scur" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4, animationDelay: j * 60 + "ms" }} />
                  ))}
                </div>
              ) : null}
            </div>
            {/* 아래: 장 (이것만 넘어간다) */}
            <div className="sidebot" style={{ top: win.botY, height: BOT_END - win.botY }}>
              {pn ? (
                <div key={i} className={"spanel " + (dir > 0 ? "fwd" : "back")}>
                  {pn.quote ? (
                    <div className={"squote" + (pn.head ? " head" : "")}>
                      <span className="slbl">원문{pn.parts > 1 ? ` ${pn.part}/${pn.parts}` : ""}</span>
                      {pn.quote}
                    </div>
                  ) : null}
                  {pn.say ? (
                    <ul className="ssay">
                      {pn.say.split("\n").map((l, j) => (
                        <li key={j}>{rich(l)}</li>
                      ))}
                    </ul>
                  ) : null}
                  {fig && pd ? (
                    <div className={"sfig " + fig.kind} style={{ width: fig.w, height: fig.h }} aria-hidden="true">
                      <div
                        className="sfigin"
                        style={{
                          backgroundImage: `url(${pd.img})`,
                          backgroundSize: `${(pd.w * fig.w) / (fig.box[2] - fig.box[0])}px auto`,
                          backgroundPosition: `${(-fig.box[0] * fig.w) / (fig.box[2] - fig.box[0])}px ${(-fig.box[1] * fig.w) / (fig.box[2] - fig.box[0])}px`,
                        }}
                      />
                      <span className="sfiglbl">{fig.kind === "table" ? "표 크게 보기" : "그림 크게 보기"}</span>
                    </div>
                  ) : null}
                  {!pn.say && pn.filled && pn.quote ? (
                    <p className="sraw">요약 없이 원문 그대로</p>
                  ) : null}
                </div>
              ) : (
                <div key="end" className="spanel fwd send">
                  <p className="sbig">끝까지 다 봤음 🎉</p>
                  <p className="sline">
                    원문 p.{pagesList[0]}
                    {pagesList.length > 1 ? `~${pagesList[pagesList.length - 1]}` : ""}의 글 블록 <b>{side.blocks.length}개</b> 전부 짚었음
                  </p>
                  {filled ? <p className="sline sub">AI가 요약 안 한 {filled}개도 원문 그대로 넣었음</p> : null}
                  {dropped ? <p className="sline sub">뺀 것: 쪽 번호 {dropped}개</p> : null}
                  {rest.length ? (
                    <div className="snext">
                      <p className="sline">
                        고른 범위에 <b>p.{rest[0]}</b>
                        {rest.length > 1 ? `~${rest[rest.length - 1]}` : ""}가 남았음
                      </p>
                      {canContinue(data.file) ? (
                        <button type="button" className="sbtn" onClick={() => continueSide(data.file, rest)}>
                          이어서 만들기
                        </button>
                      ) : (
                        <p className="sline sub">PDF를 다시 올리고 그 쪽부터 고르면 이어서 만들 수 있음</p>
                      )}
                    </div>
                  ) : null}
                  <button type="button" className="sbtn ghost" onClick={() => go(-n)}>
                    처음부터 다시
                  </button>
                </div>
              )}
            </div>
            {/* 장 눈금 */}
            <div className="sdots" aria-hidden="true">
              <i style={{ width: `${(Math.min(i, n) / Math.max(1, n)) * 100}%` }} />
            </div>
            <div className="sflash" ref={flashEl} aria-hidden="true" />
            {i === 0 && !paused ? <p className="shint">위로 밀면 다음 · 탭하면 멈춤</p> : null}
          </div>
        </div>
      </div>
    </div>
  );
}
