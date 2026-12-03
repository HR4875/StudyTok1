"use client";
// 원본 PDF 모션그래픽의 무대: PDF 쪽 그림 + 대본(JSON) → 시간축. 움직임은 전부 여기서 정한다 (AI는 시간·위치·색을 쓰지 않는다).
// 1080×1920 무대를 DOM으로 그린다. 쪽 창(40,150 · 1000×707) 안에서 카메라가 공식으로 다가가고,
// 고른 단어 자리를 쪽 그림에서 잘라(CSS 배경) 들어 올린 뒤 쉬운 말로 조각조각 푼다. 틀린 장면은 빼고 기록만 남긴다.
import type { PdfmPage, PdfmScript, Word } from "@/lib/film/pdfm";

const PL = 40;
const PT = 150;
const WH = 707;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const rich = (s: unknown) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const num = (s: unknown) => {
  const v = parseFloat(String(s).replace(/[^0-9.\-]/g, ""));
  if (!isFinite(v)) throw new Error("숫자 아님: " + s);
  return v;
};
export const fmtNum = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("en-US") : String(+v.toFixed(Math.abs(v) < 1 ? 3 : 2)));
const NAME = /^[A-Za-z_][A-Za-z_0-9]{0,11}$/;

/** 안전한 계산기: 변수, 숫자, + - * / ^ ( ), sqrt() 만 */
export function evalExpr(s: string, V: Record<string, number>): number {
  const z = String(s).replace(/\s+/g, "");
  const t = z.match(/\d+(?:\.\d+)?|[A-Za-z_][A-Za-z_0-9]*|[()+\-*/^]/g) || [];
  if (t.join("") !== z) throw new Error("허용 안 된 기호: " + s);
  let i = 0;
  const pk = () => t[i];
  const nx = () => t[i++];
  const prim = (): number => {
    const a = nx();
    if (a === "(") {
      const v = add();
      if (nx() !== ")") throw new Error("괄호");
      return v;
    }
    if (a === "-") return -prim();
    if (a != null && /^\d/.test(a)) return parseFloat(a);
    if (a === "sqrt") {
      if (nx() !== "(") throw new Error("sqrt(");
      const v = add();
      if (nx() !== ")") throw new Error("괄호");
      return Math.sqrt(v);
    }
    if (a != null && Object.prototype.hasOwnProperty.call(V, a)) return V[a];
    throw new Error("모르는 변수: " + a);
  };
  const pow = (): number => {
    let v = prim();
    while (pk() === "^") {
      nx();
      v = Math.pow(v, prim());
    }
    return v;
  };
  const mul = (): number => {
    let v = pow();
    while (pk() === "*" || pk() === "/") {
      const o = nx();
      const r = pow();
      v = o === "*" ? v * r : v / r;
    }
    return v;
  };
  const add = (): number => {
    let v = mul();
    while (pk() === "+" || pk() === "-") {
      const o = nx();
      const r = mul();
      v = o === "+" ? v + r : v - r;
    }
    return v;
  };
  const v = add();
  if (i < t.length) throw new Error("식 끝이 이상함");
  if (!isFinite(v)) throw new Error("계산 불가");
  return v;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

/** 번호 목록("12-16" 같은 범위도)을 단어로 */
export function pickWords(words: Word[] | undefined, list: unknown): Word[] {
  if (!words) throw new Error("없는 쪽");
  const out: Word[] = [];
  for (const r of ([] as unknown[]).concat(list ?? [])) {
    const m = String(r).trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!m) throw new Error("번호 형식: " + r);
    const a = +m[1];
    const b = m[2] ? +m[2] : a;
    if (b - a > 200) throw new Error("범위가 너무 큼");
    for (let k = a; k <= b; k++) {
      if (!words[k]) throw new Error(`${k}번 단어 없음`);
      out.push(words[k]);
    }
  }
  if (!out.length) throw new Error("번호 비어 있음");
  return out;
}
export function boxOf(ws: Word[], pad = 5): Box {
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (const w of ws) {
    x0 = Math.min(x0, w[0]);
    y0 = Math.min(y0, w[1]);
    x1 = Math.max(x1, w[2]);
    y1 = Math.max(y1, w[3]);
  }
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

type Key = (number | string)[];
type El =
  | { mode: "op" | "raw" | "hl" | "txt"; e: HTMLElement; K: Key[] }
  | { mode: "fly"; e: HTMLElement; K: Key[]; w: number; h: number; t0: number }
  | { mode: "fn"; draw: (t: number) => void };

/** 한 장면: 시작 시각, 길이, 화면 아래 자막 (재생 막대의 칸과 화면 낭독기가 쓴다) */
export interface PdfmBeat {
  t0: number;
  dur: number;
  say: string;
}

export interface PdfmStage {
  /** 대본을 싣는다. 뺀 장면은 log에. opts.badge: 위 꼬리표 글 (예: "2/6편") */
  build(pages: Record<number, PdfmPage>, script: PdfmScript, opts?: { badge?: string }): { T: number; beats: PdfmBeat[]; log: string[] };
  draw(t: number): void;
  destroy(): void;
}

/** host 안에 무대를 만든다 (host는 비운다). 무대는 1080×1920이고, 바깥에서 scale로 맞춘다 */
export function createStage(host: HTMLElement): PdfmStage {
  host.innerHTML = "";
  const root = document.createElement("div");
  root.className = "pmst";
  root.innerHTML = '<div class="pm-tag"></div><div class="pm-win"><div class="pm-pin"></div></div><div class="pm-dim"></div><div class="pm-lay"></div>';
  host.appendChild(root);
  const TAG = root.querySelector(".pm-tag") as HTMLElement;
  const PIN = root.querySelector(".pm-pin") as HTMLElement;
  const DIM = root.querySelector(".pm-dim") as HTMLElement;
  const LAY = root.querySelector(".pm-lay") as HTMLElement;

  let P: Record<number, PdfmPage> = {};
  let EL: El[] = [];
  let CAM: Key[] = [];
  let PG: Record<number, { e: HTMLElement; K: Key[] }> = {};
  let cur: number | null = null;
  let V: Record<string, number> = {};

  const px = (p: number) => 1000 / P[p].w;
  const ph = (p: number) => P[p].h * px(p);
  const words = (p: number, list: unknown) => {
    if (!P[p]) throw new Error("고르지 않은 쪽: p" + p);
    return pickWords(P[p].words, list);
  };

  function kf(K: Key[], t: number): (number | string | Key | number)[] {
    if (t <= (K[0][0] as number)) return K[0].slice(1);
    for (let i = 1; i < K.length; i++) {
      if (t < (K[i][0] as number)) {
        const a = K[i - 1];
        const b = K[i];
        const e = ease((t - (a[0] as number)) / ((b[0] as number) - (a[0] as number)));
        return [...a.slice(1).map((v, j) => (typeof v === "number" ? v + ((b[j + 1] as number) - v) * e : v)), e, a, b];
      }
    }
    return K[K.length - 1].slice(1);
  }
  const camAt = (t: number) => {
    const r = kf(CAM, t) as number[];
    return { tx: r[0], ty: r[1], s: r[2] };
  };
  const camHold = (t: number) => {
    const c = camAt(t);
    CAM.push([t, c.tx, c.ty, c.s]);
  };
  const camTo = (t: number, p: number, b: Box, s: number, y = WH / 2) => {
    const k = px(p);
    const tx = 500 - b.cx * k * s;
    const ty = y - b.cy * k * s;
    CAM.push([t, clamp(tx, 1000 - 1000 * s, 0), clamp(ty, Math.min(0, WH - ph(p) * s), 0), s]);
  };
  const camHome = (t: number) => CAM.push([t, 0, 0, 1]);
  function page(p: number, t: number) {
    if (!PG[p]) throw new Error("고르지 않은 쪽: p" + p);
    if (cur === p) return;
    if (cur !== null) PG[cur].K.push([t, 0, 0, 1, 1], [t + 0.45, 0, 0, 1, 0]);
    PG[p].K.push([t, 0, 0, 1, 0], [t + 0.45, 0, 0, 1, 1]);
    cur = p;
  }
  function mk(tag: string, cls: string, parent: HTMLElement = LAY) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    parent.appendChild(e);
    return e;
  }
  const add = <T extends El>(o: T): T => {
    EL.push(o);
    return o;
  };
  const onPage = (p: number, b: Box, t: number) => {
    const c = camAt(t);
    const k = px(p);
    return { x: PL + c.tx + b.cx * k * c.s, y: PT + c.ty + b.cy * k * c.s, s: c.s };
  };
  function hlRect(parent: HTMLElement, x: number, y: number, w: number, h: number, t: number, t1: number, cls = "pm-hl") {
    const d = mk("div", cls, parent);
    d.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
    add({ mode: "hl", e: d, K: [[t, 0, 0, 0, 1], [t + 0.45, 1, 0, 0, 1], [t1, 1, 0, 0, 1], [t1 + 0.4, 1, 0, 0, 0]] });
    return d;
  }
  function hl(p: number, ws: Word[], t: number, t1: number) {
    const k = px(p);
    for (const w of ws) hlRect(PG[p].e, w[0] * k - 3, w[1] * k, (w[2] - w[0]) * k + 6, (w[3] - w[1]) * k, t, t1);
  }
  function crop(p: number, b: Box) {
    const k = px(p);
    const d = mk("div", "pm-crop");
    d.style.cssText = `width:${b.w * k}px;height:${b.h * k}px;background-image:url("${P[p].img}");background-size:1000px ${ph(p)}px;background-position:${-b.x * k}px ${-b.y * k}px`;
    return d;
  }
  function lift(p: number, b: Box, t: number, to: [number, number, number], end: number) {
    const d = crop(p, b);
    const st = onPage(p, b, t);
    const K: Key[] = [
      [t - 0.001, st.x, st.y, st.s, 0],
      [t, st.x, st.y, st.s, 1],
      [t + 0.9, to[0], to[1], to[2], 1],
    ];
    K.push([end, to[0], to[1], to[2], 1], [end + 0.4, to[0], to[1], to[2], 0]);
    return add({ mode: "fly", e: d, K, w: b.w * px(p), h: b.h * px(p), t0: t });
  }
  function text(cls: string, html: string, x: number, y: number, t: number, end: number, w?: number) {
    const d = mk("div", cls);
    d.innerHTML = html;
    if (w) d.style.width = w + "px";
    return add({ mode: "txt", e: d, K: [[t - 0.01, x, y + 24, 1, 0], [t + 0.45, x, y, 1, 1], [end, x, y, 1, 1], [end + 0.35, x, y, 1, 0]] });
  }
  const cap = (s: unknown, t: number, end: number) => {
    if (s) text("pm-cap", rich(s), 540, 1790, t, end, 980);
  };
  const fitW = (p: number, b: Box, W: number, Hmax: number) => Math.min(W / (b.w * px(p)), Hmax / (b.h * px(p)));
  const zoomFor = (p: number, b: Box, maxS: number) => Math.min(maxS, 900 / (b.w * px(p)), (WH - 80) / (b.h * px(p)));

  type Scene = Record<string, unknown> & { p?: number };
  const SC: Record<string, (s: Scene, t: number) => number> = {
    intro(s, t) {
      const p = Number(s.p);
      page(p, t);
      const ws = words(p, s.focus);
      const b = boxOf(ws, 8);
      const z = zoomFor(p, b, 2.4);
      camHold(t);
      camTo(t + 1.4, p, b, z);
      camHold(t + 3.6);
      camHome(t + 4.3);
      hl(p, ws, t + 1.6, t + 4.2);
      text("pm-hook", rich(s.hook || ""), 540, 1040, t + 1.8, t + 4.3, 960);
      text("pm-lbl", "오늘 정복할 공식", 540, 1020, t + 4.9, t + 8.2);
      lift(p, b, t + 4.4, [540, 1260, fitW(p, b, 880, 300)], t + 8.2);
      return 8.8;
    },
    vars(s, t) {
      const p = Number(s.p);
      page(p, t);
      const items = (Array.isArray(s.items) ? s.items : []).slice(0, 5) as Record<string, unknown>[];
      if (!items.length) throw new Error("재료 없음");
      const t0 = t + 0.9;
      const end = t0 + items.length * 1.7 + 1.6;
      items.forEach((it, n) => {
        const ti = t0 + n * 1.7;
        const y = 990 + n * 165;
        const sym = String(it.sym || "");
        if (!NAME.test(sym)) throw new Error("변수 이름: " + sym);
        const sw = words(p, it.symIds);
        const sb = boxOf(sw, 3);
        let vw: Word[] = [];
        let vb: Box | null = null;
        if (Array.isArray(it.valIds) && it.valIds.length) {
          vw = words(p, it.valIds);
          vb = boxOf(vw, 3);
          V[sym] = it.val != null ? num(it.val) : num(vw.map((w) => w[4]).join(""));
        } else if (it.val != null) V[sym] = num(it.val);
        hl(p, sw.concat(vw), ti, ti + 1.2);
        const card = mk("div", "pm-vcard");
        add({ mode: "txt", e: card, K: [[ti + 0.3, 540, y, 1, 0], [ti + 0.7, 540, y, 1, 1], [end, 540, y, 1, 1], [end + 0.4, 540, y, 1, 0]] });
        const nm = mk("div", "pm-vname", card);
        nm.textContent = String(it.name || "");
        lift(p, sb, ti, [150, y, fitW(p, sb, 110, 96)], end);
        if (vb) lift(p, vb, ti + 0.35, [915, y, fitW(p, vb, 250, 64)], end);
      });
      const d = 0.9 + items.length * 1.7 + 2;
      cap(s.say, t + 0.6, t + d - 0.4);
      return d;
    },
    tradeoff(s, t) {
      const x = String(s.x || "Q");
      if (!NAME.test(x)) throw new Error("x 이름");
      const [a, b] = (Array.isArray(s.range) ? s.range : []).map(Number);
      if (!(b > a && a > 0)) throw new Error("range");
      const L = (Array.isArray(s.lines) ? s.lines : []).slice(0, 2) as { label?: unknown; expr?: unknown }[];
      if (L.length < 2) throw new Error("선 2개 필요");
      const N = 120;
      const xs = Array.from({ length: N + 1 }, (_, i) => a + ((b - a) * i) / N);
      const Y = L.map((l) => xs.map((q) => evalExpr(String(l.expr), { ...V, [x]: q })));
      const tot = xs.map((_, i) => Y[0][i] + Y[1][i]);
      let bi = 0;
      tot.forEach((v, i) => {
        if (v < tot[bi]) bi = i;
      });
      let lo = xs[Math.max(0, bi - 1)];
      let hi = xs[Math.min(N, bi + 1)];
      const f = (q: number) => L.reduce((m, l) => m + evalExpr(String(l.expr), { ...V, [x]: q }), 0);
      for (let k = 0; k < 60; k++) {
        const m1 = lo + (hi - lo) / 3;
        const m2 = hi - (hi - lo) / 3;
        if (f(m1) < f(m2)) hi = m2;
        else lo = m1;
      }
      const qb = (lo + hi) / 2;
      const ymax = Math.max(1e-9, Math.min(Math.max(...tot), tot[bi] * 2.4));
      const W = 900;
      const H = 560;
      const X0 = 90;
      const Y0 = 930;
      const sx = (q: number) => ((q - a) / (b - a)) * W;
      const sy = (v: number) => H - clamp(v / ymax, 0, 1.05) * H;
      const path = (arr: number[]) => arr.map((v, i) => (i ? "L" : "M") + sx(xs[i]).toFixed(1) + " " + sy(v).toFixed(1)).join(" ");
      const box = mk("div", "pm-chart");
      box.style.cssText = `left:${X0}px;top:${Y0}px;width:${W}px;height:${H + 90}px`;
      const cols = ["#0A5FC4", "#E5303E", "#191F28"];
      box.innerHTML =
        `<svg width="${W}" height="${H + 90}" viewBox="0 -30 ${W} ${H + 90}" overflow="visible"><line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#B0B8C1" stroke-width="3"/><line x1="0" y1="0" x2="0" y2="${H}" stroke="#B0B8C1" stroke-width="3"/>` +
        [Y[0], Y[1], tot].map((arr, i) => `<path class="ln" d="${path(arr)}" pathLength="1" fill="none" stroke="${cols[i]}" stroke-width="${i === 2 ? 9 : 7}" stroke-linecap="round" stroke-dasharray="1" stroke-dashoffset="1"/>`).join("") +
        `<line class="scan" x1="0" y1="0" x2="0" y2="${H}" stroke="#191F28" stroke-width="2" stroke-dasharray="8 8" opacity="0"/>` +
        [0, 1, 2].map((i) => `<circle class="dot" r="13" fill="${cols[i]}" opacity="0"/>`).join("") +
        `<text x="${W}" y="${H + 42}" text-anchor="end" font-size="26" font-weight="700" fill="#8B95A1">${esc(x)} →</text></svg>`;
      add({ mode: "raw", e: box, K: [[t, 0, 0, 1, 0], [t + 0.4, 0, 0, 1, 1], [t + 12.6, 0, 0, 1, 1], [t + 13, 0, 0, 1, 0]] });
      const lg = mk("div", "pm-legend");
      lg.innerHTML = L.map((l, i) => `<span style="color:${cols[i]}">● ${esc(l.label)}</span>`).join("") + `<span style="color:${cols[2]}">● 합계</span>`;
      add({ mode: "txt", e: lg, K: [[t + 0.2, 540, 905, 1, 0], [t + 0.6, 540, 905, 1, 1], [t + 12.6, 540, 905, 1, 1], [t + 13, 540, 905, 1, 0]] });
      const ro = mk("div", "pm-readout");
      add({ mode: "txt", e: ro, K: [[t + 4.2, 540, 1650, 1, 0], [t + 4.6, 540, 1630, 1, 1], [t + 12.6, 540, 1630, 1, 1], [t + 13, 540, 1630, 1, 0]] });
      const lns = Array.from(box.querySelectorAll<SVGPathElement>(".ln"));
      const dots = Array.from(box.querySelectorAll<SVGCircleElement>(".dot"));
      const scan = box.querySelector(".scan") as SVGLineElement;
      const V0 = { ...V };
      add({
        mode: "fn",
        draw(tt) {
          lns.forEach((p, i) => (p.style.strokeDashoffset = String(1 - ease(clamp((tt - t - 0.6 - i * 1.1) / 1.3)))));
          const k = clamp((tt - t - 4.4) / 5.2);
          if (k <= 0) {
            scan.setAttribute("opacity", "0");
            dots.forEach((d) => d.setAttribute("opacity", "0"));
            ro.textContent = "";
            return;
          }
          const q = k < 0.55 ? a + (b - a) * ease(k / 0.55) : b + (qb - b) * ease((k - 0.55) / 0.45);
          const vs = L.map((l) => evalExpr(String(l.expr), { ...V0, [x]: q }));
          const sum = vs[0] + vs[1];
          scan.setAttribute("x1", String(sx(q)));
          scan.setAttribute("x2", String(sx(q)));
          scan.setAttribute("opacity", "1");
          [...vs, sum].forEach((v, i) => {
            dots[i].setAttribute("cx", String(sx(q)));
            dots[i].setAttribute("cy", String(sy(v)));
            dots[i].setAttribute("opacity", "1");
          });
          ro.innerHTML = `${esc(x)} = <b>${fmtNum(q)}</b> · ` + vs.map((v, i) => `<span style="color:${cols[i]}">${fmtNum(v)}</span>`).join(" + ") + ` = <b>${fmtNum(sum)}</b>` + (k >= 1 ? `<div class="best">합계가 가장 작은 곳: ${esc(x)} ≈ ${fmtNum(qb)}</div>` : "");
        },
      });
      cap(s.say, t + 0.4, t + 12.6);
      return 13.2;
    },
    derive(s, t) {
      const lines = (Array.isArray(s.lines) ? s.lines : []).slice(0, 4).map(String);
      if (!lines.length) throw new Error("줄 없음");
      const te = t + lines.length * 1.5;
      lines.forEach((ln, i) => {
        const d = mk("div", "pm-dline" + (i === lines.length - 1 ? " last" : ""));
        d.textContent = ln;
        const y = 950 + i * 125;
        add({ mode: "txt", e: d, K: [[t + 0.4 + i * 1.5, 540, y + 24, 1, 0], [t + 0.85 + i * 1.5, 540, y, 1, 1], [te + 3.6, 540, y, 1, 1], [te + 4, 540, y, 1, 0]] });
      });
      const from = s.from as { p?: unknown; ids?: unknown } | undefined;
      const fp = from && from.p != null ? Number(from.p) : 0;
      if (fp && P[fp]) {
        const ws = words(fp, from!.ids);
        const b = boxOf(ws, 8);
        page(fp, t);
        hl(fp, ws, te, te + 3.4);
        lift(fp, b, te + 0.4, [540, 1530, fitW(fp, b, 860, 190)], te + 3.6);
        text("pm-ok", "교재 속 바로 그 공식이에요", 540, 1680, te + 1.4, te + 3.6);
      }
      cap(s.say, t + 0.4, te + 3.6);
      return lines.length * 1.5 + 4.2;
    },
    // 교재 식 한 줄을 들어 올려 조각마다 뜻을 풀어 준다
    explain(s, t) {
      const p = Number(s.p);
      page(p, t);
      const ws = words(p, s.ids);
      const b = boxOf(ws, 8);
      const z = zoomFor(p, b, 2.2);
      const k = px(p);
      const parts = (Array.isArray(s.parts) ? s.parts : []).slice(0, 3) as { ids?: unknown; say?: unknown }[];
      if (!parts.length) throw new Error("조각 없음");
      camHold(t);
      camTo(t + 0.8, p, b, z);
      camHold(t + 2);
      camHome(t + 2.7);
      hl(p, ws, t + 0.9, t + 2.4);
      const sc = fitW(p, b, 960, 260);
      const D = 2.8;
      const expr = typeof s.expr === "string" && s.expr.trim() ? s.expr : "";
      const tEnd = t + 2.9 + parts.length * D + (expr ? 2.6 : 0.6);
      const o = lift(p, b, t + 1.7, [540, 1080, sc], tEnd);
      parts.forEach((pt, i) => {
        const pw = words(p, pt.ids);
        const pb = boxOf(pw, 4);
        const ti = t + 2.9 + i * D;
        hlRect(o.e, (pb.x - b.x) * k, (pb.y - b.y) * k, pb.w * k, pb.h * k, ti, ti + D - 0.35, "pm-mark");
        const c = mk("div", "pm-part");
        c.innerHTML = `<span class="pn">${i + 1}</span><span class="pt"></span>`;
        (c.querySelector(".pt") as HTMLElement).textContent = String(pt.say || "");
        add({ mode: "txt", e: c, K: [[ti - 0.01, 540, 1390, 1, 0], [ti + 0.4, 540, 1370, 1, 1], [ti + D - 0.4, 540, 1370, 1, 1], [ti + D - 0.05, 540, 1370, 1, 0]] });
      });
      if (expr) {
        const v = evalExpr(expr, V);
        if (s.as) {
          if (!NAME.test(String(s.as))) throw new Error("as 이름");
          V[String(s.as)] = v;
        }
        text("pm-res", `계산하면 <b>${esc(fmtNum(v))}</b>`, 540, 1380, t + 2.9 + parts.length * D, tEnd);
      }
      cap(s.say, t + 1.2, tEnd);
      return tEnd - t + 0.5;
    },
    // 퀴즈는 다음 장(퀴즈 카드)에서 푼다. 영상 끝에서는 힌트 공식을 미리 보여 주지 않는다
    // (12/3 사용자: 바로 보이면 답을 알려 주는 셈). 힌트는 퀴즈 카드의 "힌트 보기"를 눌러야 열린다.
    quiz(s, t) {
      const h = s.hint as { p?: unknown; ids?: unknown } | undefined;
      const hp = h && h.p != null ? Number(h.p) : 0;
      if (!hp || !P[hp]) throw new Error("힌트 쪽 없음");
      add({ mode: "raw", e: DIM, K: [[t, 0, 0, 1, 0], [t + 0.5, 0, 0, 1, 1]] });
      text("pm-hook", "방금 본 내용으로<br><b>퀴즈</b>를 풀어 보세요", 540, 960, t + 0.6, t + 30, 960);
      return 5.2;
    },
  };

  /** 한 편 길이 상한(초, 끝 0.6초 포함)과 한 편의 explain 상한 */
  const CAP = 75;
  const MAX_EXPLAIN = 2;
  function build(pages: Record<number, PdfmPage>, script: PdfmScript, opts?: { badge?: string }) {
    P = pages;
    EL = [];
    CAM = [[0, 0, 0, 1]];
    PG = {};
    cur = null;
    V = {};
    LAY.innerHTML = "";
    PIN.innerHTML = "";
    DIM.style.opacity = "0";
    const log: string[] = [];
    const beats: PdfmBeat[] = [];
    for (const key of Object.keys(P)) {
      const p = Number(key);
      const d = mk("div", "pm-pg", PIN);
      d.style.height = ph(p) + "px";
      const im = mk("img", "", d) as HTMLImageElement;
      im.src = P[p].img;
      im.alt = "원문 p." + p;
      im.draggable = false;
      im.style.height = ph(p) + "px";
      PG[p] = { e: d, K: [[0, 0, 0, 1, 0]] };
    }
    TAG.textContent = String(opts?.badge || "").slice(0, 20);
    const head = mk("div", "pm-ttl");
    head.textContent = String((script && script.title) || "").slice(0, 30);
    add({ mode: "txt", e: head, K: [[0, 540, 96, 1, 0], [0.4, 540, 96, 1, 1]] });
    let t = 0.2;
    const scenes = (script.scenes || []).slice(0, 14) as Scene[];
    const first = scenes.find((s) => s && P[Number(s.p)]);
    page(first ? Number(first.p) : Number(Object.keys(P)[0]), 0);
    // 마지막 퀴즈 자리는 남겨 둔다: 앞 장면이 상한을 다 먹으면 퀴즈가 빠진다
    const lastQ = scenes.map((s) => s?.type).lastIndexOf("quiz");
    let nEx = 0;
    scenes.forEach((s, i) => {
      const type = s && typeof s.type === "string" ? s.type : "";
      const f = Object.prototype.hasOwnProperty.call(SC, type) ? SC[type] : null;
      if (!f) {
        log.push(`"${type}" 장면은 모르는 종류라 뺐어요`);
        return;
      }
      if (type === "explain" && nEx >= MAX_EXPLAIN) {
        log.push(`길이: explain은 한 편에 ${MAX_EXPLAIN}개까지라 뺐어요`);
        return;
      }
      const snap: { el: number; cam: number; cur: number | null; V: Record<string, number>; pg: Record<string, number>; lay: number } = { el: EL.length, cam: CAM.length, cur, V: { ...V }, pg: Object.fromEntries(Object.entries(PG).map(([k, v]) => [k, v.K.length])), lay: LAY.childElementCount };
      const undo = () => {
        EL.length = snap.el;
        CAM.length = snap.cam;
        cur = snap.cur;
        V = snap.V;
        for (const k in PG) PG[k].K.length = snap.pg[k];
        while (LAY.childElementCount > snap.lay) LAY.lastElementChild?.remove();
      };
      try {
        const d = f(s, t);
        // 상한: 끝 0.6초 + (뒤에 퀴즈가 남았으면) 퀴즈 5.2초를 남기고 넘치면 이 장면을 뺀다
        const room = CAP - 0.6 - (i < lastQ ? 5.2 : 0);
        if (t + d > room) {
          undo();
          log.push(`길이: ${CAP}초 상한이라 ${type} 장면(${d.toFixed(1)}초)을 뺐어요`);
          return;
        }
        if (type === "explain") nEx++;
        beats.push({ t0: t, dur: d, say: String(s.say ?? s.hook ?? (type === "quiz" ? "힌트를 기억해 두세요" : "")) });
        t += d;
      } catch (e) {
        undo();
        log.push(`${type} 장면을 뺐어요: ${e instanceof Error ? e.message : String(e)}`);
      }
    });
    for (const k in PG) add({ mode: "op", e: PG[k].e, K: PG[k].K });
    const T = Math.min(CAP, t + 0.6);
    if (beats.length) beats[beats.length - 1].dur = T - beats[beats.length - 1].t0;
    return { T, beats, log };
  }

  function draw(t: number) {
    const c = camAt(t);
    PIN.style.transform = `translate(${c.tx}px,${c.ty}px) scale(${c.s})`;
    for (const o of EL) {
      if (o.mode === "fn") {
        o.draw(t);
        continue;
      }
      const r = kf(o.K, t);
      const [x, y, s, a] = r as number[];
      if (o.mode === "op" || o.mode === "raw") {
        o.e.style.opacity = String(a);
        continue;
      }
      if (o.mode === "hl") {
        o.e.style.transform = `scaleX(${x})`;
        o.e.style.opacity = String(a);
        continue;
      }
      if (o.mode === "txt") {
        o.e.style.opacity = String(a);
        o.e.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
        continue;
      }
      if (o.mode !== "fly") continue;
      let yy = y;
      if (r.length > 5) {
        const e = r[4] as number;
        const A = r[5] as number[];
        const B = r[6] as number[];
        const dist = Math.hypot(B[1] - A[1], B[2] - A[2]);
        yy -= Math.min(90, dist * 0.14) * Math.sin(Math.PI * e);
      }
      o.e.style.opacity = String(a);
      o.e.style.transform = `translate(${x - o.w / 2}px,${yy - o.h / 2}px) scale(${s})`;
      o.e.classList.toggle("up", t > o.t0 + 0.05 && a > 0);
    }
  }

  return {
    build,
    draw,
    destroy() {
      host.innerHTML = "";
    },
  };
}
