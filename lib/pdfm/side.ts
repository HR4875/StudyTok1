// 원문 나란히 보기 (12/7): 원본 PDF 쪽을 화면 위쪽에 통째로 두고, 아래쪽에 그 쪽 글을 블록마다 따와 쉬운 설명을 붙인다.
// "AI가 원문에서 놓친 데가 있지 않을까" 하는 걱정을 덜려고, 쪽의 글 블록은 코드가 나누고 코드가 하나도 빠짐없이 화면에 올린다.
// AI(Sonnet)는 블록마다 "PDF 낱말 = 쉬운 말" 항목을 쓴다. 앱이 블록마다 항목이 붙었는지 검사하고, 빠진 블록만 모아 한 번 더 묻는다(싼 두 번째 호출).
// 그래도 빠지면 블록 글을 그대로 올린다. 원문 칸은 따로 두지 않는다 (위 쪽이 원문이다).
// 이 파일은 서버(경로)와 기기(만들기·재생) 양쪽에서 쓴다: pdf.js·DOM을 부르지 않는다.
import type { Pages, PageData, Word } from "./types";
import { ICONS, ICON_NAMES, pickIcon } from "./icons";

/** AI가 고른 아이콘 이름 (목록에 있는 것만) */
const iconOf = (x: unknown) => (typeof x === "string" && ICONS[x.trim()] ? x.trim() : undefined);

export type Box = [number, number, number, number];
/** 쪽 글 블록 하나: 번호는 자료 전체에서 1부터 (쪽을 넘어도 이어진다) */
export interface SBlock {
  id: number;
  p: number;
  /** 단어 번호 (쪽의 words) */
  ids: number[];
  /** 줄마다 단어 번호 (긴 블록을 화면에서 나눌 때 줄 단위로 칠한다) */
  lines: number[][];
  text: string;
  /** 제목 줄 (본문보다 글자가 1.25배 넘게 큼) */
  head?: boolean;
  /** 그림(쪽 그림에서 글자 아닌 잉크 자리) · 식 · 표: 그림과 식은 AI에 이미지로도 보낸다 */
  kind?: "fig" | "eq" | "tab";
  /** 블록 자리 (쪽 좌표) */
  box?: Box;
  /** 곁글(날개 주석·사이드바) 블록: 쪽 본문 다음에 읽는다 */
  aside?: boolean;
  /** 그림 블록 가운데 사진 (꾸밈): AI에 이미지로 보내지 않고, 글자가 없으면 앱이 넘긴다 */
  photo?: boolean;
  /** 왼쪽 단계 그림(표처럼 쓴 그림)에서 이 글과 같은 줄에 있는 이름: AI가 행 소속을 헷갈리지 않게 */
  row?: string;
}
/** 설명 항목: PDF에 있는 낱말·구절(t, 원문 그대로)과 쉬운 말(s). 재생할 때 t 자리가 쪽에서 아래로 날아와 "t = s"가 된다 */
export interface SideItem {
  t: string;
  s: string;
  /** t를 찾은 블록 (못 찾으면 없음: 날아오지 않고 글자로만 뜬다) */
  b?: number;
  /** t를 찾은 단어 번호 (쪽 words) */
  w?: number[];
  /** 첫 단어 안에서 t가 시작하는 자리, 끝 단어 안에서 t가 끝나는 자리 (글자 비율 0~1): 칩을 낱말만큼만 자른다 */
  cut?: [number, number];
  /** AI가 끝내 안 다뤄 앱이 블록 글을 그대로 올린 항목 */
  filled?: boolean;
  /** 핵심 (시험에 나올 정의·식·결론): 크게 보이고 끝 화면 복습에 오른다 */
  k?: 1;
  /** 숫자 대조 실패 (풀이의 숫자가 원문에 없음): 검수가 다시 본다 */
  chk?: 1;
}
/** 한눈에 그림 (AI는 종류와 글자만 고르고, 그림·움직임은 앱이 그린다) */
export type Viz =
  | { k: "table"; head: string[]; rows: string[][] }
  | { k: "flow"; steps: string[] }
  | { k: "vs"; a: { t: string; pts: string[] }; b: { t: string; pts: string[] } }
  | { k: "bars"; unit?: string; items: { l: string; v: number }[] }
  | { k: "formula"; expr: string; parts: { sym: string; mean: string }[] }
  | { k: "analogy"; icon: string; text: string; i?: string }
  /** 순환 (끝 단계가 처음으로 돌아감) */
  | { k: "cycle"; steps: string[] }
  /** 위계·분류: 뿌리 하나, 가지 2~5개 (가지마다 잎 0~4개) */
  | { k: "tree"; root: string; kids: { t: string; sub: string[] }[] }
  /** 2×2: 가로축 두 값, 세로축 두 값, 칸 4개 (왼위·오위·왼아래·오아래) */
  | { k: "matrix"; x: [string, string]; y: [string, string]; cells: [string, string, string, string]; xl?: string; yl?: string }
  /** 두 원 겹침: 왼쪽만·겹침·오른쪽만 */
  | { k: "venn"; ta: string; tb: string; a: string; ab: string; b: string }
  /** 저울: 두 쪽 비교 (기운 쪽: "<" 오른쪽이 무거움, ">" 왼쪽, "=" 균형) */
  | { k: "scale"; a: { t: string; pts: string[] }; b: { t: string; pts: string[] }; tilt: "<" | ">" | "=" }
  /** 피라미드: 위에서 아래로 */
  | { k: "pyramid"; levels: string[] }
  /** 아이콘 카드: 목록·종류를 그림 카드로 */
  | { k: "icons"; items: { i?: string; t: string; d: string }[] }
  /** 모양 그래프 (숫자 없이 모양만): up·down·u(U자)·n(∩자)·s(S자)·cross(두 선이 엇갈림) */
  | { k: "curve"; shape: "up" | "down" | "u" | "n" | "s" | "cross"; x: string; y: string; a?: string; b?: string; note?: string }
  /** 연표·순서 점 */
  | { k: "timeline"; items: { t: string; d: string }[] };
/** 카드: 한 쪽 안의 이어진 블록 묶음과 그 항목들, 필요하면 한눈에 그림 하나 */
export interface SideCard {
  p: number;
  b: number[];
  items: SideItem[];
  v?: Viz;
  /** 그림을 더 (긴 표를 나눈 것 등, 최대 2개) */
  more?: Viz[];
  /** 쉽게 이해하기: 이 카드의 핵심 개념 하나를 그림 장면·쉬운 설명·일상 예시로 */
  x?: Idea;
}
/** 쉽게 이해하기 장: AI는 아이콘 이름·짧은 꼬리표·글만 고르고, 장면 그림·움직임은 앱이 그린다 */
export interface Idea {
  /** 개념 (원문 용어) */
  t: string;
  /** 쉬운 설명 1~2문장 */
  e: string;
  /** 일상 예시 한 문장 */
  eg?: string;
  /** 장면: 아이콘(i)과 꼬리표(l), 사이 기호(op: 앞 아이콘과의 관계) 1~3개 */
  sc: { i: string; l?: string; op?: string }[];
}
export interface SideScript {
  title: string;
  cards: SideCard[];
  /** AI가 꾸밈 글(머리말·꼬리말·쪽 표시)로 본 블록: 쪽에서만 짚고 항목은 없다 (40자 이하만 받는다) */
  skip?: number[];
  /** 첫 장 한 줄: 이걸 왜 알아야 하는지 (재밌게) */
  hook?: string;
  /** 쪽마다 OX 한 문제 (자료 내용으로만) */
  ox?: OX[];
  /** hook 질문의 답 한 줄 (끝 화면) */
  ans?: string;
  /** 이 편 핵심 3~6줄 (끝 화면) */
  sum?: string[];
}
export interface OX {
  p: number;
  /** 근거 블록 (이 블록 풀이가 나온 장 뒤에 낸다) */
  b?: number;
  q: string;
  a: boolean;
  why: string;
}
/** 저장하는 것: 블록(코드가 나눈 것)과 카드 */
export interface SideData {
  blocks: SBlock[];
  script: SideScript;
  /** 고른 범위에서 이번에 못 넣은 쪽 (다음에 이어서 만들기) */
  rest?: number[];
  /** 블록에서 뺀 것: 쪽 번호 줄 (쪽마다 글자) */
  dropped?: Record<string, string[]>;
}

const hOf = (w: Word) => w[3] - w[1];
const med = (a: number[]) => {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[b.length >> 1];
};

/** 화면 한 줄: 높이가 충분히 겹치고 오른쪽으로 이어지면 같은 줄 */
function linesOf(ws: Word[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let top = 0;
  let bot = 0;
  let right = 0;
  ws.forEach((w, i) => {
    const h = hOf(w);
    const ov = Math.min(bot, w[3]) - Math.max(top, w[1]);
    if (cur.length && ov > Math.min(h, bot - top) * 0.4 && w[0] > right - h * 0.5 && w[0] - right < h * 4) {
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
  });
  if (cur.length) out.push(cur);
  return out;
}

/** 줄 글자: 단어 사이가 글자 높이의 0.12배보다 넓을 때만 띄운다 */
export function textOf(ws: Word[], ids: number[]): string {
  let t = "";
  // 위·아래첨자 판정: 앞의 보통 글자(ref)보다 작고(0.92배 미만) 위로 또는 아래로 비켜 선 짧은 영숫자 낱말
  const base = med(ids.map((i) => hOf(ws[i])));
  let ref: Word | null = null;
  ids.forEach((i, k) => {
    const w = ws[i];
    const h = hOf(w);
    const rh = ref ? hOf(ref) : 0;
    const small = !!ref && h < rh * 0.92 && /^[0-9A-Za-z+\-−*,.()′'ʹ=]{1,8}$/.test(w[4]) && Math.abs(w[0] - ref[2]) < rh * 0.6;
    const sup = small && w[3] < ref![3] - rh * 0.2;
    const sub = small && !sup && w[1] > ref![1] + rh * 0.2;
    if (k) {
      const pv = ws[ids[k - 1]];
      if (!sup && !sub && (w[0] - pv[2] > Math.min(h, hOf(pv)) * 0.12 || w[1] > pv[3])) t += " ";
    }
    // 위첨자는 ^, 아래첨자는 _ 로 남긴다 ((1+r)^n, FV_n): 지수가 사라져 "(1.08)5"로 읽히지 않게
    t += sup ? "^" + w[4] : sub ? "_" + w[4] : w[4];
    if (!sup && !sub && h >= base * 0.85 && h <= base * 1.6) ref = w;
  });
  return t.trim();
}

type Line = { ids: number[]; x0: number; x1: number; y0: number; y1: number; h: number; t: string };
const lineOf = (ws: Word[], ids: number[]): Line => {
  const x0 = Math.min(...ids.map((i) => ws[i][0]));
  const x1 = Math.max(...ids.map((i) => ws[i][2]));
  const y0 = Math.min(...ids.map((i) => ws[i][1]));
  const y1 = Math.max(...ids.map((i) => ws[i][3]));
  return { ids, x0, x1, y0, y1, h: med(ids.map((i) => hOf(ws[i]))), t: textOf(ws, ids) };
};

/** 쪽 번호만 있는 줄 ("12", "- 12 -", "12 / 40", "p.12"): 쪽 위·아래 끝 8% 안에서만 뺀다 */
const PAGE_NO = /^[-–—\s]*(p\.?\s*)?\d{1,4}(\s*[/|]\s*\d{1,4})?[-–—\s]*$/i;
/** 한 블록 글자 상한: 넘으면 줄 경계에서 나눈다 (화면 아래 칸 2~3장 분량) */
const BLOCK_MAX = 160;
/** 표 블록 글자 상한: 넘으면 행 경계에서 나눈다 */
const TAB_MAX = 520;
const HANGUL = /[가-힣]/g;
const hangulRatio = (t: string) => (t.match(HANGUL) || []).length / Math.max(1, t.replace(/\s/g, "").length);

/** 쪽 회색조 화소 (read.ts Gray와 같은 모양) */
export interface GrayPx {
  d: Uint8Array | Uint8ClampedArray;
  w: number;
  h: number;
}
/** 사진인가 (앱 규칙): 중간 밝기 화소가 많고, 밝기 단계가 넓게 퍼지고, 이웃 화소와 매끈하게 같은 곳이 적으면 사진.
 *  도식(선·상자·글자)은 흰 바탕에 평평한 색이라 걸리지 않는다. 사진은 AI에 이미지로 보내지 않는다 (비용) */
export function isPhoto(g: GrayPx, b: Box, pw: number): boolean {
  const s = g.w / pw;
  const x0 = Math.max(0, Math.floor(b[0] * s));
  const x1 = Math.min(g.w - 1, Math.floor(b[2] * s));
  const y0 = Math.max(0, Math.floor(b[1] * s));
  const y1 = Math.min(g.h - 1, Math.floor(b[3] * s));
  const buck = new Uint32Array(16);
  let n = 0;
  let mid = 0;
  let flat = 0;
  for (let y = y0; y <= y1; y += 3)
    for (let x = x0; x < x1; x += 3) {
      const v = g.d[y * g.w + x];
      const v2 = g.d[y * g.w + x + 1];
      n++;
      buck[v >> 4]++;
      if (v > 30 && v < 225) mid++;
      if (Math.abs(v - v2) < 3) flat++;
    }
  if (n < 200) return false;
  let used = 0;
  for (const c of buck) if (c > n * 0.01) used++;
  return mid / n > 0.25 && used >= 7 && flat / n < 0.8;
}

/** 그림 자리 찾기 (앱 규칙, AI 아님): 쪽 그림에서 배경색과 다른 잉크 중 글자 상자 밖에 있는 것을 모아 덩어리로 묶는다.
 *  너무 작은 것·쪽 전체 테두리·가로 띠(머리말 장식)·글이 40단어 넘게 든 것(표·글 상자)·색칠한 글 상자는 뺀다. 최대 6개, 쪽 좌표 */
export function figBoxes(g: GrayPx, ws: Word[], pw: number, ph: number): Box[] {
  const s = g.w / pw;
  const C = 8;
  const cw = Math.ceil(g.w / C);
  const ch = Math.ceil(g.h / C);
  const hist = new Uint32Array(256);
  for (let y = 0; y < g.h; y += 4) for (let x = 0; x < g.w; x += 4) hist[g.d[y * g.w + x]]++;
  let bg = 255;
  let best = 0;
  for (let v = 0; v < 256; v++) if (hist[v] > best) (best = hist[v]), (bg = v);
  const ink = new Uint8Array(cw * ch);
  for (let y = 0; y < g.h; y += 2) {
    const row = ((y / C) | 0) * cw;
    for (let x = 0; x < g.w; x += 2) if (Math.abs(g.d[y * g.w + x] - bg) > 48 && ink[row + ((x / C) | 0)] < 255) ink[row + ((x / C) | 0)]++;
  }
  const on = new Uint8Array(cw * ch);
  for (let i = 0; i < on.length; i++) on[i] = ink[i] >= 2 ? 1 : 0;
  const cellOf = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v * s) / C)));
  for (const w of ws) {
    const hh = w[3] - w[1];
    const x0 = cellOf(w[0] - hh * 0.25, cw);
    const x1 = cellOf(w[2] + hh * 0.25, cw);
    const y0 = cellOf(w[1] - hh * 0.2, ch);
    const y1 = cellOf(w[3] + hh * 0.2, ch);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) on[y * cw + x] = 0;
  }
  // 쪽 위·아래 끝의 가로 띠(머리말 바탕색·꼬리말 줄)는 지운다: 띠가 본문 그림과 이어져 쪽 전체로 잡히지 않게
  for (let y = 0; y < ch; y++) {
    if (y > ch * 0.25 && y < ch * 0.85) continue;
    let k = 0;
    for (let x = 0; x < cw; x++) k += ink[y * cw + x] >= 2 ? 1 : 0;
    if (k > cw * 0.8) for (let x = 0; x < cw; x++) on[y * cw + x] = 0;
  }
  // 글자 층이 거의 없는 쪽(쪽 전체가 그림: 그림으로 박힌 표·양식·사진 모음): 잉크 전체를 감싸는 그림 하나 (조각나 빠지는 행이 없게)
  if (ws.length <= 3) {
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1, n = 0;
    for (let y = Math.floor(ch * 0.1); y < Math.floor(ch * 0.94); y++)
      for (let x = 0; x < cw; x++)
        if (on[y * cw + x]) {
          n++;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
    if (n >= 20 && x1 >= 0) {
      const b: Box = [(x0 * C) / s, (y0 * C) / s, ((x1 + 1) * C) / s, ((y1 + 1) * C) / s];
      if (b[2] - b[0] > pw * 0.1 && b[3] - b[1] > ph * 0.07) return [[Math.max(0, b[0] - pw * 0.01), Math.max(0, b[1] - ph * 0.01), Math.min(pw, b[2] + pw * 0.01), Math.min(ph, b[3] + ph * 0.01)]];
    }
  }
  // 가까운 잉크끼리 잇기 (2칸 = 16px)
  const R = 2;
  const dil = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++)
    for (let x = 0; x < cw; x++)
      if (on[y * cw + x])
        for (let yy = Math.max(0, y - R); yy <= Math.min(ch - 1, y + R); yy++) for (let xx = Math.max(0, x - R); xx <= Math.min(cw - 1, x + R); xx++) dil[yy * cw + xx] = 1;
  const seen = new Uint8Array(cw * ch);
  const found: { b: Box; n: number }[] = [];
  const q: number[] = [];
  for (let i0 = 0; i0 < dil.length; i0++) {
    if (!dil[i0] || seen[i0]) continue;
    seen[i0] = 1;
    q.length = 0;
    q.push(i0);
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
    while (q.length) {
      const i = q.pop()!;
      const x = i % cw;
      const y = (i / cw) | 0;
      if (on[i]) {
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      for (const j of [x > 0 ? i - 1 : -1, x < cw - 1 ? i + 1 : -1, y > 0 ? i - cw : -1, y < ch - 1 ? i + cw : -1]) if (j >= 0 && dil[j] && !seen[j]) (seen[j] = 1), q.push(j);
    }
    if (n < 20 || x1 < 0) continue;
    const b: Box = [(x0 * C) / s, (y0 * C) / s, ((x1 + 1) * C) / s, ((y1 + 1) * C) / s];
    const bw = b[2] - b[0];
    const bh = b[3] - b[1];
    if (bw < pw * 0.1 || bh < ph * 0.07) continue;
    if (bw > pw * 0.9 && bh > ph * 0.85) continue; // 쪽 테두리·배경
    if (bw > pw * 0.8 && bh < ph * 0.2) continue; // 가로 띠 (머리말·꼬리말 장식)
    const area = (x1 - x0 + 1) * (y1 - y0 + 1);
    if (n / area < 0.03) continue;
    const inside = ws.filter((w) => (w[0] + w[2]) / 2 > b[0] && (w[0] + w[2]) / 2 < b[2] && (w[1] + w[3]) / 2 > b[1] && (w[1] + w[3]) / 2 < b[3]).length;
    if (inside > 40) continue; // 표·글 상자
    if (inside >= 12 && n / area > 0.5) continue; // 색칠한 글 상자
    found.push({ b, n });
  }
  // 겹치는 것 합치기, 큰 것부터 6개
  const out: Box[] = [];
  for (const f of found.sort((a, b) => (b.b[2] - b.b[0]) * (b.b[3] - b.b[1]) - (a.b[2] - a.b[0]) * (a.b[3] - a.b[1]))) {
    const o = out.find((x) => !(f.b[0] > x[2] || f.b[2] < x[0] || f.b[1] > x[3] || f.b[3] < x[1]));
    if (o) {
      o[0] = Math.min(o[0], f.b[0]);
      o[1] = Math.min(o[1], f.b[1]);
      o[2] = Math.max(o[2], f.b[2]);
      o[3] = Math.max(o[3], f.b[3]);
    } else if (out.length < 6) out.push([...f.b] as Box);
  }
  const px = pw * 0.012;
  const py = ph * 0.012;
  return out.map((b) => [Math.max(0, b[0] - px), Math.max(0, b[1] - py), Math.min(pw, b[2] + px), Math.min(ph, b[3] + py)] as Box);
}

const boxOfIds = (ws: Word[], ids: number[]): Box => [Math.min(...ids.map((i) => ws[i][0])), Math.min(...ids.map((i) => ws[i][1])), Math.max(...ids.map((i) => ws[i][2])), Math.max(...ids.map((i) => ws[i][3]))];

/** 쪽 하나 → 글 블록 (번호는 start부터). 빼는 것은 쪽 번호 줄뿐이고 dropped에 남긴다.
 *  그림 자리(pd.figs) 안의 낱말은 그림 블록 하나로, 여러 칸이 줄지어 선 곳은 표 블록 하나로, 식 줄은 식 블록으로 묶는다.
 *  블록 차례는 읽는 차례 (위→아래, 두 단이면 왼쪽 단 먼저, 곁글은 쪽 끝에) */
export function pageBlocks(pd: PageData, p: number, start: number, dropped?: string[]): SBlock[] {
  const ws = pd.words;
  const figs = pd.figs || [];
  if (!ws.length && !figs.length) return [];
  const figOf = (w: Word) => figs.findIndex((f) => (w[0] + w[2]) / 2 > f[0] && (w[0] + w[2]) / 2 < f[2] && (w[1] + w[3]) / 2 > f[1] && (w[1] + w[3]) / 2 < f[3]);
  const inFig = ws.map(figOf);
  const free = ws.map((_, i) => i).filter((i) => inFig[i] < 0);
  const all = linesOf(free.map((i) => ws[i])).map((ids) => lineOf(ws, ids.map((k) => free[k])));
  const H = med(all.map((l) => l.h)) || 10;
  const eqIds = new Set((pd.concepts || []).filter((c) => c.kind === "equation").flatMap((c) => c.ids));
  const sideIds = new Set(pd.side || []);
  const lines: Line[] = [];
  for (const l of all) {
    const edge = l.y1 < pd.h * 0.08 || l.y0 > pd.h * 0.92;
    if (edge && PAGE_NO.test(l.t)) dropped?.push(l.t);
    else lines.push(l);
  }
  // 표 찾기: 같은 높이에 칸이 여럿 선 줄(띠)이 3번 넘게 이어지면 표 (두 단 본문처럼 긴 줄 둘은 표가 아니다)
  const bands: Line[][] = [];
  const asideLine = (l: Line) => l.ids.filter((i) => sideIds.has(i)).length * 2 > l.ids.length;
  for (const l of [...lines].filter((x) => !asideLine(x)).sort((a, b) => a.y0 - b.y0)) {
    const bd = bands[bands.length - 1];
    const y0 = bd ? Math.min(...bd.map((x) => x.y0)) : 0;
    const y1 = bd ? Math.max(...bd.map((x) => x.y1)) : 0;
    if (bd && Math.min(y1, l.y1) - Math.max(y0, l.y0) > Math.min(l.h, y1 - y0) * 0.5) bd.push(l);
    else bands.push([l]);
  }
  const tabBand = (bd: Line[]) => {
    if (bd.length < 2) return false;
    const cells = [...bd].sort((a, b) => a.x0 - b.x0);
    const lens = cells.map((c) => c.t.length).sort((a, b) => a - b);
    const wide = cells.some((c) => c.x1 - c.x0 > pd.w * 0.42);
    return !wide && (cells.length >= 3 || lens[lens.length >> 1] <= 24);
  };
  const tabOf = new Map<Line, number>();
  const tabs: Line[][][] = [];
  for (let i = 0; i < bands.length; ) {
    if (!tabBand(bands[i])) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < bands.length) {
      const gap = Math.min(...bands[j].map((x) => x.y0)) - Math.max(...bands[j - 1].map((x) => x.y1));
      if (gap > H * 3) break;
      if (tabBand(bands[j])) j++;
      // 칸 안에서 줄바꿈한 행 (한 줄짜리 띠) 하나는 사이에 들어도 된다
      else if (j + 1 < bands.length && tabBand(bands[j + 1]) && bands[j][0].x1 - bands[j][0].x0 < pd.w * 0.42) j += 2;
      else break;
    }
    const run = bands.slice(i, j);
    if (run.filter(tabBand).length >= 3 || (run.length >= 2 && run.every((b) => b.length >= 3))) {
      const t = tabs.length;
      tabs.push(run);
      run.forEach((bd) => bd.forEach((l) => tabOf.set(l, t)));
    }
    i = j;
  }
  const isEq = (l: Line) => (l.ids.filter((i) => eqIds.has(i)).length * 2 >= l.ids.length && l.ids.length > 0) || (/[=＝≤≥<>]/.test(l.t) && hangulRatio(l.t) < 0.25 && l.t.length <= 90 && /[A-Za-zΣσμ∑√]/.test(l.t));
  const out: SBlock[] = [];
  const mk = (ids: number[], lns: number[][], text: string, extra: Partial<SBlock> = {}) => {
    if (!text.trim() && extra.kind !== "fig") return;
    const b: SBlock = { id: 0, p, ids, lines: lns, text: text.replace(/\s+/g, " ").trim(), box: extra.box || boxOfIds(ws, ids), ...extra };
    if (ids.length && ids.filter((i) => sideIds.has(i)).length * 2 > ids.length) b.aside = true;
    out.push(b);
  };
  // 표 블록 (행은 " / ", 칸은 " | ")
  tabs.forEach((run) => {
    let rows: Line[][] = [];
    let len = 0;
    const flushTab = () => {
      if (!rows.length) return;
      const ls = rows.flat();
      const text = rows.map((r) => [...r].sort((a, b) => a.x0 - b.x0).map((l) => l.t).join(" | ")).join(" / ");
      // 분수·여러 줄 식이 칸처럼 늘어선 것: 표가 아니라 식 (= 가 든 행이 둘 이상, 한글이 적음)
      const eqRows = rows.filter((r) => r.some((l) => /[=＝]/.test(l.t))).length;
      const kind = eqRows >= 1 && eqRows * 2 >= rows.length && hangulRatio(text) < 0.3 ? "eq" : "tab";
      mk(ls.flatMap((l) => l.ids), ls.map((l) => l.ids), kind === "eq" ? ls.map((l) => l.t).join(" ") : text, { kind });
      rows = [];
      len = 0;
    };
    for (const bd of run) {
      const t = bd.reduce((s2, l) => s2 + l.t.length + 3, 0);
      if (rows.length && len + t > TAB_MAX) flushTab();
      rows.push(bd);
      len += t;
    }
    flushTab();
  });
  // 글 블록
  let cur: Line[] = [];
  let curEq = false;
  const flush = () => {
    if (!cur.length) return;
    const text = cur.map((l) => l.t).join(" ");
    const extra: Partial<SBlock> = {};
    if (curEq) extra.kind = "eq";
    else if (cur.every((l) => l.h > H * 1.25)) extra.head = true;
    mk(cur.flatMap((l) => l.ids), cur.map((l) => l.ids), text, extra);
    cur = [];
  };
  for (const l of lines) {
    if (tabOf.has(l)) continue;
    const pv = cur[cur.length - 1];
    // 식 줄: 위·아래 첨자처럼 짧은 한글 없는 줄은 앞 식에 붙인다
    const eq: boolean = isEq(l) || (curEq && !!pv && l.t.length <= 40 && hangulRatio(l.t) === 0 && l.y0 - Math.max(...cur.map((x) => x.y1)) < H * 1.2 && l.y1 > Math.min(...cur.map((x) => x.y0)) - H * 1.2);
    if (pv) {
      const gap = l.y0 - pv.y1;
      const big = l.h > H * 1.25 !== pv.h > H * 1.25; // 제목 ↔ 본문
      const sizeJump = Math.max(l.h, pv.h) / Math.max(1, Math.min(l.h, pv.h)) > 1.3;
      const back = l.y1 < pv.y0; // 위로 되돌아감 (다음 단·상자)
      const far = gap > Math.max(l.h, pv.h) * 0.9;
      const shift = Math.abs(l.x0 - pv.x0) > H * 6 && Math.abs(l.x1 - pv.x1) > H * 6; // 다른 칸 (옆 상자)
      const bullet = /^[■□●○◆◇▶▷•▪◦➢➤✓√※]/.test(l.t) || (/^([①-⑳]|\d{1,2}[.)]\s|[-–]\s)/.test(l.t) && /[.다요음함됨)]$/.test(pv.t));
      const long = cur.reduce((s2, x) => s2 + x.t.length, 0) + l.t.length > BLOCK_MAX;
      // 기호·용어 정의 줄 ("Q : 대량 또는…", "D: 단위 시간당 수요")은 따로: 하나라도 빠지면 안 된다
      const defn = /^[^\s:：]{1,15}\s?[:：]\s/.test(l.t);
      const eqEdge = eq !== curEq;
      // 식 줄끼리는 잇는다: 위·아래로 붙어 있거나(분수, Σ 위아래 범위) 같은 높이에 나란히 선 조각 ("PVA =" | Σ | 분수)
      const cy0 = Math.min(...cur.map((x) => x.y0));
      const cy1 = Math.max(...cur.map((x) => x.y1));
      const near = l.y0 - cy1 < H * 1.2 && l.y1 > cy0 - H * 1.2;
      if (eq && curEq && (near || (!far && !back))) {
        /* 식 줄끼리는 잇는다 */
      } else if (big || (sizeJump && !(eq && curEq)) || back || far || shift || bullet || long || defn || eqEdge) flush();
    }
    if (!cur.length) curEq = eq;
    cur.push(l);
  }
  flush();
  // 그림 블록: 그림 속 낱말(축 이름·꼬리표)을 묶는다. 낱말이 없어도 블록이 된다 (이미지로 AI가 읽는다)
  figs.forEach((f, fi) => {
    const ids = ws
      .map((_, i) => i)
      .filter((i) => inFig[i] === fi)
      .sort((a, b) => ws[a][1] - ws[b][1] || ws[a][0] - ws[b][0]);
    const lns = ids.length ? linesOf(ids.map((i) => ws[i])).map((x) => x.map((k) => ids[k])) : [];
    mk(ids, lns, ids.length ? lns.map((l) => textOf(ws, l)).join(" / ") : "", { kind: "fig", box: f, ...(pd.photos?.includes(fi) ? { photo: true } : {}) });
  });
  // 표처럼 쓴 그림 (왼쪽 좁은 그림에 단계 이름이 위아래로 3개 이상, 오른쪽에 글 목록): 글 블록마다 같은 줄의 단계 이름을 붙인다.
  for (const f of out) {
    if (f.kind !== "fig" || f.photo || !f.box || f.lines.length < 3 || f.box[2] - f.box[0] > pd.w * 0.35) continue;
    const fb = f.box;
    const ls = f.lines
      .map((l) => ({ y0: Math.min(...l.map((i) => ws[i][1])), y1: Math.max(...l.map((i) => ws[i][3])), t: textOf(ws, l) }))
      .sort((a, b) => a.y0 - b.y0);
    const labels: { y0: number; y1: number; t: string }[] = [];
    for (const l of ls) {
      const last = labels[labels.length - 1];
      if (last && l.y0 - last.y1 < (l.y1 - l.y0) * 0.8) (last.y1 = Math.max(last.y1, l.y1)), (last.t += " " + l.t);
      else labels.push({ ...l });
    }
    if (labels.length < 3 || !labels.every((x) => /[A-Za-z가-힣]{3}/.test(x.t))) continue;
    // 글 블록의 첫 줄 가운데에서 가장 가까운 단계 이름을 고른다. 블록 끝이 다음 이름과의 가운데를 한 줄 넘게 넘어가면(여러 줄에 걸친 상자) 붙이지 않는다
    const lh = Math.max(...labels.map((x) => x.y1 - x.y0)) / 1.5;
    for (const b of out) {
      if (b.kind || !b.box || !b.lines.length || b.box[0] < fb[2] - 4 || b.box[1] < fb[1] - 6 || b.box[3] > fb[3] + 6) continue;
      const fl = b.lines[0];
      const cy = (Math.min(...fl.map((i) => ws[i][1])) + Math.max(...fl.map((i) => ws[i][3]))) / 2;
      let k = 0;
      labels.forEach((x, j) => {
        if (Math.abs((x.y0 + x.y1) / 2 - cy) < Math.abs((labels[k].y0 + labels[k].y1) / 2 - cy)) k = j;
      });
      const lim = k < labels.length - 1 ? (labels[k].y1 + labels[k + 1].y0) / 2 + lh : fb[3] + 6;
      const top = k > 0 ? (labels[k - 1].y1 + labels[k].y0) / 2 - lh : fb[1] - 6;
      if (b.box[3] <= lim && b.box[1] >= top) b.row = labels[k].t;
    }
  }
  const ordered = readOrder(out, pd.w);
  ordered.forEach((b, k) => (b.id = start + k));
  return ordered;
}

/** 읽는 차례: 위→아래. 쪽 너비 절반 안에 든 블록이 양쪽에 다 있으면 두 단으로 보고, 가로로 걸친 블록 사이마다 왼쪽 단 먼저.
 *  곁글(사이드바·날개 주석)은 쪽 끝에 */
function readOrder(bs: SBlock[], pw: number): SBlock[] {
  const main = bs.filter((b) => !b.aside);
  const aside = bs.filter((b) => b.aside);
  const col = (b: SBlock) => (b.box![2] <= pw * 0.56 ? 0 : b.box![0] >= pw * 0.44 ? 1 : -1);
  const byY = (a: SBlock, b: SBlock) => a.box![1] - b.box![1] || a.box![0] - b.box![0];
  const out: SBlock[] = [];
  let seg: SBlock[] = [];
  const flushSeg = () => {
    const L = seg.filter((b) => col(b) === 0);
    const R = seg.filter((b) => col(b) === 1);
    // 한쪽 단만 있으면 그냥 위→아래
    if (!L.length || !R.length) out.push(...seg.sort(byY));
    else out.push(...L.sort(byY), ...R.sort(byY));
    seg = [];
  };
  for (const b of [...main].sort(byY)) {
    if (col(b) === -1) {
      flushSeg();
      out.push(b);
    } else seg.push(b);
  }
  flushSeg();
  // 곁글은 세로 자리가 가장 가까운 본문 블록 바로 뒤에 (본문이 그 용어를 처음 쓰는 근처에서 정의가 보이게)
  for (const a of aside.sort(byY)) {
    let at = -1;
    out.forEach((b, i) => {
      if (!b.aside && b.box![1] <= a.box![1] + 2) at = i;
    });
    out.splice(at + 1, 0, a);
  }
  return out;
}

/** 자료 전체 블록 (쪽 차례대로) */
export function blocksOf(pages: Pages, picked: number[], dropped?: Record<string, string[]>): SBlock[] {
  const out: SBlock[] = [];
  for (const p of picked) {
    const pd = pages[p];
    if (!pd) continue;
    const dr: string[] = [];
    out.push(...pageBlocks(pd, p, out.length + 1, dr));
    if (dr.length && dropped) dropped[String(p)] = dr;
  }
  return out;
}

/** 표지·끝인사 쪽 (앱 규칙): 낱말 40개 이하에 "Session 3"·"제2장"·"7강" 같은 단원 표시, 또는 낱말 6개 이하의 인사·질문 쪽 */
export function coverPage(ws: Word[]): boolean {
  if (ws.length > 40) return false;
  const t = ws.map((w) => w[4]).join(" ");
  if (/\b(session|chapter|lecture|part|week|unit)\s*\d+|제\s*\d+\s*[장강부]|\d+\s*강\b/i.test(t)) return true;
  return ws.length <= 6 && /^(thank\s*you|thanks|q\s*&\s*a|questions?|감사합니다|질문)/i.test(t.trim());
}

/** 쪽 축소판: 24×16 칸마다 회색 평균 */
export function thumbOf(g: GrayPx): number[] {
  const out: number[] = [];
  for (let cy = 0; cy < 16; cy++)
    for (let cx = 0; cx < 24; cx++) {
      const x0 = Math.floor((cx * g.w) / 24), x1 = Math.floor(((cx + 1) * g.w) / 24);
      const y0 = Math.floor((cy * g.h) / 16), y1 = Math.floor(((cy + 1) * g.h) / 16);
      let t = 0, n = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) (t += g.d[y * g.w + x]), n++;
      out.push(n ? Math.round(t / n) : 255);
    }
  return out;
}
/** 두 축소판의 평균 밝기 차 (0~255) */
export const thumbDiff = (a: number[], b: number[]) => a.reduce((t, v, i) => t + Math.abs(v - (b[i] ?? 255)), 0) / Math.max(1, a.length);

const KIND: Record<string, string> = { fig: "그림", eq: "식", tab: "표" };
/** 블록 머리표: [번호] 뒤에 # 제목, 〈그림·이미지 2〉 같은 꼬리표 */
const tagOf = (b: SBlock, img?: Map<number, number>) => {
  const n = img?.get(b.id);
  const k = b.photo ? `〈사진${n ? `·이미지 ${n}` : ""}〉` : b.kind ? `〈${KIND[b.kind]}${n ? `·이미지 ${n}` : ""}〉` : "";
  return `[${b.id}]${b.head ? "#" : ""}${k}${b.aside ? "〈곁글〉" : ""}${b.row ? `〈같은 줄: ${b.row}〉` : ""}`;
};
const bodyOf = (b: SBlock) => (b.kind === "fig" ? (b.text ? "그림 속 글자: " + b.text : b.photo ? "(글자 없음: 무엇을 보여 주는 사진인지 이미지를 봐라)" : "(글자 없음: 이미지를 봐라)") : b.text);

/** AI에 보내는 자료: 쪽마다 블록 번호와 글자. img = 블록 번호 → 이미지 차례 (1부터) */
export function sideInput(blocks: SBlock[], img?: Map<number, number>): string {
  let p = -1;
  const out: string[] = [];
  for (const b of blocks) {
    if (b.p !== p) {
      p = b.p;
      out.push(`## p${p}`);
    }
    out.push(`${tagOf(b, img)} ${bodyOf(b)}`);
  }
  return out.join("\n");
}

export const SIDE_PROMPT = `너는 대학 교재를 MZ 대학생 눈높이로 한눈에 정리해 주는 요약 장인이자 인포그래픽 디자이너다. 학생은 이 풀이만 보고 기말고사를 본다.
자료는 PDF 쪽(강의 슬라이드일 수도 있다)을 블록으로 나눈 것이다. [번호] = 블록 번호, # = 제목, 〈곁글〉 = 쪽 옆 상자, 〈같은 줄: X〉 = 왼쪽 단계 그림의 X와 같은 줄에 있는 글 (그 글은 X 단계·행에 속한다. 풀이에 다른 단계를 쓰지 않는다).
〈그림·이미지 n〉 〈식·이미지 n〉 블록은 n번째 첨부 이미지가 그 자리를 잘라 온 것이다. 글자가 깨졌으면 이미지를 믿어라. 〈사진·이미지 n〉은 작게 줄인 사진·만화다.
〈표〉 블록은 행을 " / ", 칸을 " | "로 이은 것이다.
화면 위쪽에 원본 쪽이 그대로 보이고, 네가 고른 낱말이 쪽에서 아래로 날아와 "낱말 = 쉬운 말" 한 줄이 된다. 그다음 "쉽게 이해하기" 장(x: 그림 장면 + 쉬운 설명 + 일상 예시)과 그림(v)이 뜬다. 그림은 앱이 코드로 그리고 움직인다.
학생들이 "요약만 있고 개념이 이해가 안 된다, 재미없다, 그림이 없다"고 했다. 항목은 시험용 요약, x는 처음 배우는 학생이 "아, 그런 거구나" 하게 만드는 선생님 설명이다.

할 일: 블록을 앞에서부터 차례대로 카드로 묶고, 카드마다 항목(items)과 그림(v)을 쓴다.
- 카드 = 한 쪽 안의 이어진 블록 묶음. 모든 블록 번호가 정확히 한 카드에, 늘 커지는 차례로.
- 항목 ["t","s"] (핵심이면 ["t","s",1]): t = 그 카드 블록 글에 있는 완결된 용어·명사구(1~5낱말, 30자 이내)를 글자 그대로 복사. 전치사·관사·접속사로 끝나는 조각("Transfer of", "May not have", "consistent with their") 금지, 한 문장을 두 칩으로 쪼개지 마라. 앞부분이 같은 항목이 여럿이면 서로 다른 뒷부분을 t로 ("outcome allocation", "decision making process") (띄어쓰기·대소문자도 원문대로). 문장 조각·낱말 중간에서 자르지 마라. 긴 문장은 그 문장의 핵심어를 t로, 문장 내용은 s로. 영어 원문이면 t는 영어 그대로, s는 한국어. 식 블록은 t = 기호나 식 이름(등호 왼쪽), s = 바른 식 한 줄 ("= FV_n / (1 + r)^n").
  s = 그 t가 있는 바로 그 블록의 내용만 풀이 (다른 블록 내용 섞지 마라).
- 빠짐 금지 (가장 중요): 모든 블록마다 그 블록에서 t를 딴 항목이 1개 이상 (표 행은 행 머리를 t로, 칸 내용은 표가 보여 주니 s는 짧게). 정의 줄은 줄마다, 목록은 항목마다, 표는 행마다(머리 칸 포함), 그림은 꼬리표 하나하나, 식은 기호마다(^ 위첨자, _ 아래첨자), 숫자·조건·예외·출처·날짜·장소는 원문 그대로.
- 정의는 원문 뜻 그대로. 영어는 낱말 하나하나 정확히 옮겨라 (title = 명칭, position = 직위처럼 헷갈리는 말 주의). 대비(A는 ~, B는 ~)는 대비째로.
- 전문 용어는 한국 교과서 표준 번역어 + 영어 (예: key job = 기준직무, general/firm-specific human capital = 일반적/기업특수적 인적자본, random error = 무작위 오차, test-retest reliability = 검사-재검사 신뢰도, contamination/deficiency = 오염/결핍). 표준 번역어가 없으면 영어를 그대로 두고 풀이.
- 조건·한정어를 지우지 마라 ("이론상", "다른 조건이 같다면", "역사적으로", "~할 수 있음"). 법·제도 이름·단계 수는 원문 그대로 (지어내거나 바꾸지 마라).
- 질문 슬라이드(?·Q.로 끝나는 제목·문장)는 s에 질문의 답을 써라 (이 편의 다른 쪽에 답이 있으면 그 답, 없으면 "= 강의 토론 질문: …를 생각해 보라는 뜻") ("= 교육이냐 개발이냐 가르는 기준").
- 〈…·이미지 n〉은 바로 그 [번호] 블록 자리를 잘라 온 그림이다. 그 그림의 풀이는 그 블록이 있는 쪽 카드에만 (다른 쪽 그림 내용을 섞지 마라).
- 그림·만화·사진: 무엇을 보여 주는지·왜 거기 있는지 1~2 항목 (t = 그림 속 글자, 글자가 없으면 "그림" 또는 "사진"). 그림 속 글자 꼬리표가 여럿이면(아이콘 7개 등) 꼬리표마다 다룬다 (icons v 추천). 그림만 있는 쪽도 반드시 다룬다.
- 표·양식(글자 표든 이미지 속 표든): 모든 행·열을 table v로 옮겨라 (원문이 표면 반드시 table, flow·tree로 바꾸지 마라). 행 수 = 원문 행 수 (한 행도 버리지 마라). 머리 칸은 원문 열 이름 그대로 (영어면 "Outcome 결과"처럼). 합친 칸(병합 셀)은 "—" 대신 위 칸 값을 다시 쓴다. 칸 글은 한국어 핵심어로 짧게(15자 안팎, 원어는 머리 칸·첫 열에만. 영어 원문 구절을 칸에 그대로 옮기지 마라: "Replacement costs" → "교체 비용", "Disruption of social pattern" → "사회적 관계 붕괴"), 한 칸에 여럿이면 " · "로 모두 (원문 항목을 하나도 빼지 마라). 이미지 글자를 읽을 수 없으면 지어내지 말고 그 표가 무엇인지 한 항목만. 16행이 넘으면 v를 배열로 나눠라 [{"k":"table",…},{"k":"table",…}] (최대 3개). 칸의 단서("but", "unless", "however" 뒤)는 지우지 마라 ("겉보기엔 투자 적음, 실제론 비쌀 수 있음"). 양식은 칸 이름을 빠짐없이. 이미지 속 표·양식은 table v에 모두 옮기고 items는 2~3개만 (무슨 양식인지·왜 그 개념의 예인지). 예시 양식 쪽은 표에 더해 "왜 이 양식이 그 개념의 예인지" 항목 1개 (예: "= 착안사항·등급 뜻이 적혀 있어 구체적임").
- 쉬운 영어 낱말(Focus, Scope처럼 뜻만 아는 말)을 하나씩 늘어놓지 마라. 의미 단위(정의·대비·이유·예시)로 묶어 항목 하나 (t = 그 단위의 핵심어).
- 사람 이름·기관 이름은 원문 철자 그대로 (한글 음역 지어내기 금지).
- 표지·강의자 소개·끝인사 쪽은 skip, OX 없음. 목차 쪽은 항목 1~2개로 짧게, OX 없음.
- s 말투: 최대한 짧게 요약형. "= 뜻", "→ 결과", "A↑ → B↓", "vs". 끝은 명사형(~함·~음·~됨·~임), 존댓말 금지. 한 항목 20자 안팎.
  예: ["Halo","= 하나 좋으면 전부 좋게 봄"] ["공정성에 대한 의심","= 권위 손상"]
  문장형은 요약만으론 이해 안 되는 곳(낯선 개념, 왜 그런지)에만 한 문장. 같은 말 되풀이 금지. MZ 말투는 가끔만 ("국룰", "찐").
- x (쉽게 이해하기): 쪽마다 1개, 그 쪽에서 가장 중요한 개념이 든 카드에 (정의·개념·이유·과정·비교가 있는 쪽. 표지·목차·학습 목표 나열·꾸밈 그림만 있는 쪽은 없음).
  {"t":"Halo","e":"한 가지가 좋으면 나머지도 다 좋아 보이는 착각이에요. 그래서 평가가 한쪽으로 쏠려요.","eg":"발표 잘한 조원이니까 자료 조사도 잘했겠지 하고 점수 주는 것","sc":["star:장점 하나","→","thumbs-up:다 좋게 봄"]}
  t = 그 카드의 핵심 개념 (원문 용어 그대로). e = 쉽게 말해 무엇인지 + 왜 그런지·왜 중요한지, 1~2문장 60자 안팎, 해요체(~예요·~해요), 전문 용어 없이 중학생도 알게. 항목 s를 그대로 되풀이하지 마라 (항목은 요약, e는 이해). eg = 대학생 일상(알바·카페·동아리·조별 과제·배달 앱·게임·자취)에 빗댄 예시 한 문장 40자 안팎, 숫자 금지, 재밌게. sc = 개념을 보여 주는 장면 아이콘 1~3개 ("아이콘:꼬리표 6자 안팎", 아이콘은 아래 이름만), 아이콘 사이 기호는 → + vs ≠ = ↔ 중 하나.
  sc는 원문 단계를 줄이거나 바꿔 보이지 마라 (4단계 이상 과정이면 단계를 그리지 말고 개념 하나를 그린다: ["route:차례로 거치는 과정"]).
  e·eg는 원문 뜻과 같아야 한다 (원문에 없는 사실·숫자·법 내용·단계 수 금지, 원문 조건을 뒤집지 마라). eg는 일상 비유일 뿐 원문 사례인 척하지 마라.
- 셋째 값 1 = 시험에 꼭 나올 핵심 (정의·식·결론·판정 규칙). 카드마다 1~2개만.
- 숫자·기호·조항 번호는 자료(이미지 포함)에 있는 것만, 한 글자도 바꾸지 마라.
- skip: 쪽 머리말·꼬리말·쪽 표시·저작권·강의자 이름처럼 공부할 게 없는 짧은 블록 번호만. 표·그림·식 안은 skip 금지.
- v (그림, 학생이 그림으로 배우게 하는 게 핵심): 공부할 내용이 있는 쪽마다 1개 안팎 (구조(순서·대비·포함·위계·여러 축 비교)가 있는 곳에만, 항목을 되풀이할 뿐인 그림·한쪽이 같은 말인 VS는 그리지 마라). 바로 앞 그림과 다른 종류로. 내용 구조에 맞는 종류를 골라라:
  {"k":"icons","items":[{"i":"star","t":"Halo","d":"하나 좋으면 다 좋게"}]} 종류·목록 2~6개 (i = 아래 아이콘 이름)
  {"k":"tree","root":"보상","kids":[{"t":"금전","sub":["임금","성과급"]},{"t":"비금전","sub":["복리후생"]}]} 분류·위계
  {"k":"flow","steps":["…","…"]} 순서·과정·인과 (2~6단계)
  {"k":"cycle","steps":["…","…","…"]} 돌고 도는 과정 (3~6단계)
  {"k":"vs","a":{"t":"…","pts":["…"]},"b":{"t":"…","pts":["…"]}} 두 개념 맞대결
  {"k":"table","head":["구분","A","B"],"rows":[["…","…","…"]]} 여러 축 비교·양식 (행 16개, 열 7개까지. 원문 행·열을 하나도 빼지 마라, 앱이 화면에 맞게 나눈다. 원문 칸 배치 그대로, 해당 없음 칸은 "—", 범위는 원문 최솟값~최댓값)
  {"k":"matrix","x":["낮음","높음"],"y":["A","B"],"cells":["왼위","오위","왼아래","오아래"],"xl":"가로축 이름","yl":"세로축 이름"} 2×2 분류
  {"k":"venn","ta":"원 A","tb":"원 B","a":"A만","ab":"겹침","b":"B만"} 겹침·교집합
  {"k":"scale","a":{"t":"…","pts":["…"]},"b":{"t":"…","pts":["…"]},"tilt":"<"} 저울 비교·균형 ("<" 오른쪽이 큼, ">" 왼쪽, "=" 같음)
  {"k":"pyramid","levels":["꼭대기","…","바닥"]} 단계·계층
  {"k":"curve","shape":"up","x":"가로축","y":"세로축","a":"선 이름","b":"둘째 선","note":"한 줄"} 관계 모양 (숫자 없이 모양만: up·down·u·n·s·cross=두 선 엇갈림)
  {"k":"timeline","items":[{"t":"…","d":"…"}]} 시간 순서·단계적 절차
  {"k":"bars","unit":"%","items":[{"l":"…","v":40}]} 자료에 있는 숫자 비교만
  {"k":"formula","expr":"EOQ = √(2DS/H)","parts":[{"sym":"D","mean":"연간 수요"}]} 식 (이미지대로 바르게)
  {"k":"analogy","i":"coffee","text":"…"} 일상 비유 한 줄 (재밌게, 이해가 확 되는 것)
  칸당 12자 안팎, 빈 칸 금지. 그림 글자도 자료 내용대로 (지어내지 마라).
  아이콘 이름 (i): ${ICON_NAMES.join(" ")}
- vs·table·matrix: 원문이 A쪽에 둔 내용은 A쪽에 (칸을 섞지 마라). 긍정·부정, 고용주·직원처럼 원문이 나눈 칸은 한 줄에 섞지 마라.
- 원문이 단계별 칸(행)으로 나눈 항목은 그 단계끼리만 묶어라 (다른 단계 항목을 한 표·아이콘에 섞지 마라). 단계 칸 안의 물음표 줄("Effective implementation?")은 토론 질문이 아니라 그 단계의 목적이고, 같은 칸 항목이 그 답이다.
- 슬라이드에 정의가 없는 핵심 용어(학습 목표에 나온 개념 등)는 s에 교과서 일반 뜻 한 줄 + "(일반 뜻)" (예: "= 미래에 고를 수 있는 선택권의 가치 (일반 뜻)"). 질문 + 사례 그림 쪽은 사례마다 어느 쪽인지와 근거를 쓴다.
- 같은 도식 종류는 한 편에 3번까지. 2열 장단점·두 개념 비교는 vs·scale 먼저, 2×2 기준이 보이면 matrix.
- 원문에 없는 분류·순서·대비를 만들지 마라: flow·timeline은 원문에 화살표·번호·단계(1st→5th)가 있을 때만 (있으면 flow를 꼭 그려라) (글머리 목록·학습 목표 나열은 flow 금지). 여러 요인이 한 곳에 영향을 주는 도식(위·아래에서 화살표가 들어오는 그림)은 flow로 일렬로 잇지 말고 table(요인 | 영향 주는 곳)로. tree의 root·kids는 원문 상자 이름 그대로, kids 수 = 원문 가지 수. 원문에 차례가 있는 목록은 차례대로. vs·scale은 원문이 둘을 맞세울 때만(vs·대조어·두 칸 표; 나란히 적은 두 대상은 vs 아님), tree는 원문이 묶어 놓았을 때만. 순서 없는 목록은 icons(8개까지) 또는 table.
- 그림만 있는 쪽(설명 글 없는 그래프·사진·만화)은 그 그림이 무엇인지만 (예: "옵션 손익 그래프 4종"). 원문에 없는 해석·추측 금지. 쪽 제목이 질문이면 그 질문을 풀어 준다.
- 같은 한국어 용어를 다른 원어에 쓰지 마라 (예: Strategic congruence = 전략적 일치성, Acceptability = 수용성, Specificity = 구체성, Validity = 타당도, Reliability = 신뢰도, Required = 필수 참여). 한 편 안에서 같은 원어는 같은 번역으로.
- "Already covered" 같은 말은 "= 지난 강의에서 다룸". s에 쪽 번호를 쓰지 마라.
- 풀이에 메모·변명("문장 잘림", "이미지 참고", "정의는 원문에 없음")을 쓰지 마라. 원문에 없는 번호(①, 1단계)를 붙이지 마라.
- 글자 없는 클립아트·도형(별·화살표 상자)·만화는 skip (항목 금지). 이미지 속 표·그래프·도식은 skip 금지.
- 강의 내용과 이어지지 않는 꾸밈 사진·만화·장식 도형(책상·태블릿·악수·농담 만화)은 skip, 도식·OX 금지. 만화 대사·그림 속 장식 글자("I Quit!")는 칩으로 쓰지 마라. 사진 풀이는 사진에 실제로 보이는 것(누가·무엇을·어떤 장면)을 구체적으로 ("회의실에서 발표하는 직원들"). "관련 사진"처럼 내용 없는 말 금지.
- 용어 짝을 섞지 마라: Training = 훈련, Education = 교육, Development = 개발, Knowledge transfer = 지식 이전, Turnover = 이직, Task Analysis = 과업 분석, Job analysis = 직무 분석, Needs Assessment = 요구 분석, Affective = 정서적, Usually = 대체로, Moderate = 중간, Equity = 형평, Justice = 공정성. 원문에 없는 법률 등급어(1심·2심 등)를 만들지 말고 원문대로 ("1단계 지방노동위원회"). 한 편 안에서 한 원어는 한 번역만, 한 번역은 한 원어에만.
- 그림(v)은 항목을 되풀이하지 말고 구조(순서·대비·포함·위계·관계)를 보여라. 원문 뜻과 다른 인상을 주는 그림(맞지 않는 저울·비유)은 그리지 마라.
- title: 자료 전체를 한 줄로 (20자 이내, 자료에 실제로 있는 내용으로).
- sum은 시험에 나올 비교·정의·순서를 담아라 (단계가 있으면 단계 이름까지, 최대 8줄). hook: 첫 화면 한 줄 질문 (궁금하게, 30자 이내, 원문에 있는 내용으로만 — 원문에 없는 인과를 만들지 마라). ans: hook의 답 한 줄 (40자 이내). sum: 이 자료 핵심 4~6줄 (큰 주제(쪽 제목)마다 1줄, 흐름은 한 줄에 다) (줄마다 25자 안팎, "A = B" 꼴).
- ox: 편마다 4~6문제 (시험에 나올 내용이 많은 쪽부터, 쪽당 최대 1문제. 학습 목표·Agenda·목차·표지·꾸밈 그림 쪽은 금지) {"p":쪽,"b":근거 블록 번호,"q":"…","a":true,"why":"이유 한 문장"}. 시험에 나올 개념·대비·조건·적용 사례로 (예: "새 직원이 같은 일을 빨리 배우게 하는 건 Development다"). O와 X는 비슷한 수로 (X = 헷갈리는 짝 바꿔치기: A의 특징을 B라고 하기, 조건 빼기). 원문의 질문 슬라이드는 OX로 바꿔 낸다. 편마다 사례형 1개 이상 ("모든 직원에게 높은 점수를 준 평가자 = 관대화 오류다"). 표지·그림만·목차 쪽은 OX 없음. why는 왜 맞고 틀린지 완결된 한 문장 (30자 안팎) (X면 바른 답과 헷갈린 짝을 함께: "그건 Training의 특징이고, Development는 미래 직무 준비임"). 자료 밖 상식·과목 밖 문제 금지. 학생이 이 편 화면(항목·그림)만 보고 맞힐 수 있는 것만 (근거 블록 글에 답이 있어야 함). 정의를 그대로 되묻는 쉬운 문제보다 헷갈리는 짝·조건·사례 적용을 묻는다 (사례형 편마다 2개 이상). 원문 문장을 그대로 옮긴 O 문제, 원문이 답을 정하지 않은 토론 질문(Q.)·논쟁거리 분류(예: 권고사직이 자발인지), 각주·"앞에서 다룸" 같은 메타 문제 금지. 원문에 질문(Q., ?)이 있으면 그 답을 묻는 문제 1개, 두 쪽 내용을 잇는 문제 1개. 표 내용을 묻는 문제는 표 칸 낱말 그대로 쓴다. "항상·절대·모든" 같은 절대어로 답이 드러나게 하지 마라. 편마다 1문제는 헷갈리는 이웃 개념을 바꿔 넣은 변별형 (예: "Results 접근법은 필요한 행동에 대한 구체성도 높다" → X). 상황 문제는 조건을 빠짐없이 (예: "같은 도구로 시간 간격을 두고").

출력은 JSON 하나만 (줄바꿈·띄어쓰기 없이 짧게): {"title":"…","hook":"…","ans":"…","sum":["…"],"skip":[3],"cards":[{"b":[1,2],"items":[["Training","= 지금 일에 필요한 능력 키움",1],["Development","= 미래에 필요한 능력 준비"]],"v":{"k":"vs","a":{"t":"Training","pts":["현재 직무","즉시"]},"b":{"t":"Development","pts":["미래 직무","장기"]}},"x":{"t":"Training","e":"지금 맡은 일을 더 잘하게 가르치는 거예요. 효과가 바로 업무에서 보여요.","eg":"새 알바생에게 포스기 쓰는 법부터 알려 주는 것","sc":["user:직원","+","graduation-cap:지금 일 배움"]}}],"ox":[{"p":1,"b":2,"q":"Development는 지금 직무의 부족한 점을 고친다","a":false,"why":"지금 직무의 부족함을 고치는 건 Training이고, Development는 미래 직무를 준비함"}]}`;

/** 빠짐·오류 검수 (두 번째 호출, 늘 한다): 블록 원문과 지금 붙은 풀이를 나란히 받아, 빠진 내용은 더하고 틀린 풀이는 고친다 */
export const FILL_PROMPT = `너는 빠짐·오류 검수 담당이다. 학생은 이 풀이만 보고 시험을 본다. 원문에 있는데 풀이에 없거나, 풀이가 원문과 다르면 학생이 틀린다.
자료: 블록마다 [번호] 원문, 그 아래 "→" 줄이 지금 붙은 풀이다 ("→ t s"). "→ (없음)"이면 풀이가 하나도 없다. "→ ⚠"는 풀이의 숫자가 원문에서 안 보인다는 표시. "⚠ 풀이에 안 보임:" 줄은 앱이 찾은, 원문에 있는데 풀이에 안 나온 숫자·원어·표 칸·꼬리표다 (시험에 필요한 것은 꼭 항목으로).
〈그림·이미지 n〉 〈식·이미지 n〉 블록은 n번째 첨부 이미지가 그 자리다. 글자가 깨졌으면 이미지를 믿어라.

할 일 1 (빠짐): 블록마다 원문(과 이미지)을 처음부터 끝까지 읽고, 풀이가 다루지 않은 내용을 모두 항목으로 더하라.
- 빠짐으로 본다: 용어·기호 정의(기호 하나도), 식의 기호·첨자(^ 위, _ 아래)·범위, 숫자·조건·예외·출처, 목록의 각 항목, 표의 각 행과 머리 칸, 그림의 축·곡선과 이미지 속 글자 꼬리표 하나하나, 비교의 각 축, 원인·결과, 예시, 정의의 핵심 구절.
- 이미 다룬 내용은 다시 쓰지 마라. "→ (없음)" 블록은 반드시 1개 이상 (쪽 번호·머리말처럼 공부할 게 없는 짧은 블록이면 "skip"에 번호만).
할 일 2 (오류): 풀이가 원문과 다르면(숫자·조항·기호·방향·주체·시대가 틀림, 뜻이 바뀐 번역, 표의 다른 칸·다른 블록 내용을 섞음, 지어낸 말) "fix"에 고친 풀이. 지워야 하면 s를 ""로.
- 항목 {"b":블록번호,"t":"…","s":"…"}: t = 그 블록 원문의 낱말·구절 글자 그대로 (15자 이내, fix는 고칠 항목의 t 그대로). s = 최대한 짧게 요약형 ("= 뜻", "→ 결과", 끝은 ~함·~음·~됨·~임, 존댓말 금지).
- 숫자는 자료에 있는 것만. 지어내지 마라. 영어 원문은 영어 그대로 두지 말고 한국어로 풀어라 (전문 용어는 표준 번역어 + 영어).
- 그림·사진만 있는 블록은 무엇을 보여 주는지 1~2 항목 (t = 그림 속 글자, 없으면 "그림"·"사진").
출력은 JSON 하나만: {"items":[{"b":7,"t":"Q","s":"= 한 번 주문량"}],"fix":[{"b":9,"t":"H","s":"= 단위당 연간 재고유지비"}],"skip":[]}`;

/** 출력 토큰 상한: 블록 수에 맞춘다 (블록당 항목 1~2개 ~40토큰 + 틀 + OX) */
export const sideOutMax = (n: number) => Math.min(3600, 500 + n * 65);
export const fillOutMax = (n: number) => Math.min(1500, 300 + n * 30);
/** 편당 비용 상한 (두 호출 합, 재시도 포함) */
export const SIDE_MAX_USD = 0.08;
/** 문서 전체 예산: 쪽당 (144쪽 ≈ $0.69 ≈ 1,000원). 기기가 편마다 남은 예산을 남은 쪽 비율로 나눠 준다 */
export const PAGE_USD = 0.0048;
/** 이미지 토큰 어림 (가로×세로/750) */
export const imgTok = (w: number, h: number) => Math.ceil((w * h) / 750);
/** 한 호출에 붙이는 이미지 토큰 상한 */
export const IMG_TOK_MAX = 3400;

function jsonOf(text: string): unknown {
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s >= 0 && e > s) {
    try {
      return JSON.parse(text.slice(s, e + 1));
    } catch {
      /* 잘린 출력 */
    }
  }
  // 잘린 출력(출력 상한): 끝까지 닫힌 항목만 건진다. 카드 경계는 잃으므로 항목을 찾은 블록으로 다시 묶는다
  const items = [...text.matchAll(/\{\s*(?:"b"\s*:\s*(\d+)\s*,\s*)?"t"\s*:\s*"((?:[^"\\]|\\.)*)"\s*,\s*"s"\s*:\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*"k"\s*:\s*(\d))?\s*\}/g)].map((m) => {
    const un = (x: string) => {
      try {
        return JSON.parse('"' + x + '"') as string;
      } catch {
        return x;
      }
    };
    return { b: m[1] ? +m[1] : undefined, t: un(m[2]), s: un(m[3]), ...(m[4] === "1" ? { k: 1 } : {}) };
  });
  for (const m of text.matchAll(/\[\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*(1))?\s*\]/g)) {
    const un = (x: string) => {
      try {
        return JSON.parse('"' + x + '"') as string;
      } catch {
        return x;
      }
    };
    items.push({ b: undefined, t: un(m[1]), s: un(m[2]), ...(m[3] === "1" ? { k: 1 } : {}) });
  }
  const t = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
  return { title: t ? t[1] : "", items };
}

/** 글 자르기: 넘치면 낱말 경계에서 자르고 "…" (도식 라벨이 "perfo"처럼 낱말 중간에서 끊기지 않게) */
const str = (x: unknown, n = 40) => {
  const t = typeof x === "string" ? x.trim() : "";
  if (t.length <= n) return t;
  const cut = Math.max(t.lastIndexOf(" ", n - 1), t.lastIndexOf("·", n - 1), t.lastIndexOf(",", n - 1));
  return (cut > n * 0.5 ? t.slice(0, cut) : t.slice(0, n - 1)).replace(/[\s,·/(&-]+$/, "") + "…";
};
/** 표 칸: 길면 낱말 경계(쉼표·가운뎃점·띄어쓰기)에서 자르고 "…" (낱말 중간에서 끊지 않는다) */
const cell = (x: unknown, n = 200) => {
  const t = typeof x === "string" ? x.trim() : "";
  if (t.length <= n) return t;
  const cut = Math.max(t.lastIndexOf(",", n), t.lastIndexOf("·", n), t.lastIndexOf(" ", n), t.lastIndexOf("/", n));
  return (cut > n * 0.5 ? t.slice(0, cut) : t.slice(0, n)).replace(/[\s,·/]+$/, "") + "…";
};
const strs = (x: unknown, m: number, n = 40) => (Array.isArray(x) ? x.map((y) => str(y, n)).filter(Boolean).slice(0, m) : []);
/** 앱 규칙: 큰 표는 화면 한 장에 들어가게 나눈다. 열이 5개 넘으면 첫 열을 되풀이해 둘로, 행이 8개 넘으면 고르게 둘로 ("이어서" 장) */
export function splitViz(v: Viz): Viz[] {
  if (v.k !== "table") return [v];
  const out: Viz[] = [];
  const cols = v.head.length > 5 ? [[0, ...v.head.slice(1).map((_, i) => i + 1).slice(0, Math.ceil((v.head.length - 1) / 2))], [0, ...v.head.slice(1).map((_, i) => i + 1).slice(Math.ceil((v.head.length - 1) / 2))]] : [v.head.map((_, i) => i)];
  for (const cs of cols) {
    const head = cs.map((i) => v.head[i]);
    const rows = v.rows.map((r) => cs.map((i) => r[i] ?? "—"));
    const n = rows.length > 8 ? Math.ceil(rows.length / Math.ceil(rows.length / 8)) : rows.length;
    for (let i = 0; i < rows.length; i += n) out.push({ k: "table", head, rows: rows.slice(i, i + n) });
  }
  return out;
}
const IDEA_OPS = ["→", "+", "vs", "≠", "=", "↔"];
/** 쉽게 이해하기 검사: 개념·설명이 있어야 하고, 설명·예시의 숫자는 카드 원문에 있는 것만 (없으면 예시를 버리고, 설명에 있으면 통째로 버린다).
 *  장면 아이콘은 목록에 있는 것만 ("user:직원" 꼴), 못 쓰면 앱이 글에서 고른다 */
export function ideaOf(x: unknown, src: string): Idea | undefined {
  const o = (x || {}) as Record<string, unknown>;
  const t = str(o.t, 30);
  const e = cell(o.e, 110);
  if (!t || !e) return undefined;
  const nums = (y: string) => (y.match(/\d+(?:[.,]\d+)?/g) || []).filter((d) => !src.includes(d));
  if (nums(e).length) return undefined;
  let eg = cell(o.eg, 90);
  if (eg && nums(eg).length) eg = "";
  const sc: Idea["sc"] = [];
  let op = "";
  for (const y of Array.isArray(o.sc) ? o.sc : []) {
    if (typeof y !== "string") continue;
    const z = y.trim();
    if (IDEA_OPS.includes(z.toLowerCase())) {
      op = z.toLowerCase();
      continue;
    }
    const [n, ...rest] = z.split(":");
    const l = str(rest.join(":"), 12);
    const i = iconOf(n) || pickIcon(l + " " + n);
    if (!i || sc.length >= 3) continue;
    sc.push({ i, ...(l ? { l } : {}), ...(sc.length ? { op: op || "→" } : {}) });
    op = "";
  }
  if (!sc.length) sc.push({ i: pickIcon(t + " " + e) || "lightbulb" });
  return { t, e, ...(eg ? { eg } : {}), sc };
}
/** 그림 검사: 모양이 맞고 비지 않은 것만. 막대 숫자는 카드 원문에 있는 숫자만 받는다 */
export function vizOf(x: unknown, src: string): Viz | undefined {
  const o = (x || {}) as Record<string, unknown>;
  switch (o.k) {
    case "table": {
      const head = (Array.isArray(o.head) ? o.head : []).map((c) => cell(c, 28)).filter(Boolean).slice(0, 7);
      // 빈 칸이 있는 행은 받지 않는다 (머리 칸 수와 맞춘다)
      const rows = (Array.isArray(o.rows) ? o.rows : [])
        .map((r) => (Array.isArray(r) ? r.map((c) => cell(c)) : []).slice(0, Math.max(2, head.length)))
        .filter((r) => r.length >= 2 && r.filter(Boolean).length >= 2)
        .map((r) => r.map((c) => c || "—"))
        .slice(0, 16);
      // 모든 행이 같은 값인 열은 배울 게 없다 (첫 열은 남긴다)
      const same = head.map((_, j) => j > 0 && rows.length >= 3 && rows.every((r) => r[j] && r[j] === rows[0][j]));
      if (same.some(Boolean) && head.length - same.filter(Boolean).length >= 2) {
        const keep = (_: unknown, j: number) => !same[j];
        return rows.length >= 2 ? { k: "table", head: head.filter(keep), rows: rows.map((r) => r.filter(keep)) } : undefined;
      }
      return head.length >= 2 && rows.length >= 2 ? { k: "table", head, rows } : undefined;
    }
    case "flow": {
      const steps = strs(o.steps, 6, 40);
      return steps.length >= 2 ? { k: "flow", steps } : undefined;
    }
    case "vs": {
      const side = (y: unknown) => {
        const q = (y || {}) as Record<string, unknown>;
        return { t: str(q.t, 24), pts: strs(q.pts, 4, 40) };
      };
      const a = side(o.a);
      const b = side(o.b);
      // 한쪽 한 줄씩뿐인 VS는 배울 게 없다 (양쪽 합 3줄 이상)
      return a.t && b.t && a.pts.length && b.pts.length && a.pts.length + b.pts.length >= 3 ? { k: "vs", a, b } : undefined;
    }
    case "bars": {
      const digits = src.replace(/[,\s]/g, "");
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((y) => (y || {}) as Record<string, unknown>)
        .map((y) => ({ l: str(y.l, 20), v: typeof y.v === "number" ? y.v : parseFloat(String(y.v)) }))
        .filter((y) => y.l && isFinite(y.v) && digits.includes(String(y.v)))
        .slice(0, 6);
      return items.length >= 2 ? { k: "bars", unit: str(o.unit, 8) || undefined, items } : undefined;
    }
    case "formula": {
      const expr = str(o.expr, 60);
      const parts = (Array.isArray(o.parts) ? o.parts : [])
        .map((y) => (y || {}) as Record<string, unknown>)
        .map((y) => ({ sym: str(y.sym, 16), mean: str(y.mean, 40) }))
        .filter((y) => y.sym && y.mean)
        .slice(0, 6);
      return expr && parts.length ? { k: "formula", expr, parts } : undefined;
    }
    case "analogy": {
      const text = str(o.text, 80);
      const i = iconOf(o.i);
      return text ? { k: "analogy", icon: str(o.icon, 4) || "💡", text, ...(i ? { i } : {}) } : undefined;
    }
    case "cycle": {
      const steps = strs(o.steps, 6, 30);
      return steps.length >= 3 ? { k: "cycle", steps } : undefined;
    }
    case "tree": {
      const root = str(o.root, 30);
      const kids = (Array.isArray(o.kids) ? o.kids : [])
        .map((y) => (typeof y === "string" ? { t: y } : (y || {})) as Record<string, unknown>)
        .map((y) => ({ t: str(y.t, 30), sub: strs(y.sub, 6, 30) }))
        .filter((y) => y.t)
        .slice(0, 8);
      // 가지가 5개 넘으면 나무 칸이 좁아 글자가 겹친다: 아이콘 카드로 (가지 = 카드, 잎 = 설명)
      if (root && kids.length > 4) return { k: "icons", items: kids.slice(0, 8).map((y) => ({ t: y.t, d: y.sub.join(" · ") })) };
      return root && kids.length >= 2 ? { k: "tree", root, kids } : undefined;
    }
    case "matrix": {
      const x = strs(o.x, 2, 20);
      const y = strs(o.y, 2, 20);
      const cells = (Array.isArray(o.cells) ? o.cells : []).map((c) => str(c, 40)).slice(0, 4);
      // 칸 절반이 "—"인 2×2는 분류가 아니다
      return x.length === 2 && y.length === 2 && cells.length === 4 && cells.every((c) => c && !/^[—–-]+$/.test(c))
        ? { k: "matrix", x: [x[0], x[1]], y: [y[0], y[1]], cells: [cells[0], cells[1], cells[2], cells[3]], ...(str(o.xl, 20) ? { xl: str(o.xl, 20) } : {}), ...(str(o.yl, 20) ? { yl: str(o.yl, 20) } : {}) }
        : undefined;
    }
    case "venn": {
      const v = { ta: str(o.ta, 36), tb: str(o.tb, 36), a: str(o.a, 40), ab: str(o.ab, 40), b: str(o.b, 40) };
      return v.ta && v.tb && v.ab ? { k: "venn", ...v } : undefined;
    }
    case "scale": {
      const side = (y: unknown) => {
        const q = (y || {}) as Record<string, unknown>;
        return { t: str(q.t, 24), pts: strs(q.pts, 3, 30) };
      };
      const a = side(o.a);
      const b = side(o.b);
      const tilt = o.tilt === "<" || o.tilt === ">" ? o.tilt : "=";
      // 기울지 않은 저울은 그림이 말하는 게 없다: 맞대결 카드로
      if (a.t && b.t && tilt === "=") return { k: "vs", a, b };
      return a.t && b.t ? { k: "scale", a, b, tilt } : undefined;
    }
    case "pyramid": {
      const levels = strs(o.levels, 5, 30);
      return levels.length >= 2 ? { k: "pyramid", levels } : undefined;
    }
    case "icons": {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((y) => (y || {}) as Record<string, unknown>)
        .map((y) => ({ i: iconOf(y.i), t: str(y.t, 24), d: str(y.d, 40) }))
        .filter((y) => y.t)
        .slice(0, 8)
        .map((y) => ({ ...(y.i ? { i: y.i } : {}), t: y.t, d: y.d }));
      // 설명이 모두 같으면(“부당해고등” ×5) 되풀이라 뺀다
      if (items.length >= 3 && items.every((y) => y.d === items[0].d)) items.forEach((y) => (y.d = ""));
      return items.length >= 2 ? { k: "icons", items } : undefined;
    }
    case "curve": {
      const shape = ["up", "down", "u", "n", "s", "cross"].includes(String(o.shape)) ? (String(o.shape) as "up") : undefined;
      const x = str(o.x, 20);
      const y = str(o.y, 20);
      return shape && x && y ? { k: "curve", shape, x, y, ...(str(o.a, 20) ? { a: str(o.a, 20) } : {}), ...(str(o.b, 20) ? { b: str(o.b, 20) } : {}), ...(str(o.note, 40) ? { note: str(o.note, 40) } : {}) } : undefined;
    }
    case "timeline": {
      const items = (Array.isArray(o.items) ? o.items : [])
        .map((y) => (y || {}) as Record<string, unknown>)
        .map((y) => ({ t: str(y.t, 20), d: str(y.d, 40) }))
        .filter((y) => y.t)
        .slice(0, 6);
      return items.length >= 2 ? { k: "timeline", items } : undefined;
    }
  }
  return undefined;
}

/** 글자 맞추기용: 띄어쓰기를 지우고 영문은 소문자로 */
const nz = (t: string) => t.replace(/[\s^_]+/g, "").toLowerCase();
const ALNUM = /[0-9a-z]/;

/** t를 블록 단어에서 찾는다: 이어 붙인 글자에서 찾고, 걸친 단어 번호를 돌려준다.
 *  영문·숫자로 시작하거나 끝나는 t는 낱말 경계에서만 (숫자 "3"이 "4-3"·"2023" 속에서 잡히지 않게) */
function findIn(ws: Word[], ids: number[], t: string): { w: number[]; cut: [number, number] } | null {
  const want = nz(t);
  if (!want) return null;
  // 기호 하나(Q, D)는 낱말 전체로 서 있는 자리를 먼저 찾는다
  if (want.length <= 2) {
    const solo = ids.find((i) => nz(ws[i]?.[4] || "").replace(/[:：,.()=]/g, "") === want);
    if (solo != null) return { w: [solo], cut: [0, 1] };
  }
  let all = "";
  const owner: number[] = [];
  const first: boolean[] = [];
  for (const i of ids) {
    const x = nz(ws[i]?.[4] || "");
    for (let k = 0; k < x.length; k++) {
      owner.push(i);
      first.push(k === 0);
    }
    all += x;
  }
  const edgeL = ALNUM.test(want[0]);
  const edgeR = ALNUM.test(want[want.length - 1]);
  let at = -1;
  for (let from = 0; ; ) {
    const k = all.indexOf(want, from);
    if (k < 0) break;
    const okL = !edgeL || first[k] || !ALNUM.test(all[k - 1] || "");
    const e = k + want.length;
    const okR = !edgeR || e >= all.length || first[e] || !ALNUM.test(all[e] || "");
    // 숫자는 단어 경계여도 숫자·소수점이 바로 붙으면 안 된다 ("3"이 "3.5"의 앞 조각이 아니게)
    const numR = /\d/.test(want[want.length - 1]) && /[\d.,]/.test(all[e] || "") && /\d/.test(all[e + 1] || all[e] || "");
    const numL = /\d/.test(want[0]) && /\d/.test(all[k - 1] || "");
    if (okL && okR && !numR && !numL) {
      at = k;
      break;
    }
    from = k + 1;
  }
  if (at < 0) return null;
  const w = [...new Set(owner.slice(at, at + want.length))];
  const startOf = (i: number) => owner.indexOf(i);
  const lenOf = (i: number) => nz(ws[i]?.[4] || "").length || 1;
  const a = (at - startOf(w[0])) / lenOf(w[0]);
  const b = (at + want.length - startOf(w[w.length - 1])) / lenOf(w[w.length - 1]);
  return { w, cut: [Math.max(0, a), Math.min(1, b)] };
}

/** 항목을 블록에 붙인다: 카드 블록에서 먼저. 쪽 전체로 넓히는 것은 숫자가 아닌 3자 넘는 t만 (엉뚱한 자리에 붙지 않게).
 *  그림·식 블록이 든 카드에서 못 찾은 t (이미지에만 있는 글자, 깨진 식)는 그 블록에 붙인다 (날아오지 않음) */
/** 식 낱말(t에 = 가 든 것)은 칩에 등호 왼쪽 이름만 남긴다: PDF에서 뽑은 식 글자는 분수·지수가 납작해져("Q 2", "FV_n (1 + r)^n")
 *  틀린 식처럼 보인다. 식 자체는 원본 식 그림과 풀이(s)가 보여 준다. 왼쪽이 비거나 길면 "식" */
export const labelOf = (t: string) => {
  if (!/[=＝]/.test(t)) return t;
  const l = t.split(/[=＝]/)[0].trim();
  return l && l.length <= 24 ? l : "식";
};
export function anchor(it: SideItem, cardBlocks: SBlock[], pageBlocks: SBlock[], pages: Pages): SideItem {
  const r = anchor0(it, cardBlocks, pageBlocks, pages);
  const t = labelOf(r.t);
  if (t === r.t) return r;
  // 식 풀이가 "= …"로 시작하지 않으면 식 이름과 이어지게
  return { ...r, t, s: /^[=→]/.test(r.s.trim()) ? r.s : "= " + r.s };
}
function anchor0(it: SideItem, cardBlocks: SBlock[], pageBlocks: SBlock[], pages: Pages): SideItem {
  const base: SideItem = { t: it.t, s: it.s, ...(it.k ? { k: 1 as const } : {}), ...(it.filled ? { filled: true } : {}) };
  for (const b of cardBlocks) {
    const f = findIn(pages[b.p]?.words || [], b.ids, it.t);
    if (f) return { ...base, b: b.id, w: f.w, cut: f.cut };
  }
  const img = cardBlocks.find((b) => b.kind === "fig") || cardBlocks.find((b) => b.kind === "eq");
  if (img) return { ...base, b: img.id };
  if (nz(it.t).length >= 3 && !/^[\d.,%]+$/.test(nz(it.t)))
    for (const b of pageBlocks) {
      if (cardBlocks.includes(b)) continue;
      const f = findIn(pages[b.p]?.words || [], b.ids, it.t);
      if (f) return { ...base, b: b.id, w: f.w, cut: f.cut };
    }
  return base;
}

/** 숫자 대조 (앱 규칙): 풀이 s의 숫자가 원문(카드 블록 글)에 없으면 표시한다. 한 자리 수는 서수·단계로 흔해 넘긴다 */
export function numCheck(s: string, src: string): boolean {
  const have = src.replace(/[,\s]/g, "");
  const nums = (s.replace(/,(?=\d{3})/g, "").match(/\d+(?:\.\d+)?/g) || []).filter((x) => x.length >= 2);
  return nums.every((x) => have.includes(x));
}

const SKIP_MAX = 40;
/** 항목이 안 붙은 블록 (꾸밈 글로 받은 skip은 뺀다) */
export function missingOf(blocks: SBlock[], script: SideScript): SBlock[] {
  const got = new Set<number>();
  for (const c of script.cards) for (const it of c.items) if (it.b != null) got.add(it.b);
  const skip = new Set(script.skip || []);
  const cw = cardWordsOf(script);
  return blocks.filter((b) => !got.has(b.id) && !skip.has(b.id) && !shownIn(b.text, cw.get(b.id)));
}
/** 낱말 대조용 토큰: 영어 3자 이상·한글 2자 이상·숫자 */
const wordsOf = (x: string) => (x.toLowerCase().match(/[a-z]{3,}|[가-힣]{2,}|\d+/g) || []).filter((w) => !STOP.has(w));
const STOP = new Set(["the", "and", "for", "with", "that", "this", "are", "was", "from", "into", "its", "their", "will", "can", "may", "not"]);
/** 블록 번호 → 그 카드의 화면 글(항목 + 그림 글자) 낱말 모음. 그림(표·VS 등)에 이미 들어간 블록은 빠진 게 아니다 */
export function cardWordsOf(script: SideScript): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  const vals = (x: unknown): string[] => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(vals) : x && typeof x === "object" ? Object.values(x).flatMap(vals) : []);
  for (const c of script.cards) {
    const ws = new Set(wordsOf([...c.items.map((it) => it.t + " " + it.s), ...vals(c.v), ...vals(c.more)].join(" ")));
    for (const id of c.b) out.set(id, ws);
  }
  return out;
}
/** 블록 글 낱말의 70% 이상이 화면 글에 있으면 보인 것으로 친다 (글자 없는 그림은 아님) */
export function shownIn(text: string, ws: Set<string> | undefined, need = 0.7): boolean {
  if (!ws) return false;
  const w = wordsOf(text);
  return w.length > 0 && w.filter((x) => ws.has(x)).length >= w.length * need;
}
/** skip으로 받는 블록: 40자 이하, 표·그림·식이 아닌 것 */
/** skip으로 받는 블록: 40자 이하, 표·그림·식이 아니고, 쪽 위·아래 끝(머리말·꼬리말 자리)에 있거나 아주 짧은 것.
 *  본문 한가운데의 짧은 블록("※ 시산표의 …", "않는다.")은 문장 조각일 수 있어 넘기지 않는다 */
const skippable = (b: SBlock | undefined, pages?: Pages) => {
  // 글자 없는 사진·그림(클립아트·만화): AI가 꾸밈이라 본 것만 넘긴다 (이미지 속 표는 AI가 표로 옮긴다)
  if ((b?.photo || b?.kind === "fig") && !b.text) return true;
  if (!b || b.kind || b.text.length > SKIP_MAX) return false;
  const ph = pages?.[b.p]?.h;
  // 장·절 제목, 표·그림 번호 줄은 넘기지 않는다
  if (/^(chapter|part|제?\s?\d+\s?[장절부]|\d+(\.\d+)+\s|\[?(표|그림|table|figure)\s?\d)/i.test(b.text.trim())) return false;
  if (!ph || !b.box) return b.text.length <= 12;
  return b.box[1] < ph * 0.12 || b.box[3] > ph * 0.9 || (b.text.length <= 12 && !/[다음함됨임.]$/.test(b.text));
};

/** 슬라이드 모양 설명 메모("(제목 배너)", "(빨간 글씨 강조)")는 학생에게 쓸모없다 */
const META_RE = /\s*\((?:[^()]*?(?:배너|글씨|그림 상자|그림 속|슬라이드|이어지는 중간|강조 표시|이 쪽은|표지 그림|원문 문장|하위 주제|사용자 \d|[앞뒤] 쪽|장 제목|이미지 제목|이미지 표기|[행열] 머리|열 머리|이어짐|아래 양식|아젠다|어젠다|목차 항목|아래 항목|잘림|이어서 설명|제목 그림))[^()]*\)/g;
const itemsOf = (x: unknown): SideItem[] =>
  (Array.isArray(x) ? x : [])
    // 짧은 꼴 ["t","s",1] (출력 토큰 절약)도 받는다
    .map((o) => (Array.isArray(o) ? { t: o[0], s: o[1], k: o[2] } : o || {}) as { t?: unknown; s?: unknown; b?: unknown; k?: unknown })
    .filter((o) => typeof o.t === "string" && o.t.trim() && typeof o.s === "string" && o.s.trim())
    .map((o) => ({ t: String(o.t).trim().slice(0, 80), s: String(o.s).replace(META_RE, "").trim().slice(0, 160), ...(typeof o.b === "number" ? { b: o.b } : {}), ...(o.k === 1 || o.k === true ? { k: 1 as const } : {}) }));

/** 첫 호출 출력 → 카드 (항목을 블록에 붙여서). 카드 밖 블록은 앞 카드에 넣거나 새 카드로 */
export function parseSide(text: string, blocks: SBlock[], pages: Pages): { script: SideScript; aiItems: number } {
  const r = (jsonOf(text) || {}) as { title?: unknown; hook?: unknown; skip?: unknown; cards?: unknown; items?: unknown; ox?: unknown; ans?: unknown; sum?: unknown };
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const used = new Set<number>();
  const cards: SideCard[] = [];
  let aiItems = 0;
  for (const c of Array.isArray(r.cards) ? r.cards : []) {
    const o = (c || {}) as { b?: unknown; items?: unknown; v?: unknown; x?: unknown };
    const ids = (Array.isArray(o.b) ? o.b : [])
      .map((x) => (typeof x === "string" ? parseInt(x, 10) : x))
      .filter((x): x is number => typeof x === "number" && byId.has(x) && !used.has(x))
      .sort((a, b) => a - b);
    const items = itemsOf(o.items);
    aiItems += items.length;
    if (!ids.length) continue;
    let first = true;
    for (const p of [...new Set(ids.map((i) => byId.get(i)!.p))]) {
      const part = ids.filter((i) => byId.get(i)!.p === p);
      part.forEach((i) => used.add(i));
      const cb = part.map((i) => byId.get(i)!);
      const pb = blocks.filter((b) => b.p === p);
      const src = cb.map((b) => b.text).join(" ");
      // 앱 규칙: 사진·만화만 있는 카드에는 도식을 그리지 않는다 (꾸밈 그림 풀이로 장을 늘리지 않게. 이미지 속 표는 표로 받는다)
      const deco = cb.some((b) => b.photo) && cb.every((b) => b.photo || b.head || b.text.length <= 14);
      // 앱 규칙: 항목 글을 되풀이할 뿐인 아이콘·흐름 도식(낱말 85% 이상이 같은 카드 항목에 있음)은 그리지 않는다
      const itemW = new Set(wordsOf(items.map((it) => it.t + " " + it.s).join(" ")));
      const echo = (x: Viz) => {
        // 3단계 이상 흐름은 순서 자체가 배울 내용이라 항목과 겹쳐도 남긴다 (p.6 훈련 5단계, p.124 구제 5단계)
        if (x.k === "flow" && x.steps.length >= 3) return false;
        if (!["icons", "flow", "timeline"].includes(x.k) || items.length < 2) return false;
        const w = wordsOf(JSON.stringify(x).replace(/"(k|i|t|d|steps|items)":/g, " "));
        return w.length >= 3 && w.filter((y) => itemW.has(y)).length >= w.length * 0.85;
      };
      // 영어 흐름 단계에는 같은 카드 항목의 한국어 풀이를 붙인다 ("Administrative Court" → "행정법원 (Administrative Court)")
      const koStep = (st: string) => {
        if (/[가-힣]/.test(st)) return st;
        const lo = st.toLowerCase().replace(/^the\s+/, "");
        const it = items.find((y) => { const t = y.t.toLowerCase().replace(/^the\s+/, ""); return t === lo || (t.length >= 4 && (t.includes(lo) || lo.includes(t))); });
        if (!it) return st;
        const ko = it.s.replace(/^=\s*/, "").replace(/\s*\([^)]*\)/g, "").replace(/^\d+\s*단계\s*/, "").split(/[,·:]|\s=\s/)[0].trim();
        return /[가-힣]/.test(ko) && ko.length <= 14 ? ko : "";
      };
      const koFlow = (steps: string[]) => {
        const ko = steps.map(koStep);
        // 한 단계라도 한국어를 못 찾으면 원문 그대로 둔다 (영어·한국어가 섞인 흐름은 읽기 어렵다)
        if (ko.some((x) => !x)) return steps;
        // 모두 "한국어 (영어)"가 40자 안이면 같이 쓰고, 아니면 한국어만 (모양을 장 안에서 맞춘다)
        const both = steps.map((st, j) => (ko[j] && ko[j] !== st ? ko[j] + " (" + st + ")" : st));
        return both.every((x) => x.length <= 40) ? both : steps.map((st, j) => ko[j] || st);
      };
      const vs = first ? (Array.isArray(o.v) ? o.v : [o.v]).slice(0, 3).map((x) => vizOf(x, src)).filter((x): x is Viz => !!x && !(deco && x.k !== "table") && !echo(x))
        .map((x) => (x.k === "flow" ? { ...x, steps: koFlow(x.steps) } : x)) : [];
      // 쉽게 이해하기: 꾸밈 사진 카드에는 없고, 쪽마다 하나만 (화면·비용)
      const idea = first && !deco && !cards.some((y) => y.p === p && y.x) ? ideaOf(o.x, src) : undefined;
      first = false;
      cards.push({ p, b: part, items: items.map((it) => anchor(it, cb, pb, pages)).filter((it) => it.b == null || byId.get(it.b)!.p === p), ...(vs[0] ? { v: vs[0] } : {}), ...(vs.length > 1 ? { more: vs.slice(1) } : {}), ...(idea ? { x: idea } : {}) });
    }
  }
  // 잘린 출력: 카드 없이 항목만 → 블록마다 카드
  if (!cards.length && Array.isArray(r.items)) {
    const items = itemsOf(r.items);
    aiItems = items.length;
    for (const b of blocks) {
      used.add(b.id);
      cards.push({ p: b.p, b: [b.id], items: [] });
    }
    for (const it of items) {
      const own = it.b && byId.get(it.b) ? [byId.get(it.b)!] : [];
      const a = anchor(it, own, blocks, pages);
      if (a.b != null) cards.find((c) => c.b.includes(a.b!))!.items.push(a);
    }
  }
  // 카드에 안 든 블록: 같은 쪽 바로 앞 카드에 붙이고, 없으면 새 카드
  for (const b of blocks) {
    if (used.has(b.id)) continue;
    const prev = [...cards].reverse().find((c) => c.p === b.p && c.b[c.b.length - 1] < b.id);
    if (prev) prev.b.push(b.id);
    else cards.push({ p: b.p, b: [b.id], items: [] });
    used.add(b.id);
  }
  cards.sort((a, b) => a.b[0] - b.b[0]);
  for (const c of cards) c.b.sort((x, y) => x - y);
  const skip: number[] = (Array.isArray(r.skip) ? r.skip : []).filter((x): x is number => typeof x === "number" && skippable(byId.get(x), pages));
  const title = typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 40) : "";
  const hook = str(r.hook, 60);
  const pagesIn = new Set(blocks.map((b) => b.p));
  const ox: OX[] = (Array.isArray(r.ox) ? r.ox : [])
    .map((x) => (x || {}) as Record<string, unknown>)
    .map((x) => ({ p: Number(x.p), q: str(x.q, 160), a: x.a === true || x.a === "O" || x.a === "o", why: str(x.why, 180), ...(typeof x.b === "number" ? { b: x.b } : {}) }))
    .filter((x) => pagesIn.has(x.p) && x.q && x.why.replace(/\s/g, "").length >= 6 && !/원문\s?그대로|자료\s?참고/.test(x.why));
  // 앱 규칙: 앞 쪽과 같은 글자의 머리 블록(슬라이드마다 되풀이되는 제목)은 넘기고 그 항목도 뺀다. 식·표 번호만인 항목 ("(4-2)")도 뺀다
  {
    const hasItem = new Set(cards.flatMap((c) => c.items.map((it) => it.b)));
    const groups = new Map<string, SBlock[]>();
    for (const b of blocks) {
      const ph = pages[b.p]?.h || 0;
      if (b.kind || b.text.length > 80 || !b.box || b.box[1] > ph * 0.2) continue;
      const k = nz(b.text);
      groups.set(k, [...(groups.get(k) || []), b]);
    }
    for (const g of groups.values()) {
      if (new Set(g.map((b) => b.p)).size < 2) continue;
      const keep = g.find((b) => hasItem.has(b.id)) || g[0];
      for (const b of g) if (b !== keep) skip.push(b.id);
    }
  }
  // 앱 규칙: 표지·끝인사 쪽은 블록을 다 넘기고 OX도 내지 않는다 (쪽은 한 장으로 보인다)
  const covers = new Set([...pagesIn].filter((p) => pages[p]?.cover || coverPage(pages[p]?.words || [])));
  for (const b of blocks) if (covers.has(b.p)) skip.push(b.id);
  // 앱 규칙: 제목·영문 이름·곁글 이름을 되풀이만 하는 풀이 ("= 4.1절 주제", "= 영문명", "= 곁글 제목")는 짧은 블록·제목 블록에서 뺀다 (블록은 쪽에서만 짚음)
  const empty = /^[=\s]*(\S+\s)?(장|절|부|곁글|슬라이드|표|그림|예제)?\s*(제목|주제|영문\s?명|영문\s?제목|이름|소제목|부\s?제목)[\s,.)]*(임|임\.)?$|^(=\s*)?(장|절|예제)\s?[\d.-]+\s?(의)?\s?(제목|주제)?$/;
  for (const c of cards) {
    const keep = c.items.filter((it) => {
      const b = it.b != null ? byId.get(it.b) : undefined;
      return !(b && b.head && empty.test(it.s.trim()));
    });
    for (const it of c.items) if (!keep.includes(it) && it.b != null && !keep.some((y) => y.b === it.b)) skip.push(it.b);
    c.items = keep;
  }
  const skipSet = new Set(skip);
  for (const c of cards) c.items = c.items.filter((it) => !(it.b != null && skipSet.has(it.b)) && !/^[(（[]?\d{1,2}[-–.]\d{1,2}[)）\]]?$/.test(it.t.trim()));
  // 앱 규칙: 글머리표·기호만인 낱말("•", "Ø")은 칩이 되지 못한다. 같은 쪽에 같은 낱말이 또 나오면 처음 것만
  const seenT = new Set<string>();
  for (const c of cards)
    c.items = c.items.filter((it) => {
      if (!/[0-9a-z가-힣]/.test(nz(it.t)) && !/[=＝]/.test(it.t)) return false;
      const k = c.p + "|" + nz(it.t);
      // 그 블록의 하나뿐인 풀이면 남긴다 (블록이 비지 않게)
      if (seenT.has(k) && c.items.some((y) => y !== it && y.b === it.b)) return false;
      seenT.add(k);
      return true;
    });
  const ox2 = ox.filter((x) => !covers.has(x.p));
  const ans = str(r.ans, 80);
  const sum = (Array.isArray(r.sum) ? r.sum : []).map((y: unknown) => cell(y, 120)).filter(Boolean).slice(0, 6);
  const script: SideScript = { title, cards, skip: [...skipSet], ...(hook ? { hook } : {}), ...(ans ? { ans } : {}), ...(sum.length ? { sum } : {}), ...(ox2.length ? { ox: ox2.filter((x, i) => ox2.slice(0, i).filter((y) => y.p === x.p).length < 2) } : {}) };
  checkNums(script, blocks);
  return { script, aiItems };
}

/** 카드마다 숫자 대조 */
export function checkNums(script: SideScript, blocks: SBlock[]): number {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  let n = 0;
  for (const c of script.cards) {
    const src = c.b.map((id) => byId.get(id)?.text || "").join(" ");
    for (const it of c.items) {
      if (it.filled) continue;
      if (numCheck(it.s, src)) delete it.chk;
      else (it.chk = 1), n++;
    }
  }
  return n;
}

/** 블록 원문에서 풀이(t·s)에 안 보이는 조각: 두 자리 넘는 숫자, 괄호 속 영어 원어, 표 칸·그림 꼬리표 (최대 12개) */
export function gapsOf(b: SBlock, its: SideItem[], cw?: Set<string>): string[] {
  const have = nz(its.map((it) => it.t + " " + it.s).join(" ")).replace(/,/g, "");
  const out: string[] = [];
  const add = (x: string) => {
    const k = nz(x).replace(/,/g, "");
    // 글자 그대로 없어도 낱말이 모두 카드 화면(항목·그림)에 있으면 보인 것 (줄바꿈 조각·글머리표 조각 포함)
    if (k.length >= 2 && !have.includes(k) && !out.includes(x) && !(/[a-z가-힣]/i.test(x) && shownIn(x, cw, 1)) && wordsOf(x).length) out.push(x);
  };
  for (const m of b.text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) if (m[0].replace(/\D/g, "").length >= 3) add(m[0]);
  // 괄호 속 원어: 대문자로 시작하는 용어만 (소문자 풀어쓰기 "reliability over time"는 한국어 풀이로 충분)
  for (const m of b.text.matchAll(/\(([A-Za-z][A-Za-z .'-]{2,40})\)/g)) if (/^[A-Z]/.test(m[1]) || !its.some((it) => it.s.length >= 8)) add(m[1].trim());
  if (b.kind === "tab" || b.kind === "fig")
    for (const c of b.text.split(/\s*[|/]\s*/)) {
      const t = c.replace(/^[①-⑳\d.)\s]+/, "").trim();
      // 소문자로 시작하는 조각은 앞 꼬리표의 줄바꿈 이음 (풀이가 둘 이상 붙었으면 넘어간다)
      if (b.kind === "fig" && its.length >= 2 && /^[a-z(&]/.test(t)) continue;
      // 지시·머리 조각("Understand :", "Think about")은 풀이가 넉넉하면 넘어간다
      if (b.kind === "fig" && its.length >= 4 && (/[:!]$/.test(t) || t.split(/\s+/).length <= 2)) continue;
      if (t.length >= 2 && t.length <= 24 && /[가-힣A-Za-z]/.test(t)) add(t);
    }
  return out.slice(0, 12);
}

/** 검수가 볼 블록 (앱 대조, AI 아님): 풀이가 없는 블록, 숫자가 원문과 안 맞는 풀이가 있는 블록, 원문의 숫자·원어·표 칸이 풀이에 안 보이는 블록.
 *  하나도 없으면 검수 호출을 하지 않는다 (비용). */
export function fillNeed(blocks: SBlock[], script: SideScript): Set<number> {
  const by = new Map<number, SideItem[]>();
  for (const c of script.cards) for (const it of c.items) if (it.b != null) by.set(it.b, [...(by.get(it.b) || []), it]);
  const skip = new Set(script.skip || []);
  const cw = cardWordsOf(script);
  const out = new Set<number>();
  for (const b of blocks) {
    if (skip.has(b.id)) continue;
    const its = by.get(b.id) || [];
    if (!its.length ? !shownIn(b.text, cw.get(b.id)) : its.some((it) => it.chk) || gapsOf(b, its, cw.get(b.id)).length) out.add(b.id);
  }
  return out;
}

/** 검수 호출 입력: 블록 원문 + 지금 붙은 풀이 (only가 있으면 그 블록만) */
export function fillInput(blocks: SBlock[], script: SideScript, img?: Map<number, number>, only?: Set<number>): string {
  const by = new Map<number, SideItem[]>();
  for (const c of script.cards) for (const it of c.items) if (it.b != null) by.set(it.b, [...(by.get(it.b) || []), it]);
  const skip = new Set(script.skip || []);
  const cw = cardWordsOf(script);
  let p = -1;
  const out: string[] = [];
  for (const b of blocks) {
    if (only && !only.has(b.id)) continue;
    if (b.p !== p) {
      p = b.p;
      out.push(`## p${p}`);
    }
    out.push(`${tagOf(b, img)} ${bodyOf(b)}`);
    const its = by.get(b.id) || [];
    out.push(skip.has(b.id) ? "→ (꾸밈 글로 넘김)" : its.length ? its.map((it) => `→ ${it.chk ? "⚠" : ""}${it.t} ${it.s}`).join("\n") : "→ (없음)");
    // 앱 대조 (AI 아님): 원문의 숫자·괄호 속 원어·표 칸·그림 꼬리표 가운데 풀이 어디에도 없는 것을 검수에 짚어 준다
    if (!skip.has(b.id) && its.length) {
      const miss = gapsOf(b, its, cw.get(b.id));
      if (miss.length) out.push(`⚠ 풀이에 안 보임: ${miss.join(" · ")}`);
    }
  }
  return out.join("\n");
}

/** 두 번째 호출 출력을 카드에 넣는다: 더할 항목(items)은 블록이 든 카드에, 고칠 항목(fix)은 같은 블록·같은 t를 고치거나 지운다 */
export function mergeFill(script: SideScript, text: string, blocks: SBlock[], pages: Pages): { added: number; fixed: number } {
  const r = (jsonOf(text) || {}) as { items?: unknown; skip?: unknown; fix?: unknown };
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const sk = (Array.isArray(r.skip) ? r.skip : []).filter((x): x is number => typeof x === "number" && skippable(byId.get(x), pages));
  if (sk.length) script.skip = [...new Set([...(script.skip || []), ...sk])];
  let fixed = 0;
  for (const o of Array.isArray(r.fix) ? r.fix : []) {
    const x = (o || {}) as { b?: unknown; t?: unknown; s?: unknown };
    if (typeof x.t !== "string" || typeof x.s !== "string") continue;
    const card = script.cards.find((c) => c.b.includes(Number(x.b)));
    const at = card ? card.items.findIndex((y) => y.b === Number(x.b) && (nz(y.t) === nz(String(x.t)) || nz(y.t) === nz(labelOf(String(x.t))))) : -1;
    if (!card || at < 0) continue;
    if (x.s.trim()) card.items[at] = { ...card.items[at], s: x.s.replace(META_RE, "").trim().slice(0, 160) };
    else card.items.splice(at, 1);
    fixed++;
  }
  let added = 0;
  for (const o of Array.isArray(r.items) ? r.items : []) {
    const x = (o || {}) as { b?: unknown; t?: unknown; s?: unknown; k?: unknown };
    if (typeof x.t !== "string" || !x.t.trim() || typeof x.s !== "string" || !x.s.trim()) continue;
    const bid = typeof x.b === "number" ? x.b : parseInt(String(x.b), 10);
    const card = script.cards.find((c) => c.b.includes(bid));
    if (!card || !byId.has(bid)) continue;
    // 검수 항목도 첫 호출과 같이 슬라이드 모양 메모 괄호를 지운다 ("(장 제목)")
    const a = anchor({ t: x.t.trim().slice(0, 40), s: x.s.replace(META_RE, "").trim().slice(0, 160), ...(x.k === 1 ? { k: 1 as const } : {}) }, [byId.get(bid)!], blocks.filter((b) => b.p === card.p), pages);
    if (a.b == null) a.b = bid; // 검수가 번호를 짚었으면 그 블록 풀이로 친다 (날아오지 않음)
    if (card.items.some((y) => y.b === a.b && nz(y.t) === nz(a.t) && nz(y.s) === nz(a.s))) continue;
    card.items.push(a);
    added++;
  }
  checkNums(script, blocks);
  sortItems(script, blocks, pages);
  return { added, fixed };
}

/** 끝까지 빠진 블록: 블록 글을 그대로 항목으로 (낱말은 블록 첫 줄) */
export function fillRaw(script: SideScript, blocks: SBlock[]): number {
  const miss = missingOf(blocks, script);
  for (const b of miss) {
    const card = script.cards.find((c) => c.b.includes(b.id));
    if (!card || !b.text.trim()) continue;
    card.items.push({ t: b.text.slice(0, 400), s: "", b: b.id, ...(b.lines[0] ? { w: b.lines[0] } : {}), filled: true });
  }
  return miss.length;
}

/** 카드 안 항목 차례 = 쪽에서 읽는 차례 (블록 번호, 같은 블록이면 단어 번호). 같은 t·같은 s는 하나만 */
export function sortItems(script: SideScript, _blocks: SBlock[], _pages: Pages): void {
  for (const c of script.cards) {
    const seen = new Set<string>();
    c.items = c.items.filter((it) => {
      const k = nz(it.t) + "|" + nz(it.s);
      const k2 = (it.b ?? "") + "|" + nz(it.s);
      if (seen.has(k) || (it.s && seen.has(k2))) return false;
      seen.add(k);
      seen.add(k2);
      return true;
    });
    c.items.sort((a, b) => (a.b ?? 1e9) - (b.b ?? 1e9) || (a.w?.[0] ?? 0) - (b.w?.[0] ?? 0));
  }
}

// ---------- 화면 아래 칸에 나눠 담기 ----------
/** 아래 칸 한 장. kind: items(낱말 = 쉬운 말), viz(한눈에 그림), hook(첫 장 한 줄), ox(쪽 끝 OX) */
export interface Panel {
  kind: "items" | "viz" | "hook" | "ox" | "idea";
  p: number;
  items: SideItem[];
  /** 지금 장이 다루는 블록 (위 쪽에 옅은 노랑) */
  hb: number[];
  /** 이 장까지 다 본 블록 번호 (위 쪽에 옅은 초록) */
  blocks: number[];
  viz?: Viz;
  ox?: OX;
  idea?: Idea;
  /** 원본 식 그림을 같이 보일 식 블록 (그 식의 첫 항목이 든 장에서 한 번) */
  eq?: number[];
  /** 크게 보일 그림·표 블록 */
  fig?: number;
  /** 이 쪽의 첫 장 (위 쪽을 통째로 보인다) */
  first?: boolean;
  /** 풀이 없이 쪽만 보이는 장의 한 줄 (표지·꾸밈 쪽) */
  note?: string;
}
/** 아래 칸 높이 어림 (핵심 항목 크기): 낱말 줄 높이(chip), 쉬운 말 한 줄 sPer자 · sLine px, 칸 높이 room, 항목 사이 gap.
 *  핵심이 아닌 항목은 0.8배로 작게 */
export interface Fit {
  chip: number;
  sPer: number;
  sLine: number;
  gap: number;
  room: number;
}
export const SMALL = 0.8;
/** 원문 그대로 올린 항목 (filled) 한 줄 글자 수 비율 */
const RAW_PER = 1.35;
/** 항목 높이 어림: 쉬운 말은 칩 옆에 붙어 줄바꿈한다 (칩이 넓으면 칩 아래로) */
export const itemH = (it: SideItem, fit: Fit) => {
  const z = it.k ? 1 : SMALL;
  const chip = fit.chip * z;
  const sLine = fit.sLine * z;
  const sPer = fit.sPer / z;
  if (it.filled) return Math.ceil(it.t.length / (sPer * RAW_PER)) * sLine * 0.85 + 16 + fit.gap * z;
  const chipW = Math.min(640, 40 + it.t.length * 38 * z);
  const wide = chipW > 420;
  const chipLines = wide ? Math.ceil((it.t.length * 38 * z + 40) / 1000) : 1;
  const per = wide ? sPer : Math.max(6, Math.floor(sPer * ((1000 - chipW - 18) / 1000)));
  const sh = it.s ? Math.max(1, Math.ceil(it.s.length / per)) * sLine : 0;
  return (wide ? chip * chipLines + 10 + sh : Math.max(chip, sh)) + fit.gap * z;
};
/** 원본 식 그림 높이 (가로 980 안, 세로 150 안) */
export const eqH = (b: SBlock) => (b.box ? Math.min(150, ((b.box[3] - b.box[1]) / Math.max(1, b.box[2] - b.box[0])) * 980) : 0);
/** 한 장 항목 상한 (단어장처럼 길게 늘어지지 않게) */
const PANEL_MAX = 6;
/** 그림·표 크게 보기에 남겨 두는 높이 */
const FIG_ROOM = 300;

/** 카드 → 장들. 한 쪽 안에서는 카드를 넘어 항목을 이어 담는다 (장 수를 줄인다). 한눈에 그림은 그 카드 항목 다음 장.
 *  맨 앞에 hook 장, 쪽마다 끝에 OX 장 */
export function panelsOf(blocks: SBlock[], script: SideScript, fit: Fit): Panel[] {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const out: Panel[] = [];
  const seen = new Set<number>(script.skip || []);
  const pages = [...new Set(script.cards.map((c) => c.p))];
  if (script.hook && pages.length) out.push({ kind: "hook", p: pages[0], items: [], hb: [], blocks: [...seen], first: true });
  const eqShown = new Set<number>();
  for (const p of pages) {
    const cards = script.cards.filter((c) => c.p === p);
    const firstAt = out.length;
    let cur: SideItem[] = [];
    let hb: number[] = [];
    let eq: number[] = [];
    let fig: number | undefined;
    let h = 0;
    /** 바로 앞 항목 장 (같은 쪽, 그 뒤에 그림 장이 없을 때만 이어 붙일 수 있다)과 그 높이 */
    let lastH = 0;
    const push = () => {
      if (!cur.length) return;
      const upto = Math.max(...cur.map((it) => it.b ?? 0));
      for (const b of blocks) if (b.p === p && b.id <= upto) seen.add(b.id);
      // 항목 하나만 남은 장은 앞 장에 붙인다 (자리가 되면): 한 줄짜리 장이 이어지지 않게
      const last = out[out.length - 1];
      if (cur.length <= 3 && last && out.length > firstAt && last.kind === "items" && last.p === p && last.items.length + cur.length <= PANEL_MAX && lastH + h <= fit.room * 1.05 && !(eq.length && last.eq) && !(fig != null && last.fig != null)) {
        last.items.push(...cur);
        last.hb = [...new Set([...last.hb, ...hb])];
        last.blocks = [...seen];
        if (eq.length) last.eq = [...(last.eq || []), ...eq];
        if (fig != null) last.fig = fig;
        lastH += h;
        cur = [];
        hb = [];
        eq = [];
        fig = undefined;
        h = 0;
        return;
      }
      lastH = h;
      out.push({ kind: "items", p, items: cur, hb: [...new Set(hb)], blocks: [...seen], ...(eq.length ? { eq } : {}), ...(fig != null ? { fig } : {}) });
      cur = [];
      hb = [];
      eq = [];
      fig = undefined;
      h = 0;
    };
    for (const c of cards) {
      for (const it of c.items) {
        const b = it.b != null ? byId.get(it.b) : undefined;
        let ih = itemH(it, fit);
        const newEq = b?.kind === "eq" && !eqShown.has(b.id);
        if (newEq) ih += eqH(b!) + 24;
        // 글자만 든 띠·화살표 상자(가로가 세로의 3배 넘음, 또는 글자 40자 이상인 사진 아닌 그림)는 크게 볼 것이 없다: 위 원문으로 충분
        const wordy = b?.kind === "fig" && !b.photo && (b.text.length >= 40 || (!!b.box && b.box[2] - b.box[0] > 3 * (b.box[3] - b.box[1])));
        const newFig = (b?.kind === "fig" || b?.kind === "tab") && !wordy && fig == null && !c.v;
        if (newFig) ih += FIG_ROOM;
        if (cur.length && (h + ih > fit.room || cur.length >= PANEL_MAX)) {
          push();
        }
        cur.push(it);
        hb.push(...c.b);
        if (newEq) eq.push(b!.id), eqShown.add(b!.id);
        if (newFig) fig = b!.id;
        h += ih;
      }
      // 카드가 끝나면 그 카드 블록은 다 본 것. 쉽게 이해하기 → 한눈에 그림 차례 (뜻을 먼저 잡고 구조를 본다)
      if (c.v || c.x) {
        push();
        lastH = 1e9;
        c.b.forEach((id) => seen.add(id));
        if (c.x) out.push({ kind: "idea", p, items: [], hb: [...c.b], blocks: [...seen], idea: c.x });
        for (const v of c.v ? [c.v, ...(c.more || [])].flatMap(splitViz) : []) out.push({ kind: "viz", p, items: [], hb: [...c.b], blocks: [...seen], viz: v });
      } else c.b.forEach((id) => seen.add(id));
    }
    push();
    // 앱 규칙: 같은 쪽에서 넘쳐 나뉜 항목 장이 "8+1"처럼 되지 않게, 바로 앞 항목 장과 고르게 나눈다 (5+4)
    for (let j = Math.max(firstAt + 1, 1); j < out.length; j++) {
      const a = out[j - 1];
      const b2 = out[j];
      if (a.kind !== "items" || b2.kind !== "items" || a.p !== p || b2.p !== p || a.fig != null || b2.fig != null || a.eq || b2.eq) continue;
      if (b2.items.length > 2 || a.items.length < 4) continue;
      const total = a.items.length + b2.items.length;
      const move = a.items.length - Math.ceil(total / 2);
      if (move <= 0) continue;
      const mv = a.items.slice(-move);
      b2.items = [...mv, ...b2.items];
      b2.hb = [...new Set([...mv.map((it) => it.b).filter((x): x is number => x != null), ...b2.hb])];
      a.items = a.items.slice(0, -move);
    }
    for (const b of blocks) if (b.p === p) seen.add(b.id);
    // 풀이가 하나도 없는 쪽 (표지·꾸밈 쪽): 쪽만 한 장 보인다. 빠진 쪽이 없게
    if (out.length === firstAt) {
      const big = blocks.find((b) => b.p === p && (b.kind === "fig" || b.kind === "tab") && !b.photo);
      out.push({ kind: "items", p, items: [], hb: [], blocks: [...seen], note: big ? "표지·그림 쪽이에요. 위 원문을 훑고 넘어가요" : "표지·꾸밈 쪽이에요. 위 원문을 훑고 넘어가요" });
    }
    if (out.length > firstAt) {
      out[firstAt].first = true;
      // 쪽 마지막 장은 쪽 블록 전부를 본 것으로
      out[out.length - 1].blocks = [...seen];
    }
    // OX: 근거가 나온 장 바로 뒤에 (배운 다음에 묻는다). 근거 블록을 모르면 문제·해설 낱말이 가장 많이 겹치는 장 뒤, 그것도 없으면 쪽 끝
    const oxs = (script.ox || []).filter((x) => x.p === p).slice(0, 2);
    const toks = (t: string) => new Set((t.match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((x) => x.toLowerCase()));
    const places = oxs.map((ox) => {
      let at = -1;
      for (let j = firstAt; j < out.length; j++) {
        const q = out[j];
        if (ox.b != null && (q.items.some((it) => it.b === ox.b) || (q.viz && q.hb.includes(ox.b)))) at = j;
      }
      if (at < 0) {
        const want = toks(ox.q + " " + ox.why);
        let best = 0;
        for (let j = firstAt; j < out.length; j++) {
          const have = toks(out[j].items.map((it) => it.t + " " + it.s).join(" ") + (out[j].viz ? JSON.stringify(out[j].viz) : ""));
          const n = [...want].filter((w) => have.has(w)).length;
          if (n >= 2 && n >= best) (best = n), (at = j);
        }
      }
      return { ox, at: at < 0 ? out.length - 1 : at };
    });
    for (const { ox, at } of places.sort((a, b) => b.at - a.at)) {
      out.splice(at + 1, 0, { kind: "ox", p, items: [], hb: [], blocks: [...out[Math.max(firstAt, at)].blocks], ox });
    }
  }
  return out;
}

/** 쪽 단어 번호들을 감싸는 상자들: 줄마다 하나 (쪽 좌표) */
export function boxesOf(pd: PageData, lines: number[][]): Box[] {
  return lines
    .filter((l) => l.length)
    .map((l) => {
      const ws = l.map((i) => pd.words[i]).filter(Boolean);
      return [Math.min(...ws.map((w) => w[0])), Math.min(...ws.map((w) => w[1])), Math.max(...ws.map((w) => w[2])), Math.max(...ws.map((w) => w[3]))] as Box;
    });
}
/** 블록 자리 상자들: 글 블록은 줄마다, 그림 블록은 그림 자리 하나 */
export function blockBoxes(pd: PageData, b: SBlock): Box[] {
  return b.kind === "fig" && b.box ? [b.box] : boxesOf(pd, b.lines);
}

/** 낱말이 하나씩 날아오는 간격(초)과 날아오는 시간 */
export const FLY_GAP = 0.6;
export const FLY_DUR = 0.55;
export const vizN = (v: Viz): number => {
  switch (v.k) {
    case "table":
      return v.rows.length + 1;
    case "flow":
    case "cycle":
      return v.steps.length;
    case "vs":
      return 2 + v.a.pts.length + v.b.pts.length;
    case "scale":
      return 3 + v.a.pts.length + v.b.pts.length;
    case "bars":
    case "icons":
    case "timeline":
      return v.items.length;
    case "formula":
      return v.parts.length + 1;
    case "tree":
      return 1 + v.kids.length + v.kids.reduce((s, k) => s + k.sub.length, 0) / 2;
    case "matrix":
      return 5;
    case "venn":
      return 4;
    case "pyramid":
      return v.levels.length;
    case "curve":
      return 3;
    default:
      return 2;
  }
};
/** OX 장: 답을 안 누르면 이 초에 정답을 보인다 */
export const OX_REVEAL = 5;
/** 장 하나를 보는 초: 날아오기 + 쉬운 말 1자 0.085초 (+ 원본 식 1.5초), 최소 3.5초 최대 18초 */
export const panelSec = (pn: Panel) =>
  pn.kind === "hook"
    ? 3.5
    : pn.kind === "ox"
      ? OX_REVEAL + 3.5
      : pn.idea
        ? Math.min(16, 3 + (pn.idea.e.length + (pn.idea.eg?.length || 0)) * 0.085)
      : pn.viz
        ? Math.min(14, 3 + vizN(pn.viz) * 1.1)
        : Math.min(18, Math.max(3.5, 1.2 + pn.items.length * FLY_GAP + pn.items.reduce((s2, it) => s2 + (it.filled ? it.t.length * 0.06 : it.s.length * 0.085), 0) + (pn.eq?.length || 0) * 1.5));

/** 자료 글자 바이트 상한 (입력 비용 상한): 이보다 크면 뒤 쪽은 다음에 */
export const SIDE_MAX_BYTES = 15_000;
/** 한 번에 넣는 쪽 상한 */
export const SIDE_MAX_PAGES = 8;
/** 한 편 블록 상한: 블록마다 풀이를 다 받으려면 출력이 블록 수에 비례한다 ($0.08 안 출력 ≈ 2,000토큰 ≈ 블록 45개). 넘는 뒤 쪽은 다음 편 */
export const SIDE_MAX_BLOCKS = 45;
