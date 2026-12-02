"use client";
// 만들기 진행의 단 하나의 출처 (design-final §4.1). gen.ts가 실제 일(읽기, 목록, 지도, 편)이 끝날 때마다 알리고,
// 만들기 화면의 단계 표시와 기다리는 동안의 게임(WP9 러너)이 이것만 읽는다.
// 규칙: pct는 줄지 않는다. 다 끝나기 전에는 92%에서 멈춘다.
import { useSyncExternalStore } from "react";

export type Stage = "idle" | "read" | "inventory" | "map" | "short1" | "rest" | "done" | "paused" | "error";

/** 단계별 무게 (합 100) */
export const STAGE_WEIGHT: Record<"read" | "inventory" | "map" | "short1" | "rest", number> = { read: 5, inventory: 25, map: 10, short1: 25, rest: 35 };
const ORDER = ["read", "inventory", "map", "short1", "rest"] as const;
type Work = (typeof ORDER)[number];
const HOLD = 92;

export interface Progress {
  stage: Stage;
  /** 0..100, 줄지 않는다 */
  pct: number;
  /** 볼 수 있게 된 편 수 */
  readyShorts: number;
  /** 계획된 편 수 (지도가 끝나기 전에는 0) */
  totalShorts: number;
  /** 지금까지 찾은 핵심 개념(ITEM) 수 */
  items: number;
  /** 게임에 쓸 개념 이름들 (목록의 ITEM, 지도의 TERM) */
  terms: string[];
  /** 만드는 시리즈 id (지도가 끝난 뒤) */
  sid: string;
  /** 지금 하는 일 한 줄 */
  message: string;
  /** 시작한 시각 (Date.now). 0이면 아직 시작 전 */
  t0: number;
  /** 지금까지 쓴 AI 비용(달러) */
  usd: number;
  /** 예산 때문에 멈춘 뒤 남은 편 수 */
  left: number;
}

const IDLE: Progress = { stage: "idle", pct: 0, readyShorts: 0, totalShorts: 0, items: 0, terms: [], sid: "", message: "", t0: 0, usd: 0, left: 0 };
let cur: Progress = IDLE;
/** 단계 안의 진행 (0..1) */
const frac: Record<Work, number> = { read: 0, inventory: 0, map: 0, short1: 0, rest: 0 };
const listeners = new Set<() => void>();
const readyFns = new Set<(sid: string, k: number) => void>();

function emit(patch: Partial<Progress>): void {
  const next = { ...cur, ...patch };
  const raw = ORDER.reduce((a, s) => a + STAGE_WEIGHT[s] * Math.min(1, Math.max(0, frac[s])), 0);
  const cap = next.stage === "done" ? 100 : HOLD;
  next.pct = Math.max(cur.pct, Math.min(cap, Math.round(raw)));
  if (next.stage === "done") next.pct = 100;
  cur = next;
  listeners.forEach((fn) => fn());
}

/** 새 만들기를 시작한다 (앞 진행은 지운다) */
export function startProgress(message = "자료를 읽고 있어요"): void {
  for (const s of ORDER) frac[s] = 0;
  cur = { ...IDLE, stage: "read", t0: Date.now(), message };
  emit({});
}

/** 한 단계의 진행을 알린다. f는 그 단계 안의 0..1. 앞 단계들은 다 끝난 것으로 본다 */
export function stepProgress(stage: Work, f: number, message?: string): void {
  const i = ORDER.indexOf(stage);
  ORDER.forEach((s, j) => {
    if (j < i) frac[s] = 1;
  });
  frac[stage] = Math.max(frac[stage], f);
  const later = ORDER.indexOf(cur.stage as Work) > i;
  emit({ ...(later || cur.stage === "paused" ? {} : { stage }), ...(message ? { message } : {}) });
}

/** 찾은 개념 수와 이름을 더한다 (목록이 묶음마다 오면서 늘어난다) */
export function addTerms(items: number, terms: string[]): void {
  const seen = new Set(cur.terms);
  const add = terms.map((t) => t.trim()).filter((t) => t && !seen.has(t) && seen.add(t));
  emit({ items: cur.items + items, terms: add.length ? [...cur.terms, ...add].slice(0, 120) : cur.terms });
}

/** 지도가 끝났다: 시리즈 id와 편 수 */
export function setSeries(sid: string, totalShorts: number): void {
  emit({ sid, totalShorts });
}

/** 한 편을 볼 수 있게 됐다 */
export function shortReady(sid: string, k: number): void {
  const ready = cur.readyShorts + 1;
  const total = Math.max(1, cur.totalShorts);
  frac.short1 = 1;
  frac.rest = total > 1 ? (ready - 1) / (total - 1) : 1;
  emit({ readyShorts: ready, stage: cur.stage === "paused" ? "paused" : ready >= total ? cur.stage : "rest" });
  readyFns.forEach((fn) => fn(sid, k));
}

export function addUsd(usd: number): void {
  if (usd > 0) emit({ usd: Math.round((cur.usd + usd) * 1e6) / 1e6 });
}

/** 예산 때문에 멈췄다 (left편은 눌러서 만든다) */
export const pauseProgress = (left: number, message: string): void => emit({ stage: "paused", left, message });
export const doneProgress = (message = "다 만들었어요"): void => emit({ stage: "done", left: 0, message });
export const failProgress = (message: string): void => emit({ stage: "error", message });
export const resetProgress = (): void => {
  for (const s of ORDER) frac[s] = 0;
  cur = IDLE;
  listeners.forEach((fn) => fn());
};

export const getProgress = (): Progress => cur;
/** 진행 중인지 (끝났거나 멈췄거나 실패했으면 false) */
export const running = (p: Progress = cur): boolean => p.stage !== "idle" && p.stage !== "done" && p.stage !== "paused" && p.stage !== "error";

export function subscribeProgress(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** 한 편이 준비될 때마다 (토스트 "1편 준비됐어요 · 보기"). 게임을 멈추지 않는다 */
export function onShortReady(fn: (sid: string, k: number) => void): () => void {
  readyFns.add(fn);
  return () => {
    readyFns.delete(fn);
  };
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribeProgress, () => cur, () => IDLE);
}
