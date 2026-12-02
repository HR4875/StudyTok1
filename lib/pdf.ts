"use client";
// 브라우저에서 PDF를 읽는다. 파일 자체는 서버에 올리지 않고, 고른 쪽의 글자(스캔 쪽은 작은 그림)만 보낸다.
import type { PageKind } from "./film/types";

type PdfJs = typeof import("pdfjs-dist");
type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;
let pdfjsPromise: Promise<PdfJs> | null = null;

export async function getPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist").then((m) => {
      m.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
      return m;
    });
  }
  return pdfjsPromise;
}

export async function openPdf(data: ArrayBuffer): Promise<PdfDoc> {
  const pdfjs = await getPdfJs();
  // 글자표(CMap)를 파일 안에 넣지 않은 한글 PDF도 글자를 읽을 수 있게 한글 글자표를 같이 둔다 (public/pdfjs/cmaps)
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)), cMapUrl: "/pdfjs/cmaps/", cMapPacked: true }).promise;
}

export interface PdfPage {
  n: number;
  text: string;
  chars: number; // 공백을 뺀 글자 수
}

/** 글자 PDF에서 글자가 이보다 적은 쪽(그림 위주 슬라이드 등)은 그림으로 보낸다 */
export const SCANNED_BELOW = 40;

/** 글자가 없는 PDF(스캔본)인지: 전체 글자 < max(40, 쪽수×8). 스캔본이면 모든 쪽을 그림으로 보낸다 */
export const isScannedDoc = (chars: number[]) => chars.reduce((a, b) => a + b, 0) < Math.max(40, chars.length * 8);

type TextItem = { str: string; transform: number[]; width: number; height: number; hasEOL: boolean };

/** 글자 조각을 위치대로 잇는다. 조각 사이가 실제로 떨어져 있을 때만 띄어 쓴다 (한글 단어가 쪼개지지 않게) */
function joinItems(items: unknown[]): string {
  let out = "";
  let prev: { x: number; y: number; w: number; size: number; eol: boolean } | null = null;
  for (const raw of items) {
    if (!raw || typeof raw !== "object" || !("str" in raw)) continue;
    const it = raw as TextItem;
    const x = it.transform[4];
    const y = it.transform[5];
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10;
    if (it.str) {
      if (prev) {
        if (prev.eol || Math.abs(y - prev.y) > Math.max(size, prev.size) * 0.5) out += "\n";
        else {
          const gap = x - (prev.x + prev.w);
          if (gap > Math.min(size, prev.size) * 0.15 && !out.endsWith(" ") && !it.str.startsWith(" ")) out += " ";
        }
      }
      out += it.str;
      prev = { x, y, w: it.width, size, eol: it.hasEOL };
    } else if (it.hasEOL && prev) prev.eol = true;
  }
  return out;
}

export async function readPdfPages(doc: PdfDoc, onProgress?: (done: number, total: number) => void): Promise<PdfPage[]> {
  const out: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const text = joinItems(tc.items)
      .replace(/[ \t ]+/g, " ")
      .replace(/ *\n */g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    out.push({ n, text, chars: text.replace(/\s/g, "").length });
    page.cleanup();
    if (n % 10 === 0) onProgress?.(n, doc.numPages);
  }
  return out;
}

/** 쪽 하나를 그려 JPEG data URL로. scaleOf는 1배 크기(가로, 세로)를 받아 배율을 돌려준다 */
async function renderPage(doc: PdfDoc, n: number, scaleOf: (w: number, h: number) => number, quality: number): Promise<string> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: scaleOf(base.width, base.height) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  try {
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    return canvas.toDataURL("image/jpeg", quality);
  } finally {
    page.cleanup();
    canvas.width = canvas.height = 0;
  }
}

/** 쪽 하나를 JPEG(base64, 머리말 없이)로 그린다. 긴 변 maxSide px (AI에게 보내는 그림) */
export async function renderPageJpeg(doc: PdfDoc, n: number, maxSide = 1280, quality = 0.8): Promise<string> {
  const url = await renderPage(doc, n, (w, h) => Math.min(3, maxSide / Math.max(w, h)), quality);
  return url.slice(url.indexOf(",") + 1);
}

/** 쪽 범위 화면의 작은 미리보기 (JPEG data URL, 가로 width px) */
export async function pageThumb(doc: PdfDoc, n: number, width = 200): Promise<string> {
  return renderPage(doc, n, (w) => width / w, 0.72);
}

export async function hashBytes(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest).slice(0, 8))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// ── v2 (FILM_V2, design-final §2.1): 쪽 분류(pageKinds)와 쉬는 틈에 한 쪽씩 그리기 ──

export type { PageKind };

/** 쪽 안의 상자 (0..1, 왼쪽 위가 0,0): x0, y0, x1, y1 */
export type PageBox = [number, number, number, number];

/** 글 조각 하나와 그 자리 (원문 보기의 글 찾기, 점검 C2s에 쓴다) */
export interface PageText {
  s: string;
  b: PageBox;
}

export interface PageInfo {
  n: number;
  kind: PageKind;
  /** 공백을 뺀 글자 수 */
  chars: number;
  /** 선·도형 그리기 명령 수 (그림 쪽 가려내기) */
  ops: number;
  /** 글자가 깨졌다: 수식 기호가 다른 글자로 나오거나(æ è ö ø ´), 수식 기호가 많거나, 분수선·근호를 선으로 그렸다 */
  garbled: boolean;
  /** 쪽 크기(pt) */
  w: number;
  h: number;
  /** 글 조각과 자리 */
  texts: PageText[];
}

/** 수식이 다른 글자로 깨져 나온 흔적 (Symbol 글꼴의 괄호·곱하기) */
const GARBLE_RE = /[æèöø´]/;
const MATH_RE = /[=+−×÷√∑∫≤≥±/*^´]/g;

/**
 * 쪽 하나의 분류 (순수 함수, 테스트용으로 따로 둔다). 순서가 중요하다: 빈 쪽 → 그림 쪽 → 깨진 수식 쪽 → 글 쪽.
 * - blank: 글자 < 3, 그리기 명령 ≤ 5 (배경 사각형 하나)
 * - figure: 글자 < 120 이고 그리기 명령 > 50, 글자 수의 8배보다 많다 (9강 p.3·16·31·40: 글자 16–29, 명령 377–1460).
 *   글자가 적은 수식 쪽(p.17 98자·82, p.21 87자·82)은 여기서 빠진다.
 * - formula: 깨진 글자, 수식 기호 ≥ 3개/100자, 또는 그리기 명령 > 30 (분수선·근호를 선으로 그린 쪽)
 */
export function classifyPage(p: { chars: number; ops: number; text: string }): { kind: PageKind; garbled: boolean } {
  if (p.chars < 3 && p.ops <= 5) return { kind: "blank", garbled: false };
  if (p.chars < 120 && p.ops > 50 && p.ops > p.chars * 8) return { kind: "figure", garbled: false };
  const flat = p.text.replace(/\s/g, "");
  const math = (flat.match(MATH_RE) || []).length;
  const garbled = GARBLE_RE.test(flat) || (flat.length > 0 && (math * 100) / flat.length >= 3) || p.ops > 30;
  return { kind: garbled ? "formula" : "text", garbled };
}

/** 브라우저가 쉬는 틈까지 기다린다 (requestIdleCallback이 없으면 setTimeout). 화면이 끊기지 않게 쪽 사이마다 부른다 */
export function idle(timeout = 200): Promise<void> {
  return new Promise((done) => {
    const w = typeof window !== "undefined" ? (window as Window & { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number }) : null;
    if (w && typeof w.requestIdleCallback === "function") w.requestIdleCallback(() => done(), { timeout });
    else setTimeout(done, 16);
  });
}

/** 선·도형 그리기 명령 수. constructPath 하나에 여러 명령이 묶여 있으면 그 수를 센다 */
function countOps(fnArray: number[], argsArray: unknown[], OPS: Record<string, number>): number {
  const single = new Set([OPS.moveTo, OPS.lineTo, OPS.curveTo, OPS.curveTo2, OPS.curveTo3, OPS.rectangle, OPS.closePath].filter((x) => typeof x === "number"));
  let ops = 0;
  for (let i = 0; i < fnArray.length; i++) {
    const f = fnArray[i];
    if (f === OPS.constructPath) {
      const a = argsArray[i];
      const sub = Array.isArray(a) && Array.isArray(a[0]) ? (a[0] as unknown[]).length : 1;
      ops += sub;
    } else if (single.has(f)) ops++;
  }
  return ops;
}

/**
 * 모든 쪽을 분류한다 (design-final §2.1). 한 쪽마다 쉬는 틈을 기다려 화면이 끊기지 않게 한다.
 * 쪽마다 ops를 콘솔에 남긴다 (Print-To-PDF 파일에서 기준이 맞는지 확인용).
 */
export async function pageKinds(doc: PdfDoc, opts: { onPage?: (done: number, total: number) => void; signal?: { cancelled: boolean } } = {}): Promise<PageInfo[]> {
  const pdfjs = await getPdfJs();
  const OPS = pdfjs.OPS as unknown as Record<string, number>;
  const out: PageInfo[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (opts.signal?.cancelled) throw new Error("superseded");
    await idle();
    const page = await doc.getPage(n);
    try {
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const texts: PageText[] = [];
      let raw = "";
      for (const it of tc.items) {
        if (!it || typeof it !== "object" || !("str" in it)) continue;
        const t = it as TextItem;
        raw += t.str + (t.hasEOL ? "\n" : " ");
        if (!t.str.trim()) continue;
        const e = t.transform[4], f = t.transform[5];
        const size = Math.hypot(t.transform[2], t.transform[3]) || t.height || 10;
        const [ax, ay] = vp.convertToViewportPoint(e, f);
        const [bx, by] = vp.convertToViewportPoint(e + t.width, f + size);
        const r = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
        texts.push({ s: t.str, b: [r(Math.min(ax, bx) / vp.width), r(Math.min(ay, by) / vp.height), r(Math.max(ax, bx) / vp.width), r(Math.max(ay, by) / vp.height)] });
      }
      const ol = await page.getOperatorList();
      const ops = countOps(ol.fnArray, ol.argsArray, OPS);
      const chars = raw.replace(/\s/g, "").length;
      const c = classifyPage({ chars, ops, text: raw });
      out.push({ n, kind: c.kind, chars, ops, garbled: c.garbled, w: Math.round(vp.width), h: Math.round(vp.height), texts });
    } finally {
      page.cleanup();
    }
    opts.onPage?.(n, doc.numPages);
  }
  if (typeof console !== "undefined") console.info("[pageKinds]", out.map((p) => `${p.n}:${p.kind[0]}:${p.chars}c/${p.ops}op`).join(" "));
  return out;
}

/** 쪽 하나를 JPEG Blob으로 (긴 변 maxSide px). 원문 보기와 AI에게 보내는 그림이 같은 그림을 쓴다 */
export async function renderPageBlob(doc: PdfDoc, n: number, maxSide = 1024, quality = 0.7): Promise<{ blob: Blob; w: number; h: number }> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const vp = page.getViewport({ scale: Math.min(3, maxSide / Math.max(base.width, base.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(vp.width));
  canvas.height = Math.max(1, Math.round(vp.height));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  try {
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const blob = await new Promise<Blob>((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new Error("toBlob"))), "image/jpeg", quality));
    return { blob, w: canvas.width, h: canvas.height };
  } finally {
    page.cleanup();
    canvas.width = canvas.height = 0;
  }
}
