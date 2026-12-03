"use client";
// 원본 PDF 모션그래픽 만들기, 기기 쪽 (1202_C app.js에서 옮김): PDF를 기기에서 열어 쪽마다 단어 위치를 읽고,
// 공식 기호가 가장 몰린 연속 1~3쪽을 앱이 고른다 (사용자에게 쪽 범위를 묻지 않는다). AI는 단어 목록만 받는다.
import { getPdfJs, openPdf } from "@/lib/pdf";
import type { PageData, Pages, Word } from "./types";

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

export interface OpenDoc {
  doc: PdfDoc;
  name: string;
  info: Record<number, { words: Word[]; score: number; side?: number[] }>;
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
async function words(doc: PdfDoc, n: number): Promise<Word[]> {
  const m = await getPdfJs();
  const pg = await doc.getPage(n);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  const out: Word[] = [];
  let prev: { yb: number; fh: number; b: number } | null = null; // 이어 붙일 수 있는 마지막 단어 (조각 끝에 공백이 없을 때만)
  for (const raw of tc.items) {
    const it = raw as { str?: string; transform?: number[]; width?: number };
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
        last[2] = +b.toFixed(1);
        last[1] = Math.min(last[1], y0);
        last[3] = Math.max(last[3], y1);
        last[4] += part;
      } else out.push([+a.toFixed(1), y0, +b.toFixed(1), y1, part]);
      prev = k === parts.length - 1 && !br ? { yb, fh, b } : null;
    });
    if (!parts.length) prev = null;
  }
  return out.slice(0, 1200);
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

/** 연속 1~3쪽 중 공식 점수가 가장 높은 곳 */
export function pickBest(info: OpenDoc["info"], n: number): number[] {
  let best = [1];
  let bs = -1;
  for (let i = 1; i <= n; i++)
    for (let L = 1; L <= 3 && i + L - 1 <= n; L++) {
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

export async function readDoc(buf: ArrayBuffer, name: string, onPage?: (i: number, n: number) => void, fixed?: number[]): Promise<OpenDoc> {
  const doc = await openPdf(buf);
  const info: OpenDoc["info"] = {};
  const n = Math.min(doc.numPages, 80);
  for (let i = 1; i <= n; i++) {
    onPage?.(i, n);
    try {
      const w = await words(doc, i);
      const side = sideOf(w, (await doc.getPage(i)).getViewport({ scale: 1 }).width);
      info[i] = { words: w, score: score(w), side };
    } catch {
      info[i] = { words: [], score: 0 };
    }
  }
  const picked = fixed && fixed.every((p) => p >= 1 && p <= n) ? fixed : pickBest(info, n);
  const top = Object.keys(info)
    .map(Number)
    .sort((x, y) => info[y].score - info[x].score)
    .slice(0, 8)
    .map((p) => `p.${p}=${info[p].score}`)
    .join(", ");
  const pickNote = `${fixed ? "예시로 고정" : "자동 선택"}: p.${picked.join(", ")} (공식 기호 점수 ${picked.map((p) => info[p].score).join(" / ")})\n점수 상위: ${top}`;
  return { doc, name, info, picked, pickNote };
}

export type Render = (doc: PdfDoc, n: number, width: number, q: number) => Promise<string>;

const render: Render = async (doc, n, width, q) => {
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
  return c.toDataURL("image/jpeg", q);
};

/** 고른 쪽의 그림·단어·곁글 번호. draw는 쪽 그림 그리기 (기본은 브라우저 canvas, 노드 하네스는 pdftoppm) */
export async function pagesOf(o: OpenDoc, draw: Render = render): Promise<Pages> {
  const out: Pages = {};
  for (const n of o.picked) {
    const pg = await o.doc.getPage(n);
    const v = pg.getViewport({ scale: 1 });
    const ws = o.info[n]?.words ?? (await words(o.doc, n));
    const side = o.info[n]?.side ?? sideOf(ws, v.width);
    const d: PageData = {
      img: await draw(o.doc, n, 1800, 0.8),
      w: v.width,
      h: v.height,
      words: ws,
    };
    if (side.length) d.side = side;
    out[n] = d;
  }
  return out;
}

/** 블록 머리 줄: 그림·표·예제·학습목표 같은 캡션 ("<그림 5-3>과 같이"처럼 번호 뒤에 조사가 바로 붙으면 본문 문장) */
const BLOCK = /^[■□●○◆◇▶▷•·\s]*([[<〈【(]?\s*(표|그림|도표|Figure|Fig\.|Table)\s*\d[\d.-]*(?:\([a-z\d]\))?(?![\d.-]*(?:\([a-z\d]\))?[\]>〉】)]?[가-힣])|[[<〈【(]?\s*예제\s*(\d|$|[[<〈【(:])|학습\s?목표|핵심\s?용어|생각해)/;

/** 한 쪽의 AI 입력: 화면 한 줄에 한 줄, [번호]단어. 칸 사이가 공백 2개보다 넓으면 " | " (표), 캡션 줄 앞에 "### 블록:", 곁글은 끝의 "### 곁글"로 */
export function pageInput(p: PageData): string {
  const ws = p.words;
  const sd = new Set(p.side ?? []);
  const main: number[] = [];
  const side: number[] = [];
  ws.forEach((_, i) => (sd.has(i) ? side : main).push(i));
  const out: string[] = [];
  const put = (idx: number[]) => {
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
        s += `[${i}]${w[4]}`;
        plain += w[4];
      });
      if (BLOCK.test(plain)) out.push(`### 블록: ${plain.trim().slice(0, 30)}`);
      out.push(s);
    }
  };
  put(main);
  if (side.length) {
    out.push("### 곁글");
    put(side);
  }
  return out.join("\n");
}

/** AI에 보내는 자료: 쪽마다 "## p쪽" + 줄 단위 [번호]단어 */
export const inputOf = (pages: Pages, picked: number[]): string => picked.map((n) => `## p${n}\n` + pageInput(pages[n])).join("\n");
