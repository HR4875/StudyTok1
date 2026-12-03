"use client";
// 원문 쪽 그림과 쪽 정보를 이 기기에 둔다 (design-final §2.1, §2.5, WP5).
// - 그림 쪽과 깨진 수식 쪽은 파일을 고른 뒤 쉬는 틈에 한 쪽씩 그려 IndexedDB에 넣는다. AI에게 보내는 그림과 "원문 보기"가 같은 그림을 쓴다.
// - 글 쪽은 원문 보기를 열 때 그린다 (파일이 아직 열려 있을 때만).
// - 화면에는 object URL로 보여 주고, 다른 파일을 고르면 앞 파일의 URL은 놓아 준다.
// IndexedDB가 막힌 브라우저(사생활 보호 창 등)에서는 이번에 연 동안만 기억한다.
import { idle, renderPageBlob, type PageBox, type PageInfo, type PageText } from "../pdf";
import type { Ledger } from "./ledger";
import type { PageKind } from "./types";

type PdfDoc = import("pdfjs-dist").PDFDocumentProxy;

/** AI에게 보내는 그림의 긴 변 (A4 가로 1024×724 = 962 vision tokens) */
export const PAGE_PX = 1024;
export const PAGE_Q = 0.7;

/** 시리즈와 함께 남기는 쪽 정보 (글 조각 없이) */
export interface PageMeta {
  n: number;
  kind: PageKind;
  chars: number;
  ops: number;
}

interface DocMeta {
  doc: string;
  pages: PageMeta[];
  /** 쪽 번호 → 글 조각과 자리 */
  texts: Record<number, PageText[]>;
  at: number;
}

interface PageImg {
  blob: Blob;
  w: number;
  h: number;
}

// ---------- IndexedDB ----------
const DB = "studytok-pages";
const IMG = "img";
const META = "meta";
let dbP: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbP) return dbP;
  dbP = new Promise<IDBDatabase | null>((done) => {
    try {
      if (typeof indexedDB === "undefined") return done(null);
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IMG)) db.createObjectStore(IMG);
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      req.onblocked = () => done(null);
    } catch {
      done(null);
    }
  });
  return dbP;
}

async function idbGet<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise<T | undefined>((done) => {
    try {
      const req = db.transaction(store, "readonly").objectStore(store).get(key);
      req.onsuccess = () => done(req.result as T | undefined);
      req.onerror = () => done(undefined);
    } catch {
      done(undefined);
    }
  });
}

async function idbPut(store: string, key: string, value: unknown): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((done) => {
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value, key);
      tx.oncomplete = () => done();
      tx.onerror = () => done();
      tx.onabort = () => done();
    } catch {
      done(); // 꽉 찼거나 막혔다: 이번에 연 동안의 기억(mem)으로 버틴다
    }
  });
}

// ---------- 이번에 연 동안의 기억 ----------
const imgKey = (doc: string, n: number) => `${doc}:${n}`;
const mem = new Map<string, PageImg>();
const urls = new Map<string, string>();
const metas = new Map<string, DocMeta>();
/** 그리는 중인 쪽 (같은 쪽을 두 번 그리지 않게) */
const pending = new Map<string, Promise<PageImg | null>>();

/** 지금 열려 있는 PDF (글 쪽을 원문 보기에서 그릴 때 쓴다) */
let open: { doc: string; pdf: PdfDoc } | null = null;
/** 다른 파일을 고르면 앞 파일의 쉬는 틈 그리기를 멈춘다 */
let runSeq = 0;

/** 고른 PDF를 열어 둔다. 앞 파일은 닫고, 그 파일의 화면용 URL도 놓아 준다 (그림은 IndexedDB에 남는다). */
export function setOpenDoc(doc: string, pdf: PdfDoc): void {
  if (open && open.pdf !== pdf) {
    const old = open;
    for (const [k, u] of urls) if (k.startsWith(old.doc + ":")) {
      URL.revokeObjectURL(u);
      urls.delete(k);
    }
    void old.pdf.destroy();
  }
  open = { doc, pdf };
  runSeq++;
}
export const openDocId = (): string => open?.doc ?? "";
/** 열려 있는 PDF (원본 PDF 모션그래픽 시리즈가 쪽 단어·개념 지도를 새 엔진으로 읽을 때). 다른 파일이면 null */
export const openPdfOf = (doc: string): PdfDoc | null => (open && open.doc === doc ? open.pdf : null);

/** 쪽 분류를 남긴다 (시리즈를 다시 열었을 때 원문 보기의 글 찾기에 쓴다) */
/** IndexedDB에서 꺼낸 그림을 쓸 수 있는 Blob으로. 아이폰 Safari는 저장해 둔 Blob이 다시 열면 읽히지 않을 때가 있어
 *  (그러면 그 주소의 그림이 물음표로 깨진다), 바이트를 한 번 읽어 새 Blob으로 만든다. 읽지 못하면 없는 것으로 본다. */
async function liveImg(v: PageImg | undefined | null): Promise<PageImg | null> {
  if (!v || !(v.blob instanceof Blob)) return null;
  try {
    const buf = await v.blob.arrayBuffer();
    if (!buf.byteLength) return null;
    return { ...v, blob: new Blob([buf], { type: v.blob.type || "image/jpeg" }) };
  } catch {
    return null;
  }
}

export async function putMeta(doc: string, pages: PageInfo[]): Promise<void> {
  const meta: DocMeta = { doc, pages: pages.map(metaOf), texts: Object.fromEntries(pages.map((p) => [p.n, p.texts])), at: Date.now() };
  metas.set(doc, meta);
  await idbPut(META, doc, meta);
}
export const metaOf = (p: PageInfo): PageMeta => ({ n: p.n, kind: p.kind, chars: p.chars, ops: p.ops });

async function getMeta(doc: string): Promise<DocMeta | undefined> {
  const hit = metas.get(doc);
  if (hit) return hit;
  const v = await idbGet<DocMeta>(META, doc);
  if (v && Array.isArray(v.pages)) metas.set(doc, v);
  return v;
}

/** 쪽마다 글 조각의 상자 (점검 C2s의 textBoxes) */
export async function textBoxesOf(doc: string): Promise<Record<number, PageBox[]>> {
  const m = await getMeta(doc);
  if (!m) return {};
  return Object.fromEntries(Object.entries(m.texts).map(([n, ts]) => [Number(n), ts.map((t) => t.b)]));
}

async function getImg(doc: string, n: number): Promise<PageImg | null> {
  const key = imgKey(doc, n);
  const hit = mem.get(key);
  if (hit) return hit;
  const v = await liveImg(await idbGet<PageImg>(IMG, key));
  if (v) {
    mem.set(key, v);
    return v;
  }
  return null;
}

/** 쪽 그림을 꺼내고, 없으면 열린 파일에서 그려 남긴다. 파일이 닫혔고 남긴 그림도 없으면 null */
export function ensurePage(doc: string, n: number): Promise<PageImg | null> {
  const key = imgKey(doc, n);
  const run = pending.get(key);
  if (run) return run;
  const p = (async () => {
    const have = await getImg(doc, n);
    if (have) return have;
    if (!open || open.doc !== doc || n < 1 || n > open.pdf.numPages) return null;
    try {
      const r = await renderPageBlob(open.pdf, n, PAGE_PX, PAGE_Q);
      mem.set(key, r);
      await idbPut(IMG, key, r);
      return r;
    } catch {
      return null;
    }
  })().finally(() => pending.delete(key));
  pending.set(key, p);
  return p;
}

/** 쪽마다 글 조각과 자리 (원본 PDF 모션그래픽이 단어를 잘라 올릴 때 쓴다) */
export async function pageTextsOf(doc: string): Promise<Record<number, PageText[]>> {
  const m = await getMeta(doc);
  return m ? m.texts : {};
}

/** 원본 PDF 모션그래픽용 큰 쪽 그림 (긴 변 2000px): 공식을 2배 넘게 키워도 또렷하게. 파일이 닫혔으면 보통 그림으로 */
const HI_PX = 2000;
export async function hiresUrl(doc: string, n: number): Promise<{ url: string; w: number; h: number } | null> {
  const key = "hi:" + imgKey(doc, n);
  const u = urls.get(key);
  const m0 = mem.get(key);
  if (u && m0) return { url: u, w: m0.w, h: m0.h };
  let img = m0 ?? null;
  if (!img) {
    img = await liveImg(await idbGet<PageImg>(IMG, key));
  }
  if (!img && open && open.doc === doc && n >= 1 && n <= open.pdf.numPages) {
    try {
      img = await renderPageBlob(open.pdf, n, HI_PX, 0.82);
      await idbPut(IMG, key, img);
    } catch {
      img = null;
    }
  }
  if (!img) return pageUrl(doc, n);
  mem.set(key, img);
  const url = URL.createObjectURL(img.blob);
  urls.set(key, url);
  return { url, w: img.w, h: img.h };
}

/** 화면에 띄울 주소 (object URL). 그림이 없으면 null */
export async function pageUrl(doc: string, n: number): Promise<{ url: string; w: number; h: number } | null> {
  const img = await ensurePage(doc, n);
  if (!img) return null;
  const key = imgKey(doc, n);
  let url = urls.get(key);
  if (!url) {
    url = URL.createObjectURL(img.blob);
    urls.set(key, url);
  }
  return { url, w: img.w, h: img.h };
}

/** AI에게 보낼 그림 (base64, data: 머리 없이) */
export async function pageBase64(doc: string, n: number): Promise<string | null> {
  const img = await ensurePage(doc, n);
  if (!img) return null;
  const buf = new Uint8Array(await img.blob.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** 그림으로 보내는 쪽: 그림 쪽과 깨진 수식 쪽 */
export const needsImage = (p: { kind: PageKind }): boolean => p.kind === "figure" || p.kind === "formula";

/** 그릴 쪽들의 진행 (gen.ts가 기다린다) */
const renders = new Map<string, { want: number[]; done: Set<number>; whenDone: Promise<void> }>();

/**
 * 그림 쪽과 깨진 수식 쪽을 쉬는 틈에 한 쪽씩 그린다 (파일을 고른 직후 시작한다). 다른 파일을 고르면 멈춘다.
 * 이미 남겨 둔 쪽은 다시 그리지 않는다.
 */
export function prerender(doc: string, ns: number[], onEach?: (done: number, total: number) => void): Promise<void> {
  const seq = runSeq;
  const state = { want: ns.slice(), done: new Set<number>(), whenDone: Promise.resolve() };
  state.whenDone = (async () => {
    for (const n of ns) {
      if (seq !== runSeq) return;
      await idle();
      await ensurePage(doc, n);
      state.done.add(n);
      onEach?.(state.done.size, ns.length);
    }
  })();
  renders.set(doc, state);
  return state.whenDone;
}

/** 쉬는 틈 그리기의 진행 (0..1). 시작하지 않았으면 1 */
export function renderProgress(doc: string): number {
  const r = renders.get(doc);
  return r && r.want.length ? r.done.size / r.want.length : 1;
}
/** 쉬는 틈 그리기가 끝날 때까지 기다린다 */
export const renderDone = (doc: string): Promise<void> => renders.get(doc)?.whenDone ?? Promise.resolve();

// ---------- 원문 보기의 상자 찾기 ----------

export interface Found {
  /** 쪽 안의 상자 (0..1). 없으면 쪽 전체를 보여 준다 */
  box: PageBox | null;
  /** item: ITEM의 box=, text: 글 찾기(find=), none: 찾지 못함 */
  how: "item" | "text" | "none";
}

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 원문 보기에서 노랗게 칠할 상자 (§2.5). item이 있으면 그 ITEM의 box를 쓴다 (그 쪽의 ITEM일 때만).
 * 없으면 find 글을 그 쪽의 글 조각에서 찾는다. 수식 쪽은 글자가 깨져 있어 글 찾기를 "찾았다"고 하지 않는다.
 */
export async function findBox(o: { doc?: string; page: number; ledger?: Ledger | null; item?: string; find?: string; kind?: PageKind }): Promise<Found> {
  const it = o.item && o.ledger ? o.ledger.items.find((x) => x.id === o.item) : undefined;
  if (it && it.box && (it.page === o.page || it.pages.includes(o.page))) return { box: it.box, how: "item" };
  const want = o.find ? norm(o.find) : "";
  if (!want || !o.doc) return { box: null, how: "none" };
  const m = await getMeta(o.doc);
  const kind = o.kind ?? m?.pages.find((p) => p.n === o.page)?.kind;
  if (!m || kind === "formula") return { box: null, how: "none" };
  const ts = m.texts[o.page] || [];
  // 글 조각을 이어 붙인 뒤 찾고, 걸친 조각들의 상자를 합친다
  let joined = "";
  const at: number[] = [];
  ts.forEach((t, i) => {
    for (const ch of norm(t.s)) {
      joined += ch;
      at.push(i);
    }
  });
  const pos = joined.indexOf(want.slice(0, 40));
  if (pos < 0) return { box: null, how: "none" };
  const hit = new Set(at.slice(pos, pos + Math.min(40, want.length)));
  const bs = [...hit].map((i) => ts[i].b);
  const box: PageBox = [Math.min(...bs.map((b) => b[0])), Math.min(...bs.map((b) => b[1])), Math.max(...bs.map((b) => b[2])), Math.max(...bs.map((b) => b[3]))];
  return { box, how: "text" };
}

/** 남긴 쪽 정보 (시리즈를 다시 열었을 때 쪽 분류와 쪽 글을 되찾는다). 없으면 null */
export async function docPages(doc: string): Promise<{ kinds: PageMeta[]; text: Record<number, string> } | null> {
  const m = await getMeta(doc);
  if (!m) return null;
  return { kinds: m.pages, text: Object.fromEntries(Object.entries(m.texts).map(([n, ts]) => [Number(n), ts.map((t) => t.s).join(" ").replace(/\s+/g, " ").trim()])) };
}

/** 이 쪽이 어떤 쪽인지 (남긴 쪽 정보에서) */
export async function kindOf(doc: string, n: number): Promise<PageKind | undefined> {
  return (await getMeta(doc))?.pages.find((p) => p.n === n)?.kind;
}
