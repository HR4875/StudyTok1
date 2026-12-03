"use client";
// 공부 기록: 이어보기(보던 편), 간격 복습(기본 1·3·7일, 횟수는 사용자가 고른다), 시연용 가상 날짜. 기존 앱(PR 9)의 규칙을 그대로 옮겼다.
// 이 기기의 localStorage에만 둔다. 저장이 막힌 브라우저에서도 이번에 연 동안은 그대로 동작한다.
import { isDemo } from "@/lib/demo";
import { useSyncExternalStore } from "react";
import { examGaps, requeue } from "./grade";

/** 복습 간격(일): 처음 풀고 1일 뒤, 맞히면 3일 뒤, 또 맞히면 7일 뒤, 14일 뒤. 고른 횟수만큼 맞히면 졸업 */
export const REVIEW_STEPS = [1, 3, 7, 14] as const;
/** 복습 횟수 고르기 (11/27 기획): 1회(1일) · 2회(1·3일) · 3회(1·3·7일, 기본) · 4회(1·3·7·14일) */
export const REVIEW_COUNTS = [1, 2, 3, 4] as const;
export const DEFAULT_REVIEW_COUNT = 3;

export interface Progress {
  k: number;
  at: number;
  /** 끝 화면까지 봤다 */
  done?: boolean;
}
export interface Review {
  sid: string;
  k: number;
  /** REVIEW_STEPS의 몇 번째 간격을 기다리는 중인지 (0부터) */
  step: number;
  due: number;
  graduated?: boolean;
}
interface Study {
  progress: Record<string, Progress>;
  review: Record<string, Review>;
  /** 간격 복습 켜짐 (기본 켜짐) */
  spaced: boolean;
  /** 첫 복습 안내를 봤다 */
  intro: boolean;
  /** 시연용 가상 날짜: 오늘에서 며칠 뒤로 보냈는지 */
  clock: number;
  /** 복습 횟수 (1~4, 기본 3 = 1·3·7일) */
  count: number;
  /** v2: 오개념(Mis.id)마다 걸린 횟수 */
  mis: Record<string, number>;
  /** v2: 시험 날짜 (그날 0시, ms). 0이면 정하지 않음 */
  exam: number;
}

const KEY = "film.study";
const SHORT_KEY = /^[a-z0-9]{1,24}-\d{1,3}$/;
const SID = /^[a-z0-9]{1,24}$/;
const MIS_ID = /^M[-\w]{1,40}$/;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

function clean(v: unknown): Study {
  const out: Study = { progress: {}, review: {}, spaced: true, intro: false, clock: 0, count: DEFAULT_REVIEW_COUNT, mis: {}, exam: 0 };
  if (!isObj(v)) return out;
  if (isObj(v.progress))
    for (const [sid, p] of Object.entries(v.progress)) if (SID.test(sid) && isObj(p) && n(p.k) >= 1) out.progress[sid] = { k: Math.floor(n(p.k)), at: n(p.at), done: p.done === true || undefined };
  if (isObj(v.review))
    for (const [key, r] of Object.entries(v.review))
      if (SHORT_KEY.test(key) && isObj(r) && typeof r.sid === "string") out.review[key] = { sid: r.sid, k: Math.floor(n(r.k)), step: Math.min(REVIEW_STEPS.length - 1, Math.max(0, Math.floor(n(r.step)))), due: n(r.due), graduated: r.graduated === true || undefined };
  out.spaced = v.spaced !== false;
  out.intro = v.intro === true;
  out.clock = Math.min(60, Math.max(0, Math.floor(n(v.clock))));
  const c = Math.floor(n(v.count));
  out.count = c >= 1 && c <= REVIEW_STEPS.length ? c : DEFAULT_REVIEW_COUNT;
  if (isObj(v.mis)) for (const [id, c2] of Object.entries(v.mis)) if (MIS_ID.test(id) && n(c2) >= 1) out.mis[id] = Math.min(9999, Math.floor(n(c2)));
  out.exam = Math.max(0, n(v.exam));
  return out;
}

let st: Study | null = null;
let version = 0;
const listeners = new Set<() => void>();
function load(): Study {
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
      version++;
      listeners.forEach((fn) => fn());
    });
  } catch {
    /* 창이 없는 곳 */
  }
  return st;
}
function save(patch: Partial<Study>): void {
  st = { ...load(), ...patch };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(st));
  } catch {
    /* 저장이 막혔다: 이번에 연 동안만 기억한다 */
  }
  version++;
  listeners.forEach((fn) => fn());
}

export function useStudy(): number {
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

// ---------- 시계 (시연용 가상 날짜) ----------
const DAY = 86400000;
/** 시연 모드(?demo=1)에서만 날짜 이동이 적용된다 */
export const clockDays = (): number => (isDemo() ? load().clock : 0);
export const now = (): number => Date.now() + clockDays() * DAY;
export function setClockDays(d: number): void {
  save({ clock: Math.min(60, Math.max(0, Math.floor(d))) });
}
/** n일 뒤 새벽 2시 (그날 아침에 열면 바로 나오게) */
function dayAfter(t: number, days: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime() + days * DAY + 2 * 3600000;
}

// ---------- 이어보기 ----------
export const progressOf = (sid: string): Progress | undefined => load().progress[sid];
export function saveProgress(sid: string, k: number): void {
  const p = load().progress[sid];
  if (p && p.k === k && !p.done) return;
  save({ progress: { ...load().progress, [sid]: { k, at: Date.now() } } });
}
export function finishProgress(sid: string): void {
  const p = load().progress[sid];
  if (!p || p.done) return;
  save({ progress: { ...load().progress, [sid]: { ...p, done: true, at: Date.now() } } });
}
/** 한 편이라도 열어 본 적이 있는지: 홈이 "처음 화면"과 "이어보기 화면" 중 무엇을 보일지 정한다 (11/29) */
export const hasWatched = (): boolean => Object.keys(load().progress).length > 0;
/** 가장 최근에 본 시리즈 (끝까지 본 것도 포함). 이어볼 편이 없을 때 홈에 다시 보기로 띄운다 */
export function lastSeries(ok: (sid: string) => boolean): { sid: string; done: boolean } | null {
  const all = Object.entries(load().progress)
    .filter(([sid]) => ok(sid))
    .sort((a, b) => b[1].at - a[1].at);
  return all.length ? { sid: all[0][0], done: !!all[0][1].done } : null;
}
/** 가장 최근에 보다 만 시리즈 (끝까지 본 것은 뺀다) */
export function lastProgress(ok: (sid: string, k: number) => boolean): { sid: string; k: number } | null {
  const all = Object.entries(load().progress)
    .filter(([sid, p]) => !p.done && ok(sid, p.k))
    .sort((a, b) => b[1].at - a[1].at);
  return all.length ? { sid: all[0][0], k: all[0][1].k } : null;
}

// ---------- 간격 복습 ----------
export const spacedOn = (): boolean => load().spaced;
export const setSpaced = (on: boolean): void => save({ spaced: on });
/** 복습 횟수 (1~4) */
export const reviewCount = (): number => load().count;
/** 고른 횟수의 간격들 (예: [1, 3, 7]) */
export const reviewSteps = (): number[] => REVIEW_STEPS.slice(0, reviewCount());
/** "1·3·7일" 같은 표시 문구 */
export const stepsLabel = (count = reviewCount()): string => REVIEW_STEPS.slice(0, count).join("·") + "일";
/** 퀴즈를 푼 뒤 안내 문구: 맞힌 문제가 언제 다시 나오는지 */
export const reviewNote = (): string => {
  const rest = reviewSteps().slice(1);
  return rest.length ? `맞힌 문제는 ${rest.map((d) => `${d}일`).join("·")} 뒤에 한 번 더, 틀린 문제는 내일 다시 나와요.` : "맞힌 문제는 내일 한 번 더, 틀린 문제는 내일 다시 나와요.";
};
/** 복습 횟수 바꾸기. 줄이면 이미 그만큼 맞힌 퀴즈는 졸업 */
export function setReviewCount(c: number): void {
  const count = Math.min(REVIEW_STEPS.length, Math.max(1, Math.floor(c)));
  const review = { ...load().review };
  for (const [key, r] of Object.entries(review)) if (!r.graduated && r.step >= count) review[key] = { ...r, graduated: true };
  save({ count, review });
}
export const introSeen = (): boolean => load().intro;
export const seeIntro = (): void => {
  if (!load().intro) save({ intro: true });
};

// ---------- 시험 날짜 (v2, design-final §3.3 examAt) ----------
/** 정해 둔 시험 날짜 (그날 0시, ms). 없으면 0 */
export const examAt = (): number => load().exam;
/** 시험 날짜 정하기 (0이면 지운다) */
export function setExamAt(t: number): void {
  if (!(t > 0)) return save({ exam: 0 });
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  save({ exam: d.getTime() });
}
/** 시험까지 남은 날 (오늘 = 0일). 정하지 않았거나 지났으면 null */
export function daysToExam(t = now()): number | null {
  const e = load().exam;
  if (!e) return null;
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  const left = Math.round((e - d.getTime()) / DAY);
  return left >= 1 ? left : null;
}
/**
 * step번째 복습까지 기다릴 날. 시험이 7일 안으로 남았으면 오늘부터 {1, ⌈d/3⌉, d−1}일째에 복습하도록 간격을 바꾼다
 * (시험 전날을 넘기지 않는다). 그 밖에는 고른 간격 (1·3·7·14) 그대로.
 */
function gapOf(step: number, t: number): number {
  const d = daysToExam(t);
  const g = d != null ? examGaps(d) : null;
  if (!g) return REVIEW_STEPS[Math.min(step, REVIEW_STEPS.length - 1)];
  const i = Math.min(step, g.length - 1);
  return Math.max(1, i === 0 ? g[0] : g[i] - g[i - 1]);
}

// ---------- 오개념 횟수 (v2) ----------
/** 이 오개념에 걸린 횟수 (id를 안 주면 전부) */
export function misCount(): Record<string, number>;
export function misCount(id: string): number;
export function misCount(id?: string): number | Record<string, number> {
  const m = load().mis;
  return id == null ? { ...m } : m[id] || 0;
}
/** 오개념에 한 번 더 걸렸다. 새 횟수를 돌려준다 */
export function bumpMis(id: string): number {
  if (!MIS_ID.test(id)) return 0;
  const c = (load().mis[id] || 0) + 1;
  save({ mis: { ...load().mis, [id]: c } });
  return c;
}
/** 가장 많이 걸린 오개념부터 */
export const topMis = (limit = 3): { id: string; n: number }[] =>
  Object.entries(load().mis)
    .map(([id, c]) => ({ id, n: c }))
    .sort((a, b) => b.n - a.n)
    .slice(0, limit);

// ---------- 같은 자리 다시 풀기 (v2) ----------
/** 이번에 푸는 동안의 다시 풀기 줄: queue[0]을 방금 풀었다. 틀리면 2문제 뒤에 다시 나오고, 한 번 맞히면 빠진다 */
export const relearn = requeue;

/**
 * 퀴즈 하나를 푼 결과를 복습 일정에 넣는다 (PR 9 규칙).
 * 틀리면 1일 간격부터 다시. 처음 풀면 1일 뒤. 복습할 날에 맞히면 다음 간격, 고른 횟수만큼 맞히면 졸업. 그 밖에는 그대로.
 * "partial" (v2, 서술형 자기 채점 "일부"): 복습할 날이면 같은 간격을 한 번 더 기다린다 (다음 간격으로 넘어가지 않는다).
 * 시험이 7일 안이면 간격이 {1, ⌈d/3⌉, d−1}로 바뀐다.
 */
export function recordReview(sid: string, k: number, correct: boolean | "partial", isReview: boolean): void {
  if (!spacedOn()) return;
  const key = `${sid}-${k}`;
  const r = load().review[key];
  const t = now();
  let next: Review | null = null;
  if (!correct) next = { sid, k, step: 0, due: dayAfter(t, gapOf(0, t)) };
  else if (!r) next = { sid, k, step: 0, due: dayAfter(t, gapOf(0, t)) };
  else if (isReview && !r.graduated && r.due <= t) {
    if (correct === "partial") next = { sid, k, step: r.step, due: dayAfter(t, gapOf(r.step, t)) };
    else {
      const step = r.step + 1;
      next = step >= reviewCount() ? { ...r, graduated: true } : { sid, k, step, due: dayAfter(t, gapOf(step, t)) };
    }
  }
  if (next) save({ review: { ...load().review, [key]: next } });
}
/** 오늘 복습할 퀴즈 (sid를 주면 그 시리즈만). 오래 기다린 것부터 */
export function dueReviews(sid?: string): Review[] {
  if (!spacedOn()) return [];
  const t = now();
  return Object.values(load().review)
    .filter((r) => !r.graduated && r.due <= t && (!sid || r.sid === sid))
    .sort((a, b) => a.due - b.due);
}
/** 기다리는 복습 (오늘이 아닌 것 포함, 졸업 제외) */
export const waitingReviews = (): number => Object.values(load().review).filter((r) => !r.graduated).length;
export const reviewOf = (sid: string, k: number): Review | undefined => load().review[`${sid}-${k}`];
/** 디버그 창용: 기록 전부 */
export const studyDump = (): Study => load();

// ---------- 한 편짜리 숏폼(원본 PDF 모션그래픽 #m-<id>)의 퀴즈 (12/3 기획 확정 2) ----------
// 시리즈가 없어 편 대본에서 퀴즈를 못 읽으니, 복습에 넣을 때 문제를 여기 따로 남긴다 (오늘 복습 #r-today가 이걸로 띄운다).
export interface LooseQuiz {
  q: string;
  choices: string[];
  answer: number;
  why?: string;
  title: string;
}
const LOOSE_KEY = "film.loose";
let loose: Record<string, LooseQuiz> | null = null;
function looseAll(): Record<string, LooseQuiz> {
  if (loose) return loose;
  loose = {};
  try {
    const v = JSON.parse(window.localStorage.getItem(LOOSE_KEY) || "{}") as unknown;
    if (isObj(v))
      for (const [key, x] of Object.entries(v))
        if (SHORT_KEY.test(key) && isObj(x) && typeof x.q === "string" && Array.isArray(x.choices) && x.choices.length >= 2)
          loose[key] = { q: x.q, choices: x.choices.map(String), answer: Math.floor(n(x.answer)), why: typeof x.why === "string" ? x.why : undefined, title: String(x.title || "") };
  } catch {
    /* 저장이 막혔거나 깨졌다 */
  }
  return loose;
}
/** 한 편짜리 숏폼의 복습 키 (시리즈 번호 규칙 SID에 맞춘다) */
export const looseSid = (id: string): string => ("m" + id.toLowerCase().replace(/[^a-z0-9]/g, "")).slice(0, 24);
export const looseQuiz = (sid: string, k: number): LooseQuiz | null => (typeof window === "undefined" ? null : looseAll()[`${sid}-${k}`] ?? null);
/** 한 편짜리 숏폼에서 푼(또는 "답 보기"로 넘긴) 퀴즈를 남기고 복습 일정에 넣는다. 넘긴 문제는 틀린 문제와 똑같이(correct=false) */
export function recordLoose(sid: string, k: number, quiz: LooseQuiz, correct: boolean): void {
  const key = `${sid}-${k}`;
  if (!SHORT_KEY.test(key)) return;
  const all = { ...looseAll(), [key]: quiz };
  loose = all;
  try {
    window.localStorage.setItem(LOOSE_KEY, JSON.stringify(all));
  } catch {
    /* 이번에 연 동안만 */
  }
  recordReview(sid, k, correct, false);
}
