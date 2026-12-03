"use client";
// 원본 PDF 모션그래픽 시리즈 편 (12/3 이관): 편마다 새 엔진(lib/pdfm)으로 쓰고 그린다.
// 쪽 단어·곁글·개념 지도는 이 기기의 IndexedDB에 두고(쪽 그림은 lib/film/pages.ts의 큰 쪽 그림), 재생·검사 때 그림 주소를 붙여 lib/pdfm Pages로 돌려준다.
// 예전 편(pdfm.v 없음)은 components/film/pdfm/stage.ts가 그대로 그린다.
import { pagesOf as readPages } from "../pdfm/read";
import type { PageData, Pages, PdfmScript, Scene } from "../pdfm/types";
import { hiresUrl, openPdfOf } from "./pages";
import type { PdfmShort } from "./pdfm";

/** 새 엔진으로 만든 편의 표시 (PdfmShort.v) */
export const PDFM_V2 = 2;
export const isV2Short = (sh: PdfmShort | null | undefined): boolean => !!sh && sh.v === PDFM_V2;

type Bare = Omit<PageData, "img">;
const DB = "studytok-pdfm2";
const OS = "pages";
const mem = new Map<string, Bare>();
const pending = new Map<string, Promise<Bare | null>>();
const keyOf = (doc: string, n: number) => `${doc}:${n}`;

let dbP: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbP ??= new Promise((res) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(OS);
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch {
      res(null);
    }
  });
  return dbP;
}
async function idbGet(key: string): Promise<Bare | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((res) => {
    try {
      const r = d.transaction(OS).objectStore(OS).get(key);
      r.onsuccess = () => res(r.result as Bare | undefined);
      r.onerror = () => res(undefined);
    } catch {
      res(undefined);
    }
  });
}
async function idbPut(key: string, v: Bare): Promise<void> {
  const d = await db();
  if (!d) return;
  await new Promise<void>((res) => {
    try {
      const tx = d.transaction(OS, "readwrite");
      tx.objectStore(OS).put(v, key);
      tx.oncomplete = () => res();
      tx.onerror = () => res();
    } catch {
      res();
    }
  });
}

/** 쪽 하나의 단어·개념 지도: 남긴 것, 없으면 열린 PDF에서 새 엔진(lib/pdfm/read)으로 읽어 남긴다. 파일이 닫혔고 남긴 것도 없으면 null */
export function pageData(doc: string, n: number): Promise<Bare | null> {
  const key = keyOf(doc, n);
  const hit = mem.get(key);
  if (hit) return Promise.resolve(hit);
  const run = pending.get(key);
  if (run) return run;
  const p = (async () => {
    const have = await idbGet(key);
    if (have && Array.isArray(have.words)) {
      mem.set(key, have);
      return have;
    }
    const pdf = openPdfOf(doc);
    if (!pdf || n < 1 || n > pdf.numPages) return null;
    try {
      const r = await readPages({ doc: pdf, name: "", info: {}, picked: [n], pickNote: "" });
      const d = r[n];
      if (!d) return null;
      const { img: _img, ...bare } = d;
      void _img;
      mem.set(key, bare);
      await idbPut(key, bare);
      return bare;
    } catch {
      return null;
    }
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/** 이 쪽들을 지금 쓸 수 있나 (남긴 단어가 있거나 파일이 열려 있다) */
export async function pagesReady(doc: string, ns: number[]): Promise<boolean> {
  if (openPdfOf(doc)) return true;
  for (const n of ns) if (!(await pageData(doc, n))) return false;
  return true;
}

/** 편의 쪽들 (lib/pdfm Pages). img: 쪽 그림 주소를 붙인다 (대본 쓰기·조립 검사에는 필요 없다). 한 쪽이라도 못 구하면 null */
export async function episodePages(doc: string, ns: number[], img = true): Promise<Pages | null> {
  const out: Pages = {};
  for (const n of ns) {
    const d = await pageData(doc, n);
    if (!d) return null;
    let src = "";
    if (img) {
      const u = await hiresUrl(doc, n);
      if (!u) return null;
      src = u.url;
    }
    out[n] = { ...d, img: src };
  }
  return out;
}

/** 대본에서 n번째 퀴즈 (보기 2개 이상) */
export const quizzesOf = (sc: PdfmScript | { scenes?: unknown[] }): Scene[] => ((sc.scenes || []) as Scene[]).filter((s) => s && s.type === "quiz" && Array.isArray(s.choices) && s.choices.length >= 2);

// ───────── 예시 모드 (MOCK_AI=1): AI 없이 편 쪽의 원문 낱말로만 짠 대본 (개발용, 글은 모두 원문 그대로) ─────────
const range = (a: number[]) => `${a[0]}-${a[a.length - 1]}`;
export function mockScript(pages: Pages, ns: number[]): PdfmScript {
  const scenes: Scene[] = [];
  let quiz: Scene | null = null;
  for (const n of ns) {
    const d = pages[n];
    if (!d) continue;
    const side = new Set(d.side || []);
    // 본문 낱말 30개: 첫 ★(없으면 첫 개념) 자리부터
    const c = (d.concepts || []).find((x) => x.star && x.ids.length) || (d.concepts || []).find((x) => x.kind !== "heading" && x.ids.length);
    const from = c ? c.ids[0] : 0;
    const ids: number[] = [];
    for (let i = from; i < d.words.length && ids.length < 30; i++) if (!side.has(i)) ids.push(i);
    if (ids.length < 9) continue;
    const parts = [ids.slice(0, 10), ids.slice(10, 20), ids.slice(20, 30)].filter((x) => x.length >= 3);
    const txt = (a: number[]) => a.map((i) => d.words[i][4]).join(" ").slice(0, 22);
    if (!scenes.length) scenes.push({ type: "intro", p: n, focus: [range(parts[0])], hook: "예시 모드예요. 원문 자리를 차례로 짚어 볼게요", label: "오늘 볼 자리" });
    scenes.push({ type: "rewrite", p: n, ids: [range(ids)], lines: parts.map((a) => ({ ids: [range(a)], plain: txt(a) })), say: "원문을 한 줄씩 따라가요" });
    const w = parts[0].map((i) => d.words[i][4]).find((x) => /[가-힣A-Za-z]{2,}/.test(x));
    if (!quiz && w) quiz = { type: "quiz", q: "방금 짚은 첫 줄에 나온 낱말은 무엇일까요?", choices: [w.replace(/[^가-힣A-Za-z0-9]/g, ""), "보기 없음", "모두 아님"], answer: 0, why: "첫 줄 원문에 그대로 있어요", hint: { p: n, ids: [range(parts[0])] } };
  }
  if (quiz) scenes.push(quiz);
  return { title: "예시 편", scenes };
}

/** 대본의 번호 목록(수, "12-16" 범위) → 쪽 단어 (곁글 번호는 건너뛴다). 퀴즈 카드 힌트 자르기에 쓴다 */
export function wordsAt(d: Omit<PageData, "img">, list: unknown): PageData["words"] {
  const side = new Set(d.side || []);
  const out: PageData["words"] = [];
  for (const x of Array.isArray(list) ? list : [list]) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(String(x ?? ""));
    if (!m) continue;
    const a = +m[1], b = m[2] ? +m[2] : a;
    for (let i = a; i <= Math.min(b, a + 400); i++) if (d.words[i] && !side.has(i)) out.push(d.words[i]);
  }
  return out;
}
