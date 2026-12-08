"use client";
// 원문 나란히 보기 재생기 (12/7). 1080×1920 무대: 위쪽에 원본 쪽을 통째로 두고(자르지 않는다), 아래쪽 칸에 블록 원문 + 짧은 요약.
// 아래 칸만 넘어간다: 다음 장은 아래에서 올라오고 앞 장은 위로 사라진다. 위 쪽은 그대로 (쪽이 바뀔 때만 바뀐다).
// 손동작: 위로 밀기·휠·→/↓ = 다음 장, 아래로 밀기·←/↑ = 앞 장, 탭 = 멈춤/재생. 장마다 읽는 시간만큼 지나면 저절로 넘어간다.
// 쪽에는 지금 장의 줄을 노랗게, 이미 본 블록은 옅은 초록으로 칠하고, 오른쪽 위에 "이 쪽 n/m"을 둔다: 빠진 데가 없는지 눈으로 확인한다.
import { recordLoose } from "@/lib/film/study";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FLY_DUR, FLY_GAP, OX_REVEAL, blockBoxes, boxesOf, eqH, itemH, panelSec, panelsOf, type Box, type Fit, type Panel, type SBlock, type SideData, type SideItem, type Viz } from "@/lib/pdfm/side";
import { continueSide, canContinue, resumeSeries } from "@/lib/pdfm/sideMake";
import { getSeries, markResult, usePdfm } from "@/lib/pdfm/store";
import { Diagram, Icon, dl } from "./Diagram";
import type { PageData, Pages } from "@/lib/pdfm/types";
import "./pdfm.css";

const W = 1080;
const H = 1920;
/** OX: 이 초가 지나면 "답 보기" 버튼 (카운트다운은 보이지 않는다) */
const OX_PEEK = 10;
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
  series?: { sid: string; k: number; n: number };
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
  // 가로 여백은 넉넉히: 글자 첫 낱자가 잘리지 않게 ("raining" 잘림)
  const padX = Math.max(8, pad, (box[2] - box[0]) * 0.03);
  const b: Box = [Math.max(0, box[0] - padX), Math.max(0, box[1] - pad), Math.min(pd.w, box[2] + padX), Math.min(pd.h, box[3] + pad)];
  const sc = Math.min(maxW / (b[2] - b[0]), maxH / (b[3] - b[1]));
  return { w: (b[2] - b[0]) * sc, h: (b[3] - b[1]) * sc, style: cropStyle(pd, b, sc) };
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
/** 가운뎃점·빗금 뒤에 줄바꿈 자리를 둔다: "Task·Organization·Person"이 낱말 중간에서 꺾이지 않게 */
const soft = (t: string) => t.replace(/([·/])(?=\S)/g, "$1\u200B");
const rich = (t: string) =>
  soft(t).split(/(\*\*[^*]+\*\*)/g).map((x, i) => (x.startsWith("**") && x.endsWith("**") ? <b key={i}>{math(x.slice(2, -2), i)}</b> : math(x, i)));

/** 글자 없는 그림·사진 풀이의 낱말 ("그림", "사진"): 노란 칩 대신 회색 그림 표시 */
const PIC = /^(그림|사진|이미지|만화|도식|표)\s*\d*$/;

/** 그림을 남는 높이에 맞춘다: 넘치면 줄이고(0.7배까지), 남으면 조금 내린다 */
function FitBox({ room, children }: { room: number; children: React.ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(1);
  const [h, setH] = useState<number | undefined>(undefined);
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    const nat = el.scrollHeight;
    const want = room - 60;
    // 넘치면 줄이고 (가로가 꽉 찬 그림은 키울 수 없다), 남으면 위아래 가운데쯤으로
    const kk = nat > 0 ? Math.max(0.7, Math.min(1, want / nat)) : 1;
    setK(kk);
    setH(nat * kk);
    setTop(Math.max(0, Math.min(180, (want - nat * kk) / 2.5)));
  }, [room, children]);
  return (
    <div style={{ height: h, position: "relative", marginTop: top }}>
      <div ref={inner} style={{ transform: `scale(${k})`, transformOrigin: "50% 0", width: "100%" }}>
        {children}
      </div>
    </div>
  );
}

/** 칩 글: 길면 낱말 경계에서 30자 안팎으로 자르고 "…" (낱말 중간에서 끊지 않는다) */
const shortSame = new Set<string>();
const shortT = (t: string) => {
  if (t.length <= 48) return t;
  const cut = t.lastIndexOf(" ", 44);
  return (cut > 16 ? t.slice(0, cut) : t.slice(0, 44)).replace(/[\s,·:;(/&-]+$/, "") + "…";
};
/** 낱말 칩: 쪽 그림에서 낱말 자리(첫 줄)를 잘라 높이 CHIP_H로 */
const CHIP_H = 66;
function chipOf(pd: PageData | undefined, it: SideItem): { box: Box; sc: number; w: number; h: number } | null {
  if (!pd || !it.w?.length) return null;
  const ws = it.w.map((i) => pd.words[i]).filter(Boolean);
  if (!ws.length) return null;
  const first = ws[0];
  const hh = first[3] - first[1];
  // 첫 줄에 든 단어만 (여러 줄에 걸친 구절은 첫 줄 조각)
  const line0 = ws.filter((w) => Math.min(w[3], first[3]) - Math.max(w[1], first[1]) > hh * 0.4);
  // 긴 구절은 앞 26자 안팎(낱말 경계)까지만 칩으로: 칩이 작아져 읽기 힘들어지지 않게
  const line: typeof line0 = [];
  let len = 0;
  for (const w of line0) {
    if (line.length && len + w[4].length > 26) break;
    line.push(w);
    len += w[4].length + 1;
  }
  const last = line[line.length - 1];
  const [fa, fb] = it.cut && line.length === ws.length ? it.cut : [it.cut?.[0] ?? 0, 1];
  const x0 = first[0] + (first[2] - first[0]) * fa;
  const x1 = last[0] + (last[2] - last[0]) * fb;
  // 글자 자리는 글자 수 비례 어림이라 좌우를 조금 넉넉히
  const box: Box = [Math.max(0, x0 - hh * 0.3), Math.min(...line.map((w) => w[1])) - hh * 0.25, Math.min(pd.w, x1 + hh * 0.3), Math.max(...line.map((w) => w[3])) + hh * 0.15];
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
  const [wrongOpen, setWrongOpen] = useState(false);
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

  // 넘기기 (12/4 결정): 장의 모션이 끝나면 멈춰서 넘기기를 기다린다 (자동 넘김은 보기 설정에서 켤 때만).
  // 모션이 끝나면 아래에 "넘기기" 안내가 살짝 뜬다. OX 장은 10초 지나면 "답 보기" 버튼이 뜬다 (카운트다운 없음)
  const extra = useRef(0);
  const [auto, setAuto] = useState(false);
  useEffect(() => {
    try {
      setAuto(localStorage.getItem("st.side.auto") === "1");
    } catch {
      /* storage blocked */
    }
  }, []);
  const [settled, setSettled] = useState(false);
  const [peek, setPeek] = useState(false);
  useEffect(() => {
    setSettled(false);
    setPeek(false);
    if (i >= n) return;
    const ts: number[] = [];
    const sec = panelSec(panels[i]) + extra.current;
    ts.push(window.setTimeout(() => setSettled(true), Math.min(sec, panels[i].kind === "ox" ? 0.8 : sec) * 1000));
    if (panels[i].kind === "ox") ts.push(window.setTimeout(() => setPeek(true), OX_PEEK * 1000));
    if (auto && !paused && panels[i].kind !== "ox") ts.push(window.setTimeout(() => go(1), (sec + 1.2) * 1000));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [i, paused, n, panels, go, auto]);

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
  const boxesOfBlock = (b: SBlock) => (pd ? blockBoxes(pd, b) : []);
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
      const sh = (c.box[3] - c.box[1]) * k * cam.z;
      // EOQ 방식: 쪽에서 그 낱말 자리를 실제 PDF 그림 그대로 잘라 들어 올린다 → 아래 칩 자리로 날아가 → 글자 칩으로 바뀐다
      const tw = r.width / zs;
      const th = r.height / zs;
      const lift = document.createElement("div");
      lift.className = "sfly slift";
      const lsc = th / sh; // 도착 높이에 맞춘 배율
      const cw = sw * lsc;
      Object.assign(lift.style, {
        left: dx + "px",
        top: dy + "px",
        width: cw + "px",
        height: th + "px",
        backgroundImage: `url(${pd.img})`,
        backgroundSize: `${imgW * cam.z * lsc}px ${imgH * cam.z * lsc}px`,
        backgroundPosition: `${-c.box[0] * k * cam.z * lsc}px ${-c.box[1] * k * cam.z * lsc}px`,
      });
      st.appendChild(lift);
      made.push(lift);
      const s0 = 1 / lsc;
      const delay = j * FLY_GAP * 1000 + 300 + camWait;
      const a = lift.animate(
        [
          { transform: `translate(${sx - dx}px, ${sy - dy}px) scale(${s0})`, boxShadow: "0 0 0 rgba(0,0,0,0)", opacity: 1 },
          { transform: `translate(${sx - dx}px, ${sy - dy - 14}px) scale(${s0 * 1.18})`, boxShadow: "0 16px 34px rgba(0,23,51,.32)", opacity: 1, offset: 0.22 },
          { transform: `translate(${(sx - dx) * 0.4}px, ${(sy - dy) * 0.5 - 50}px) scale(${(s0 + 1) / 2 + 0.2})`, boxShadow: "0 22px 44px rgba(0,23,51,.28)", opacity: 1, offset: 0.62 },
          { transform: "translate(0,0) scale(1)", boxShadow: "0 0 0 rgba(0,0,0,0)", opacity: 1 },
        ],
        { duration: FLY_DUR * 1000 + 250, delay, easing: "cubic-bezier(.3,.7,.2,1)", fill: "both" },
      );
      a.onfinish = () => {
        slot.style.opacity = "1";
        const b2 = lift.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: "both" });
        b2.onfinish = () => lift.remove();
      };
      timers.push(window.setTimeout(() => (slot.style.opacity = "1"), delay + FLY_DUR * 1000 + 320));
      void tw;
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
  // 예상 시간: 장마다 보는 초 + 넘기는 1.5초
  const mins = Math.max(1, Math.round(panels.reduce((t, q) => t + panelSec(q) + 1.5, 0) / 60));
  const oxN = panels.filter((q) => q.kind === "ox").length;
  const all = side.script.cards.flatMap((c) => c.items);
  const raw = all.filter((it) => it.filled).length;
  const skipN = (side.script.skip || []).length;
  const keys = all.filter((it) => it.k && !it.filled).slice(0, 6);
  const rest = side.rest || [];
  const anyFly = !!pn && pn.items.some((_, j) => chips[j]);
  const oxDone = panels.map((q, j) => (q.kind === "ox" && j in ox && ox[j] != null ? ox[j] === q.ox!.a : null)).filter((x) => x != null);
  const eqFirst = new Set<number>();

  // 시리즈: 다음 편 상태 (뒤에서 만드는 중이면 다 되는 대로 버튼이 바뀐다)
  usePdfm();
  const ser = data.series ? { ...data.series, ...(getSeries(data.series.sid) ? { n: getSeries(data.series.sid)!.parts.length } : {}) } : null;
  const next = ser ? getSeries(ser.sid)?.parts[ser.k] || null : null;
  // 틀린 확인 문제: 그 문제 장으로 돌아가 다시 풀기
  const wrongAt = panels.map((q, j) => (q.kind === "ox" && j in ox && ox[j] !== q.ox!.a ? j : -1)).filter((j) => j >= 0);
  const retryWrong = () => {
    const first = wrongAt[0];
    setOx((o) => {
      const c = { ...o };
      for (const j of wrongAt) delete c[j];
      return c;
    });
    setDir(-1);
    setI(first);
  };

  const answer = (v: boolean) => {
    if (!pn || pn.kind !== "ox" || (i in ox && ox[i] != null)) return;
    setOx((o) => ({ ...o, [i]: v }));
    flash(v === pn.ox!.a ? "O" : "X");
    // 오답노트·간격 복습(1·3·7일)에 넣는다: 앱의 복습 탭에서 다시 나온다 (O/X 두 고르기)
    const ok = v === pn.ox!.a;
    const xsid = ("x" + data.id).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24);
    const k = panels.slice(0, i).filter((q) => q.kind === "ox").length;
    if (xsid.length > 1 && k < 1000) recordLoose(xsid, k, { q: pn.ox!.q, choices: ["O 맞다", "X 아니다"], answer: pn.ox!.a ? 0 : 1, why: pn.ox!.why, title: `${data.title} · 확인 문제 ${k + 1}` }, ok);
  };

  return (
    <div className="pdfm side" role="dialog" aria-modal="true" aria-label={data.title}>
      <header className="ptop">
        <button type="button" className="pib" aria-label="닫기" onClick={() => (window.location.hash = "#home")}>
          <svg viewBox="0 0 24 24" style={{ fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round" }}>
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <span className="pt">{data.title}</span>
        {ser ? <span className="pchip sideser">{ser.k}/{ser.n}편</span> : null}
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
              if ((e.target as HTMLElement).closest("button, a, .ssheet")) return;
              if (auto) {
                setPaused((x) => {
                  flash(x ? "▶" : "❚❚");
                  return !x;
                });
                return;
              }
              // 탭: 왼쪽 3분의 1은 앞 장, 나머지는 다음 장 (OX는 답을 고르거나 답 보기를 눌러야 넘어간다)
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              const left = e.clientX - r.left < r.width / 3;
              if (left) go(-1);
              else if (!(pn && pn.kind === "ox" && !(i in ox))) go(1);
            }}
          >
            <div className="tag">
              {data.file} · 원문 p.{p}
            </div>
            {/* 위: 원본 쪽 (고정, 빽빽한 쪽은 지금 자리로 확대) */}
            <div className="win sidewin" style={{ left: WIN_X, top: WIN_Y, height: win.h }}>
              {pd ? (
                <div key={p} className="sidepg" style={{ left: offX, top: offY, width: imgW, height: imgH, transform: `translate(${cam.tx}px, ${cam.ty}px) scale(${cam.z})` }}>
                  <img src={pd.img} alt={`원문 ${p}쪽`} draggable={false} />
                  {pn
                    ? pn.items.map((it, j) =>
                        it.w && pd
                          ? boxesOf(pd, [it.w]).map((b, q) => (
                              <i key={`t${i}-${j}-${q}`} className="scur" style={{ left: b[0] * k - 3, top: b[1] * k - 2, width: (b[2] - b[0]) * k + 6, height: (b[3] - b[1]) * k + 4, animationDelay: j * FLY_GAP * 1000 + (cam.z > 1 ? 350 : 0) + "ms" }} />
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
            <div className={"sidebot" + (pn ? "" : " endm")} style={pn ? { top: win.botY, height: BOT_END - win.botY } : { top: WIN_Y, height: BOT_END - WIN_Y }}>
              {pn && pn.kind === "hook" ? (
                <div key={i} className="spanel fwd shook">
                  <p className="shk1">오늘 정복할 것</p>
                  <p className="shk2">{side.script.title}</p>
                  <p className="shk3">{rich(side.script.hook || "")}</p>
                  <p className="shk4">
                    원문 p.{pagesList[0]}
                    {pagesList.length > 1 ? `~${pagesList[pagesList.length - 1]}` : ""}
                    {ser ? ` · ${ser.k}/${ser.n}편` : ""}
                  </p>
                  <p className="shk5">
                    약 {mins}분 · 확인 문제 {oxN}개
                  </p>
                </div>
              ) : pn && pn.kind === "ox" ? (
                <div key={i} className={"spanel fwd sox" + (i in ox ? " done" : "")}>
                  <p className="svhead">확인 문제 · p.{pn.p}</p>
                  <p className="soxq">{pn.ox!.q}</p>
                  <div className="soxbtns">
                    {[true, false].map((v) => {
                      const shown = i in ox;
                      const mine = ox[i] === v;
                      const right = shown && pn.ox!.a === v;
                      return (
                        <button key={String(v)} type="button" className={"soxb" + (right ? " right" : "") + (mine && pn.ox!.a !== v ? " wrong" : "") + (shown && !right && !mine ? " soff" : "")} onClick={() => answer(v)} aria-label={v ? "O" : "X"} disabled={shown}>
                          <span className="soxsym">{v ? "O" : "X"}</span>
                          {shown && (mine || right) ? <span className="soxtag">{right ? (mine ? "내 답 · 정답" : "정답") : "내 답"}</span> : null}
                        </button>
                      );
                    })}
                  </div>
                  {i in ox ? (
                    <div className={"soxres" + (ox[i] != null && ox[i] !== pn.ox!.a ? " bad" : "")}>
                      <p className="soxt">{ox[i] == null ? `정답은 ${pn.ox!.a ? "O" : "X"}예요` : ox[i] === pn.ox!.a ? "맞았어요!" : `아까워요. 정답은 ${pn.ox!.a ? "O" : "X"}예요`}</p>
                      <p className="soxwhy">{pn.ox!.why}</p>
                      {ox[i] != null && ox[i] !== pn.ox!.a ? <p className="soxnote">틀린 문제는 끝에서 다시 풀 수 있어요</p> : null}
                      <button type="button" className="sbtn soxnext" onClick={() => go(1)}>
                        다음
                      </button>
                    </div>
                  ) : peek ? (
                    <button type="button" className="speek" onClick={() => setOx((o) => ({ ...o, [i]: null }))}>
                      답 보기
                    </button>
                  ) : null}
                </div>
              ) : pn && pn.kind === "idea" && pn.idea ? (
                <div key={i} className={"spanel sidea " + (dir > 0 ? "fwd" : "back")}>
                  <FitBox room={BOT_END - win.botY - 70}>
                    <p className="svhead">쉽게 이해하기</p>
                    <div className={"siscene n" + pn.idea.sc.length}>
                      {pn.idea.sc.map((x, j) => (
                        <span key={j} className="sistep">
                          {x.op ? (
                            <span className="svin siop" style={dl(j * 2 - 1)}>
                              {x.op}
                            </span>
                          ) : null}
                          <span className="svin sific" style={dl(j * 2)}>
                            <span className={"sicirc c" + (j % 3)}>
                              <Icon name={x.i} size={pn.idea!.sc.length > 2 ? 92 : 112} color={["#0A5FC4", "#C2410C", "#15803D"][j % 3]} />
                            </span>
                            {x.l ? <b>{x.l}</b> : null}
                          </span>
                        </span>
                      ))}
                    </div>
                    <p className="svin sit" style={dl(pn.idea.sc.length * 2 - 1)}>
                      {math(pn.idea.t, 0)}
                    </p>
                    <p className="svin sie" style={dl(pn.idea.sc.length * 2)}>
                      {rich(pn.idea.e)}
                    </p>
                    {pn.idea.eg ? (
                      <div className="svin sieg" style={dl(pn.idea.sc.length * 2 + 2)}>
                        <span className="siegl">
                          <Icon name="lightbulb" size={34} color="#B45309" /> 예를 들면
                        </span>
                        <p>{rich(pn.idea.eg)}</p>
                      </div>
                    ) : null}
                  </FitBox>
                </div>
              ) : pn ? (
                <div key={i} className={"spanel " + (dir > 0 ? "fwd" : "back") + (!pn.viz && pn.items.length && pn.items.length <= 3 && !fig && !pn.eq?.length ? " roomy" : "")}>
                  {pn.viz ? (
                    <>
                      <FitBox room={BOT_END - win.botY - 70}>
                        <p className="svhead">한눈에 보기</p>
                        <Diagram v={pn.viz} math={math} rich={rich} />
                      </FitBox>
                    </>
                  ) : null}
                  {pn.note ? <p className="snote">{pn.note}</p> : null}
                  <ul className="sitems">
                    {pn.items.map((it, j) => {
                      if (j === 0) {
                        // 줄여 쓴 칩 글이 같은 장 안에서 겹치면("Perception of fairness in…" ×3) 그 칩은 끝까지 쓴다
                        const sh = pn.items.map((x) => shortT(x.t));
                        shortSame.clear();
                        sh.forEach((x, q) => sh.indexOf(x) !== q && x.endsWith("…") && shortSame.add(x));
                      }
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
                            <div className={"sitem" + (it.k ? " key" : " small") + ((shortSame.has(shortT(it.t)) ? it.t : shortT(it.t)).length > 14 ? " swide" : "")} style={{ animationDelay: (anyFly ? j * FLY_GAP + 0.25 : j * 0.12) + "s" }}>
                              <span className={"schip txt" + (c ? "" : " nofly") + (PIC.test(it.t.trim()) ? " spic" : "")} ref={(el) => void (slots.current[j] = el)} style={{ opacity: c && anyFly ? 0 : 1 }}>
                                {PIC.test(it.t.trim()) ? <Icon name={/사진/.test(it.t) ? "eye" : "layers"} size={40} color="#4E5968" /> : null}
                                {math(shortSame.has(shortT(it.t)) ? it.t : shortT(it.t), 0)}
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
                  <p className="sbig">{oxDone.length && oxDone.every(Boolean) ? "한 편 끝! 잘했어요" : "한 편 끝났어요"}</p>
                  <div className="sres">
                    <span className="sresi">
                      <svg viewBox="0 0 24 24" width="44" height="44" style={{ fill: "none", stroke: "#fff", strokeWidth: 3, strokeLinecap: "round", strokeLinejoin: "round" }}>
                        <path d="M5 12l5 5L20 7" />
                      </svg>
                    </span>
                    <span>
                      <b>
                        원문 p.{pagesList[0]}
                        {pagesList.length > 1 ? `~${pagesList[pagesList.length - 1]}` : ""} 전부 봤어요
                      </b>
                      {oxDone.length ? (
                        <em>
                          확인 문제 {oxDone.filter(Boolean).length}/{oxDone.length} 맞힘
                        </em>
                      ) : null}
                    </span>
                  </div>
                  {side.script.hook && side.script.ans ? (
                    <div className="sans">
                      <p className="sansq">{rich(side.script.hook)}</p>
                      <p className="sansa">{rich(side.script.ans)}</p>
                    </div>
                  ) : null}
                  {side.script.sum?.length || keys.length ? (
                    <div className="skeys">
                      <p className="svhead">핵심만 다시</p>
                      <ul>
                        {side.script.sum?.length
                          ? side.script.sum.map((x, j) => <li key={j}>{rich(x)}</li>)
                          : keys.map((it, j) => (
                              <li key={j}>
                                <b>{math(it.t, 0)}</b> {rich(it.s)}
                              </li>
                            ))}
                      </ul>
                    </div>
                  ) : null}
                  {wrongAt.length ? (
                    <div className="swrong">
                      <p className="svhead">틀린 문제 {wrongAt.length}개</p>
                      <ul>
                        {wrongAt.slice(0, wrongOpen ? 8 : 1).map((j) => (
                          <li key={j}>
                            <span className="swa" title="정답"><small>정답</small>{panels[j].ox!.a ? "O" : "X"}</span>
                            <span>
                              {panels[j].ox!.q}
                              <em>{panels[j].ox!.why}</em>
                            </span>
                          </li>
                        ))}
                      </ul>
                      {wrongAt.length > 1 && !wrongOpen ? (
                        <button type="button" className="swmore" onClick={() => setWrongOpen(true)}>
                          {wrongAt.length - 1}개 더 보기
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="sends">
                    {next ? (
                      next.state === "done" && next.id ? (
                        <button type="button" className="sbtn" onClick={() => (window.location.hash = "#m-" + next.id)}>
                          다음 편 보기 ({ser!.k + 1}/{ser!.n}편)
                        </button>
                      ) : next.state === "error" ? (
                        <button type="button" className="sbtn" onClick={() => resumeSeries(ser!.sid) || (window.location.hash = "#make")}>
                          다음 편 다시 만들기
                        </button>
                      ) : (
                        <button type="button" className="sbtn wait" disabled>
                          <i className="sspin" /> 다음 편 만드는 중 ({ser!.k + 1}/{ser!.n}편)
                        </button>
                      )
                    ) : rest.length && canContinue(data.file) ? (
                      <button type="button" className="sbtn" onClick={() => continueSide(data.file, rest)}>
                        이어서 만들기 (p.{rest[0]}~)
                      </button>
                    ) : null}
                    <div className="sends2">
                      {wrongAt.length ? (
                        <button type="button" className="sbtn ghost" onClick={retryWrong}>
                          틀린 문제 ({wrongAt.length})
                        </button>
                      ) : null}
                      <button type="button" className="sbtn ghost" onClick={() => go(-n)}>
                        처음부터
                      </button>
                      <a className="sbtn ghost" href="#home">
                        홈
                      </a>
                    </div>
                  </div>
                  {ser && !next ? <p className="sline sub">시리즈 마지막 편이에요. 범위 전체를 다 봤어요.</p> : null}
                  {raw ? <p className="sline sub">풀이가 짧은 곳 {raw}곳은 원문을 그대로 보여 드렸어요.</p> : null}
                </div>
              )}
            </div>
            <div className="sdots" aria-hidden="true">
              <i style={{ width: `${(Math.min(i, n) / Math.max(1, n)) * 100}%` }} />
            </div>
            <div className="sflash" ref={flashEl} aria-hidden="true" />
            {pn && settled && pn.kind !== "ox" ? (
              <p key={"h" + i} className={"shint" + (i === 0 ? " first" : "")}>
                <i className="snudge" /> {i === 0 ? "위로 밀거나 탭하면 다음 · 왼쪽 탭은 앞으로" : "다음"}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
