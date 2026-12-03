"use client";
// 원본 PDF 모션그래픽 만들기, 기기 쪽 (1202_C app.js에서 옮김): PDF를 기기에서 열어 쪽마다 단어 위치를 읽고,
// 공식 기호가 가장 몰린 연속 1~3쪽을 앱이 고른다 (사용자에게 쪽 범위를 묻지 않는다). AI는 단어 목록만 받는다.
import { getPdfJs, openPdf } from "@/lib/pdf";
import type { PageData, Pages, Word } from "./types";

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

export interface OpenDoc {
  doc: PdfDoc;
  name: string;
  info: Record<number, { words: Word[]; score: number }>;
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

/** 쪽의 글자 조각 → 단어 상자 [x0,y0,x1,y1,글자] (쪽 좌표, 위쪽이 0) */
async function words(doc: PdfDoc, n: number): Promise<Word[]> {
  const m = await getPdfJs();
  const pg = await doc.getPage(n);
  const vp = pg.getViewport({ scale: 1 });
  const tc = await pg.getTextContent();
  const out: Word[] = [];
  for (const raw of tc.items) {
    const it = raw as { str?: string; transform?: number[]; width?: number };
    const s = it.str;
    if (!s || !s.trim() || !it.transform) continue;
    const tx = m.Util.transform(vp.transform, it.transform);
    const fh = Math.hypot(tx[2], tx[3]);
    if (!(fh > 0)) continue;
    if (Math.abs(tx[1]) > Math.abs(tx[0]) * 0.2) continue; // 세로 글자는 건너뜀
    const W = (it.width || 0) * vp.scale;
    const x0 = tx[4];
    const yb = tx[5];
    let pos = 0;
    const L = s.length;
    for (const part of s.split(/(\s+)/)) {
      if (!part) continue;
      const a = x0 + (W * pos) / L;
      pos += part.length;
      if (/^\s+$/.test(part)) continue;
      const b = x0 + (W * pos) / L;
      out.push([+a.toFixed(1), +(yb - fh * 0.86).toFixed(1), +b.toFixed(1), +(yb + fh * 0.2).toFixed(1), part]);
    }
  }
  return out.slice(0, 400);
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
      info[i] = { words: w, score: score(w) };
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

async function render(doc: PdfDoc, n: number, width: number, q: number): Promise<string> {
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
}

export async function pagesOf(o: OpenDoc): Promise<Pages> {
  const out: Pages = {};
  for (const n of o.picked) {
    const pg = await o.doc.getPage(n);
    const v = pg.getViewport({ scale: 1 });
    const d: PageData = { img: await render(o.doc, n, 1800, 0.8), w: v.width, h: v.height, words: o.info[n]?.words ?? (await words(o.doc, n)) };
    out[n] = d;
  }
  return out;
}

/** AI에 보내는 자료: 쪽마다 "## p쪽" + [번호]단어 */
export const inputOf = (pages: Pages, picked: number[]): string => picked.map((n) => `## p${n}\n` + pages[n].words.map((w, i) => `[${i}]${w[4]}`).join(" ")).join("\n");
