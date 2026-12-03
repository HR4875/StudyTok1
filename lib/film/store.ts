"use client";
// 모션 쇼츠 화면의 상태: 내장 시리즈 + 이 기기에 남기는 것(설정, 본 기록, 내가 만든 시리즈와 편).
// 아직 로그인과 서버 저장이 없어서 localStorage에 둔다. 저장이 막힌 브라우저(사생활 보호 창 등)에서도 화면은 그대로 동작한다.
import { useSyncExternalStore } from "react";
import { BUILT_SERIES, SAMPLES, type BuiltShort } from "./library";
import { FILM_LIMITS } from "./types";
import { briefOf, checkScript, isV2Plan, parsePlan, usablePlan, type Checked, type SeriesPlan } from "./plan";
import { BUILT_DESIGN, designForShort, type DesignPick } from "./design";
import { SKINS, forcedSkin } from "./skins";
import type { PdfmShort } from "./pdfm";
import { pagesLabel, type PdfmSet } from "./sets";

export const BRAND = "StudyTok";
export const SPEEDS: readonly number[] = [1, 1.1, 1.25, 1.5];

export interface Prefs {
  /** 디자인 id (lib/film/skins.ts) */
  skin: string;
  speed: number;
  /** 소리. 기본은 꺼짐 */
  sound: boolean;
  /** 보는 사람이 편마다 바꾼 디자인 ("시리즈id-편" → 디자인 id) */
  skins: Record<string, string>;
}

/** 한 편을 본 기록 */
export interface Seen {
  done?: boolean;
  /** 영상 속 질문을 맞혔는지 (질문이 없거나 답하지 않았으면 null) */
  ask?: boolean | null;
  /** 끝난 뒤 확인 문제를 맞혔는지, 문제 순서대로 */
  quiz?: boolean[];
  at?: number;
}

/** 내가 만든 시리즈 (계획 한 번) */
export interface MadeSeries {
  id: string;
  kicker: string;
  planText: string;
  secs: number;
  /** 계획이 길어 일부 편이 빠졌다 */
  cut: boolean;
  /** 계획에 든 AI 비용(달러). 예시 모드에서는 0 */
  usd: number;
  at: number;
  /** 만들 때 고른 디자인과 그 까닭 */
  design?: DesignPick;
  /** PDF에서 만들었으면: 파일 이름, 이번에 읽은 첫 쪽과 마지막 쪽, 파일의 마지막 쪽 (다음 범위 이어서 만들기) */
  file?: string;
  start?: number;
  to?: number;
  last?: number;
  // ----- v2 (FILM_V2): 1단계 목록과 원문 쪽 정보. v1 시리즈에는 이 칸이 없다 -----
  /** 시리즈 블록 (1단계 목록, planText와 따로 둔다) */
  ledgerText?: string;
  /** 원문 PDF의 지문 (lib/pdf.ts hashBytes). 원문 보기의 쪽 그림을 lib/film/pages.ts에서 찾는다 */
  doc?: string;
  /** 쪽 분류 (lib/pdf.ts pageKinds): 이번에 쓴 쪽 수, 그림 쪽, 빈 쪽 */
  pages?: number;
  figures?: number[];
  blank?: number[];
  /** 원본 PDF 모션그래픽 시리즈: 편마다 쓸 쪽 (1편부터). 있으면 편을 /api/film/pdfm/series 로 만든다 */
  pdfm?: number[][];
  /** 분량 많은 PDF: 6편씩 나눈 세트 전부 (lib/film/sets.ts). pdfm에는 연 세트의 편만 이어 붙인다 */
  pdfmSets?: PdfmSet[];
  /** 연(만들기 시작한) 세트 수. 없으면 1 */
  pdfmOpen?: number;
}

/** 내가 만든 한 편 */
export interface MadeShort {
  raw: string;
  secs: number;
  calls: number;
  fix: "" | "patch" | "rewrite";
  /** 남은 자동 점검 오류 수 */
  errs: number;
  /** 이 편에 든 AI 비용(달러). 예시 모드에서는 0 */
  usd: number;
  /** 대본을 쓴 모델 id. 예시 모드에서는 "mock" */
  model: string;
  at: number;
  /** v2: "=== STUDY" 아래 공부 줄 (QUIZ / PROB / EXPLAIN …). 읽을 때 대본 뒤에 붙인다 (rawOf) */
  study?: string;
  /** 원본 PDF 모션그래픽 (lib/film/pdfm.ts): 쓴 쪽과 대본. 있으면 PDF 재생기가 그린다 */
  pdfm?: PdfmShort;
}

export type ShortEntry =
  | { from: "built"; raw: string; cost: BuiltShort["cost"]; edited?: boolean }
  | { from: "mine"; raw: string; made: MadeShort }
  | { from: "ex"; raw: string; label: string; kind: string; note?: string };

export interface Series {
  id: string;
  /** built: 내장, mine: 내가 만든 것, ex: 한 편짜리 맛보기 묶음 */
  kind: "built" | "mine" | "ex";
  kicker: string;
  title: string;
  /** ex 말고는 항상 있다 */
  plan: SeriesPlan | null;
  planText: string;
  /** 계획 비용을 편 수로 나눈 값(달러) */
  planShare: number;
  cut: boolean;
  /** 편 번호(1부터) → 이미 있는 대본 */
  shorts: Record<number, ShortEntry>;
}

/** 읽고 자동 점검까지 마친 한 편 */
export interface LoadedShort extends Checked {
  entry: ShortEntry;
}

// ---------- 저장 ----------
// 탭을 여러 개 열어도 서로 덮어쓰지 않게 한다: 바꿀 때마다 저장된 것을 다시 읽어 거기에 더하고, 다른 탭이 바꾼 것은 바로 따라간다.
const PREFIX = "film.";
type Key = "prefs" | "seen" | "made";
const KEYS: readonly Key[] = ["prefs", "seen", "made"];
/** 저장하지 못해 이 창의 기억이 저장소보다 앞서 있는 것 (저장이 막혔거나 꽉 찼을 때). 그동안은 저장소를 다시 읽지 않는다. */
const ahead: Record<Key, boolean> = { prefs: false, seen: false, made: false };

/** 저장된 값. 없거나 깨졌으면 null, 저장소를 읽지 못하면(저장이 막힌 브라우저) undefined */
function read(key: Key): unknown {
  let v: string | null;
  try {
    v = window.localStorage.getItem(PREFIX + key);
  } catch {
    return undefined;
  }
  if (v == null) return null;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return null;
  }
}
function write(key: Key, value: unknown): boolean {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
    ahead[key] = false;
    return true;
  } catch {
    // 저장이 막혔거나 꽉 찼다: 이번에 연 동안만 기억한다. 만든 것이면 화면에서 알린다 (unsavedMade)
    ahead[key] = true;
    return false;
  }
}

// 저장소의 값은 모양을 믿지 않는다. 다른 판이 남긴 것, 손으로 고친 것, 깨진 것이 들어 있어도 화면은 떠야 한다.
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const SERIES_ID = /^[a-z0-9]{1,24}$/;
const SHORT_KEY = /^[a-z0-9]{1,24}-\d{1,3}$/;

function cleanPrefs(v: unknown): Prefs {
  const o = isObj(v) ? v : {};
  return {
    skin: typeof o.skin === "string" && SKINS[o.skin] ? o.skin : "paper",
    speed: typeof o.speed === "number" && SPEEDS.includes(o.speed) ? o.speed : 1.1,
    sound: o.sound === true,
    skins: isObj(o.skins) ? Object.fromEntries(Object.entries(o.skins).filter(([k, v]) => SHORT_KEY.test(k) && typeof v === "string" && !!SKINS[v]) as [string, string][]) : {},
  };
}

function cleanSeen(v: unknown): Record<string, Seen> {
  const out: Record<string, Seen> = {};
  if (!isObj(v)) return out;
  for (const [key, x] of Object.entries(v)) {
    if (!SHORT_KEY.test(key) || !isObj(x)) continue;
    const s: Seen = {};
    const ask = x.ask;
    if (x.done === true) s.done = true;
    if (typeof ask === "boolean" || ask === null) s.ask = ask;
    if (Array.isArray(x.quiz)) s.quiz = x.quiz.slice(0, 8).map((b) => b === true);
    if (typeof x.at === "number" && Number.isFinite(x.at)) s.at = x.at;
    out[key] = s;
  }
  return out;
}

interface Made {
  series: MadeSeries[];
  shorts: Record<string, MadeShort>;
}

function cleanDesign(v: unknown): DesignPick | undefined {
  if (!isObj(v) || typeof v.skin !== "string" || !SKINS[v.skin]) return undefined;
  return { skin: v.skin, why: typeof v.why === "string" ? v.why.slice(0, 300) : "", how: v.how === "picked" ? "picked" : "auto", hits: Array.isArray(v.hits) ? v.hits.filter((h): h is string => typeof h === "string").slice(0, 8) : [] };
}

function cleanMade(v: unknown): Made {
  const out: Made = { series: [], shorts: {} };
  if (!isObj(v)) return out;
  const ids = new Set<string>();
  for (const d of Array.isArray(v.series) ? (v.series as unknown[]) : []) {
    if (!isObj(d) || typeof d.id !== "string" || !SERIES_ID.test(d.id) || ids.has(d.id) || typeof d.planText !== "string") continue;
    ids.add(d.id);
    out.series.push({ id: d.id, kicker: typeof d.kicker === "string" ? d.kicker.slice(0, 80) : "내 자료", planText: d.planText, secs: num(d.secs), cut: d.cut === true, usd: num(d.usd), at: num(d.at), design: cleanDesign(d.design), ...(typeof d.file === "string" && num(d.to) > 0 && num(d.last) > 0 ? { file: d.file.slice(0, 200), to: num(d.to), last: num(d.last), ...(num(d.start) > 0 ? { start: num(d.start) } : {}) } : {}), ...cleanV2(d) });
  }
  if (isObj(v.shorts))
    for (const [key, m] of Object.entries(v.shorts)) {
      if (!SHORT_KEY.test(key) || !isObj(m) || typeof m.raw !== "string") continue;
      out.shorts[key] = { raw: m.raw, secs: num(m.secs), calls: num(m.calls), fix: m.fix === "patch" || m.fix === "rewrite" ? m.fix : "", errs: num(m.errs), usd: num(m.usd), model: typeof m.model === "string" ? m.model : "", at: num(m.at), ...(typeof m.study === "string" && m.study.trim() ? { study: m.study } : {}), ...cleanPdfm(m.pdfm) };
    }
  return out;
}

const pageList = (v: unknown): number[] | undefined => (Array.isArray(v) ? v.filter((n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n < 100000).slice(0, 2000) : undefined);
/** v2 칸: 있는 것만 남긴다 (v1 시리즈는 아무 칸도 생기지 않는다) */
function cleanV2(d: Record<string, unknown>): Partial<MadeSeries> {
  const out: Partial<MadeSeries> = {};
  if (typeof d.ledgerText === "string" && d.ledgerText.trim()) out.ledgerText = d.ledgerText.slice(0, FILM_LIMITS.ledgerChars);
  if (typeof d.doc === "string" && /^[0-9a-f]{1,64}$/.test(d.doc)) out.doc = d.doc;
  if (num(d.pages) > 0) out.pages = num(d.pages);
  const figures = pageList(d.figures);
  if (figures) out.figures = figures;
  const blank = pageList(d.blank);
  if (blank) out.blank = blank;
  if (Array.isArray(d.pdfm)) {
    const w = (d.pdfm as unknown[]).map(pageList).filter((x): x is number[] => !!x && x.length > 0).slice(0, 60);
    if (w.length) out.pdfm = w;
  }
  if (Array.isArray(d.pdfmSets)) {
    const sets = (d.pdfmSets as unknown[])
      .filter(isObj)
      .map((x) => ({ from: num(x.from), to: num(x.to), w: (Array.isArray(x.w) ? (x.w as unknown[]).map(pageList) : []).filter((y): y is number[] => !!y && y.length > 0).slice(0, 6) }))
      .filter((x) => x.from > 0 && x.to >= x.from && x.w.length)
      .slice(0, 40);
    if (sets.length) {
      out.pdfmSets = sets;
      out.pdfmOpen = Math.min(sets.length, Math.max(1, num(d.pdfmOpen) || 1));
    }
  }
  return out;
}

/** 원본 PDF 모션그래픽 편: 쪽 목록과 대본(장면 배열)이 있을 때만 남긴다 */
function cleanPdfm(v: unknown): { pdfm?: PdfmShort } {
  if (!isObj(v) || !isObj(v.script)) return {};
  const pages = pageList(v.pages);
  const sc = v.script as Record<string, unknown>;
  if (!pages || !pages.length || !Array.isArray(sc.scenes) || !sc.scenes.length) return {};
  return { pdfm: { pages, script: { ...(typeof sc.title === "string" ? { title: sc.title.slice(0, 80) } : {}), scenes: (sc.scenes as unknown[]).filter(isObj).slice(0, 20) as Record<string, unknown>[] }, ...(v.v === 2 ? { v: 2 } : {}) } };
}

/** 대본과 공부 줄을 하나로: v2 편은 "=== STUDY" 아래를 따로 받아 두었다가 읽을 때 붙인다 (대본 쪽이 이미 STUDY를 품었으면 그대로) */
export const rawOf = (m: MadeShort): string => (m.study && m.study.trim() && !/^[ \t]*===\s*STUDY\b/m.test(m.raw) ? m.raw.replace(/\s+$/, "") + "\n=== STUDY\n" + m.study.trim() + "\n" : m.raw);

interface State {
  prefs: Prefs;
  seen: Record<string, Seen>;
  made: Made;
  series: Map<string, Series>;
}

let state: State | null = null;
let version = 0;
let listening = false;
const listeners = new Set<() => void>();
const parsed = new Map<string, LoadedShort>();
const keyOf = (sid: string, k: number) => `${sid}-${k}`;
const emit = () => {
  version++;
  listeners.forEach((fn) => fn());
};

function mineSeries(d: MadeSeries, shorts: Record<string, MadeShort>): Series {
  // v2: 1단계 목록을 계획에 붙인다 (briefOf가 v2 브리프를, 대본 점검이 v2 문맥을 쓴다)
  const plan = usablePlan(parsePlan(d.planText, d.ledgerText));
  const out: Series = { id: d.id, kind: "mine", kicker: d.kicker, title: plan.series, plan, planText: d.planText, planShare: plan.shorts.length ? d.usd / plan.shorts.length : 0, cut: d.cut, shorts: {} };
  for (let k = 1; k <= plan.shorts.length; k++) {
    const m = shorts[keyOf(d.id, k)];
    if (m) out.shorts[k] = { from: "mine", raw: rawOf(m), made: m };
  }
  return out;
}

/** 내장 시리즈의 계획은 바뀌지 않으니 한 번만 읽는다 */
const builtPlans = new Map<string, SeriesPlan>();
function builtPlan(id: string, planText: string): SeriesPlan {
  let p = builtPlans.get(id);
  if (!p) {
    p = usablePlan(parsePlan(planText));
    builtPlans.set(id, p);
  }
  return p;
}

/** 내장 시리즈에 이 기기에서 만든 것을 얹어 시리즈 목록을 짠다 */
function build(made: Made): Map<string, Series> {
  const series = new Map<string, Series>();
  for (const b of BUILT_SERIES) {
    const plan = builtPlan(b.id, b.planText);
    const shorts: Record<number, ShortEntry> = {};
    for (const [k, v] of Object.entries(b.shorts)) shorts[Number(k)] = { from: "built", raw: v.raw, cost: v.cost, edited: v.edited };
    // 내장 시리즈에서 아직 없던 편을 이 기기에서 만들었으면 이어 붙인다
    for (let k = 1; k <= plan.shorts.length; k++) {
      const m = made.shorts[keyOf(b.id, k)];
      if (!shorts[k] && m) shorts[k] = { from: "mine", raw: rawOf(m), made: m };
    }
    series.set(b.id, { id: b.id, kind: "built", kicker: b.kicker, title: plan.series, plan, planText: b.planText, planShare: b.planShare, cut: false, shorts });
  }
  const ex: Series = { id: "ex", kind: "ex", kicker: "맛보기", title: "한 편짜리 맛보기", plan: null, planText: "", planShare: 0, cut: false, shorts: {} };
  SAMPLES.forEach((x, i) => {
    ex.shorts[i + 1] = { from: "ex", raw: x.raw, label: x.label, kind: x.kind, note: x.note };
  });
  series.set("ex", ex);
  for (const d of made.series) {
    if (series.has(d.id)) continue;
    const s = mineSeries(d, made.shorts);
    if (s.plan && s.plan.shorts.length) series.set(s.id, s);
  }
  return series;
}

function init(): State {
  if (state) return state;
  const has = typeof window !== "undefined";
  const made = cleanMade(has ? read("made") : null);
  state = { prefs: cleanPrefs(has ? read("prefs") : null), seen: cleanSeen(has ? read("seen") : null), made, series: build(made) };
  if (has && !listening) {
    listening = true;
    window.addEventListener("storage", onStorage);
  }
  return state;
}

/** 저장된 것을 다시 읽어 이 창의 기억을 맞춘다 (다른 탭이 그동안 바꿨을 수 있다). 다시 읽었으면 true */
function pull(s: State, key: "seen" | "made"): boolean {
  if (ahead[key]) return false; // 이 창이 저장하지 못한 것이 있으면 이 창의 기억이 더 새것이다
  const v = read(key);
  if (v === undefined) return false;
  if (key === "seen") s.seen = cleanSeen(v);
  else {
    s.made = cleanMade(v);
    s.series = build(s.made);
  }
  return true;
}

/** 다른 탭이 저장한 것을 따라간다. 설정(디자인, 속도, 소리)은 보는 중에 바뀌면 어색해서 다음에 열 때 따라간다. */
function onStorage(e: StorageEvent): void {
  if (!state) return;
  const keys: ("seen" | "made")[] = e.key == null ? ["seen", "made"] : e.key === PREFIX + "seen" ? ["seen"] : e.key === PREFIX + "made" ? ["made"] : [];
  let changed = false;
  for (const key of keys) changed = pull(state, key) || changed;
  if (changed) emit();
}

// ---------- 구독 ----------
export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
/** 저장된 것이 바뀔 때마다 다시 그리게 하는 훅. 값 자체는 아래 함수들로 읽는다. */
export function useFilmStore(): number {
  return useSyncExternalStore(
    subscribe,
    () => version,
    () => 0,
  );
}

// ---------- 설정과 본 기록 ----------
export const getPrefs = (): Prefs => init().prefs;
export function setPrefs(patch: Partial<Prefs>): void {
  const s = init();
  s.prefs = cleanPrefs({ ...s.prefs, ...patch });
  write("prefs", s.prefs);
  emit();
}
const shortDesigns = new Map<string, DesignPick>();
/**
 * 한 편이 입는 디자인과 그 까닭. 만들 때 디자인을 직접 골랐으면 모든 편이 그것을 입고,
 * 아니면 편마다 그 개념(제목, 생각, 그림, 단계)에 맞는 디자인을 고른다. k가 없으면 시리즈의 대표 디자인.
 */
export function designOf(sid: string, k?: number): DesignPick {
  const series = init().made.series.find((d) => d.id === sid)?.design ?? BUILT_DESIGN[sid];
  if (series && series.how === "picked") return series;
  const ps = k ? getSeries(sid)?.plan?.shorts[k - 1] : undefined;
  if (ps) {
    const key = keyOf(sid, k!);
    let d = shortDesigns.get(key);
    if (!d) shortDesigns.set(key, (d = designForShort(ps, v2Look(getSeries(sid)?.plan))));
    return d;
  }
  return series ?? { skin: "paper", why: "기본 디자인 F(페이퍼)예요.", how: "auto", hits: [] };
}
/** v2 plans only: a v1 plan keeps the keyword design per short (passing any series switches designForShort to LOOK) */
const v2Look = (plan: SeriesPlan | null | undefined): SeriesPlan | null => (plan && isV2Plan(plan) ? plan : null);
/** 지금 이 편에 입힐 디자인: 보는 사람이 바꿨으면 그것, 아니면 편의 디자인 */
// 토스식 화면(/)은 기본으로 "toss" 디자인을 입히지만, 보기 설정에서 영상 디자인을 직접 고르면 그것이 이긴다 (디자인 결정 12/2: 영상 디자인은 설정에서)
export const skinFor = (sid: string, k?: number): string => (k ? init().prefs.skins[keyOf(sid, k)] : undefined) ?? (forcedSkin() || designOf(sid, k).skin);
/** 보는 중에 이 편의 디자인을 바꾼다 */
export function setShortSkin(sid: string, k: number, skin: string): void {
  const key = keyOf(sid, k);
  if (!SKINS[skin] || !SHORT_KEY.test(key)) return;
  setPrefs({ skins: { ...init().prefs.skins, [key]: skin } });
}
/** 한 시리즈가 PDF의 어디를 다뤘는지 */
export interface Cover {
  file: string;
  /** 읽은 첫 쪽 */
  start: number;
  /** 계획이 실제로 다룬 마지막 쪽 */
  end: number;
  /** 파일의 마지막 쪽 */
  last: number;
  /** 같은 파일에서 만든 몇 번째 시리즈인지 (1부, 2부…) */
  part: number;
}
const pagesCited = (plan: SeriesPlan | null | undefined): number[] => (plan ? plan.shorts.flatMap((x) => (x.src.match(/\d+/g) || []).map(Number)) : []);
function coverOfMade(d: MadeSeries): Omit<Cover, "part"> | null {
  if (!d.file || !d.to || !d.last) return null;
  const plan = getSeries(d.id)?.plan;
  const cited = pagesCited(plan).filter((n) => n >= 1 && n <= (d.to || 0));
  const start = d.start || (cited.length ? Math.min(...cited) : 1);
  // 계획은 앞에서부터 최대 몇 편까지만 세운다. 편 수가 꽉 찼는데 계획이 인용한 마지막 쪽이 고른 범위보다 앞이면,
  // 뒤쪽은 다루지 못한 것이라 그 쪽까지만 다룬 것으로 본다 (계획에 쪽 표시가 없으면 고른 범위의 끝을 쓴다).
  let end = d.to;
  if (!d.pdfmSets && plan && plan.shorts.length >= FILM_LIMITS.planDefault && cited.length) end = Math.min(d.to, Math.max(...cited));
  return { file: d.file, start: Math.min(start, end), end, last: d.last };
}
/** 같은 파일에서 만든 시리즈들 (만든 순서대로) */
function sameFile(file: string, last: number): MadeSeries[] {
  return init().made.series.filter((x) => x.file === file && x.last === last).sort((a, b) => a.at - b.at);
}
export function coverOf(sid: string): Cover | null {
  const d = init().made.series.find((x) => x.id === sid);
  const c = d ? coverOfMade(d) : null;
  if (!d || !c) return null;
  return { ...c, part: sameFile(c.file, c.last).findIndex((x) => x.id === sid) + 1 };
}
/** 같은 파일에서 만든 모든 시리즈가 다룬 쪽 (진행 막대용) */
export function coversOfFile(sid: string): { sid: string; start: number; end: number }[] {
  const c = coverOf(sid);
  if (!c) return [];
  return sameFile(c.file, c.last).flatMap((x) => {
    const y = coverOfMade(x);
    return y ? [{ sid: x.id, start: y.start, end: y.end }] : [];
  });
}
/** 같은 PDF의 다음 쪽부터 이어서 만들 수 있으면 그 범위. 그 쪽부터 만든 시리즈가 이미 있으면 made에 그 id */
export function nextRangeOf(sid: string): { file: string; from: number; last: number; made?: string } | null {
  const c = coverOf(sid);
  // 아직 열지 않은 세트가 있으면 이어 만들기 대신 "n세트 만들기" (nextSetOf)
  if (!c || c.end >= c.last || nextSetOf(sid)) return null;
  const from = c.end + 1;
  const made = coversOfFile(sid).find((x) => x.sid !== sid && x.start <= from && from <= x.end)?.sid;
  return { file: c.file, from, last: c.last, ...(made ? { made } : {}) };
}
/** 새로 만들 시리즈가 같은 파일의 몇 부가 되는지 */
export const nextPartOf = (file: string, last: number): number => sameFile(file, last).length + 1;
export const seenOf = (sid: string, k: number): Seen | undefined => init().seen[keyOf(sid, k)];
export function markSeen(sid: string, k: number, patch: Seen): void {
  const s = init();
  pull(s, "seen");
  const key = keyOf(sid, k);
  s.seen = { ...s.seen, [key]: { ...s.seen[key], ...patch } };
  write("seen", s.seen);
  emit();
}

// ---------- 시리즈와 편 ----------
/** built: 내장 시리즈(정해진 순서), mine: 내가 만든 시리즈(새것부터) */
export function listSeries(kind: "built" | "mine"): Series[] {
  const all = [...init().series.values()].filter((s) => s.kind === kind);
  return kind === "mine" ? all.reverse() : all;
}
export const getSeries = (id: string): Series | null => init().series.get(id) ?? null;
/** 맛보기 목록 (홈 화면용) */
export const sampleList = (): { k: number; label: string; kind: string; note?: string }[] => SAMPLES.map((x, i) => ({ k: i + 1, label: x.label, kind: x.kind, note: x.note }));
/** 계획된 편 수 (맛보기 묶음은 들어 있는 편 수) */
export const totalOf = (s: Series): number => (s.plan ? s.plan.shorts.length : Object.keys(s.shorts).length);
export const entryOf = (sid: string, k: number): ShortEntry | null => getSeries(sid)?.shorts[k] ?? null;
/** 이미 만들어져 볼 수 있는 편 번호 */
export function madeKs(s: Series): number[] {
  const out: number[] = [];
  for (let k = 1; k <= totalOf(s); k++) if (s.shorts[k]) out.push(k);
  return out;
}

/** 한 편의 대본을 읽고 자동 점검한 결과 (한 번 읽으면 기억해 둔다). 없는 편이면 null */
export function loadShort(sid: string, k: number): LoadedShort | null {
  const s = getSeries(sid);
  const e = s?.shorts[k];
  if (!s || !e) return null;
  const key = keyOf(sid, k);
  const hit = parsed.get(key);
  if (hit && hit.raw === e.raw) return hit;
  const c = checkScript(e.raw, s.plan && s.plan.shorts[k - 1] ? briefOf(s.plan, k) : null);
  const sh: LoadedShort = { ...c, entry: e };
  parsed.set(key, sh);
  return sh;
}

/** 편 이름: 개념 이름이 있으면 그것, 없으면 계획의 질문형 제목 */
export function titleOf(sid: string, k: number): string {
  const s = getSeries(sid);
  const ps = s?.plan?.shorts[k - 1];
  const planned = ps?.concept || ps?.title;
  if (planned) return planned;
  const e = s?.shorts[k];
  if (e && e.from === "ex") return e.label;
  return loadShort(sid, k)?.script.title || `${k}편`;
}

/** 개념 이름 아래에 붙는 질문형 제목 (개념 이름이 없으면 빈 값) */
export function askOf(sid: string, k: number): string {
  const ps = getSeries(sid)?.plan?.shorts[k - 1];
  return ps?.concept ? ps.title : "";
}
/** 자료의 쪽 표시. 예: "p.8–9" (쪽 정보가 없으면 빈 값) */
export function pagesOf(sid: string, k: number): string {
  const src = (getSeries(sid)?.plan?.shorts[k - 1]?.src || "").trim();
  if (!src || src === "-" || !/\d/.test(src)) return "";
  return "p." + src.replace(/\s+/g, "").replace(/-/g, "–").replace(/,/g, ", ");
}

/** 다른 탭과도 겹치지 않는 새 시리즈 id (주소에 쓰이므로 소문자와 숫자만) */
const newId = (): string => "m" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");

/** 새 시리즈(계획)를 저장하고 그 id를 돌려준다 */
export function addSeries(def: Omit<MadeSeries, "id" | "at">): string {
  const s = init();
  pull(s, "made");
  let id = newId();
  while (s.series.has(id)) id = newId();
  const d: MadeSeries = { ...def, id, at: Date.now() };
  s.made = { series: [...s.made.series, d], shorts: s.made.shorts };
  s.series = build(s.made);
  write("made", s.made);
  emit();
  return id;
}

/** 만든 한 편을 저장한다. 내장 시리즈의 아직 없는 편을 만든 경우도 여기에 남는다. 읽지 못하던 편을 다시 만들면 그 자리를 바꾼다. */
export function addShort(sid: string, k: number, rec: Omit<MadeShort, "at">): void {
  const s = init();
  pull(s, "made");
  if (!s.series.has(sid)) return; // 만드는 사이에 지워진 시리즈
  const m: MadeShort = { ...rec, at: Date.now() };
  s.made = { series: s.made.series, shorts: { ...s.made.shorts, [keyOf(sid, k)]: m } };
  s.series = build(s.made);
  write("made", s.made);
  emit();
}

/** 원본 PDF 모션그래픽 시리즈면 PDF 지문과 편마다 쓸 쪽. 아니면 null */
export function pdfmOf(sid: string): { doc: string; windows: number[][] } | null {
  const d = init().made.series.find((x) => x.id === sid);
  return d && d.pdfm && d.doc ? { doc: d.doc, windows: d.pdfm } : null;
}

/** 세트로 나눈 시리즈: 세트들과 연 세트 수. 세트가 없으면 null */
function setsOfMade(sid: string): { sets: PdfmSet[]; open: number } | null {
  const d = init().made.series.find((x) => x.id === sid);
  return d && d.pdfmSets && d.pdfmSets.length ? { sets: d.pdfmSets, open: Math.min(d.pdfmSets.length, d.pdfmOpen || 1) } : null;
}
/** k편이 몇 세트의 몇 번째 편인지 (세트, 세트 안 순번, 그 세트 편 수, 세트 수). 세트가 없는 시리즈면 null */
export function setOf(sid: string, k: number): { set: number; i: number; n: number; sets: number } | null {
  const m = setsOfMade(sid);
  if (!m) return null;
  let at = 0;
  for (let j = 0; j < m.open; j++) {
    const n = m.sets[j].w.length;
    if (k <= at + n) return { set: j + 1, i: k - at, n, sets: m.sets.length };
    at += n;
  }
  return null;
}
/** 편 표시: "2/6편" (세트가 여럿이면 "2/6편 · 2세트"). 시리즈 밖이면 빈 값 */
export function epLabel(sid: string, k: number): string {
  const x = setOf(sid, k);
  if (x) return `${x.i}/${x.n}편` + (x.sets > 1 ? ` · ${x.set}세트` : "");
  const s = getSeries(sid);
  const n = s && s.kind !== "ex" ? totalOf(s) : 0;
  return n ? `${k}/${n}편` : "";
}
/** 다음에 만들 세트 (아직 열지 않은 첫 세트). 없으면 null. made: 지금까지 연 세트가 다룬 쪽 */
export function nextSetOf(sid: string): { set: number; from: number; to: number; n: number; w: number[][]; sets: number; made: { from: number; to: number } } | null {
  const m = setsOfMade(sid);
  if (!m || m.open >= m.sets.length) return null;
  const x = m.sets[m.open];
  return { set: m.open + 1, from: x.from, to: x.to, n: x.w.length, w: x.w, sets: m.sets.length, made: { from: m.sets[0].from, to: m.sets[m.open - 1].to } };
}
/** 덜 만든 것을 알리는 말: "앞 48페이지까지만 만들었어요. 2세트(49–96쪽)는 원할 때 만들 수 있어요". 다 열었으면 빈 값 */
export function setNotice(sid: string): string {
  const x = nextSetOf(sid);
  if (!x) return "";
  const head = x.made.from === 1 ? `앞 ${x.made.to}페이지까지만 만들었어요.` : `${pagesLabel(x.made.from, x.made.to)}까지만 만들었어요.`;
  return `${head} ${x.set}세트(${pagesLabel(x.from, x.to)})는 원할 때 만들 수 있어요.`;
}
/** 다음 세트를 연다: 그 세트의 편을 pdfm 뒤에 붙이고, 다룬 쪽(to)을 늘린다. 새로 생긴 편 번호들을 돌려준다 */
export function openNextSet(sid: string, planText: (windows: number[][]) => string): number[] {
  const s = init();
  pull(s, "made");
  const d = s.made.series.find((x) => x.id === sid);
  if (!d || !d.pdfmSets || !d.pdfm) return [];
  const open = Math.min(d.pdfmSets.length, d.pdfmOpen || 1);
  if (open >= d.pdfmSets.length) return [];
  const add = d.pdfmSets[open];
  const windows = [...d.pdfm, ...add.w];
  const ks = add.w.map((_, i) => d.pdfm!.length + i + 1);
  const nd: MadeSeries = { ...d, pdfm: windows, pdfmOpen: open + 1, planText: planText(windows), ...(d.to ? { to: add.to } : {}), cut: open + 1 < d.pdfmSets.length };
  s.made = { series: s.made.series.map((x) => (x.id === sid ? nd : x)), shorts: s.made.shorts };
  s.series = build(s.made);
  write("made", s.made);
  emit();
  return ks;
}

/** v2 시리즈의 원문 정보: 1단계 목록, 원문 PDF 지문, 쪽 분류. v1 시리즈면 null */
export interface SourceInfo {
  ledgerText: string;
  doc: string;
  pages: number;
  figures: number[];
  blank: number[];
}
export function sourceInfoOf(sid: string): SourceInfo | null {
  const d = init().made.series.find((x) => x.id === sid);
  if (!d || !d.ledgerText) return null;
  return { ledgerText: d.ledgerText, doc: d.doc || "", pages: d.pages || 0, figures: d.figures || [], blank: d.blank || [] };
}

/**
 * 계획을 바꾼다 (v2: 지도를 고친 뒤). 이미 만들기 시작한 편(frozen)의 SHORT 줄은 고친 계획에서도 그대로 둔다:
 * 시작한 편은 얼려 두고, 아직 시작하지 않은 편만 바뀐다 (design-final §2.3).
 */
export function updatePlanText(sid: string, planText: string, frozen: number[] = []): void {
  const s = init();
  pull(s, "made");
  const d = s.made.series.find((x) => x.id === sid);
  if (!d) return;
  let text = planText;
  if (frozen.length) {
    const oldLines = d.planText.split("\n");
    const shortLine = (lines: string[], k: number) => lines.findIndex((l) => new RegExp(`^SHORT\\s+${k}\\b`).test(l));
    const lines = planText.split("\n");
    for (const k of frozen) {
      const a = shortLine(oldLines, k);
      const b = shortLine(lines, k);
      if (a >= 0 && b >= 0) lines[b] = oldLines[a];
    }
    text = lines.join("\n");
  }
  s.made = { series: s.made.series.map((x) => (x.id === sid ? { ...x, planText: text } : x)), shorts: s.made.shorts };
  s.series = build(s.made);
  write("made", s.made);
  emit();
}

/** 내가 만든 시리즈와 그 편들, 그 편을 본 기록을 지운다 */
export function removeSeries(id: string): void {
  const s = init();
  pull(s, "made");
  const ser = s.series.get(id);
  if (!ser || ser.kind !== "mine") return;
  const mine = (key: string) => key.startsWith(id + "-");
  s.made = { series: s.made.series.filter((x) => x.id !== id), shorts: Object.fromEntries(Object.entries(s.made.shorts).filter(([key]) => !mine(key))) };
  s.series = build(s.made);
  write("made", s.made);
  pull(s, "seen");
  if (Object.keys(s.seen).some(mine)) {
    s.seen = Object.fromEntries(Object.entries(s.seen).filter(([key]) => !mine(key)));
    write("seen", s.seen);
  }
  emit();
}

/** 만든 시리즈나 편을 이 기기에 저장하지 못한 상태인지 (저장 공간이 꽉 찼거나 저장이 막힌 브라우저). 이때는 창을 닫으면 사라진다. */
export const unsavedMade = (): boolean => ahead.made;

/** 이 화면이 이 기기에 남긴 것을 모두 지운다 (저장된 것 때문에 화면이 뜨지 않을 때의 마지막 수단) */
export function resetSaved(): void {
  for (const key of KEYS) {
    try {
      window.localStorage.removeItem(PREFIX + key);
    } catch {
      /* 저장이 막힌 브라우저에는 지울 것도 없다 */
    }
    ahead[key] = false;
  }
  state = null;
  parsed.clear();
  emit();
}

// ---------- 원문 확인 한 줄 (12/3 기획 확정 5): 만들기 완료 화면에만, 재생 중에는 안 보인다 ----------
/** 원문에서 확인이 안 돼 영상에서 뺀 장면 하나: 장면의 쪽(exact) 또는 그 장면을 만들던 구간 쪽들 */
export interface Filtered {
  pages: number[];
  exact: boolean;
}
/** 장면 대본(또는 조립 결과)이 다루는 쪽: pages가 있으면 그것, 없으면 p (없으면 from·answer·hint의 p) */
export function pagesOfScene(s: unknown): number[] {
  if (!s || typeof s !== "object") return [];
  const o = s as { pages?: unknown; p?: unknown; from?: { p?: unknown }; answer?: { p?: unknown }; hint?: { p?: unknown } };
  const ok = (v: unknown) => Number.isInteger(Number(v)) && Number(v) > 0;
  if (Array.isArray(o.pages)) {
    const ps = [...new Set(o.pages.filter(ok).map(Number))].sort((a, b) => a - b);
    if (ps.length) return ps;
  }
  for (const v of [o.p, o.from?.p, o.answer?.p, o.hint?.p]) if (ok(v)) return [Number(v)];
  return [];
}
/** 빠진 장면 하나의 쪽: 장면이 한 쪽을 가리키면 그 쪽, 아니면 구간(win) 쪽들 */
export function filteredOf(scene: unknown, win: number[]): Filtered {
  const ps = pagesOfScene(scene);
  if (ps.length === 1) return { pages: ps, exact: true };
  const w = (ps.length ? ps : win).filter((n) => n > 0);
  return w.length === 1 ? { pages: w, exact: true } : { pages: w, exact: false };
}
/** "원문에서 확인 안 된 내용 1개(p.12)는 영상에서 뺐어요" · "원문에서 확인 안 된 p.12~14 내용 중 1개는 영상에서 뺐어요" · "모든 장면 원문 확인 완료" */
export function filterLine(xs: Filtered[]): string {
  if (!xs.length) return "모든 장면 원문 확인 완료";
  const exact = [...new Set(xs.filter((x) => x.exact).map((x) => x.pages[0]))].sort((a, b) => a - b);
  const ranges = new Map<string, number>();
  for (const x of xs)
    if (!x.exact && x.pages.length) {
      const a = Math.min(...x.pages), b = Math.max(...x.pages);
      const key = a === b ? `p.${a}` : `p.${a}~${b}`;
      ranges.set(key, (ranges.get(key) || 0) + 1);
    }
  const parts = [...exact.map((p) => `p.${p}`), ...[...ranges].map(([r, n]) => `${r} 내용 중 ${n}개`)];
  const more = parts.length > 3 ? " 외" : "";
  if (!exact.length && ranges.size === 1) return `원문에서 확인 안 된 ${parts[0]}는 영상에서 뺐어요`;
  return `원문에서 확인 안 된 내용 ${xs.length}개(${parts.slice(0, 3).join(", ")}${more})는 영상에서 뺐어요`;
}
/** 재생 중 장면 옆 작은 출처 표시: "원문 p.12" · "원문 p.12~14" · "원문 p.12, 15" */
export function srcLabel(ps: number[]): string {
  if (!ps.length) return "";
  const a = [...new Set(ps)].sort((x, y) => x - y);
  if (a.length === 1) return `원문 p.${a[0]}`;
  return a.every((n, i) => !i || n === a[i - 1] + 1) ? `원문 p.${a[0]}~${a[a.length - 1]}` : `원문 p.${a.slice(0, 3).join(", ")}`;
}
/** 조립 로그의 빠진 장면 줄 → [장면 종류, 길이 컷인가] (예전 장면 틀 stage.ts와 lib/pdfm/player 둘 다) */
function dropOf(x: string): [string, boolean] | null {
  const m = /^"(.*)" 장면은 모르는 종류/.exec(x) || /^(\S+) 장면을 뺐어요:/.exec(x);
  if (m) return [m[1], false];
  const c = /^길이: (explain)은/.exec(x) || /^길이: .*?([a-z]+) 장면\(/.exec(x);
  return c ? [c[1], true] : null;
}
/** 조립 로그로 빠진 장면을 짚는다 (로그는 장면 차례대로라 뒤에서부터 종류가 같은 장면과 짝짓는다). i = 대본 장면 번호 */
export function dropsOf(scenes: unknown[], log: string[], max = 14): { i: number; len: boolean }[] {
  const ds = log.map(dropOf).filter((x): x is [string, boolean] => !!x);
  const out: { i: number; len: boolean }[] = [];
  const list = scenes.slice(0, max);
  for (let i = list.length - 1, j = ds.length - 1; i >= 0 && j >= 0; i--)
    if (String((list[i] as { type?: unknown } | null)?.type) === ds[j][0]) out.unshift({ i, len: ds[j--][1] });
  return out;
}
