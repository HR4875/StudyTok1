"use client";
// 원본 PDF 모션그래픽 만들기, 기기 쪽 (1202_C app.js에서 옮김): PDF를 기기에서 열어 쪽마다 단어 위치를 읽고,
// 공식 기호가 가장 몰린 연속 1~3쪽을 앱이 고른다 (사용자에게 쪽 범위를 묻지 않는다). AI는 단어 목록만 받는다.
import { figBoxes, isPhoto } from "./side";
import { getPdfJs, openPdf } from "@/lib/pdf";
import { SEC, SEC_END, SEC_GOAL } from "./prompt";
import { listed, secMap, type Concept, type ConceptKind, type PageData, type Pages, type Word } from "./types";

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

export interface OpenDoc {
  doc: PdfDoc;
  name: string;
  info: Record<number, { words: Word[]; score: number; side?: number[]; fonts?: string[]; cuts?: Record<number, [number, string][]> }>;
  picked: number[];
  pickNote: string;
}

/** 어려운 자리 점수: 공식 냄새(한 글자 변수, 수식 기호, 숫자) + 조문·도식 표지(제n조, ①, 화살표) + 빽빽함(낱말 수) */
export function score(w: Word[]): number {
  let s = 0;
  for (const x of w) {
    const t = x[4];
    if (/^[A-Za-z][*′']?$/.test(t) || /[=√×÷∑∫^]/.test(t) || /^\d[\d,.]*$/.test(t)) s++;
    else if (/^제\d+조|^[①-⑳]|[→⇒↔]/.test(t)) s += 2;
  }
  return s + Math.min(20, Math.floor(w.length / 25));
}

/** 괄호류는 따로 떼어 낸다: "(1+r)ⁿ"이 한 덩어리로 붙지 않게 */
const SPLIT = /(\s+|[()[\]{}（）〈〉《》「」『』【】<>])/;

const BRACKET = /^[()[\]{}（）〈〉《》「」『』【】<>]$/;
/** 이어 붙일 조각: 한글 낱말 조각이거나 영어 소문자 낱말 조각. 공식("Q"+"*", "2"+"DS")은 조각 그대로 둬서 기호를 따로 집을 수 있게 */
const glue = (a: string, b: string) => /[가-힣]/.test(a.slice(-1) + b[0]) || (/[a-z]{2}$/.test(a + b[0]) && /^[a-z]/.test(b));

/** 쪽의 글자 조각 → 단어 상자 [x0,y0,x1,y1,글자] (쪽 좌표, 위쪽이 0). 폭은 글자 수대로 나눈다.
 *  양쪽 맞춤 한글처럼 한 낱말이 여러 조각으로 온 것은 같은 줄에서 틈 없이 이어지면 다시 붙인다 (괄호·공식 조각은 붙이지 않는다) */
async function words(doc: PdfDoc, n: number): Promise<{ ws: Word[]; fn: string[]; cuts: Record<number, [number, string][]> }> {
  const m = await getPdfJs();
  const pg = await doc.getPage(n);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  const out: Word[] = [];
  const fn: string[] = []; // 단어마다 첫 조각의 글꼴 (pdf.js fontName). 개념 지도의 굵은 글씨 찾기에 쓴다
  const cuts: Record<number, [number, string][]> = {}; // 이어 붙인 낱말에서 글꼴이 바뀐 자리와 그 글꼴 ("휴리스틱|에": 굵은 낱말 + 보통 조사)
  let prev: { yb: number; fh: number; b: number } | null = null; // 이어 붙일 수 있는 마지막 단어 (조각 끝에 공백이 없을 때만)
  for (const raw of tc.items) {
    const it = raw as { str?: string; transform?: number[]; width?: number; fontName?: string };
    const s = it.str;
    if (!s || !s.trim() || !it.transform) {
      if (s) prev = null; // 공백 조각은 낱말 경계
      continue;
    }
    const tx = m.Util.transform(vp.transform, it.transform);
    const fh = Math.hypot(tx[2], tx[3]);
    if (!(fh > 0)) continue;
    if (Math.abs(tx[1]) > Math.abs(tx[0]) * 0.2) continue; // 세로 글자는 건너뜀
    const W = (it.width || 0) * vp.scale;
    const x0 = tx[4];
    const yb = tx[5];
    let pos = 0;
    const L = s.length;
    const parts = s.split(SPLIT).filter(Boolean);
    parts.forEach((part, k) => {
      const a = x0 + (W * pos) / L;
      pos += part.length;
      if (/^\s+$/.test(part)) return;
      const b = x0 + (W * pos) / L;
      const y0 = +(yb - fh * 0.86).toFixed(1);
      const y1 = +(yb + fh * 0.2).toFixed(1);
      const last = out[out.length - 1];
      const br = BRACKET.test(part);
      if (
        k === 0 &&
        prev &&
        last &&
        !br &&
        glue(last[4], part) &&
        Math.abs(yb - prev.yb) < fh * 0.25 &&
        fh / prev.fh > 0.8 &&
        fh / prev.fh < 1.25 &&
        a - prev.b > -fh * 0.3 &&
        a - prev.b < fh * 0.12
      ) {
        const cl = (cuts[out.length - 1] ??= []);
        if ((it.fontName || "") !== (cl.length ? cl[cl.length - 1][1] : fn[out.length - 1]) && cl.length < 6) cl.push([last[4].length, it.fontName || ""]);
        last[2] = +b.toFixed(1);
        last[1] = Math.min(last[1], y0);
        last[3] = Math.max(last[3], y1);
        last[4] += part;
      } else {
        out.push([+a.toFixed(1), y0, +b.toFixed(1), y1, part]);
        fn.push(it.fontName || "");
      }
      prev = k === parts.length - 1 && !br ? { yb, fh, b } : null;
    });
    if (!parts.length) prev = null;
  }
  return { ws: out.slice(0, 1200), fn: fn.slice(0, 1200), cuts };
}

const hOf = (w: Word) => w[3] - w[1];
const med = (a: number[]) => {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[b.length >> 1];
};

/** 화면 한 줄: 단어 번호를 차례대로 모으되, 높이가 겹치지 않거나 왼쪽으로 되돌아가면 새 줄 */
function linesOf(ws: Word[], idx: number[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let top = 0;
  let bot = 0;
  let right = 0;
  for (const i of idx) {
    const w = ws[i];
    const h = hOf(w);
    const ov = Math.min(bot, w[3]) - Math.max(top, w[1]);
    if (cur.length && ov > Math.min(h, bot - top) * 0.4 && w[0] > right - h * 0.5) {
      cur.push(i);
      top = Math.min(top, w[1]);
      bot = Math.max(bot, w[3]);
    } else {
      if (cur.length) out.push(cur);
      cur = [i];
      top = w[1];
      bot = w[3];
    }
    right = w[2];
  }
  if (cur.length) out.push(cur);
  return out;
}

/** 곁글(날개 주석·사이드바) 번호: 본문 단 밖에 있는 단어, 또는 글자가 쪽 중앙값의 0.85배보다 작으면서 본문 단 밖으로 걸친 줄.
 *  본문 단 = 본문 크기 줄들이 가장 많이 덮는 가로 구간 (둘 이상의 단이 비슷하게 크면 모두 본문). */
export function sideOf(ws: Word[], pw: number): number[] {
  if (ws.length < 30 || !(pw > 0)) return [];
  const H = med(ws.map(hOf));
  const all = ws.map((_, i) => i);
  const lines = linesOf(ws, all);
  const lh = lines.map((l) => med(l.map((i) => hOf(ws[i]))));
  // 가로 덮임 (2pt 칸): 본문 크기 줄이 덮는 칸에 글자 수만큼 더한다
  const B = Math.ceil(pw / 2) + 1;
  const cov = new Array(B).fill(0);
  lines.forEach((l, k) => {
    if (lh[k] < H * 0.85) return;
    for (const i of l) {
      const w = ws[i];
      const a = Math.max(0, Math.floor(w[0] / 2));
      const b = Math.min(B - 1, Math.floor(w[2] / 2));
      for (let x = a; x <= b; x++) cov[x] += 1;
    }
  });
  const mx = Math.max(...cov);
  if (!(mx > 0)) return [];
  // 덮임이 최댓값의 20% 이상인 칸이 이어지는 구간들 (본문 글자 높이만큼의 빈틈은 메운다)
  const on = cov.map((c) => c >= mx * 0.2);
  const gapFill = Math.max(2, Math.round(H / 2));
  const segs: [number, number, number][] = [];
  for (let x = 0; x < B; x++) {
    if (!on[x]) continue;
    let e = x;
    let gap = 0;
    for (let y = x + 1; y < B; y++) {
      if (on[y]) {
        e = y;
        gap = 0;
      } else if (++gap > gapFill) break;
    }
    let sum = 0;
    for (let y = x; y <= e; y++) sum += cov[y];
    segs.push([x * 2, e * 2 + 2, sum]);
    x = e;
  }
  const best = Math.max(...segs.map((s) => s[2]));
  const cols = segs.filter((s) => s[2] >= best * 0.35);
  const tol = H * 0.6;
  // 본문 단 안에 들어가는 폭의 비율
  const inFrac = (a: number, b: number) => Math.max(...cols.map((s) => Math.max(0, Math.min(b, s[1] + tol) - Math.max(a, s[0] - tol)))) / Math.max(1, b - a);
  const side = new Set<number>();
  lines.forEach((l, k) => {
    // 줄을 큰 틈(글자 높이 1.5배)에서 토막 내고, 토막의 절반 이상이 본문 단 밖이면 곁글.
    // 작은 글씨 줄은 단 밖으로 조금만 걸쳐도 곁글. 단 안의 작은 글씨(표·첨자·각주)는 본문으로 둔다
    const small = lh[k] < H * 0.85;
    let seg: number[] = [];
    const flush = () => {
      if (!seg.length) return;
      const f = inFrac(ws[seg[0]][0], Math.max(...seg.map((i) => ws[i][2])));
      if (f < 0.5 || (small && f < 0.9)) seg.forEach((i) => side.add(i));
      seg = [];
    };
    l.forEach((i, j) => {
      if (j && ws[i][0] - ws[l[j - 1]][2] > H * 1.5) flush();
      seg.push(i);
    });
    flush();
  });
  // 본문 단 밖으로 반쯤 걸친 한 글자 조각(괄호·첨자 등)이 섞이지 않게: 앞뒤가 모두 본문이면 본문으로 둔다
  for (const i of [...side]) if (i > 0 && !side.has(i - 1) && !side.has(i + 1) && i + 1 < ws.length && ws[i][4].length <= 2) side.delete(i);
  // 단 밖 단어가 몇 개뿐이면 날개 주석이 아니라 넓은 표·그림 칸이다
  if (side.size < 12) return [];
  return [...side].sort((a, b) => a - b);
}

/** 연속 1~2쪽 중 공식 점수가 가장 높은 곳 (한 편 75초 상한이라 2쪽까지) */
export function pickBest(info: OpenDoc["info"], n: number): number[] {
  let best = [1];
  let bs = -1;
  for (let i = 1; i <= n; i++)
    for (let L = 1; L <= 2 && i + L - 1 <= n; L++) {
      const r = Array.from({ length: L }, (_, k) => i + k);
      if (r.some((p) => (info[p]?.score ?? 0) < 6)) continue;
      const v = r.reduce((m, p) => m + info[p].score, 0) / (1 + 0.35 * (L - 1));
      if (v > bs) {
        bs = v;
        best = r;
      }
    }
  return best;
}

/** AI 입력 상한 (UTF-8 바이트, 3쪽일 때만 본다: pickBest는 2쪽까지라 고정 쪽(9강 예시 17~19쪽)에만 걸린다). 쪽을 빼면 그 쪽 개념이 체크리스트에서도 사라지니, 한 번 호출이 $0.05에 가까워지는 크기에서만 줄인다 */
export const MAX_INPUT_BYTES = 32_000;
export const bytesOf = (t: string) => new TextEncoder().encode(t).length;
/** 쪽 그림·개념 지도 전에 어림한 입력 크기 (개념 지도 줄 몫 6%를 더한다) */
function estBytes(info: OpenDoc["info"], picked: number[]): number {
  const t = picked.map((p) => `## p${p}\n` + pageInput({ img: "", w: 0, h: 0, words: info[p]?.words ?? [], side: info[p]?.side }, false)).join("\n");
  return Math.round(bytesOf(t) * 1.06);
}

export async function readDoc(buf: ArrayBuffer, name: string, onPage?: (i: number, n: number) => void, fixed?: number[], only?: number[]): Promise<OpenDoc> {
  const doc = await openPdf(buf);
  const info: OpenDoc["info"] = {};
  // 원문 나란히(시리즈)는 고른 쪽만 읽는다 (최대 400쪽). 모션그래픽은 앞 80쪽에서 고른다
  const n = Math.min(doc.numPages, only ? 400 : 80);
  const list = only && only.length ? only.filter((p) => p >= 1 && p <= n) : Array.from({ length: n }, (_, k) => k + 1);
  for (const [k, i] of list.entries()) {
    onPage?.(k + 1, list.length);
    try {
      const { ws: w, fn, cuts } = await words(doc, i);
      const side = sideOf(w, (await doc.getPage(i)).getViewport({ scale: 1 }).width);
      info[i] = { words: w, score: score(w), side, fonts: fn, cuts };
    } catch {
      info[i] = { words: [], score: 0 };
    }
  }
  const fx = !!fixed && fixed.every((p) => p >= 1 && p <= n);
  let picked = fx ? fixed! : only ? list.slice(0, 1) : pickBest(info, n);
  // 3쪽 입력이 너무 크면 그 안의 연속 2쪽(공식 점수 합이 큰 쪽)으로 줄인다: 대본 한 번 값을 낮춰 재요청 여유를 남긴다
  const big = !fx && picked.length === 3 ? estBytes(info, picked) : 0;
  if (big > MAX_INPUT_BYTES) {
    const [a, b, c] = picked;
    picked = info[a].score >= info[c].score ? [a, b] : [b, c];
  }
  const top = Object.keys(info)
    .map(Number)
    .sort((x, y) => info[y].score - info[x].score)
    .slice(0, 8)
    .map((p) => `p.${p}=${info[p].score}`)
    .join(", ");
  const pickNote = `${fx ? "예시로 고정" : "자동 선택"}: p.${picked.join(", ")} (공식 기호 점수 ${picked.map((p) => info[p].score).join(" / ")})${big > MAX_INPUT_BYTES ? ` · 3쪽 입력 약 ${(big / 1000).toFixed(1)}KB라 2쪽으로 줄임` : ""}\n점수 상위: ${top}`;
  return { doc, name, info, picked, pickNote };
}

/** 쪽 회색조 화소 (0 검정 ~ 255 흰색): 개념 지도가 굵은 글씨를 획 두께로 알아본다 (글꼴 이름이 같은 가짜 굵게·가변 글꼴 대비) */
export interface Gray {
  d: Uint8Array | Uint8ClampedArray;
  w: number;
  h: number;
}
/** 쪽 그림 그리기: data URL만, 또는 회색조 화소와 함께 */
export type Render = (doc: PdfDoc, n: number, width: number, q: number) => Promise<string | { img: string; gray?: Gray }>;

export const render: Render = async (doc, n, width, q) => {
  const pg = await doc.getPage(n);
  const v1 = pg.getViewport({ scale: 1 });
  const vp = pg.getViewport({ scale: width / v1.width });
  const c = document.createElement("canvas");
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: x, viewport: vp, canvas: c } as Parameters<typeof pg.render>[0]).promise;
  let gray: Gray | undefined;
  try {
    const px = x.getImageData(0, 0, c.width, c.height).data;
    const d = new Uint8Array(c.width * c.height);
    for (let i = 0, j = 0; j < d.length; i += 4, j++) d[j] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    gray = { d, w: c.width, h: c.height };
  } catch {
    gray = undefined;
  }
  return { img: c.toDataURL("image/jpeg", q), gray };
};

/** 단어의 글자 모양: 글꼴 갈래(굵기·기울임 꼬리표를 뗀 이름), 이름으로 본 굵게·기울임, 획 두께 (상자 높이에 대한 비, 모르면 NaN) */
export interface Sty {
  fam: string;
  bold: boolean;
  italic: boolean;
  sw: number;
  /** 이어 붙인 낱말에서 글꼴이 바뀐 글자 자리 (없으면 한 글꼴) */
  cut?: number;
}
const BOLDNAME = /bold|black|heavy|demi|extra(?!-?light)|ultra(?!-?light)|headline|[-_,](?:B|EB|SB|XB)$|W[6-9]$/i;
const famOf = (name: string) =>
  name
    .replace(/^[A-Z]{6}\+/, "")
    .replace(/[-_,].*$/, "")
    .replace(/(Extra|Ultra|Semi|Demi)?(Bold|Black|Heavy|Light|Thin|Medium|Regular|Italic|Oblique)+$/i, "")
    .toLowerCase();

/** 글꼴 이름 읽기: 그림을 그린 뒤라면 commonObjs에 이미 있고, 없으면 연산자 목록을 한 번 만든다 */
async function fontInfo(pg: import("pdfjs-dist").PDFPageProxy, ids: string[]): Promise<Record<string, { name: string; bold: boolean; italic: boolean }>> {
  const uniq = [...new Set(ids.filter(Boolean))];
  const out: Record<string, { name: string; bold: boolean; italic: boolean }> = {};
  const has = (id: string) => {
    try {
      return pg.commonObjs.has(id);
    } catch {
      return false;
    }
  };
  if (uniq.some((id) => !has(id)))
    try {
      await pg.getOperatorList();
    } catch {
      /* 글꼴 이름 없이 진행 */
    }
  for (const id of uniq) {
    try {
      if (!has(id)) continue;
      const f = pg.commonObjs.get(id) as { name?: string; bold?: boolean; black?: boolean; italic?: boolean } | null;
      const name = String(f?.name || "");
      out[id] = { name, bold: !!(f?.bold || f?.black) || BOLDNAME.test(name.replace(/^[A-Z]{6}\+/, "")), italic: !!f?.italic || /italic|oblique/i.test(name) };
    } catch {
      /* 건너뜀 */
    }
  }
  return out;
}

/** 획 두께: 단어 상자 안 어두운 화소 수 ÷ 가로·세로 어두운 토막 수의 평균, 상자 높이로 나눔. 바탕이 어두우면(흰 글씨 표 머리) NaN */
function strokeOf(g: Gray, s: number, w: Word): number {
  const x0 = Math.max(0, Math.floor(w[0] * s));
  const x1 = Math.min(g.w, Math.ceil(w[2] * s));
  const y0 = Math.max(0, Math.floor(w[1] * s));
  const y1 = Math.min(g.h, Math.ceil(w[3] * s));
  if (x1 - x0 < 3 || y1 - y0 < 5) return NaN;
  const T = 165;
  let dark = 0;
  let hr = 0;
  let vr = 0;
  for (let y = y0; y < y1; y++) {
    let pv = false;
    const r = y * g.w;
    for (let x = x0; x < x1; x++) {
      const k = g.d[r + x] < T;
      if (k) {
        dark++;
        if (!pv) hr++;
      }
      pv = k;
    }
  }
  for (let x = x0; x < x1; x++) {
    let pv = false;
    for (let y = y0; y < y1; y++) {
      const k = g.d[y * g.w + x] < T;
      if (k && !pv) vr++;
      pv = k;
    }
  }
  if (dark < 10 || dark > (x1 - x0) * (y1 - y0) * 0.5) return NaN;
  return (dark / hr + dark / vr) / 2 / (y1 - y0);
}

/** 고른 쪽의 그림·단어·곁글 번호·개념 지도. draw는 쪽 그림 그리기 (기본은 브라우저 canvas, 노드 하네스는 pdftoppm) */
export async function pagesOf(o: OpenDoc, draw: Render = render): Promise<Pages> {
  const out: Pages = {};
  // 6라운드 ④: 앞 쪽의 용어·학습목표를 다음 쪽 개념 지도에 넘긴다 (KEY TERMS 칸 합치기, 목표 낱말 ★)
  const ctx: ConceptCtx = { terms: new Set(), goal: "" };
  for (const n of o.picked) {
    const pg = await o.doc.getPage(n);
    const v = pg.getViewport({ scale: 1 });
    let ws = o.info[n]?.words;
    let fn = o.info[n]?.fonts;
    let cuts = o.info[n]?.cuts;
    if (!ws) ({ ws, fn, cuts } = await words(o.doc, n));
    const side = o.info[n]?.side ?? sideOf(ws, v.width);
    const dr = await draw(o.doc, n, 1800, 0.8);
    const d: PageData = {
      img: typeof dr === "string" ? dr : dr.img,
      w: v.width,
      h: v.height,
      words: ws,
    };
    if (side.length) d.side = side;
    try {
      const gray = typeof dr === "string" ? undefined : dr.gray;
      const fi = fn ? await fontInfo(pg, [...fn, ...Object.values(cuts ?? {}).flatMap((c) => c.map((x) => x[1]))]) : {};
      const key = (id: string) => (fi[id] ? famOf(fi[id].name) + (fi[id].bold ? "/b" : "") : id);
      /** 이어 붙인 낱말에서 글꼴 갈래·굵기가 처음 바뀐 글자 자리 (같은 글꼴의 다른 조각 묶음은 바뀐 것으로 보지 않는다) */
      const cutOf = (i: number) => {
        const k0 = fn ? key(fn[i]) : "";
        return cuts?.[i]?.find((x) => key(x[1]) !== k0)?.[0];
      };
      const s = gray ? gray.w / v.width : 0;
      const sty: Sty[] = ws.map((w, i) => {
        const f = fn ? fi[fn[i]] : undefined;
        return { fam: f ? famOf(f.name) || fn![i] : fn?.[i] || "", bold: !!f?.bold, italic: !!f?.italic, sw: gray ? strokeOf(gray, s, w) : NaN, cut: cutOf(i) };
      });
      const cs = conceptsOf(d, sty, ctx);
      if (cs.length) d.concepts = cs;
      // 원문 나란히: 그림 자리 (글자 아닌 잉크가 모인 곳)
      if (gray) {
        const fg = figBoxes(gray, ws, v.width, v.height);
        if (fg.length) d.figs = fg;
        const ph = fg.map((b, i) => (isPhoto(gray, b, v.width) ? i : -1)).filter((i) => i >= 0);
        if (ph.length) d.photos = ph;
      }
      for (const c of cs) {
        if (c.kind === "term") ctx.terms.add(normT(c.label));
        if (c.kind === "goal") ctx.goal += " " + textOf(ws, c.ids);
      }
    } catch {
      /* 개념 지도 없이 진행 */
    }
    out[n] = d;
  }
  return out;
}

/** 블록 머리 줄: 그림·표·예제·학습목표 같은 캡션 ("<그림 5-3>과 같이"처럼 번호 뒤에 조사가 바로 붙으면 본문 문장) */
const BLOCK = /^[■□●○◆◇▶▷•·\s]*([[<〈【(]?\s*(표|그림|도표|Figure|Fig\.|Table)\s*\d[\d.-]*(?:\([a-z\d]\))?(?![\d.-]*(?:\([a-z\d]\))?[\]>〉】)]?[가-힣])|[[<〈【(]?\s*예제\s*(\d|$|[[<〈【(:])|학습\s?목표|핵심\s?용어|KEY\s?TERMS|생각해|확인\s?학습|CASE\b|사례\s*(?:\d|[:：]|$))/;
/** 퀴즈 소재 블록 머리 (예제로 두고 quizSeed) */
const SEED = /CASE|사례|생각해|확인\s?학습/;
/** 다른 절로 보내는 줄 ("→ 5.4절 참고"): 블록 범위·개념에서 뺀다 */
const XREF = /^\(?\s*→\s*(제\s*)?\d+(\.\d+)*\s*[장절]/;

/** 줄 글자: 단어 사이가 글자 높이의 0.12배보다 넓을 때만 띄운다 (한글 조각이 붙은 낱말은 붙여 쓴다) */
function textOf(ws: Word[], ids: number[]): string {
  let t = "";
  ids.forEach((i, k) => {
    if (k) {
      const pv = ws[ids[k - 1]];
      if (ws[i][0] - pv[2] > Math.min(hOf(ws[i]), hOf(pv)) * 0.12 || ws[i][1] > pv[3]) t += " ";
    }
    t += ws[i][4];
  });
  return t.trim();
}
const nH = (t: string) => (t.match(/[가-힣]/g) || []).length;
const nL = (t: string) => (t.match(/[A-Za-z]/g) || []).length;
const cut = (t: string, n = 30) => (t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t);

/** 마지막 음절의 받침 번호 (0 = 받침 없음, 8 = ㄹ, 한글 음절이 아니면 -1) */
const jong = (ch: string) => {
  const c = ch.charCodeAt(0) - 0xac00;
  return c >= 0 && c < 11172 ? c % 28 : -1;
};
/** 조사처럼 끝나지만 한 낱말인 것 ("증가"·"원가"는 받침 규칙이 거르고, 여기는 받침이 맞는데도 낱말인 것) */
const WHOLE = /(길이|높이|넓이|깊이|놀이|먹이|주가|대가|시가|화가|부가|휴가|요가|결과|성과|학과|통과|초과|경과|일과|인과|교과|주의|정의|합의|회의|논의|강의|협의|건의|동의|의의|모의|결의|임의|창의|편의|문의|유의|거의|회로|도로|미로|수로|기로|활로|철로|주로|서로|새로|바로|따로|홀로|스스로)$/;
/** 낱말 끝 조사·어미를 뗀다 ("해시 함수와"→"해시 함수", "무정부 상태이고"→"무정부 상태"). 한 글자 조사는 받침이 맞을 때만 ("증가"의 가, "결과"의 과는 그대로) */
export function stripTail(w: string): string {
  if (WHOLE.test(w)) return w;
  let m = /^(.*?[가-힣])(이고|이다|이며|이라고|이라는|이라|이란|라고|라는|에서|에게|에는|에도|까지|부터|보다|처럼|만큼|으로서|으로써|으로)$/.exec(w);
  if (m && (!m[2].startsWith("으로") || jong(m[1].slice(-1)) > 0)) return m[1];
  m = /^(.*[가-힣])(은|는|을|를|이|가|와|과|의|로|에)$/.exec(w);
  if (!m) return w;
  const j = jong(m[1].slice(-1));
  const P = m[2];
  const ok = P === "의" || P === "에" || (/^(은|을|이|과)$/.test(P) ? j > 0 : P === "로" ? j === 0 || j === 8 : j === 0);
  return ok ? m[1] : w;
}
/** 줄 끝에서 끊긴 한 글자로 보지 않는 낱말 ("수", "것"…) */
const ONE = /^(수|것|및|등|그|이|저|더|또|각|두|세|네|한|될|할|줄|때|곳|중|뒤|앞|안|밖|위|간|즉|곧|단|약|좀|꼭|늘|잘|못|안)$/;
/** 어절 묶음: 단어 사이 틈(글자 높이 0.12배 이하는 붙임)으로 나누고, 줄 끝 한 글자 + 다음 줄 첫 낱말은 하나로 ("거 래의" → "거래의") */
function eojeolOf(ws: Word[], ids: number[]): { t: string; ids: number[] }[] {
  const out: { t: string; ids: number[] }[] = [];
  ids.forEach((i, k) => {
    const pv = k ? ws[ids[k - 1]] : null;
    const last = out[out.length - 1];
    let sp = true;
    if (pv && last) sp = ws[i][1] > pv[3] ? !(/^[가-힣]$/.test(last.t) && !ONE.test(last.t) && /^[가-힣]/.test(ws[i][4])) : ws[i][0] - pv[2] > Math.min(hOf(ws[i]), hOf(pv)) * 0.12;
    if (sp || !last) out.push({ t: ws[i][4], ids: [i] });
    else {
      last.t += ws[i][4];
      last.ids.push(i);
    }
  });
  return out;
}
const ADV = /^(정확히|매우|훨씬|가장|더|특히|반드시|오히려|바로|모두|이미|흔히|주로|보통|이른바|소위|즉|또한|다만|아주|너무|거의|약|곧|흔히)$/;
/** 굵은 구절 끝에 붙은 보조 용언: 떼고 앞 어절의 조사를 다시 뗀다 ("대변 합계가 되는지" → "대변 합계") */
const AUX = /^(되는지|하는지|인지|된다|한다|이다|있다|없다|되며|하며|되고|하고|된|한|할|될|되어|하여)$/;
/** 용언으로 끝나는 구절 표지 */
const VERB_END = /(다|는지|은지|수록|고르|하고|하며|하여|되어|되는|하는|있는|없는|않는|않은|도록|지만|므로|으며|니다|해야|하면|되면|라면|이면)$/;
/** 떼어 낸 끝이 문장 성분 조사(주격·목적격·처소)인가: 이런 어절이 구절 가운데 있으면 용어가 아니라 구절 */
const caseTail = (w: string) => /^(이|가|을|를|에|에서|이고|이며|이다)$/.test(w.slice(stripTail(w).length));
/** 굵은 낱말 묶음 → 용어 꼴: 끝 조사·보조 용언 떼기, 앞의 조사 어절 하나·부사 떼기. 4어절 넘거나 용언으로 끝나거나 가운데 절이 있으면 point, =·+가 있으면 식 */
function termOf(g: { t: string; ids: number[] }[]): { kind: "term" | "point" | "equation"; label: string; ids: number[] } {
  const a = g.map((x) => ({ t: x.t.replace(/[\s,.:;]+$/, ""), ids: x.ids })).filter((x) => x.t);
  if (!a.length) return { kind: "point", label: "", ids: [] };
  while (a.length >= 2 && AUX.test(a[a.length - 1].t)) a.pop();
  a[a.length - 1].t = stripTail(a[a.length - 1].t);
  let dropped = false;
  while (a.length >= 2) {
    if (ADV.test(a[0].t)) a.shift();
    else if (!dropped && caseTail(a[0].t)) {
      a.shift();
      dropped = true;
    } else break;
  }
  const n = a.length;
  const label = a.map((x) => x.t).join(" ");
  const ids = a.flatMap((x) => x.ids);
  if (/[=+]/.test(label) && nH(label) >= 2) return { kind: "equation", label, ids };
  const mid = a.slice(0, -1).map((x) => x.t);
  const pt = n > 4 || VERB_END.test(a[n - 1].t) || ADV.test(a[n - 1].t) || mid.some((w) => /는$/.test(w) || caseTail(w)) || (n >= 4 && mid.some((w) => /(한|된|인|던|운|은)$/.test(w)));
  if (pt) return { kind: "point", label: g.map((x) => x.t).join(" ").replace(/[\s,.:;]+$/, ""), ids: g.flatMap((x) => x.ids) };
  return { kind: "term", label, ids };
}
/** 용어 비교 꼴: 띄어쓰기·가운뎃점 없애고 끝 조사 뗌 */
const normT = (t: string) => stripTail(t.replace(/\([^)]*\)/g, "").replace(/[\s·]/g, ""));

interface Ln {
  ids: number[];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  h: number;
  t: string;
  side: boolean;
  /** 굵은(강조) 글자 비율 */
  em: number;
  /** 칸 사이 넓은 틈 수 (표 줄) */
  cells: number;
}

/** 획 두께 강조 기준: 본문 중앙값의 몇 배부터 굵은 글씨로 보나 */
const INK = 1.35;
/** 코드 줄 표지 */
const CODE = /;\s*($|\/\/|\})|#(include|define)\b|\breturn\b[^,.]*;|\+\+|==|^\s*\d*\s*[{}]\s*$/;
/** 판정 규칙 개념 종류 (6라운드 ④, types.ts ConceptKind "rule") */
const RULE: ConceptKind = "rule";
const PRI: Record<string, number> = { equation: 0, table: 1, figure: 1, rule: 1, example: 2, goal: 2, term: 3, heading: 4, box: 5, point: 6 };
/** 용어가 아닌 흔한 낱말 (6라운드 ④: 위치·증감·작성 같은 2음절 일반 명사). 이 낱말 하나뿐이거나 앞이 꾸밈말뿐인 용어는 뺀다 */
const GENERIC = /^(노드|작성|증가|감소|발생|아래쪽|위쪽|왼쪽|오른쪽|앞쪽|뒤쪽|차이|이익|이론|문제|과정|방법|결과|경우|내용|대상|부분|사용|변화|관계|계산|기록|정리|단계|구분|비교|설명|의미|예시|합산|차감|자료|부분|형태|상태|요인|효과|기능|역할|목적|조건|특징|종류|가정|가치|기간|정도|수준|이유)$/;
/** 꾸밈말뿐인 어절: 한 글자, 조사가 붙음, 관형형 어미 ("새 노드", "중점보다 위쪽", "작은 차이") */
const modOnly = (w: string) => w.length === 1 || stripTail(w) !== w || /(보다|한|된|인|던|운|은|는|을|할|될)$/.test(w);
/** 흔한 낱말 용어: 끝 어절이 GENERIC이고 앞이 꾸밈말뿐, 또는 가운뎃점으로 이은 흔한 낱말들 ("증가·감소·발생") */
function genericTerm(label: string): boolean {
  const w = label.trim().split(/\s+/);
  if (w.length === 1 && /·/.test(w[0])) return w[0].split("·").every((x) => GENERIC.test(stripTail(x)));
  return w.length <= 2 && GENERIC.test(stripTail(w[w.length - 1])) && w.slice(0, -1).every(modOnly);
}
/** 홀로 선 '-적' 꾸밈말 ("합리적", "관념적 사회적"): 어절이 모두 -적이고, 한 어절이면 3음절 이하 */
const adjTerm = (label: string) => {
  const w = label.trim().split(/\s+/);
  return w.every((x) => /적$/.test(x)) && (w.length > 1 || nH(w[0]) <= 3);
};
/** 쪽 사이에 넘겨 받는 것 (pagesOf): 앞 쪽들에 이미 있는 용어(normT), 학습목표 글 */
export interface ConceptCtx {
  terms: Set<string>;
  goal: string;
}

/** 개념 지도 (AI 없이, 정해진 규칙): 본문 속 굵은·다른 글꼴 낱말 = 용어, 크거나 번호 붙은 굵은 줄 = 제목,
 *  오른쪽 끝 "(4-2)" 번호가 달린 따로 선 줄 = 식, 캡션(표·그림·예제·학습목표) = 그 블록 전체, 곁글의 굵은 머리 = 상자.
 *  st가 없으면(글꼴·화소를 모를 때) 크기·번호·캡션만으로 찾는다. 쪽당 20개까지 (식·표·그림·예제·목표·용어 먼저) */
export function conceptsOf(p: PageData, st?: Sty[], ctx?: ConceptCtx): Concept[] {
  const ws = p.words;
  if (ws.length < 5) return [];
  const sd = new Set(p.side ?? []);
  const mainIdx: number[] = [];
  const sideIdx: number[] = [];
  ws.forEach((_, i) => (sd.has(i) ? sideIdx : mainIdx).push(i));
  if (!mainIdx.length) return [];
  const H = med(mainIdx.map((i) => hOf(ws[i])));
  const near = (h: number, base: number, tol = 0.15) => Math.abs(h / base - 1) < tol;

  // 본문 글꼴·굵기·획 두께 기준: 본문 크기 단어의 한글 글자 수로 센다. 곁글은 곁글끼리 따로 (곁글 글꼴이 본문과 달라도 강조로 보지 않게)
  type Base = { fam: string; bold: boolean; sw: number };
  const baseOf = (idx: number[]): Base => {
    const b: Base = { fam: "", bold: false, sw: NaN };
    if (!st || !idx.length) return b;
    const hb = med(idx.map((i) => hOf(ws[i])));
    const fc: Record<string, number> = {};
    let bc = 0;
    let all = 0;
    for (const i of idx) {
      if (!near(hOf(ws[i]), hb)) continue;
      const k = nH(ws[i][4]);
      if (!k) continue;
      fc[st[i].fam] = (fc[st[i].fam] || 0) + k;
      all += k;
      if (st[i].bold) bc += k;
    }
    b.fam = Object.keys(fc).sort((x, y) => fc[y] - fc[x])[0] ?? "";
    b.bold = bc > all * 0.5;
    const sws = idx.filter((i) => near(hOf(ws[i]), hb) && nH(ws[i][4]) >= 2 && st[i].fam === b.fam && Number.isFinite(st[i].sw)).map((i) => st[i].sw);
    if (sws.length >= 12) b.sw = med(sws);
    return b;
  };
  const bm = baseOf(mainIdx);
  const bs = baseOf(sideIdx);
  /** 글꼴로 본 강조: 이름이 굵은 글꼴(본문이 굵지 않을 때), 또는 본문과 다른 글꼴 갈래의 한글 낱말 (기울임은 제외) */
  const byFont = (i: number, b: Base) => {
    const t = ws[i][4];
    const s = st![i];
    return /[가-힣A-Za-z0-9]/.test(t) && ((s.bold && !b.bold) || (!!s.fam && !!b.fam && s.fam !== b.fam && nH(t) > 0 && !s.italic));
  };
  /** 강조 낱말: 이름이 굵은 글꼴(본문이 굵지 않을 때), 본문과 다른 글꼴의 한글, 본문보다 획이 INK배 이상 두꺼운 낱말
   *  (같은 글꼴 이름의 가짜 굵게·가변 글꼴 굵기. 시험 자료에서 보통 글씨는 1.0~1.37배, 굵은 글씨는 1.4~1.6배) */
  const emph = (i: number, loose = false): boolean => {
    if (!st) return false;
    const t = ws[i][4];
    const s = st[i];
    const b = sd.has(i) ? bs : bm;
    if (byFont(i, b)) return true;
    if (!/[가-힣A-Za-z0-9]/.test(t) || !Number.isFinite(b.sw) || !Number.isFinite(s.sw)) return false;
    if (loose && /^(때|및|등|수|것|즉|또|그|이|저)$/.test(t)) return false;
    return loose ? nH(t) >= 1 && s.sw >= b.sw * 1.15 : (nH(t) >= 2 || nL(t) >= 3) && s.sw >= b.sw * INK;
  };
  const E = ws.map((_, i) => emph(i));
  // 한 글자 낱말·조사가 붙은 낱말("두 값의 평균을")은 옆 낱말이 강조일 때 느슨한 기준으로
  // (글꼴로 찾은 강조 옆은 글꼴이 바뀐 자리에서 이미 끊기므로, 획 두께로 찾은 강조 옆만)
  const inkE = (j: number) => E[j] && !!st && !byFont(j, sd.has(j) ? bs : bm);
  for (let i = 0; i < ws.length; i++) if (!E[i] && (inkE(i - 1) || inkE(i + 1)) && emph(i, true)) E[i] = true;

  const mk = (ids: number[], side: boolean): Ln => {
    const hs = ids.map((i) => hOf(ws[i]));
    const h = med(hs);
    let cells = 0;
    let ec = 0;
    let ac = 0;
    ids.forEach((i, k) => {
      if (k && ws[i][0] - ws[ids[k - 1]][2] > h * 2) cells++;
      const c = ws[i][4].replace(/[\s()[\]{}.,:;·]/g, "").length;
      ac += c;
      if (E[i]) ec += c;
    });
    return {
      ids,
      x0: Math.min(...ids.map((i) => ws[i][0])),
      x1: Math.max(...ids.map((i) => ws[i][2])),
      y0: Math.min(...ids.map((i) => ws[i][1])),
      y1: Math.max(...ids.map((i) => ws[i][3])),
      h,
      t: textOf(ws, ids),
      side,
      em: ac ? ec / ac : 0,
      cells,
    };
  };
  const mainL = linesOf(ws, mainIdx).map((l) => mk(l, false));
  const sideL = linesOf(ws, sideIdx).map((l) => mk(l, true));
  const byY = (a: Ln, b: Ln) => a.y0 - b.y0 || a.x0 - b.x0;
  // 본문 줄 폭: 본문 크기 줄 폭의 상위 10% (두 단 본문도 단 하나의 폭)
  const widths = mainL.filter((L) => near(L.h, H)).map((L) => L.x1 - L.x0);
  widths.sort((a, b) => a - b);
  const colW = widths.length ? widths[Math.floor(widths.length * 0.9)] : p.w * 0.7;
  const lefts = mainL.filter((L) => near(L.h, H) && L.x1 - L.x0 >= colW * 0.72).map((L) => L.x0);
  const colL = lefts.length ? med(lefts) : 0;
  /** 산문 줄: 본문 크기이고 본문 폭의 72% 이상, 표 칸 틈이 없다 */
  const letters = (t: string) => (nH(t) + nL(t)) / Math.max(1, t.replace(/\s/g, "").length);
  const prose = (L: Ln) => !L.side && near(L.h, H) && L.x1 - L.x0 >= colW * 0.72 && L.cells === 0 && letters(L.t) >= 0.5;

  /** def = 정의문("~라 한다")의 용어, en = "한글 (English)" 병기 용어, kt = KEY TERMS 칸 */
  type F = Concept & { y: number; side: boolean; rule?: boolean; def?: boolean; en?: boolean; kt?: boolean };
  const found: F[] = [];
  // 쪽 끝 띠의 머리글·꼬리말 (6라운드 ④: 본문 폭의 산문 줄은 쪽 끝까지 내려와도 본문이다 — u03 예제 풀이 끝 줄)
  const edge = (L: Ln) => (L.y1 < p.h * 0.05 || L.y0 > p.h * 0.955) && !prose(L);
  const used = new Set<number>(); // 식·표·그림에 든 단어 (용어·제목 중복을 막는다)
  const lineOf = new Map<number, Ln>();
  for (const L of [...mainL, ...sideL]) for (const i of L.ids) lineOf.set(i, L);
  // 쪽 머리글·꼬리말과 "→ n절 참고" 줄의 번호는 어느 개념 범위에도 넣지 않는다 (모두 그런 번호뿐이면 그대로)
  const junk = new Set<number>();
  for (const L of [...mainL, ...sideL]) if (edge(L) || XREF.test(L.t)) L.ids.forEach((i) => junk.add(i));
  const add = (kind: ConceptKind, label: string, ids: number[], side = false, x?: { quizSeed?: boolean; alt?: number[][]; rule?: boolean }) => {
    let u = [...new Set(ids)].sort((a, b) => a - b);
    const v = u.filter((i) => !junk.has(i));
    if (v.length) u = v;
    if (!u.length || !label.trim() || XREF.test(label.trim())) return;
    found.push({ id: "", kind, label: cut(label.replace(/\s+/g, " ").trim()), ids: u, y: Math.min(...u.map((i) => ws[i][1])), side, ...(x?.quizSeed ? { quizSeed: true } : {}), ...(x?.alt?.length ? { alt: x.alt } : {}), ...(x?.rule ? { rule: true } : {}) });
  };

  /** 띠 넓히기: 시작 줄들과 위아래로 붙은(틈 gap 이하) 산문 아닌 줄을 모은다 */
  const band = (seed: Ln[], pool: Ln[], gap: number, dir: 0 | 1 | -1 = 0, stop?: (L: Ln) => boolean): Ln[] => {
    const got = new Set(seed);
    let top = Math.min(...seed.map((L) => L.y0));
    let bot = Math.max(...seed.map((L) => L.y1));
    for (let grow = true; grow; ) {
      grow = false;
      for (const L of pool) {
        if (got.has(L)) continue;
        const below = L.y0 >= bot - L.h * 0.3 && L.y0 - bot <= gap;
        const above = L.y1 <= top + L.h * 0.3 && top - L.y1 <= gap;
        const inside = L.y0 < bot - L.h * 0.3 && L.y1 > top + L.h * 0.3; // 겹침 (분수처럼 위아래로 걸친 줄 포함)
        if (!(inside || (dir >= 0 && below) || (dir <= 0 && above))) continue;
        if (stop?.(L)) continue;
        got.add(L);
        top = Math.min(top, L.y0);
        bot = Math.max(bot, L.y1);
        grow = true;
      }
    }
    return [...got].sort(byY);
  };
  const isCap = (L: Ln) => BLOCK.test(L.t);

  const headNo = /^(제\s*\d+\s*[장절편부강]|\d+(\.\d+)+\.?(\s|$|[가-힣])|\d{1,2}\.?\s|[IVX]+\.\s|CHAPTER|Chapter|PART|Part|LESSON|Unit|■|□|▶|◆)/;

  // 1) 식: 줄 오른쪽 끝에 따로 선 "(4-2)" 번호 → 그 번호와 붙은 산문 아닌 줄들
  const eqNo = /^[A-Za-z]?\d+[-.–]\d+[a-z]?$/;
  const eqs: [number, Ln][] = [];
  for (const i of mainIdx) {
    if (!eqNo.test(ws[i][4]) || ws[i - 1]?.[4] !== "(" || ws[i + 1]?.[4] !== ")") continue;
    const L = lineOf.get(i);
    if (!L || L.ids[L.ids.length - 1] !== i + 1) continue;
    const k = L.ids.indexOf(i - 1);
    if (k > 0 && ws[i - 1][0] - ws[L.ids[k - 1]][2] < H * 2) continue; // 본문 속 "식 (4-1)로"
    if (ws[i - 1][0] < p.w * 0.5) continue;
    eqs.push([i, L]);
  }
  const cy = (L: Ln) => (L.y0 + L.y1) / 2;
  /** 문단 끝 짧은 줄 (단 왼쪽에서 시작하는 한글 줄): 식 조각이 아니다 */
  const textish0 = (M: Ln) => M.x0 - colL < H * 1.5 && nH(M.t) >= 4 && nH(M.t) > M.t.replace(/\s/g, "").length * 0.5;
  for (const [i, L] of eqs) {
    // 문단 끝 짧은 줄(단 왼쪽에서 시작하는 한글 줄)은 식이 아니다. 식 띠는 위아래 8줄 높이까지
    // 이웃한 다른 번호 식의 줄은 넣지 않는다 (줄 가운데가 다른 번호 줄에 더 가까우면 그 식 것)
    const mine = (M: Ln) => eqs.every(([, O]) => O === L || (M !== O && Math.abs(cy(M) - cy(L)) <= Math.abs(cy(M) - cy(O))));
    const rows = band([L], mainL.filter((M) => !prose(M) && !isCap(M) && !textish0(M) && Math.abs(M.y0 - L.y0) < H * 8 && mine(M)), H * 0.8);
    const ids = rows.flatMap((M) => M.ids);
    const body = rows
      .map((M) => textOf(ws, M.ids.filter((j) => j < i - 1 || j > i + 1)))
      .filter(Boolean)
      .join(" ");
    add("equation", /=\s*=|[æöçèéø÷]/.test(body) || body.length > 24 ? `식 (${ws[i][4]})` : `식 (${ws[i][4]}) ${body}`, ids); // 분수가 쪼개져 뒤엉킨 식은 번호만
    ids.forEach((j) => used.add(j));
  }

  const sh = med(sideIdx.map((i) => hOf(ws[i]))) || H;
  /** 곁글 머리 줄: 곁글 글자보다 크거나 굵은 짧은 줄 */
  const sideAbove = new Map<Ln, number>();
  {
    const ss = [...sideL].sort(byY);
    ss.forEach((L, k) => {
      const pv = ss.slice(0, k).filter((M) => Math.min(M.x1, L.x1) - Math.max(M.x0, L.x0) > 0);
      sideAbove.set(L, pv.length ? L.y0 - Math.max(...pv.map((M) => M.y1)) : 1e9);
    });
  }
  const sideTitle = (L: Ln) => (sideAbove.get(L) ?? 1e9) > sh * 0.6 && !edge(L) && !isCap(L) && L.t.replace(/\s/g, "").length >= 2 && L.t.length <= 30 && /[가-힣A-Za-z]{2}/.test(L.t) && (L.h >= sh * 1.04 || (!!st && L.em >= 0.8 && (sideAbove.get(L) ?? 1e9) > sh * 1.2));
  /** 본문 제목 같은 줄: 크거나 번호 붙은 굵은 줄 */
  const headLike = (L: Ln) => L.h >= H * 1.12 || (!!st && L.em >= 0.8 && headNo.test(L.t));

  // 2) 캡션 블록: 표·그림은 산문 아닌 줄 묶음, 예제·학습목표·상자 머리는 다음 큰 틈까지
  const allL = [...mainL, ...sideL];
  const blocks = (pool: Ln[], side: boolean) => {
    const sorted = [...pool].sort(byY);
    sorted.forEach((L, k) => {
      const m = BLOCK.exec(L.t);
      if (!m || edge(L)) return;
      const t = L.t.replace(/^[■□●○◆◇▶▷•·\s]+/, "");
      const seed = SEED.test(m[0]);
      const kind: ConceptKind = seed ? "example" : /학습\s?목표/.test(m[0]) ? "goal" : /그림|도표|Fig/.test(m[0]) ? "figure" : /표|Table/.test(m[0]) ? "table" : /예제/.test(m[0]) ? "example" : "box";
      // 같은 단(가로로 겹치는) 줄만
      const col = sorted.filter((M) => M !== L && Math.min(M.x1, L.x1 + colW * 0.3) - Math.max(M.x0, L.x0 - colW * 0.3) > 0);
      let rows: Ln[];
      if (kind === "table" || kind === "figure") {
        const pool2 = col.filter((M) => !prose(M) && !isCap(M) && !edge(M) && !M.ids.some((i) => used.has(i)));
        const dn = band([L], pool2, H * (kind === "figure" ? 3 : 2), 1);
        const up = band([L], pool2, H * (kind === "figure" ? 3 : 2), -1);
        // 표는 캡션 아래가 먼저, 그림은 위가 먼저 (그림 캡션은 보통 그림 밑)
        rows = kind === "table" ? (dn.length > 1 ? dn : up) : up.length > 1 ? up : dn;
      } else {
        const hh = side ? med(sideIdx.map((i) => hOf(ws[i]))) || H : H;
        // 머리와 같은 높이의 오른쪽 줄(왼쪽에 "학습목표", 오른쪽에 목록)도 블록
        rows = [L, ...allL.filter((M) => M !== L && M.y0 < L.y1 && M.y1 > L.y0 && M.x0 > L.x0 && M.x0 - L.x1 < H * 4)];
        let bot = Math.max(...rows.map((M) => M.y1));
        // 아래로 이어지는 줄: 같은 무리(본문/곁글) 줄, 머리 옆 목록이 있으면 그 목록 단의 줄도
        const rx0 = Math.min(...rows.map((M) => M.x0));
        const rx1 = rows.length > 1 ? Math.max(...rows.map((M) => M.x1)) : L.x1 + colW;
        const below = (rows.length > 1 ? allL : sorted).filter((M) => M.y0 >= L.y1 - L.h * 0.3 && !rows.includes(M)).sort(byY);
        // 6라운드 ④: 예제는 풀이까지 (풀이·해설 줄이 나오면 다음 블록·절 제목·새 문단 직전까지). 문제 문장만 잡으면 풀이를 들어 올려도 못 다룸이 된다
        const ex = kind === "example" && !seed;
        let sol = false;
        const SOL = /^\s*[[<(]?\s*(풀이|해설|해답|정답|답\s*[:：])/;
        const CONT = /^\s*(\(?\d{1,2}[.)]|[①-⑳]|[[<(]?\s*(풀이|해설|해답|답)|따라서|그러므로|즉|이때|이므로|여기서|단계|=)/;
        for (const M of below) {
          const g = M.y0 - bot;
          if (ex && !sol && SOL.test(M.t) && g <= hh * 2.5 && !isCap(M)) sol = true;
          if (g > hh * (sol ? 2.2 : 1.3) || isCap(M) || (M.side ? sideTitle(M) : M.h >= H * 1.12) || rows.length > (sol ? 60 : 24)) break;
          if (sol && (edge(M) || /^\d+(\.\d+)+\s*[가-힣]/.test(M.t) || (prose(M) && /[.。]\s*$/.test(rows[rows.length - 1].t) && !CONT.test(M.t)))) break;
          if (Math.min(M.x1, rx1) - Math.max(M.x0, rx0 - colW * 0.1) <= 0 || edge(M)) continue;
          rows.push(M);
          bot = Math.max(bot, M.y1);
          if (ex && SOL.test(M.t)) sol = true;
        }
      }
      const ids = rows.flatMap((M) => M.ids);
      add(kind, kind === "goal" ? "학습목표" : t, ids, side, { quizSeed: seed });
      if (kind === "table" || kind === "figure") ids.forEach((j) => used.add(j));
    });
  };
  blocks(mainL, false);
  blocks(sideL, true);

  // 2-1) 캡션 없는 표: 칸 틈이 있는 줄이 3줄 이상 이어지면 표 (첫 줄이 이름)
  {
    const sorted = [...mainL].sort(byY);
    for (let k = 0; k < sorted.length; k++) {
      if (sorted[k].cells < 1 || sorted[k].ids.some((i) => used.has(i))) continue;
      const rows = band([sorted[k]], sorted.filter((M) => !prose(M) && !isCap(M) && !M.ids.some((i) => used.has(i)) && (M.cells >= 1 || M.x1 - M.x0 < colW * 0.4)), H * 1.6, 1);
      if (rows.filter((M) => M.cells >= 1).length < 3) continue;
      const head = rows[0];
      const code = rows.filter((M) => CODE.test(M.t)).length >= 2;
      add(code ? "box" : "table", (code ? "코드: " : "표: ") + head.ids.map((i) => ws[i][4]).join(" ").replace(/\s+/g, " "), rows.flatMap((M) => M.ids));
      rows.forEach((M) => M.ids.forEach((i) => used.add(i)));
    }
  }

  // 2-2) 번호 없는 따로 선 식: 들여 쓴(가운데 놓인) 줄에 "="나 수식 기호가 있고 글자가 적다 (+ 붙은 분수 조각), 쪽당 4개까지.
  //      단 왼쪽에서 시작하는 풀이 줄은 식으로 보지 않는다
  {
    const MATH = /[=√Σ∑∫±×÷≤≥≈∝]/;
    const free = (M: Ln) => !M.side && !prose(M) && !isCap(M) && !textish0(M) && M.cells <= 1 && !M.ids.some((i) => used.has(i)) && !CODE.test(M.t);
    // 예제·상자 속 풀이 줄은 그 블록이 대신한다
    const inBlk = new Set(found.filter((c) => c.kind === "example" || c.kind === "box" || c.kind === "goal").flatMap((c) => c.ids));
    const seeds = [...mainL].sort(byY).filter((M) => free(M) && MATH.test(M.t) && letters(M.t) < 0.6 && !edge(M) && !M.ids.some((i) => inBlk.has(i)) && M.x0 - colL > H * 1.5);
    let n = 0;
    for (const M of seeds) {
      if (n >= 4 || M.ids.some((i) => used.has(i))) continue;
      const rows = band([M], mainL.filter((O) => free(O) && (letters(O.t) < 0.6 || O.ids.length <= 4) && Math.abs(O.y0 - M.y0) < H * 6), H * 0.6);
      const ids = rows.flatMap((O) => O.ids);
      if (ids.length < 3) continue;
      // 분수·근호가 여러 줄로 쪼개진 식은 읽은 글자 순서가 뒤엉킨다 ("D DhC n* = = Q * 2S") → 바로 위 글줄을 이름으로 쓴다
      const raw = rows.map((O) => O.t).join(" ");
      const tk = raw.split(/\s+/).filter(Boolean);
      const messy = /=\s*=|^\s*=|[æöçèéø÷]/.test(raw) || (rows.length > 1 && !/[,:]/.test(raw) && tk.filter((t) => t.length <= 2).length > tk.length * 0.6);
      const top = Math.min(...rows.map((O) => O.y0));
      const above = messy ? [...mainL].filter((O) => !O.side && O.y1 <= top + 1 && top - O.y1 < H * 4 && letters(O.t) >= 0.6 && !rows.includes(O)).sort((a, b) => b.y1 - a.y1)[0] : null;
      const pre = raw.split("=")[0].trim();
      const named = /[가-힣]{2,}|[A-Za-z]{3,}\s+[A-Za-z]{2,}/.test(pre) ? pre.slice(0, 24) : "";
      add("equation", messy ? (named ? `식: ${named}` : above ? `식: ${above.t.replace(/^[•·\-–▪■□○●\s]+/, "").slice(0, 24)}` : "식 (번호 없음)") : "식: " + raw, ids);
      ids.forEach((i) => used.add(i));
      n++;
    }
  }

  // 3) 용어: 본문 줄 속 강조 낱말 묶음 (줄 끝에서 다음 줄 첫머리로 이어지면 하나로)
  if (st) {
    const bodyLine = (L: Ln) => near(L.h, H) && L.em < 0.75 && L.cells === 0 && !edge(L);
    // 줄마다 강조 낱말 묶음, 줄 끝 묶음과 바로 다음 본문 줄의 첫 묶음은 하나로 잇는다
    const raw: { ids: number[]; li: number; a: boolean; z: boolean }[] = [];
    [...mainL].sort(byY).forEach((L, li) => {
      if (!bodyLine(L)) return;
      let cur: number[] = [];
      let start = false;
      const flush = (z: boolean) => {
        if (cur.length) raw.push({ ids: cur, li, a: start, z });
        cur = [];
      };
      L.ids.forEach((i, k) => {
        if (E[i] && !used.has(i)) {
          if (cur.length && ws[i][0] - ws[L.ids[k - 1]][2] > H * 1.5) flush(false);
          if (!cur.length) start = k === 0;
          cur.push(i);
        } else flush(false);
      });
      flush(true);
    });
    const runs: number[][] = [];
    raw.forEach((r, k) => {
      const pv = raw[k - 1];
      if (pv && pv.z && r.a && r.li === pv.li + 1) runs[runs.length - 1].push(...r.ids);
      else runs.push([...r.ids]);
    });
    const seen = new Map<string, Concept & { y: number; side: boolean }>();
    for (const r of runs) {
      // 끝 낱말 뒤에 붙은 보통 글씨 조사: 글꼴이 바뀐 자리를 알면 거기서 뗀다 (모르면 termOf가 흔한 조사만)
      const lw = r[r.length - 1];
      const c = st[lw].cut;
      const g = eojeolOf(ws, r);
      const lg = g[g.length - 1];
      if (c && c > 0 && c < ws[lw][4].length && nH(ws[lw][4].slice(c)) <= 3 && (r.length > 1 || nH(ws[lw][4].slice(0, c)) >= 2 || nL(ws[lw][4].slice(0, c)) >= 3)) lg.t = lg.t.slice(0, lg.t.length - (ws[lw][4].length - c));
      g.forEach((x) => (x.t = x.t.replace(/^[■□●○◆◇▶▷•·\-–—\s]+/, "")));
      // 6라운드 ④: 번호 목록 머리("2. 현금흐름 할인:", "① 계산:")는 풀이 단계 이름이지 용어가 아니다
      if (/[:：]$/.test(g[g.length - 1].t) || /^[:：]/.test(ws[r[r.length - 1] + 1]?.[4] ?? "")) {
        const L0 = lineOf.get(r[0]);
        if (L0 && /^\s*(\(?\d{1,2}[.)]|[①-⑳]|[가-하][.)])/.test(L0.t)) continue;
      }
      // "한글 (English)": 괄호 영어는 이름에서 빼고 용어로 둔다 (어절 수로 point가 되지 않게)
      const en = g.findIndex((x, k) => k > 0 && /^\(\s*[A-Za-z]/.test(x.t));
      const tm = termOf(en > 0 ? g.slice(0, en) : g);
      if (en > 0 && tm.kind === "point" && tm.label.split(" ").length <= 5) tm.kind = "term";
      let t = tm.label;
      if (/^(풀이|해설|답|정답|예|예제|주의|참고|보기|단|힌트)$/.test(t)) continue;
      if (!nH(t) && nL(t) < 4 && !/^[A-Z]{2,}$/.test(t.replace(/[^A-Za-z]/g, ""))) continue; // "The", "of" 같은 짧은 영어 (NPV·IRR 같은 약어는 둔다)
      // 한글 없는 영어 낱말 하나 (학술지·책 이름의 일부 "Organization"): 약어·대문자 낱말만 둔다
      if (!nH(t) && !/^[A-Z][A-Z0-9-]+$/.test(t) && !/\s/.test(t) && en < 0) continue;
      // 날짜·금액처럼 숫자와 단위뿐인 굵은 글씨, 코드 줄의 낱말은 용어가 아니다
      if (/\d/.test(t) && /^(월|일|년|원|백만|천|만|억|개|명|회|분|초|시간|kg|g|m|cm|mm|km|%|\s|[\d.,~\-–])+$/.test(t.replace(/\d+/g, " "))) continue;
      if (CODE.test(lineOf.get(r[0])?.t ?? "")) continue;
      if (/^\(/.test(t) && !/\)/.test(t.slice(1))) t = t.slice(1);
      if (/\($/.test(t)) t = t.slice(0, -1).trim();
      if (nH(t) < 2 && nL(t) < 3) continue;
      if (/^[\d\s.,%()+\-=×÷/]+$/.test(t)) continue;
      // 6라운드 ④: 흔한 2음절 낱말("새 노드", "중점보다 위쪽", "증가·감소·발생")과 홀로 선 -적 꾸밈말("합리적")은 용어가 아니다
      if (tm.kind === "term" && (genericTerm(t) || adjTerm(t))) continue;
      // 같은 용어(띄어쓰기·끝 조사 무시)가 또 굵게 나오면 하나로 (뒤 자리는 alt)
      const key = tm.kind + ":" + normT(t);
      const old = seen.get(key);
      if (old) {
        (old.alt = old.alt || []).push(tm.ids);
        continue;
      }
      add(tm.kind, t, tm.ids);
      const nw = found[found.length - 1];
      if (nw && nw.label === cut(t.replace(/\s+/g, " ").trim())) seen.set(key, nw);
    }
  }

  // 3-1) 6라운드 ④: 굵지 않아도 용어로 잡는 두 신호 — "한글 (English)" 병기, 정의문("X라 한다", "X라고 부른다", "X(English)이란 …").
  //      이미 있는 용어면 표시(def·en)만 달고, 새 용어는 더한다. 표·그림·식 칸 속 낱말은 뺀다
  // 3-2) 판정 규칙(rule): "X이면 채택/기각", "~할수록 ~" 문장 (본문, 블록 밖), 쪽당 2개까지 ★
  {
    const Ls = [...mainL].filter((L) => !edge(L) && !XREF.test(L.t)).sort(byY);
    let txt = "";
    const at: number[] = [];
    for (const L of Ls)
      L.ids.forEach((i, k) => {
        if (txt) {
          const a = ws[k ? L.ids[k - 1] : at[at.length - 1]];
          const b = ws[i];
          // 줄이 바뀌면 띄우되, 줄 끝 한 글자 + 다음 줄 첫 한글은 붙인다 ("거 래의" → "거래의")
          const sp = !k ? !(/^[가-힣]$/.test(a?.[4] ?? "") && !ONE.test(a[4]) && /^[가-힣]/.test(b[4])) : b[0] - a[2] > Math.min(hOf(a), hOf(b)) * 0.12;
          if (sp) {
            txt += " ";
            at.push(-1);
          }
        }
        for (let c = 0; c < ws[i][4].length; c++) at.push(i);
        txt += ws[i][4];
      });
    const idsAt = (a: number, b: number) => [...new Set(at.slice(a, b).filter((i) => i >= 0))];
    /** end 앞의 어절 n개 (띄어쓰기로 나눈 토막, 앞뒤 따옴표·괄호 뗌) */
    const toksBefore = (end: number, n: number) => {
      const out: { t: string; a: number; b: number }[] = [];
      let e = end;
      while (e > 0 && txt[e - 1] === " ") e--;
      while (out.length < n && e > 0) {
        let s = e;
        while (s > 0 && txt[s - 1] !== " ") s--;
        out.unshift({ t: txt.slice(s, e).replace(/^[‘“'"「『〈《<\[]+|[’”'"」』〉》>\],.:;]+$/g, ""), a: s, b: e });
        e = s;
        while (e > 0 && txt[e - 1] === " ") e--;
      }
      return out;
    };
    const STOPW = /^(이를|이것을|이것이|이것|그것|이|그|저|또는|및|즉|곧|바로|이처럼|이렇게|먼저|또한|흔히|이른바|소위|특히|한편|이때|여기서|이러한|이런)$/;
    const nounish = (w: string) => /^[가-힣A-Za-z0-9·\-]+$/.test(w) && nH(w) >= 1 && !STOPW.test(w) && !VERB_END.test(w) && !ADV.test(w);
    const blk = new Set(found.filter((c) => c.kind === "table" || c.kind === "figure" || c.kind === "equation").flatMap((c) => c.ids));
    const putTerm = (tk: { t: string; a: number; b: number }[], flag: { def?: boolean; en?: boolean }) => {
      if (!tk.length) return;
      const label = tk.map((x) => x.t).join(" ");
      const last = tk[tk.length - 1].t;
      if ((nH(label) < 2 && !/^[A-Z]{2,}$/.test(label)) || genericTerm(label) || adjTerm(label) || stripTail(last) !== last) return;
      const ids = idsAt(tk[0].a, tk[tk.length - 1].b);
      if (!ids.length || ids.some((i) => blk.has(i) || used.has(i))) return;
      const k = normT(label);
      const old = found.find((c) => (c.kind === "term" || c.kind === "point") && (normT(c.label) === k || c.ids.some((i) => ids.includes(i))));
      if (old) {
        if (old.kind === "term") Object.assign(old, flag.def ? { def: true } : {}, flag.en ? { en: true } : {});
        return;
      }
      add("term", label, ids);
      const nw = found[found.length - 1];
      if (nw && nw.kind === "term") Object.assign(nw, flag);
    };
    // "한글 (English)": 영어 낱말 수(of·the 빼고)만큼 앞 어절을 붙인다 (조사 없는 명사, "~의"는 영어에 of가 있을 때만)
    const EN = /\(\s*([A-Za-z][A-Za-z.\-' ]*?[A-Za-z.])\s*(?:,[^()]{0,12})?\)/g;
    for (let m; (m = EN.exec(txt)); ) {
      const en = m[1].trim();
      const w = en.split(/[\s-]+/).filter(Boolean);
      if (w.length > 6 || (w.length >= 2 && w.every((x) => /^[A-Z]/.test(x)))) continue; // 사람·책 이름 (Robert Jervis, Politics Among Nations)
      const nEn = w.filter((x) => !/^(of|the|a|an|and|in|as|to|for|on)$/i.test(x)).length;
      const hasOf = /\bof\b/i.test(en);
      const tk = toksBefore(m.index, 3);
      if (!tk.length || !nounish(tk[tk.length - 1].t)) continue;
      let k = 1;
      while (k < Math.min(3, nEn, tk.length)) {
        const pv = tk[tk.length - 1 - k].t;
        if (!nounish(pv) || /(한|된|던|운|는|을|할|될|인)$/.test(pv)) break;
        if (stripTail(pv) !== pv && !(hasOf && /의$/.test(pv))) break;
        k++;
      }
      const after = txt.slice(m.index + m[0].length, m.index + m[0].length + 12);
      putTerm(tk.slice(tk.length - k), { en: true, def: /^\s*(이)?(라고|라|란)(\s|$|[,.]|고)/.test(after) });
    }
    // 정의문 "X라 한다", "X라고 부른다" (괄호 영어가 없는 것): X와, 앞 어절이 "~의"면 그것까지
    const DEF = /([^\s()]+?)(?:이라|라)(?:고)?\s*(?:한다|하며|하고|부른다|불린다)/g;
    for (let m; (m = DEF.exec(txt)); ) {
      const end = m.index + m[1].length;
      const tk = toksBefore(end, 2);
      if (!tk.length || !nounish(tk[tk.length - 1].t)) continue;
      const pv = tk.length > 1 ? tk[0].t : "";
      putTerm(pv && /의$/.test(pv) && nounish(pv) ? tk : tk.slice(-1), { def: true });
    }
    // 판정 규칙: 문장 단위 (소수점은 문장 끝이 아니다)
    const inBlk = new Set(found.filter((c) => /^(table|figure|equation|example|box|goal)$/.test(c.kind)).flatMap((c) => c.ids));
    const RULE_RE = /((이면|라면|으면|면|일 때|할 때|때|경우)[^.]{0,30}(채택|기각))|([가-힣](수록|일수록)[\s,])/;
    let nr = 0;
    const SENT = /(?:[^.?!]|[.](?=\d))+[.?!]?/g;
    for (let m; nr < 2 && (m = SENT.exec(txt)); ) {
      const s = m[0].trim();
      if (s.length < 12 || !RULE_RE.test(s)) continue;
      const a = m.index + m[0].indexOf(s);
      // 문장 끝 표지가 없는 표·식 줄이 앞에 붙어 올 수 있으니, 블록 밖 본문 번호만 남기고 규칙 꼴이 그 안에 있을 때만
      const own = idsAt(a, a + s.length).filter((i) => !inBlk.has(i) && !used.has(i));
      const ts = textOf(ws, own);
      if (own.length < 5 || !RULE_RE.test(ts + " ")) continue;
      // 바로 이어지는 규칙 문장("~할수록 … 또한 ~할수록")은 앞 규칙에 붙인다
      const last = found[found.length - 1];
      if (last && last.kind === RULE && own[0] - last.ids[last.ids.length - 1] <= 3) {
        last.ids = [...new Set([...last.ids, ...own])].sort((x, y) => x - y);
        continue;
      }
      add(RULE, ts, own);
      nr++;
    }
  }

  // 4) 제목: 본문보다 크거나, 번호·표지가 붙은 짧은 강조 줄 (붙은 제목 줄은 하나로)
  const heads = mainL.filter((L) => {
    if (edge(L) || isCap(L) || L.cells > 1 || L.ids.some((i) => used.has(i))) return false;
    const len = L.t.replace(/\s/g, "").length;
    if (len < 2 || len > 40 || (nH(L.t) < 2 && nL(L.t) < 4 && !headNo.test(L.t)) || /[=Σ∑∫√±]/.test(L.t)) return false;
    const big = L.h >= H * 1.12;
    const strong = st ? L.em >= 0.8 : false;
    return (big && (strong || !st || L.x1 - L.x0 < colW * 0.8)) || (strong && headNo.test(L.t) && !prose(L));
  });
  heads.sort(byY);
  for (let k = 0; k < heads.length; k++) {
    const g = [heads[k]];
    while (k + 1 < heads.length && heads[k + 1].y0 - g[g.length - 1].y1 < Math.max(heads[k + 1].h, H) * 0.9) g.push(heads[++k]);
    // "■ 가격 변화와 총수입의 관계" 아래 글머리(•·①·1.) 목록이 이어지면 규칙 상자 (머리 + 목록 줄)
    const L0 = g[0];
    if (g.length === 1 && /^[■□▶◆]/.test(L0.t) && L0.h < H * 1.12) {
      const rows = [L0];
      let bot = L0.y1;
      for (const M of [...mainL].filter((M) => M.y0 >= L0.y1 - L0.h * 0.3 && M !== L0).sort(byY)) {
        const bul = /^[•·\-–▪○●◦①-⑳]|^\(?\d{1,2}[.)]\s/.test(M.t);
        if (M.y0 - bot > H * 1.3 || isCap(M) || M.h >= H * 1.12 || heads.includes(M) || rows.length > 12) break;
        if (!bul && !(rows.length > 1 && (M.x0 - colL > H * 0.8 || !prose(M)))) break; // 글머리도, 들여 쓰거나 짧은 이음 줄도 아니면 끝
        rows.push(M);
        bot = M.y1;
      }
      if (rows.length >= 3) {
        add("box", L0.t.replace(/^[■□▶◆\s]+/, ""), rows.flatMap((M) => M.ids), false, { rule: true });
        continue;
      }
    }
    add("heading", g.map((L) => L.t).join(" "), g.flatMap((L) => L.ids));
  }

  // 5) 곁글 상자: 곁글에서 굵거나 큰 짧은 머리 줄 + 그 아래 이어진 줄 (캡션 블록은 2)에서 이미 셌다)
  if (sideL.length) {
    const ss = [...sideL].sort(byY);
    const title = sideTitle;
    const taken = new Set(found.filter((c) => c.side).flatMap((c) => c.ids));
    ss.forEach((L, k) => {
      if (!title(L) || L.ids.some((i) => taken.has(i))) return;
      const rows = [L];
      let bot = L.y1;
      for (const M of ss.slice(k + 1)) {
        if (M.y0 - bot > sh * 1.3 || title(M) || isCap(M) || rows.length > 14) break;
        if (Math.min(M.x1, L.x1 + p.w * 0.2) - Math.max(M.x0, L.x0 - p.w * 0.05) <= 0) continue;
        rows.push(M);
        bot = M.y1;
      }
      if (rows.length < 2) return;
      add("box", L.t, rows.flatMap((M) => M.ids), true);
    });
  }

  // 6) KEY TERMS·핵심 용어 상자: 왼쪽 칸(첫 칸 틈 앞)의 낱말을 용어로 ("탄력적 / 비탄력적"은 둘로, 괄호 뒤는 뺀다). 상자는 용어들이 대신한다
  for (const c of found.filter((c) => c.kind === "box" && /핵심\s?용어|KEY\s?TERMS/i.test(c.label))) {
    const cs = new Set(c.ids);
    const rows = allL.filter((L) => L.ids.every((i) => cs.has(i)) && !/핵심\s?용어|KEY\s?TERMS/i.test(L.t)).sort(byY);
    let n = 0;
    for (const L of rows) {
      const k = L.ids.findIndex((i, j) => j > 0 && ws[i][0] - ws[L.ids[j - 1]][2] > L.h * 1.5);
      if (k <= 0) continue;
      const left = L.ids.slice(0, k);
      const parts: number[][] = [[]];
      for (const i of left) {
        if (ws[i][4] === "/") parts.push([]);
        else if (/^\(/.test(ws[i][4])) break;
        else parts[parts.length - 1].push(i);
      }
      for (const q of parts) {
        const tm = termOf(eojeolOf(ws, q));
        if (tm.label && nH(tm.label) + nL(tm.label) >= 2) {
          n++;
          // 6라운드 ④: 앞 쪽에서 이미 나온(정의된) 용어는 다시 세지 않는다 (같은 쪽 앞 정의와는 9)에서 alt로 합친다)
          if (ctx?.terms.has(normT(tm.label))) continue;
          add("term", tm.label, tm.ids, c.side);
          const nw = found[found.length - 1];
          if (nw && nw.kind === "term") nw.kt = true;
        }
      }
    }
    if (n >= 2) for (const d of found.filter((d) => d === c || ((d.kind === "table" || d.kind === "heading" || d.kind === "point" || (d.kind === "term" && /핵심\s?용어|KEY/i.test(d.label))) && d.ids.every((i) => cs.has(i))))) found.splice(found.indexOf(d), 1);
  }

  // 7) 본문 속 등식 "자산 = 부채 + 자본에서": 한글 낱말을 =와 +·−로 이은 것 (숫자 없는 것만, 줄 하나 안에서)
  for (const L of mainL) {
    if (L.side || edge(L) || L.ids.some((i) => used.has(i))) continue;
    const e = eojeolOf(ws, L.ids);
    let txt = "";
    const at: number[] = [];
    e.forEach((x, k) => {
      if (k) {
        txt += " ";
        at.push(k);
      }
      for (const _ of x.t) at.push(k);
      txt += x.t;
    });
    const W = "[가-힣]{1,8}";
    const re = new RegExp(`(?:^|(?<= ))(${W}) ?= ?(${W})((?: ?[+−] ?${W})+)(?! ?[=+−])`, "g");
    for (let m; (m = re.exec(txt)); ) {
      const k0 = at[m.index];
      const k1 = at[m.index + m[0].length - 1];
      const ids = e.slice(k0, k1 + 1).flatMap((x) => x.ids);
      const lab = m[0].replace(/\s*([=+−])\s*/g, " $1 ").replace(/\s+/g, " ");
      const last = lab.split(" ").pop()!;
      add("equation", "식: " + lab.slice(0, lab.length - last.length) + stripTail(last), ids);
      ids.forEach((i) => used.add(i));
    }
  }

  // 8) 학습목표 줄은 다른 블록 범위에서 뺀다 (남는 게 있을 때)
  const gIds = new Set(found.filter((c) => c.kind === "goal").flatMap((c) => c.ids));
  if (gIds.size)
    for (const c of found)
      if (c.kind !== "goal" && c.kind !== "heading") {
        const v = c.ids.filter((i) => !gIds.has(i));
        if (v.length && v.length < c.ids.length) c.ids = v;
      }

  // 9) 같은 용어(띄어쓰기·끝 조사 무시)는 하나로, 본문(머리글·꼬리말 뺀 본문 줄)에 같은 글자가 또 나온 자리는 alt로 (용어는 그중 한 곳만 다뤄도 된다)
  {
    const tk = new Map<string, Concept & { y: number; side: boolean }>();
    for (const c of [...found]) {
      if (c.kind !== "term") continue;
      const k = normT(c.label);
      const o = tk.get(k);
      if (!o) {
        tk.set(k, c);
        continue;
      }
      // 본문 쪽을 남긴다
      const [a, b] = o.side && !c.side ? [c, o] : [o, c];
      (a.alt = a.alt || []).push(b.ids, ...(b.alt || []));
      found.splice(found.indexOf(b), 1);
      tk.set(k, a);
    }
    const stream = [...mainL]
      .filter((L) => !edge(L) && !XREF.test(L.t))
      .sort(byY)
      .flatMap((L) => eojeolOf(ws, L.ids))
      .map((x) => ({ t: x.t.replace(/^[(‘“'"\[<]+/, "").replace(/[)’”'"\],.:;!?>]+$/, ""), ids: x.ids }));
    const TAIL = /^(은|는|이|가|을|를|의|에|에서|에서는|에는|에도|으로|로|으로는|로는|와|과|와의|과의|이다|이고|이며|이라|이란|도|만|보다|까지|부터|이라는|라는)?$/;
    for (const [k, c] of tk) {
      if (k.length < 2) continue;
      const own = new Set([...c.ids, ...(c.alt || []).flat()]);
      const alt = [...(c.alt || [])];
      for (let s0 = 0; s0 < stream.length && alt.length < 12; s0++) {
        let t = "";
        for (let n = 0; n < 4 && s0 + n < stream.length; n++) {
          t += stream[s0 + n].t;
          if (t.length > k.length + 4) break;
          if (!t.startsWith(k.slice(0, Math.min(k.length, t.length)))) break;
          if (t.length >= k.length && TAIL.test(t.slice(k.length))) {
            const ids = stream.slice(s0, s0 + n + 1).flatMap((x) => x.ids);
            if (!ids.some((i) => own.has(i))) {
              alt.push(ids);
              ids.forEach((i) => own.add(i));
            }
            break;
          }
        }
      }
      if (alt.length) c.alt = alt;
    }
  }

  // 겹침 정리: 표·그림·식 속 제목은 버림, 같은 글자는 하나만
  const blk = found.filter((c) => c.kind === "table" || c.kind === "figure" || c.kind === "equation");
  const boxes = found.filter((c) => c.kind === "box" || c.kind === "example" || c.kind === "goal");
  const plain = found.filter((c) => c.kind === "box" || c.kind === "goal");
  const inside = (c: Concept, b: Concept) => b !== c && c.ids.every((i) => b.ids.includes(i));
  const keep = found.filter(
    (c) =>
      !(c.kind === "heading" && [...blk, ...boxes].some((b) => inside(c, b))) &&
      // 상자 머리와 같은 굵은 낱말, 상자를 거의 다 덮는 표는 상자 하나로
      // 목표·곁글 상자 속 굵은 낱말은 상자가 대신한다 (예제 속 용어는 둔다)
      !(c.kind === "term" && plain.some((b) => inside(c, b))) &&
      // 6라운드 ④: 블록 캡션 글에 든 굵은 낱말("예제 3-4 분개장 작성"의 "분개장 작성")도 블록이 대신한다
      !(c.kind === "term" && [...boxes, ...blk].some((b) => inside(c, b) && b.label.replace(/\s/g, "").includes(c.label.replace(/\s/g, "")))) &&
      // 6라운드 ④: 곁글(날개 주석) 속 항목은 장면이 번호로 닿을 수 없으니 개념 지도·커버 분모에서 뺀다 (학습목표는 intro가 쓰니 둔다)
      !(c.side && c.kind !== "goal") &&
      !((c.kind === "table" || c.kind === "heading") && boxes.some((b) => inside(c, b) && c.ids.length >= b.ids.length * 0.6)) &&
      // 블록 머리·블록 속 굵은 구절은 블록이 대신한다
      !(c.kind === "point" && [...blk, ...boxes].some((b) => inside(c, b)))
  );
  // 쪽당 24개까지 (point는 체크리스트·AI 입력에 안 쓰니 세지 않고 8개까지 둔다)
  // 6라운드 ④: 용어 안에서는 정의문 용어 → 영어 병기 용어 → 그 밖 굵은 낱말 순으로 자리를 준다
  const sub = (c: F) => (c.kind !== "term" ? 0 : c.def ? 0 : c.en ? 1 : 2);
  const rank = (a: { c: F; k: number }, b: { c: F; k: number }) => PRI[a.c.kind] - PRI[b.c.kind] || sub(a.c) - sub(b.c) || a.k - b.k;
  const ranked = keep.map((c, k) => ({ c, k }));
  let pick = [...ranked.filter((x) => x.c.kind !== "point").sort(rank).slice(0, 24), ...ranked.filter((x) => x.c.kind === "point").slice(0, 8)].map((x) => x.c);
  pick.sort((a, b) => Number(a.side) - Number(b.side) || a.y - b.y || a.ids[0] - b.ids[0]);
  const goal = [ctx?.goal || "", gIds.size ? textOf(ws, [...gIds].sort((a, b) => a - b)) : ""].join(" ");
  const star = starOf(pick, keep, goal);
  // 6라운드 ④: 다른 ★ 용어 속에 어절째 든 용어("합리적 의사결정 모형" 속 "의사결정")는 그 ★가 대신한다 (제 정의문·영어 병기가 있으면 둔다)
  const eoj = (t: string) => t.split(/\s+/).map(stripTail);
  const within = (a: string[], b: string[]) => b.length > a.length && b.some((_, i) => a.every((x, j) => b[i + j] === x));
  const stT = pick.filter((c) => c.kind === "term" && star.has(c)).map((c) => ({ c, e: eoj(c.label) }));
  pick = pick.filter((c) => !(c.kind === "term" && !c.def && !c.en && stT.some((o) => o.c !== c && within(eoj(c.label), o.e))));
  return pick.map((c, k) => ({ id: `c${k + 1}`, kind: c.kind, label: c.label, ids: c.ids, ...(star.has(c) ? { star: true } : {}), ...(c.alt?.length ? { alt: c.alt } : {}), ...(c.quizSeed ? { quizSeed: true } : {}) }));
}

/** ★ 필수 개념 (앱 규칙, AI 아님): 번호 붙은 식·그림·표·예제, 그 쪽 제목에 나오는 용어, 제목·학습목표와 낱말이 겹치는 규칙 상자(■ 목록).
 *  학습목표는 intro가 덮으니(장면을 만들지 않는다) ★가 아니다. 곁글 속 항목은 장면이 닿지 못하니 뺀다 */
function starOf<C extends { kind: ConceptKind; label: string; side?: boolean; rule?: boolean }>(cs: C[], all: C[], goal = ""): Set<C> {
  const sq = (t: string) => t.replace(/\s+/g, "");
  const hd = all.filter((c) => c.kind === "heading").map((c) => sq(c.label));
  const GEN = /^(관계|방법|분류|종류|특징|순서|계산|정리|요약|과정|원리|구조|변화|의미|개념|정의|이해)$/;
  const nouns = (t: string) => t.split(/[\s·,]+/).map(stripTail).filter((w) => nH(w) >= 2 && !GEN.test(w));
  const hot = sq(hd.join("|") + "|" + goal);
  const gl = sq(goal);
  // 6라운드 ④: 학습목표 글에 나오는 용어도 ★, 판정 규칙(rule)은 늘 ★
  const ok = (c: C) =>
    c.kind === "equation"
      ? /^식 \(/.test(c.label)
      : c.kind === RULE ||
        c.kind === "figure" ||
        c.kind === "table" ||
        c.kind === "example" ||
        (c.kind === "box" && !!c.rule && nouns(c.label).some((w) => hot.includes(w))) ||
        (c.kind === "term" && sq(c.label).length >= 2 && (hd.some((h) => h.includes(sq(c.label))) || (sq(c.label).length >= 3 && gl.includes(sq(c.label)))));
  return new Set(cs.filter((c) => !c.side && ok(c)));
}

/** AI 입력 끝에 쪽마다 "### 개념 지도"를 붙일지 (입력이 8% 넘게 늘면 끈다) */
export const CONCEPTS_IN_INPUT = true;

/** 번호 목록을 "3-7,9,12-14"로 */
export const rangesOf = (ids: number[]): string => {
  const out: string[] = [];
  for (let k = 0; k < ids.length; ) {
    let e = k;
    while (e + 1 < ids.length && ids[e + 1] === ids[e] + 1) e++;
    out.push(e > k ? `${ids[k]}-${ids[e]}` : `${ids[k]}`);
    k = e + 1;
  }
  return out.join(",");
};
const KO: Record<string, string> = { term: "용어", equation: "식", table: "표", figure: "그림", example: "예제", goal: "목표", heading: "제목", box: "상자", point: "구절", rule: "규칙" };
/** 개념 지도 입력 줄: "[c3] ★식 (4-2) @583-635", "[c4] 용어 중간점 방법 @344-345" (@ 뒤는 단어 번호, ★는 꼭 다룰 것).
 *  토큰을 아끼려고 제목은 빼고(입력에 이미 줄로 보임), 용어만 이름을 다 쓰고(캡션·상자 머리는 12자까지, 식은 번호만), 블록 번호는 처음-끝만 쓴다 */
export const conceptLines = (cs: Concept[]): string[] =>
  cs
    .filter((c) => c.kind !== "heading" && c.kind !== "point")
    .map((c) => {
      const label = c.kind === "term" ? `용어 ${c.label}` : c.kind === "equation" ? c.label.replace(/^(식 \([^)]*\)).*$/, "$1") : `${KO[c.kind] ?? c.kind} ${cut(c.label, c.kind === RULE ? 22 : 12)}`;
      const ids = c.kind === "term" ? rangesOf(c.ids) : c.ids.length > 1 ? `${c.ids[0]}-${c.ids[c.ids.length - 1]}` : `${c.ids[0]}`;
      return `[${c.id}] ${c.star ? "★" : ""}${label} @${ids}${c.quizSeed ? " 퀴즈감" : ""}`;
    });

const PUNCT = /^[^\[\]\p{L}\p{N}\p{S}]+$/u;
/** 한 쪽의 AI 입력: 화면 한 줄에 한 줄, [번호]단어. 칸 사이가 공백 2개보다 넓으면 " | " (표), 캡션 줄 앞에 "### 블록:", 곁글은 끝의 "### 곁글"로 */
export function pageInput(p: PageData, concepts = CONCEPTS_IN_INPUT): string {
  const ws = p.words;
  const sd = new Set(p.side ?? []);
  const main: number[] = [];
  const side: number[] = [];
  ws.forEach((_, i) => (sd.has(i) ? side : main).push(i));
  const out: string[] = [];
  // 곁글은 번호를 붙이지 않는다 (지시문: 곁글은 장면에 쓰지 않는 참고 글. 번호 토큰만 쪽당 300~500개 아낀다). 단어 번호 자체는 그대로라 본문 번호가 바뀌지 않는다
  const put = (idx: number[], num = true) => {
    for (const l of linesOf(ws, idx)) {
      const gm = med(l.slice(1).map((i, k) => ws[i][0] - ws[l[k]][2]));
      let s = "";
      let plain = "";
      l.forEach((i, k) => {
        const w = ws[i];
        if (k) {
          const pv = ws[l[k - 1]];
          const g = w[0] - pv[2];
          const h = Math.min(hOf(w), hOf(pv));
          if (g > h * 2 || (g > h * 0.9 && g > gm * 2.5)) {
            s += " | ";
            plain += " ";
          } else {
            s += " ";
            if (g > h * 0.12) plain += " ";
          }
        }
        // 구두점만 있는 낱말은 번호를 떼어 토큰을 아낀다 (번호는 그대로 i라 "12-16" 범위에는 들어간다. 대괄호는 번호와 헷갈려 그대로 둔다)
        s += !num || PUNCT.test(w[4]) ? w[4] : `[${i}]${w[4]}`;
        plain += w[4];
      });
      if (BLOCK.test(plain)) out.push(`### 블록: ${plain.trim().slice(0, 30)}`);
      out.push(s);
    }
  };
  put(main);
  // 6라운드 ④: 곁글(날개 주석)은 번호가 없어 장면에 못 쓰니 AI 입력에서 뺀다 (u04 입력 약 20% 절감 → 패치 1회 여유).
  // 퀴즈감 곁글(생각해 봅시다·확인 학습·CASE)만 퀴즈 소재로 남긴다: 머리 줄부터 큰 틈·다른 머리 줄 전까지
  if (side.length) {
    const keepS: number[] = [];
    let on = false;
    let bot = 0;
    for (const l of linesOf(ws, side)) {
      const t = textOf(ws, l);
      const top = Math.min(...l.map((i) => ws[i][1]));
      const h = med(l.map((i) => hOf(ws[i])));
      if (BLOCK.test(t)) on = SEED.test(t);
      else if (on && (top - bot > h * 1.3 || top < bot - h * 3)) on = false;
      if (on) keepS.push(...l);
      bot = Math.max(...l.map((i) => ws[i][3]));
    }
    if (keepS.length) {
      out.push("### 곁글 퀴즈감 (번호 없음, 퀴즈 소재로만)");
      put(keepS, false);
    }
  }
  // 곁글 안에만 있는 개념은 번호를 못 쓰니 지도에서도 뺀다
  const cl = concepts && p.concepts ? conceptLines(p.concepts.filter((c) => !c.ids.length || !c.ids.every((i) => sd.has(i)))) : [];
  if (cl.length) out.push("### 개념 지도", ...cl);
  return out.join("\n");
}

/** 장면 예산 (5라운드 ④, 6라운드 ①): 쪽마다 ★ 수 → 권장 초(본문 44초 = 합계 62 − intro 8 − quiz 6 − 끝 정리 4를 ★ 비율로, 쪽당 8초 이상), 그 쪽의 절(★ 수). 100토큰 안팎.
 *  초는 실제 렌더 길이(장면마다 고정 약 4.5초 포함) 기준이라 지시문의 초 예산 계수와 같은 자로 잰다 */
export function budgetOf(pages: Pages, picked: number[]): string {
  const sec = secMap(pages);
  const rows = picked.map((n) => {
    const cs = (pages[n]?.concepts || []).filter((c) => c.star && listed(c) && c.ids.length);
    const by = new Map<string, number>();
    for (const c of cs) by.set(sec(n, c.ids[0]), (by.get(sec(n, c.ids[0])) || 0) + 1);
    // ★ 없는 절도 이름은 적는다 (절마다 장면 1개)
    for (const c of pages[n]?.concepts || [])
      if (c.kind === "heading" && c.ids.length) {
        const k = sec(n, c.ids[0]);
        if (!by.has(k)) by.set(k, 0);
      }
    return { n, st: cs.length, by };
  });
  const all = rows.reduce((m, r) => m + r.st, 0);
  // 7라운드: 본문 초는 지시문 계수에서 (62 − intro 8 − quiz 6.5 − 끝 정리 4 = 43.5)
  const BODY = SEC_GOAL - SEC.intro[0] - SEC.quiz[0] - SEC_END, MIN = 8;
  const raw = rows.map((r) => Math.max(MIN, all ? (BODY * r.st) / all : BODY / rows.length));
  const k = BODY / raw.reduce((m, v) => m + v, 0);
  const out = rows.map((r, i) => {
    const ss = [...r.by]
      .filter(([x]) => /^\d/.test(x) && x !== "0")
      .sort((a, b) => +a[0].split(".")[0] - +b[0].split(".")[0] || +a[0].split(".")[1] - +b[0].split(".")[1])
      .map(([x, v]) => (v ? `${x}(★${v})` : x));
    return `p${r.n} ★${r.st} → 약 ${Math.round(raw[i] * k)}초${ss.length ? " · 절 " + ss.join(" ") : ""}`;
  });
  return [`### 장면 예산 (intro ${SEC.intro[0]}초·quiz ${SEC.quiz[0]}초·끝 정리 ${SEC_END}초 빼고 본문 ${BODY}초, 합계 ${SEC_GOAL}초 이하)`, ...out].join("\n");
}

/** AI에 보내는 자료: 쪽마다 "## p쪽" + 줄 단위 [번호]단어, 끝에 장면 예산 */
export const inputOf = (pages: Pages, picked: number[], concepts = CONCEPTS_IN_INPUT): string =>
  picked.map((n) => `## p${n}\n` + pageInput(pages[n], concepts)).join("\n") + "\n" + budgetOf(pages, picked);
