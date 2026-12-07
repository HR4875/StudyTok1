"use client";
// 원문 나란히 보기 재생기 (12/7). 1080×1920 무대: 위쪽에 원본 쪽을 통째로 두고(자르지 않는다), 아래쪽 칸에 블록 원문 + 짧은 요약.
// 아래 칸만 넘어간다: 다음 장은 아래에서 올라오고 앞 장은 위로 사라진다. 위 쪽은 그대로 (쪽이 바뀔 때만 바뀐다).
// 손동작: 위로 밀기·휠·→/↓ = 다음 장, 아래로 밀기·←/↑ = 앞 장, 탭 = 멈춤/재생. 장마다 읽는 시간만큼 지나면 저절로 넘어간다.
// 쪽에는 지금 장의 줄을 노랗게, 이미 본 블록은 옅은 초록으로 칠하고, 오른쪽 위에 "이 쪽 n/m"을 둔다: 빠진 데가 없는지 눈으로 확인한다.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FLY_DUR, FLY_GAP, OX_REVEAL, blockBoxes, boxesOf, eqH, itemH, panelSec, panelsOf, type Box, type Fit, type Panel, type SBlock, type SideData, type SideItem, type Viz } from "@/lib/pdfm/side";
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

/** 빽빽한 쪽 (낱말 수): 첫 장이 아니면 지금 장 블록 쪽으로 확대한다 */
const DENSE = 180;
const unionBox = (bs: Box[]): Box => [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
/** 원본 자리 잘라 보이기 (가로 maxW, 세로 maxH 안) */
function cropOf(pd: PageData, box: Box, maxW: number, maxH: number) {
  const pad = Math.max(3, (box[3] - box[1]) * 0.08);
  const b: Box = [Math.max(0, box[0] - pad), Math.max(0, box[1] - pad), Math.min(pd.w, box[2] + pad), Math.min(pd.h, box[3] + pad)];
  const sc = Math.min(maxW / (b[2] - b[0]), maxH / (b[3] - b[1]));
  return { w: (b[2] - b[0]) * sc, h: (b[3] - b[1]) * sc, style: cropStyle(pd, b, sc) };
}

/** 한눈에 그림 (앱이 그린다, 순서대로 드러난다) */
const dl = (j: number) => ({ animationDelay: 0.25 + j * 0.55 + "s" });
function VizView({ v }: { v: Viz }) {
  if (v.k === "table")
    return (
      <div className="svz">
        <table className="svtab">
          <thead>
            <tr className="svin" style={dl(0)}>
              {v.head.map((h, j) => (
                <th key={j}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {v.rows.map((r, j) => (
              <tr key={j} className="svin" style={dl(j + 1)}>
                {r.map((c, q) => (q === 0 ? <th key={q}>{c}</th> : <td key={q}>{c}</td>))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  if (v.k === "flow")
    return (
      <div className="svz svflow">
        {v.steps.map((st, j) => (
          <div key={j} className="svin svstep" style={dl(j)}>
            <span className="svn">{j + 1}</span>
            <span>{st}</span>
            {j < v.steps.length - 1 ? <i className="svarrow" style={dl(j + 0.6)} /> : null}
          </div>
        ))}
      </div>
    );
  if (v.k === "vs")
    return (
      <div className="svz svvs">
        {[v.a, v.b].map((x, j) => (
          <div key={j} className={"svin svside " + (j ? "b" : "a")} style={dl(j * (1 + v.a.pts.length))}>
            <b>{x.t}</b>
            <ul>
              {x.pts.map((t, q) => (
                <li key={q} className="svin" style={dl(j * (1 + v.a.pts.length) + q + 1)}>
                  {t}
                </li>
              ))}
            </ul>
          </div>
        ))}
        <span className="svvsmark">VS</span>
      </div>
    );
  if (v.k === "bars") {
    const max = Math.max(...v.items.map((x) => Math.abs(x.v))) || 1;
    return (
      <div className="svz svbars">
        {v.items.map((x, j) => (
          <div key={j} className="svbar">
            <span className="svbl">{x.l}</span>
            <span className="svbt">
              <i style={{ width: (Math.abs(x.v) / max) * 100 + "%", ...dl(j) }} />
            </span>
            <b className="svin" style={dl(j + 0.5)}>
              {x.v.toLocaleString("ko-KR")}
              {v.unit || ""}
            </b>
          </div>
        ))}
      </div>
    );
  }
  if (v.k === "formula")
    return (
      <div className="svz svform">
        <p className="svin svexpr" style={dl(0)}>
          {math(v.expr, 0)}
        </p>
        {v.parts.map((x, j) => (
          <div key={j} className="svin svpart" style={dl(j + 1)}>
            <b>{math(x.sym, 0)}</b>
            <span>{x.mean}</span>
          </div>
        ))}
      </div>
    );
  return (
    <div className="svz svana">
      <span className="svin svicon" style={dl(0)}>
        {v.icon}
      </span>
      <p className="svin" style={dl(1)}>
        {rich(v.text)}
      </p>
    </div>
  );
}

/** ^x = 위첨자, _x = 아래첨자 (원문 식 글자에서 엔진이 붙인 표시, AI도 같은 표시를 쓴다) */
const math = (t: string, key: string | number) => {
  const parts = t.split(/([\^_](?:\([^)]{1,12}\)|\{[^}]{1,12}\}|[0-9A-Za-z*′+\-−]{1,4}))/g);
  if (parts.length === 1) return <span key={key}>{t}</span>;
  return (
    <span key={key}>
      {parts.map((x, j) => {
        if (!/^[\^_]/.test(x) || x.length < 2) return x;
        const v = x.slice(1).replace(/^[{(](.*)[})]$/, (m, a) => (x[1] === "(" ? m : a));
        return x[0] === "^" ? <sup key={j}>{v}</sup> : <sub key={j}>{v}</sub>;
      })}
    </span>
  );
};
const rich = (t: string) =>
  t.split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") ? <b key={i}>{math(x.slice(2, -2), i)}</b> : math(x, i)));

/** 낱말 칩: 쪽 그림에서 낱말 자리(첫 줄)를 잘라 높이 CHIP_H로 */
const CHIP_H = 66;
function chipOf(pd: PageData | undefined, it: SideItem): { box: Box; sc: number; w: number; h: number } | null {
  if (!pd || !it.w?.length) return null;
  const ws = it.w.map((i) => pd.words[i]).filter(Boolean);
  if (!ws.length) return null;
  const first = ws[0];
  const hh = first[3] - first[1];
  // 첫 줄에 든 단어만 (여러 줄에 걸친 구절은 첫 줄 조각)
  const line = ws.filter((w) => Math.min(w[3], first[3]) - Math.max(w[1], first[1]) > hh * 0.4);
  const last = line[line.length - 1];
  const [fa, fb] = it.cut && line.length === ws.length ? it.cut : [it.cut?.[0] ?? 0, 1];
  const x0 = first[0] + (first[2] - first[0]) * fa;
  const x1 = last[0] + (last[2] - last[0]) * fb;
  // 글자 자리는 글자 수 비례 어림이라 좌우를 조금 넉넉히
  const box: Box = [Math.max(0, x0 - hh * 0.3), Math.min(...line.map((w) => w[1])) - hh * 0.12, Math.min(pd.w, x1 + hh * 0.3), Math.max(...line.map((w) => w[3])) + hh * 0.08];
  const bw = box[2] - box[0];
  const bh = box[3] - box[1];
  const sc = Math.min(CHIP_H / bh, 640 / bw);
  return { box, sc, w: bw * sc, h: bh * sc };
}
const cropStyle = (pd: PageData, box: Box, sc: number) => ({
  backgroundImage: `url(${pd.img})`,
  backgroundSize: `${pd.w * sc}px ${pd.h * sc}px`,
  backgroundPosition: `${-box[0] * sc}px ${-box[1] * sc}px`,
});

export default function SideView({ data }: { data: SideLoaded }) {
  const { pages, side } = data;
  // 개발 검사용 (레드팀 하네스가 읽는다)
  if (process.env.NODE_ENV !== "production" && typeof window !== "undefined") (window as unknown as { __side?: SideLoaded }).__side = data;
  const win = useMemo(() => winOf(pages), [pages]);
  const fit: Fit = useMemo(() => ({ chip: 70, sPer: 20, sLine: 70, gap: 26, room: BOT_END - win.botY - 70 }), [win.botY]);
  const panels = useMemo(() => panelsOf(side.blocks, side.script, fit), [side, fit]);
  const byId = useMemo(() => new Map(side.blocks.map((b) => [b.id, b])), [side]);
  const n = panels.length;
  const [i, setI] = useState(0); // n = 끝 장
  const [dir, setDir] = useState(1);
  const [paused, setPaused] = useState(false);
  /** OX: 장 번호 → 고른 답 (null = 안 고르고 정답만 봄) */
  const [ox, setOx] = useState<Record<number, boolean | null>>({});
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

  // 저절로 넘기기 (그림 크게 보기가 있는 장은 2초 더). OX 장은 OX_REVEAL초 뒤 정답을 보인다
  const extra = useRef(0);
  useEffect(() => {
    if (paused || i >= n) return;
    const ts: number[] = [];
    if (panels[i].kind === "ox") ts.push(window.setTimeout(() => setOx((o) => (i in o ? o : { ...o, [i]: null })), OX_REVEAL * 1000));
    ts.push(window.setTimeout(() => go(1), (panelSec(panels[i]) + extra.current) * 1000));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [i, paused, n, panels, go]);

  useEffect(() => {
    if (i >= n) {
      const qs = panels.map((pn, j) => (pn.kind === "ox" && j in ox && ox[j] != null ? (ox[j] === pn.ox!.a ? 1 : 0) : -1)).filter((x) => x >= 0);
      markResult(data.id, { right: qs.filter((x) => x === 1).length, total: qs.length }, true);
    }
  }, [i, n, data.id, panels, ox]);

  const flash = (s: string) => {
    const f = flashEl.current;
    if (!f) return;
    f.textContent = s;
    f.style.opacity = "1";
    window.clearTimeout((f as unknown as { _t?: number })._t);
    (f as unknown as { _t?: number })._t = window.setTimeout(() => (f.style.opacity = "0"), 650);
  };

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
  const offY = (win.h - imgH) / 2;
  const seen = new Set(i < n ? pn!.blocks : side.blocks.map((b) => b.id));
  const pageBlocks = side.blocks.filter((b) => b.p === p);
  const boxesOfBlock = (b: SBlock) => (pd ? blockBoxes(pd, b) : []);
  const done = pageBlocks.filter((b) => seen.has(b.id)).flatMap(boxesOfBlock);
  const hbBlocks = pn ? pn.hb.map((id) => byId.get(id)).filter((b): b is SBlock => !!b && b.p === p) : [];
  const card = hbBlocks.flatMap(boxesOfBlock);
  const chips = pn ? pn.items.map((it) => chipOf(pd, it)) : [];

  // 카메라: 빽빽한 쪽은 쪽의 첫 장이 아니면 지금 장 블록 쪽으로 확대 (위 쪽은 그대로 한 장, 확대만)
  let cam = { z: 1, tx: 0, ty: 0 };
  // 확대 자리: 이 장 항목이 붙은 블록 (없으면 지금 카드 블록). OX·그림 장은 같은 쪽의 바로 앞 항목 장 자리를 그대로 (쪽 전체로 줄였다 다시 키우지 않게)
  let camPn: Panel | null = pn;
  if (pn && pn.kind !== "items") {
    camPn = null;
    for (let j = i - 1; j >= 0 && panels[j].p === pn.p; j--)
      if (panels[j].kind === "items") {
        camPn = panels[j];
        break;
      }
  }
  const camCard = camPn ? camPn.hb.map((id) => byId.get(id)).filter((b): b is SBlock => !!b && b.p === p).flatMap(boxesOfBlock) : [];
  const focus = camPn && pd ? [...new Set(camPn.items.map((it) => it.b).filter((b): b is number => b != null))].map((id) => byId.get(id)).filter((b): b is SBlock => !!b && b.p === p).flatMap(boxesOfBlock) : [];
  if (pd && camPn && !camPn.first && pd.words.length > DENSE && (focus.length || camCard.length)) {
    const bb = unionBox(focus.length ? focus : camCard);
    const pad = 0.03;
    const u0 = (bb[0] - pd.w * pad) * k;
    const u1 = (bb[2] + pd.w * pad) * k;
    const v0 = (bb[1] - pd.h * pad) * k;
    const v1 = (bb[3] + pd.h * pad) * k;
    const z = Math.min(2.6, (1000 * 0.96) / (u1 - u0), (win.h * 0.96) / (v1 - v0));
    if (z >= 1.2) {
      let tx = 500 - offX - ((u0 + u1) / 2) * z;
      let ty = win.h / 2 - offY - ((v0 + v1) / 2) * z;
      tx = Math.min(-offX, Math.max(1000 - offX - imgW * z, tx));
      ty = Math.min(-offY, Math.max(win.h - offY - imgH * z, ty));
      if (imgW * z < 1000) tx = (1000 - imgW * z) / 2 - offX;
      if (imgH * z < win.h) ty = (win.h - imgH * z) / 2 - offY;
      cam = { z, tx, ty };
    }
  }

  // 낱말 날아오기: 쪽의 낱말 자리 → 아래 칸 칩 자리. 장이 바뀔 때마다 (앱 모션)
  const slots = useRef<(HTMLSpanElement | null)[]>([]);
  useLayoutEffect(() => {
    const st = stage.current;
    if (!st || !pn || !pd || pn.kind !== "items") return;
    let reduce = false;
    try {
      reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      reduce = false;
    }
    if (reduce) return;
    const sr = st.getBoundingClientRect();
    const zs = sr.width / W || 1;
    const made: HTMLElement[] = [];
    const timers: number[] = [];
    // 카메라가 움직이는 동안(0.5초) 기다렸다 날린다
    const camWait = cam.z > 1 ? 350 : 0;
    pn.items.forEach((it, j) => {
      const c = chips[j];
      const slot = slots.current[j];
      if (!c || !slot) return;
      const r = slot.getBoundingClientRect();
      const dx = (r.left - sr.left) / zs;
      const dy = (r.top - sr.top) / zs;
      const sx = WIN_X + offX + cam.tx + c.box[0] * k * cam.z;
      const sy = WIN_Y + offY + cam.ty + c.box[1] * k * cam.z;
      const sw = (c.box[2] - c.box[0]) * k * cam.z;
      const el = slot.cloneNode(true) as HTMLElement;
      el.classList.add("sfly");
      el.removeAttribute("style");
      Object.assign(el.style, { left: dx + "px", top: dy + "px", width: r.width / zs + "px", height: r.height / zs + "px" });
      st.appendChild(el);
      made.push(el);
      const s0 = Math.max(0.15, sw / (r.width / zs));
      const delay = j * FLY_GAP * 1000 + 250 + camWait;
      const a = el.animate(
        [
          { transform: `translate(${sx - dx}px, ${sy - dy}px) scale(${s0})`, opacity: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" },
          { transform: `translate(${(sx - dx) * 0.45}px, ${(sy - dy) * 0.55 - 40}px) scale(${(s0 + 1) / 2 + 0.25})`, opacity: 1, boxShadow: "0 18px 40px rgba(0,23,51,.28)", offset: 0.55 },
          { transform: "translate(0,0) scale(1)", opacity: 1, boxShadow: "0 0 0 rgba(0,0,0,0)" },
        ],
        { duration: FLY_DUR * 1000, delay, easing: "cubic-bezier(.3,.7,.2,1)", fill: "both" },
      );
      a.onfinish = () => {
        slot.style.opacity = "1";
        el.remove();
      };
      timers.push(window.setTimeout(() => (slot.style.opacity = "1"), delay + FLY_DUR * 1000 + 60));
    });
    return () => {
      made.forEach((e) => e.remove());
      timers.forEach((t) => window.clearTimeout(t));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  // 그림·표 크게 보기: 이 장에 그림·표 블록 항목이 있고 아래 칸에 자리가 남을 때
  let fig: { w: number; h: number; style: React.CSSProperties; kind: "fig" | "table" } | null = null;
  if (pn && pd && pn.fig != null) {
    const fb = byId.get(pn.fig);
    const box = fb ? (fb.kind === "fig" ? fb.box : unionBox(blockBoxes(pd, fb))) : undefined;
    if (fb && box) {
      const used = pn.items.reduce((s2, it) => s2 + itemH(it, fit), 0) + (pn.eq || []).reduce((s2, id) => s2 + eqH(byId.get(id)!) + 30, 0);
      const left = BOT_END - win.botY - used - 80;
      if (left >= 200) {
        const c = cropOf(pd, box, 1000, Math.min(left, 520));
        if (c.w >= 300) fig = { ...c, kind: fb.kind === "tab" ? "table" : "fig" };
      }
    }
  }
  extra.current = fig ? 2 : 0;
  // 그림 크게 보기가 아래 칸 밖으로 넘치면(어림이 틀린 장) 줄여서 남은 자리에만 맞춘다: 항목·식을 가리지 않게
  const figEl = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = figEl.current;
    if (!el) return;
    const bot = el.parentElement?.parentElement;
    if (!bot) return;
    const room = bot.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
    const h = el.getBoundingClientRect().height;
    if (room < h) {
      const k2 = room / h;
      if (k2 < 0.45) el.style.display = "none";
      else el.style.transform = `scale(${k2})`, (el.style.transformOrigin = "50% 0");
    }
  });
  const pagesList = Object.keys(pages).map(Number).sort((a, b) => a - b);
  const all = side.script.cards.flatMap((c) => c.items);
  const raw = all.filter((it) => it.filled).length;
  const skipN = (side.script.skip || []).length;
  const keys = all.filter((it) => it.k && !it.filled).slice(0, 6);
  const rest = side.rest || [];
  const anyFly = !!pn && pn.items.some((_, j) => chips[j]);
  const oxDone = panels.map((q, j) => (q.kind === "ox" && j in ox && ox[j] != null ? ox[j] === q.ox!.a : null)).filter((x) => x != null);
  const eqFirst = new Set<number>();

  const answer = (v: boolean) => {
    if (!pn || pn.kind !== "ox" || (i in ox && ox[i] != null)) return;
    setOx((o) => ({ ...o, [i]: v }));
    flash(v === pn.ox!.a ? "⭕" : "❌");
  };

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
              const s0 = touch.current;
              touch.current = null;
              if (!s0) return;
              const dy = e.changedTouches[0].clientY - s0.y;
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
            <div className="sidechip" aria-label="이 쪽에서 짚은 블록">
              이 쪽 {pageBlocks.filter((b) => seen.has(b.id)).length}/{pageBlocks.length}
            </div>
            {/* 위: 원본 쪽 (고정, 빽빽한 쪽은 지금 자리로 확대) */}
            <div className="win sidewin" style={{ left: WIN_X, top: WIN_Y, height: win.h }}>
              {pd ? (
                <div key={p} className="sidepg" style={{ left: offX, top: offY, width: imgW, height: imgH, transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.z})` }}>
                  <img src={pd.img} alt={`원문 ${p}쪽`} draggable={false} />
                  {done.map((b, j) => (
                    <i key={"d" + j} className="sdone" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4 }} />
                  ))}
                  {card.map((b, j) => (
                    <i key={`c${i}-${j}`} className="scard" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4 }} />
                  ))}
                  {pn
                    ? pn.items.map((it, j) =>
                        it.w && pd
                          ? boxesOf(pd, [it.w]).map((b, q) => (
                              <i key={`t${i}-${j}-${q}`} className="scur" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4, animationDelay: j * FLY_GAP * 1000 + "ms" }} />
                            ))
                          : null,
                      )
                    : null}
                </div>
              ) : null}
              {pd && cam.z > 1 ? (
                <div className="smini" aria-hidden="true" style={{ width: 170, height: (170 * imgH) / imgW }}>
                  <img src={pd.img} alt="" draggable={false} />
                  <i
                    style={{
                      left: ((-cam.tx - offX) / cam.z / imgW) * 170,
                      top: (((-cam.ty - offY) / cam.z / imgH) * 170 * imgH) / imgW,
                      width: (1000 / cam.z / imgW) * 170,
                      height: ((win.h / cam.z / imgH) * 170 * imgH) / imgW,
                    }}
                  />
                </div>
              ) : null}
            </div>
            {/* 아래: 장 (이것만 넘어간다) */}
            <div className="sidebot" style={{ top: win.botY, height: BOT_END - win.botY }}>
              {pn && pn.kind === "hook" ? (
                <div key={i} className="spanel fwd shook">
                  <p className="shk1">오늘 정복할 것</p>
                  <p className="shk2">{side.script.title}</p>
                  <p className="shk3">{rich(side.script.hook || "")}</p>
                  <p className="shk4">
                    원문 p.{pagesList[0]}
                    {pagesList.length > 1 ? `~${pagesList[pagesList.length - 1]}` : ""}
                    {rest.length ? ` (다음 편 p.${rest[0]}${rest.length > 1 ? `~${rest[rest.length - 1]}` : ""})` : ""} · 위 쪽이 초록으로 칠해지면 짚은 곳
                  </p>
                </div>
              ) : pn && pn.kind === "ox" ? (
                <div key={i} className="spanel fwd sox">
                  <p className="svhead">OX 퀴즈 · p.{pn.p}</p>
                  <p className="soxq">{pn.ox!.q}</p>
                  <div className="soxbtns">
                    {[true, false].map((v) => {
                      const shown = i in ox;
                      const mine = ox[i] === v;
                      return (
                        <button key={String(v)} type="button" className={"soxb" + (shown && pn.ox!.a === v ? " right" : "") + (mine && pn.ox!.a !== v ? " wrong" : "")} onClick={() => answer(v)} aria-label={v ? "O" : "X"}>
                          {v ? "O" : "X"}
                        </button>
                      );
                    })}
                  </div>
                  {i in ox ? (
                    <p className="soxwhy">
                      <b>{ox[i] == null ? "정답" : ox[i] === pn.ox!.a ? "정답!" : "땡!"}</b> {pn.ox!.a ? "O" : "X"} · {pn.ox!.why}
                    </p>
                  ) : (
                    <p className="soxwhy sub">{OX_REVEAL}초 뒤 정답 공개</p>
                  )}
                </div>
              ) : pn ? (
                <div key={i} className={"spanel " + (dir > 0 ? "fwd" : "back")}>
                  {pn.viz ? (
                    <>
                      <p className="svhead">한눈에 보기</p>
                      <VizView v={pn.viz} />
                    </>
                  ) : null}
                  <ul className="sitems">
                    {pn.items.map((it, j) => {
                      const c = chips[j];
                      const t0 = j * FLY_GAP + (anyFly ? FLY_DUR + 0.25 : 0.1);
                      const eb = it.b != null && pn.eq?.includes(it.b) && !eqFirst.has(it.b) ? byId.get(it.b) : undefined;
                      if (eb) eqFirst.add(eb.id);
                      const ec = eb && pd && eb.box ? cropOf(pd, eb.box, 980, 150) : null;
                      return (
                        <li key={j} className="sgrp">
                          {ec ? (
                            <div className="seq" style={{ animationDelay: j * FLY_GAP + "s" }}>
                              <span className="seqlbl">원본 식</span>
                              <div className="seqimg" style={{ width: ec.w, height: ec.h, ...ec.style }} />
                            </div>
                          ) : null}
                          {it.filled ? (
                            <div className="sitem sraw2" style={{ animationDelay: j * 0.12 + "s" }}>
                              <span className="sraw2t">{math(it.t, 0)}</span>
                            </div>
                          ) : (
                            <div className={"sitem" + (it.k ? " key" : " small") + (it.t.length > 14 ? " swide" : "")} style={{ animationDelay: (anyFly ? j * FLY_GAP + 0.25 : j * 0.12) + "s" }}>
                              <span className={"schip txt" + (c ? "" : " nofly")} ref={(el) => void (slots.current[j] = el)} style={{ opacity: c && anyFly ? 0 : 1 }}>
                                {math(it.t, 0)}
                              </span>
                              <span className="ss" style={{ animationDelay: t0 + "s" }}>
                                {rich(it.s)}
                              </span>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                  {fig ? (
                    <div className={"sfig " + fig.kind} ref={figEl} style={{ width: fig.w, height: fig.h }} aria-hidden="true">
                      <div className="sfigin" style={fig.style} />
                      <span className="sfiglbl">{fig.kind === "table" ? "표 크게 보기" : "그림 크게 보기"}</span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div key="end" className="spanel fwd send">
                  <p className="sbig">{rest.length ? "이번 편 끝 👏" : "끝까지 다 봤음 🎉"}</p>
                  {rest.length ? (
                    <div className="snext">
                      <p className="sline swarn">
                        ⚠ 아직 안 본 쪽: <b>p.{rest[0]}{rest.length > 1 ? `~${rest[rest.length - 1]}` : ""}</b> ({rest.length}쪽) · 이어서 만들어야 범위 전체를 봄
                      </p>
                      {canContinue(data.file) ? (
                        <button type="button" className="sbtn" onClick={() => continueSide(data.file, rest)}>
                          다음 편 만들기 (p.{rest[0]}~)
                        </button>
                      ) : (
                        <p className="sline sub">PDF를 다시 올리고 p.{rest[0]}부터 고르면 이어서 만들 수 있음</p>
                      )}
                    </div>
                  ) : null}
                  <p className="sline">
                    원문 p.{pagesList[0]}
                    {pagesList.length > 1 ? `~${pagesList[pagesList.length - 1]}` : ""}의 글·그림·표 블록 <b>{side.blocks.length}개</b>를 위 쪽에서 모두 짚었음{rest.length ? " (이번 편 범위)" : ""}
                  </p>
                  <p className="sline sub">
                    {oxDone.length ? `OX ${oxDone.filter(Boolean).length}/${oxDone.length} 맞힘` : ""}
                    {raw ? `${oxDone.length ? " · " : ""}풀이 없이 원문 그대로 보인 블록 ${raw}개` : ""}
                    {skipN ? `${oxDone.length || raw ? " · " : ""}머리말·쪽 표시 ${skipN}개는 쪽에서만 짚음` : ""}
                  </p>
                  {keys.length ? (
                    <div className="skeys">
                      <p className="svhead">핵심만 다시</p>
                      <ul>
                        {keys.map((it, j) => (
                          <li key={j}>
                            <b>{math(it.t, 0)}</b> {rich(it.s)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  <button type="button" className="sbtn ghost" onClick={() => go(-n)}>
                    처음부터 다시
                  </button>
                </div>
              )}
            </div>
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
