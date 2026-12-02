"use client";
// 원본 PDF 모션그래픽: 만든 영상(쪽 그림 + 대본)을 이 기기의 IndexedDB에 둔다. 목록 요약은 localStorage에 둬서 홈이 바로 그린다.
// 만들기 진행 상태(job)와 디버그 기록도 여기서 관리한다. 비용·시간은 디버그 창에만 보인다.
import { useSyncExternalStore } from "react";
import type { MakeStats, PdfmScript, Pages, Video } from "./types";

export interface Summary {
  id: string;
  title: string;
  file: string;
  pages: number[];
  created: number;
  quiz?: { right: number; total: number };
  done?: boolean;
}

const LIST_KEY = "st.pdfm.list";
const DB = "studytok-pdfm";
const OS = "videos";

let ver = 0;
const subs = new Set<() => void>();
const bump = () => {
  ver++;
  subs.forEach((f) => f());
};
export function usePdfm(): number {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => ver,
    () => 0,
  );
}

let list: Summary[] | null = null;
export function listVideos(): Summary[] {
  if (!list) {
    try {
      list = JSON.parse(localStorage.getItem(LIST_KEY) || "[]");
    } catch {
      list = [];
    }
  }
  return list!;
}
function saveList(l: Summary[]) {
  list = l;
  try {
    localStorage.setItem(LIST_KEY, JSON.stringify(l));
  } catch {
    /* storage blocked: keep in memory */
  }
  bump();
}

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const mem = new Map<string, Video>();
async function put(v: Video) {
  mem.set(v.id, v);
  try {
    const d = await db();
    await new Promise<void>((res, rej) => {
      const tx = d.transaction(OS, "readwrite");
      tx.objectStore(OS).put(v, v.id);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } catch {
    /* IndexedDB blocked (private window): the video lives until the tab closes */
  }
}
export async function getVideo(id: string): Promise<Video | null> {
  if (mem.has(id)) return mem.get(id)!;
  try {
    const d = await db();
    const v = await new Promise<Video | undefined>((res, rej) => {
      const r = d.transaction(OS).objectStore(OS).get(id);
      r.onsuccess = () => res(r.result as Video | undefined);
      r.onerror = () => rej(r.error);
    });
    if (v) mem.set(id, v);
    return v ?? null;
  } catch {
    return null;
  }
}

export async function saveVideo(v: Omit<Video, "id" | "created">): Promise<string> {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const full: Video = { ...v, id, created: Date.now() };
  await put(full);
  saveList([{ id, title: v.script.title || v.file, file: v.file, pages: Object.keys(v.pages).map(Number), created: full.created }, ...listVideos()].slice(0, 30));
  return id;
}

/** 다 본 뒤 결과를 남긴다 (홈의 이어보기·내 숏폼 줄에 쓰인다) */
export function markResult(id: string, quiz: { right: number; total: number }, done: boolean) {
  if (id === "ex") {
    exResult = { quiz, done };
    bump();
    return;
  }
  saveList(listVideos().map((s) => (s.id === id ? { ...s, quiz, done: s.done || done } : s)));
}
let exResult: { quiz: { right: number; total: number }; done: boolean } | null = null;
export const exampleResult = () => exResult;

// ---------- 예시: 9강 EOQ (AI 없이 바로) ----------
let examplePages: Promise<Pages> | null = null;
export function loadExamplePages(): Promise<Pages> {
  examplePages ??= fetch("/pdfm/eoq9-pages.json").then((r) => {
    if (!r.ok) throw new Error("예시 쪽 " + r.status);
    return r.json();
  });
  return examplePages;
}

// ---------- 만들기 진행 상태 ----------
export type Stage = "read" | "pick" | "write" | "build" | "done" | "error";
export interface Job {
  stage: Stage;
  file: string;
  /** 읽은 쪽 / 전체 쪽 */
  read: [number, number];
  picked: number[];
  t0: number;
  tWrite?: number;
  chars?: number;
  id?: string;
  err?: string;
  errCode?: string;
}
let job: Job | null = null;
const jsubs = new Set<() => void>();
export function setJob(j: Job | null) {
  job = j;
  jsubs.forEach((f) => f());
}
export const getJob = () => job;
export function useJob(): Job | null {
  return useSyncExternalStore(
    (f) => {
      jsubs.add(f);
      return () => jsubs.delete(f);
    },
    () => job,
    () => null,
  );
}

// ---------- 디버그 ----------
export interface DebugLog {
  at: number;
  stats?: MakeStats;
  script?: PdfmScript;
  note?: string;
  /** 시리즈(여러 편) 만들기의 예상 비용 줄. 사용자 화면에서 뺐다 */
  seriesCost?: string;
}
const DBG_KEY = "st.debug.last";
let dbg: DebugLog | null = null;
export function setDebug(p: Partial<DebugLog>) {
  dbg = { ...getDebug(), ...p, at: Date.now() };
  try {
    sessionStorage.setItem(DBG_KEY, JSON.stringify(dbg));
  } catch {
    /* storage blocked */
  }
  bump();
}
export function getDebug(): DebugLog {
  if (!dbg) {
    try {
      dbg = JSON.parse(sessionStorage.getItem(DBG_KEY) || "null");
    } catch {
      dbg = null;
    }
    dbg ??= { at: 0 };
  }
  return dbg!;
}

export function debugOn(): boolean {
  try {
    const q = new URLSearchParams(location.search).get("debug");
    if (q === "1") localStorage.setItem("st.debug", "1");
    else if (q === "0") localStorage.removeItem("st.debug");
    return q === "1" || localStorage.getItem("st.debug") === "1";
  } catch {
    return false;
  }
}
