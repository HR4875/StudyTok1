"use client";
// 같은 범위 새 문제: 영상 없이 확인 문제만 더 만든 묶음과 푼 기록. 이 기기의 localStorage에만 둔다.
// 한 번 만들 때마다 묶음 하나(보통 6문제)가 생기고, 주소 #q-<시리즈>-<묶음 번호>로 푼다.
import { useSyncExternalStore } from "react";
import type { Quiz } from "./core";

export interface MoreQ extends Quiz {
  /** 이 문제가 다루는 편 */
  k: number;
  /** 맞혔는지 (아직 안 풀었으면 없음) */
  got?: boolean;
}
export interface MoreSet {
  at: number;
  qs: MoreQ[];
}

const KEY = "film.more";
/**
 * 새 문제도 오답노트와 간격 복습에 들어간다. 그 기록은 편 번호(k)로 묶이므로, 새 문제는 편 번호와 겹치지 않는
 * 100 이상의 번호를 쓴다: 100 + 묶음 번호×10 + 묶음 안 순서 (묶음은 90개까지, 한 묶음은 10문제까지).
 */
export const MORE_BASE = 100;
const MAX_SETS = 90;
export const moreKey = (set: number, m: number): number => MORE_BASE + set * 10 + m;
export const isMoreKey = (k: number): boolean => k >= MORE_BASE;
const moreAt = (k: number) => ({ set: Math.floor((k - MORE_BASE) / 10), m: (k - MORE_BASE) % 10 });
const SID = /^[a-z0-9]{1,24}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

function cleanQ(v: unknown): MoreQ | null {
  if (!isObj(v) || !Array.isArray(v.choices)) return null;
  const choices = v.choices.map((c) => str(c, 120)).filter(Boolean).slice(0, 5);
  const answer = Math.floor(Number(v.answer));
  const q = str(v.q, 300);
  if (!q || choices.length < 2 || !(answer >= 0 && answer < choices.length)) return null;
  const k = Math.max(1, Math.floor(Number(v.k)) || 1);
  return { k, q, choices, answer, ...(typeof v.why === "string" ? { why: str(v.why, 300) } : {}), ...(typeof v.got === "boolean" ? { got: v.got } : {}) };
}
function clean(v: unknown): Record<string, MoreSet[]> {
  const out: Record<string, MoreSet[]> = {};
  if (!isObj(v)) return out;
  for (const [sid, sets] of Object.entries(v)) {
    if (!SID.test(sid) || !Array.isArray(sets)) continue;
    const ok = sets.flatMap((s) => {
      if (!isObj(s) || !Array.isArray(s.qs)) return [];
      const qs = s.qs.map(cleanQ).filter((q): q is MoreQ => !!q);
      return qs.length ? [{ at: Number(s.at) || 0, qs }] : [];
    });
    if (ok.length) out[sid] = ok.slice(0, MAX_SETS);
  }
  return out;
}

let st: Record<string, MoreSet[]> | null = null;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version++;
  listeners.forEach((fn) => fn());
};
function load(): Record<string, MoreSet[]> {
  if (st) return st;
  let raw: unknown = null;
  try {
    const s = window.localStorage.getItem(KEY);
    raw = s ? (JSON.parse(s) as unknown) : null;
  } catch {
    raw = null;
  }
  st = clean(raw);
  try {
    window.addEventListener("storage", (e) => {
      if (e.key !== KEY) return;
      st = null;
      emit();
    });
  } catch {
    /* 창이 없는 곳 */
  }
  return st;
}
function save(next: Record<string, MoreSet[]>): void {
  st = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* 저장이 막혔다: 이번에 연 동안만 기억한다 */
  }
  emit();
}

export function useMore(): number {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => version,
    () => 0,
  );
}

export const moreSets = (sid: string): MoreSet[] => load()[sid] || [];
export const moreSet = (sid: string, i: number): MoreSet | null => moreSets(sid)[i] ?? null;
/** 아직 다 풀지 않은 마지막 묶음의 번호 (없으면 -1) */
export function openSetOf(sid: string): number {
  const sets = moreSets(sid);
  for (let i = sets.length - 1; i >= 0; i--) if (sets[i].qs.some((q) => q.got === undefined)) return i;
  return -1;
}
/** 새로 만든 묶음을 더하고 그 번호를 돌려준다 */
export function addMoreSet(sid: string, qs: MoreQ[]): number {
  const all = { ...load() };
  if ((all[sid] || []).length >= MAX_SETS) return -1;
  const sets = [...(all[sid] || []), { at: Date.now(), qs: qs.slice(0, 10) }];
  all[sid] = sets;
  save(all);
  return sets.length - 1;
}
export function answerMore(sid: string, i: number, j: number, got: boolean): void {
  const all = { ...load() };
  const sets = (all[sid] || []).slice();
  const s = sets[i];
  if (!s || !s.qs[j]) return;
  sets[i] = { ...s, qs: s.qs.map((q, n) => (n === j ? { ...q, got } : q)) };
  all[sid] = sets;
  save(all);
}
/** 이 시리즈에서 지금까지 낸 새 문제의 질문 글 (겹치지 않게 보낸다) */
export const moreAsked = (sid: string): string[] => moreSets(sid).flatMap((s) => s.qs.map((q) => q.q));
/** 지금까지 푼 새 문제 수와 맞힌 수 */
export function moreScore(sid: string): { done: number; got: number; all: number } {
  const qs = moreSets(sid).flatMap((s) => s.qs);
  const done = qs.filter((q) => q.got !== undefined);
  return { done: done.length, got: done.filter((q) => q.got).length, all: qs.length };
}

/** 오답노트·복습 번호(100 이상)로 새 문제 하나 */
export function moreQ(sid: string, k: number): MoreQ | null {
  if (!isMoreKey(k)) return null;
  const { set, m } = moreAt(k);
  return moreSet(sid, set)?.qs[m] ?? null;
}
export function answerMoreKey(sid: string, k: number, got: boolean): void {
  if (!isMoreKey(k)) return;
  const { set, m } = moreAt(k);
  answerMore(sid, set, m, got);
}
/** 틀린 채로 남은 새 문제 (오답노트 번호) */
export const moreWrongKs = (sid: string): number[] => moreSets(sid).flatMap((s, i) => s.qs.flatMap((q, m) => (q.got === false ? [moreKey(i, m)] : [])));
