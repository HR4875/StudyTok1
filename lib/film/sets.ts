// 분량 많은 PDF (12/3 기획팀장 결정): 8쪽에 한 편, 6편을 한 세트로. 1세트만 먼저 만들고, 2세트부터는 사람이 누를 때 만든다.
// 편마다 쓰는 쪽은 그 편이 맡은 8쪽 안에서 공식이 몰린 1~3쪽 (lib/film/pdfm.ts pickWindows). 순수 함수만 둔다.
import { pickWindows } from "./pdfm";

/** 한 세트의 편 수, 한 편이 맡는 쪽 수, 한 세트가 맡는 쪽 수 */
export const SET_SHORTS = 6;
export const PAGES_PER_SHORT = 8;
export const SET_PAGES = SET_SHORTS * PAGES_PER_SHORT;

/** 한 세트: 맡은 첫 쪽과 마지막 쪽, 편마다 쓸 쪽 */
export interface PdfmSet {
  from: number;
  to: number;
  w: number[][];
}

/** 읽을 쪽 수 → 1세트 편 수 (1~6) */
export const shortsFor = (pages: number): number => Math.min(SET_SHORTS, Math.max(1, Math.ceil(pages / PAGES_PER_SHORT)));
/** 읽을 쪽 수 → 세트 수 */
export const setsFor = (pages: number): number => Math.max(1, Math.ceil(pages / SET_PAGES));

const chunk = <T>(xs: T[], n: number): T[][] => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/**
 * 읽을 쪽(쪽 번호 순) → 세트들. 48쪽씩 끊고, 그 안을 8쪽씩 끊어 한 묶음에 한 편.
 * 묶음 안에 공식 쪽이 없으면 글이 가장 많은 쪽 하나. 글이 하나도 없는 묶음은 건너뛴다.
 */
export function setsOf(use: number[], scores: Map<number, number>, chars: Map<number, number>): PdfmSet[] {
  const out: PdfmSet[] = [];
  for (const part of chunk([...use].sort((a, b) => a - b), SET_PAGES)) {
    const w: number[][] = [];
    for (const c of chunk(part, PAGES_PER_SHORT)) {
      const sc = new Map<number, number>(c.map((n): [number, number] => [n, scores.get(n) || 0]));
      const ch = new Map<number, number>(c.map((n): [number, number] => [n, chars.get(n) || 0]).filter(([, v]) => v > 0));
      if (!ch.size) continue;
      const got = pickWindows(sc, ch, 1).filter((x) => x.length && x.every((n) => c.includes(n)));
      if (got.length) w.push(got[0]);
    }
    if (w.length) out.push({ from: part[0], to: part[part.length - 1], w });
  }
  return out;
}

/** 쪽 범위 글: "1–48쪽" */
export const pagesLabel = (from: number, to: number): string => (from === to ? `${from}쪽` : `${from}–${to}쪽`);
