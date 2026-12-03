"use client";
// 모션 쇼츠 만들기: 서버의 두 API(/api/film/plan, /api/film/short)를 부르고 진행 상황을 화면에 알린다.
// 한 번에 하나만 만든다. 화면을 옮겨 다녀도 만들기는 이어지도록 상태를 화면 밖(이 파일)에 둔다.
import { pickedDesign, recommendDesign } from "./design";
import { useSyncExternalStore } from "react";
import { ApiError, RETRYABLE, getHealth, postStream } from "../api";
import type { Usage } from "../schema";
import { FILM_LIMITS, type FilmImage, type FilmInventoryRequest, type FilmInventoryResult, type FilmMapResult, type FilmPageImage, type FilmPlanResult, type FilmQuizResult, type FilmShort2Result, type FilmShortResult, type PageKind } from "./types";
import { addMoreSet, moreAsked } from "./more";
import { quizLines } from "./script";
import { addSeries, addShort, getSeries, loadShort, madeKs, nextSetOf, openNextSet, pdfmOf, sourceInfoOf, subscribe, totalOf, updatePlanText } from "./store";
import { checkCoverage, isCompleteShort, pageNo, pagesIn, parsePlan, planToText, usablePlan, withMarks, type SourcePage } from "./plan";
import { checkInventory, fitSeriesBlock, parseLedger } from "./ledger";
import { docPages, ensurePage, hiresUrl, needsImage, openDocId, pageBase64, pageTextsOf, type PageMeta } from "./pages";
import { formulaScore, parsePdfm, pdfmInput, pdfmShell, pdfmUsd, wordsOf, type PdfmScript } from "./pdfm";
import { setsOf, type PdfmSet } from "./sets";
import { PDFM_V2, episodePages, mockScript, pageData } from "./pdfm2";
import { dryBuild, writeScript } from "../pdfm/make";
import { addTerms, addUsd, doneProgress, failProgress, pauseProgress, setSeries, shortReady, startProgress, stepProgress } from "./progress";
import { HOST } from "./host";

export interface GenBusy {
  kind: "plan" | "short" | "quiz";
  /** 만드는 편 (kind가 short일 때) */
  sid: string;
  k: number;
  /** 서버가 알려 준 지금 하는 일 */
  message: string;
  /** 계획 중일 때: 지금까지 정해진 편 제목 */
  titles: string[];
  /** 시작한 시각 (Date.now) */
  t0: number;
  /** 보는 동안 다음 편을 미리 만드는 중: 사람이 직접 누른 만들기가 오면 자리를 내준다 */
  ahead?: boolean;
}

export interface GenError {
  kind: "plan" | "short" | "quiz";
  sid: string;
  k: number;
  message: string;
  code: string;
}

export interface GenState {
  /** wait: 확인 중, ok: 만들 수 있음, none: 서버에 AI 키가 없어 이미 있는 편만 볼 수 있음, down: 서버에 닿지 못함 (연결되면 다시 확인한다) */
  avail: "wait" | "ok" | "none" | "down";
  /** 예시 모드(MOCK_AI=1): AI를 부르지 않고 내장 대본으로 답한다 */
  mock: boolean;
  busy: GenBusy | null;
  error: GenError | null;
  /** v2 (FILM_V2) 만들기 한 번: 목록 → 지도 → 편마다 대본 (동시에 3편까지). v1 만들기에서는 null */
  v2: V2Run | null;
}

let gen: GenState = { avail: "wait", mock: false, busy: null, error: null, v2: null };
let ctl: AbortController | null = null;
/** 이 화면을 연 뒤에 만들기가 한 번이라도 됐는지. 만들기에 허락을 묻는 곳(HOST.asks)에서는 그 뒤부터만 미리 만든다: 보는 도중에 허락 창이 뜨지 않게 */
let used = false;
/** 만들기가 실패한 뒤로는 사람이 누른 만들기가 다시 될 때까지 미리 만들지 않는다: 한도에 걸렸거나 끊긴 채로, 볼 때마다 혼자 다시 부르지 않게 */
let aheadOff = false;
/** 사람이 "그만"으로 멈춘 편 ("시리즈:편"). 그 편은 사람이 직접 누를 때까지 미리 만들지 않는다 */
const declined = new Set<string>();
let asking = false;
let tries = 0;
let retryTimer = 0;
let watching = false;
const listeners = new Set<() => void>();
const set = (patch: Partial<GenState>) => {
  gen = { ...gen, ...patch };
  listeners.forEach((fn) => fn());
};
const setBusy = (patch: Partial<GenBusy>) => {
  if (gen.busy) set({ busy: { ...gen.busy, ...patch } });
};

export function useGen(): GenState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => gen,
    () => gen,
  );
}
export const getGen = (): GenState => gen;
/** 사람이 직접 누른 것을 만드는 중인지. 미리 만드는 편은 직접 누른 만들기에 자리를 내주므로 단추를 막지 않는다 */
export const blocking = (g: GenState): boolean => !!g.busy && !g.busy.ahead;

/** 다시 물어볼 때까지 기다리는 시간(ms). 세 번까지만 스스로 다시 묻고, 그 뒤로는 연결이 돌아오거나 화면을 다시 볼 때 묻는다. */
const RETRY_MS = [1500, 5000, 12000];

/** 처음 한 번만: 만들던 편의 시리즈가 지워지면 요청을 멈추고, 연결이 돌아오면 서버를 다시 확인한다 */
function watch(): void {
  if (watching || typeof window === "undefined") return;
  watching = true;
  subscribe(() => {
    // 이 창이나 다른 탭에서 시리즈를 지웠다: 끝나도 둘 곳이 없는 요청은 멈추고, 그 시리즈의 오류 표시도 지운다
    const b = gen.busy;
    if (b && b.kind === "short" && !getSeries(b.sid)) stopGen();
    const e = gen.error;
    if (e && e.kind === "short" && !getSeries(e.sid)) set({ error: null });
    if (run2 && run2.sid && !getSeries(run2.sid)) stopV2();
  });
  const again = () => {
    if (gen.avail !== "down" && gen.avail !== "wait") return;
    tries = 0;
    initGen();
  };
  window.addEventListener("online", again);
  // 미리 만드는 중에 화면을 닫거나 새로 열면, 다른 탭이나 새로 연 화면이 그 편을 다시 미리 만들 수 있게 적어 둔 것을 지운다
  window.addEventListener("pagehide", () => {
    const b = gen.busy;
    if (b && b.ahead) lease(b.sid + ":" + b.k, false);
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) again();
  });
}

/**
 * 만들 수 있는 서버인지 확인한다 (화면이 뜰 때마다 불러도 된다: 이미 답을 얻었으면 아무것도 하지 않는다).
 * 서버에 닿지 못한 것은 키가 없는 것과 다르다. 잠깐 끊긴 것일 수 있으니 몇 번 다시 묻는다.
 */
export function initGen(): void {
  watch();
  if (asking || gen.avail === "ok" || gen.avail === "none") return;
  asking = true;
  window.clearTimeout(retryTimer);
  void getHealth().then((h) => {
    asking = false;
    if (h) {
      tries = 0;
      set({ avail: h.hasKey || h.mock ? "ok" : "none", mock: !!h.mock });
      return;
    }
    const wait = RETRY_MS[tries];
    tries += 1;
    // 첫 실패는 조용히 다시 묻고, 거듭 실패하면 닿지 못했다고 알린다
    if (tries >= 2 || wait == null) set({ avail: "down" });
    if (wait != null) retryTimer = window.setTimeout(initGen, wait);
  });
}

/** 오류 칸의 "다시 시도하기": 기다리던 재시도를 앞당겨 지금 다시 묻는다 */
export function retryGen(): void {
  tries = 0;
  set({ avail: "wait" });
  initGen();
}

export function stopGen(): void {
  const b = gen.busy;
  if (b && b.kind === "short") declined.add(b.sid + ":" + b.k);
  // v2: 만드는 중인 그 편만 멈춘다 (만들기 화면의 "그만두기"는 stopV2로 전체를 멈춘다)
  const planning = !!gen.v2 && ["read", "inventory", "map"].includes(gen.v2.stage);
  if (run2 && b && ((b.kind === "plan" && planning) || (b.kind === "short" && b.sid === run2.sid && run2.inflight.has(b.k)))) {
    if (b.kind === "plan") stopV2();
    else run2.inflight.get(b.k)?.ctl.abort();
    return;
  }
  ctl?.abort();
}
export function clearGenError(): void {
  if (gen.error) set({ error: null });
}

/** 다시 눌러도 소용없는 오류: 만들기 자체를 닫는다 */
const DEAD = new Set(["NO_KEY", "BAD_KEY", "NO_CREDIT", "BAD_MODEL"]);

function fail(kind: GenError["kind"], sid: string, k: number, e: unknown): void {
  const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
  if (err.code === "CANCELLED") {
    set({ busy: null });
    return;
  }
  aheadOff = true;
  set({ busy: null, error: { kind, sid, k, message: err.message, code: err.code }, ...(DEAD.has(err.code) ? { avail: "none" as const } : {}) });
}

/**
 * 미리 만들던 편(busy.ahead)은 사람이 직접 누른 만들기에 자리를 내준다: 그 요청을 멈추고 true를 돌려준다.
 * 직접 누른 것을 만드는 중이면 false (한 번에 하나만 만든다).
 */
function makeRoom(): boolean {
  if (!gen.busy) return true;
  if (!gen.busy.ahead) return false;
  ctl?.abort();
  return true;
}

// ---------- 탭 사이 ----------
// 탭을 여러 개 열어 둔 사람: 같은 편을 탭마다 미리 만들지 않게, 미리 만들기 시작할 때 이 기기에 잠깐 적어 둔다.
const LEASE = "film.ahead";
/** 미리 만들기 한 편에 넉넉한 시간(ms). 이보다 오래된 표시는 탭이 닫혀 남은 것으로 본다 */
const LEASE_MS = 200_000;
const TAB = Math.random().toString(36).slice(2);
interface Lease {
  tab: string;
  key: string;
  until: number;
}
function readLease(): Lease | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(LEASE) || "null") as Partial<Lease> | null;
    return v && typeof v.tab === "string" && typeof v.key === "string" && typeof v.until === "number" ? (v as Lease) : null;
  } catch {
    return null; // 저장이 막힌 브라우저: 탭끼리 알릴 길이 없을 뿐이다
  }
}
/** 다른 탭이 지금 이 편을 미리 만드는 중인지 */
const leased = (key: string): boolean => {
  const v = readLease();
  return !!v && v.tab !== TAB && v.key === key && v.until > Date.now();
};
/** 이 탭이 미리 만들기 시작한 편을 적거나(on), 끝났을 때 지운다 */
function lease(key: string, on: boolean): void {
  try {
    if (on) window.localStorage.setItem(LEASE, JSON.stringify({ tab: TAB, key, until: Date.now() + LEASE_MS } satisfies Lease));
    else {
      const v = readLease();
      if (v && v.tab === TAB && v.key === key) window.localStorage.removeItem(LEASE);
    }
  } catch {
    /* 적지 못해도 만들기는 그대로 한다 */
  }
}

/**
 * 계획의 k편을 만든다. 이미 볼 수 있는 편이거나 다른 것을 만드는 중이면 아무것도 하지 않는다. 성공하면 true.
 * ahead: 사람이 누른 것이 아니라, 앞 편을 보는 동안 미리 만들어 두는 것. 다른 것을 만드는 중이면 시작하지 않고, 실패해도 알리지 않는다
 * (끝 화면과 목록에 만들기 단추가 그대로 있다). 사람이 누르지 않은 호출이라 삼가는 때가 있다: 만들기에 허락을 묻는 곳에서 아직 아무것도
 * 만들지 않았을 때, 앞선 만들기가 실패한 뒤, 사람이 그 편을 "그만"으로 멈춘 뒤, 다른 탭이 그 편을 미리 만드는 중일 때.
 */
export async function makeShort(sid: string, k: number, opts: { ahead?: boolean; redo?: boolean } = {}): Promise<boolean> {
  const s = getSeries(sid);
  if (gen.avail !== "ok" || !s || !s.plan || !s.plan.shorts[k - 1]) return false;
  // 이미 있는 편은 다시 만들지 않는다. 다만 이 기기에 남은 대본을 읽지 못하게 됐으면 그 자리에 다시 만든다.
  const have = s.shorts[k];
  // redo: "내용이 이상해요" 신고 뒤 사람이 누른 다시 만들기 (내가 만든 시리즈의 편만)
  if (have && !(opts.redo && !opts.ahead && have.from === "mine") && (have.from !== "mine" || loadShort(sid, k)?.scenes)) return false;
  // 원본 PDF 모션그래픽 시리즈는 편마다 대본 JSON 하나를 쓰는 길로 만든다
  if (pdfmOf(sid)) return makeShortPdfm(sid, k, opts);
  // v2 시리즈(1단계 목록이 있는 계획)는 편마다 대본+공부를 한 번에 쓰는 v2 길로 만든다
  if (s.plan.ledger) return makeShortV2(sid, k, opts);
  const key = sid + ":" + k;
  if (opts.ahead && ((HOST.asks && !used) || aheadOff || declined.has(key) || leased(key))) return false;
  const b = gen.busy;
  // 미리 만들던 바로 그 편을 눌렀으면 그대로 둔다
  if (b && (opts.ahead || (b.kind === "short" && b.sid === sid && b.k === k) || !makeRoom())) return false;
  const my = new AbortController();
  ctl = my;
  const busy: GenBusy = { kind: "short", sid, k, message: "계획한 순서대로 대본을 쓰기 시작하는 중", titles: [], t0: Date.now() };
  // 미리 만들기는 화면에 떠 있는 앞선 오류 안내를 지우지 않는다 (사람이 누른 것이 아니다)
  if (opts.ahead) {
    lease(key, true);
    set({ busy: { ...busy, ahead: true } });
  } else {
    declined.delete(key);
    set({ busy, error: null });
  }
  try {
    const { data, usage } = await postStream<FilmShortResult>(
      "/api/film/short",
      // ahead: 서버가 사람이 누르지 않은 요청임을 알게 한다 (하루 한도의 마지막 몫은 직접 누른 만들기에 남긴다)
      { planText: planToText(s.plan), k, ...(opts.ahead ? { ahead: true } : {}) },
      { signal: my.signal, onStatus: (message) => ctl === my && setBusy({ message }) },
    );
    if (!data || typeof data.raw !== "string" || !data.scenes) throw new ApiError("받은 대본을 읽지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
    addShort(sid, k, { raw: data.raw, secs: Math.round(data.secs), calls: data.calls, fix: data.fix, errs: data.errs, usd: usage?.usd ?? 0, model: data.model });
    used = true;
    if (!opts.ahead) aheadOff = false;
    if (ctl === my) set({ busy: null });
    return true;
  } catch (e) {
    // 자리를 내준 요청(ctl이 이미 다른 것)은 화면의 상태를 건드리지 않는다.
    if (ctl === my) {
      if (!opts.ahead) fail("short", sid, k, e);
      else {
        // 미리 만들기의 실패는 조용히 넘긴다. 다만 멈춘 것이 아니라 실패한 것이면, 사람이 누른 만들기가 될 때까지 미리 만들기를 쉰다
        if (!(e instanceof ApiError && e.code === "CANCELLED")) aheadOff = true;
        set({ busy: null });
      }
    }
    return false;
  } finally {
    if (opts.ahead) lease(key, false);
    if (ctl === my) ctl = null;
  }
}

/**
 * 주제나 자료로 시리즈를 계획한다. 성공하면 새 시리즈의 id를 돌려주고, 이어서 1편을 만들기 시작한다 (기다리지 않는다).
 * source는 쪽마다 [p.N] 표시를 붙인 글, label은 자료 이름(없으면 주제를 쓴다).
 */
/** from: PDF에서 만들 때 파일 이름과 쓴 마지막 쪽, 파일의 마지막 쪽 (다음 범위 이어서 만들기에 쓴다) */
export async function makePlan(topic: string, source: string, label: string, skin = "", from?: { file: string; start?: number; to: number; last: number }, images: FilmImage[] = []): Promise<string | null> {
  if (gen.avail !== "ok" || !makeRoom()) return null;
  const my = new AbortController();
  ctl = my;
  set({ busy: { kind: "plan", sid: "", k: 0, message: "자료를 읽고 교재 순서대로 개념을 나누는 중", titles: [], t0: Date.now() }, error: null });
  let id: string | null = null;
  try {
    const { data, usage } = await postStream<FilmPlanResult>(
      "/api/film/plan",
      { topic, source: source.slice(0, FILM_LIMITS.sourceChars), max: FILM_LIMITS.planDefault, ...(images.length ? { images: images.slice(0, FILM_LIMITS.v1Images) } : {}) },
      {
        signal: my.signal,
        onStatus: (message) => ctl === my && setBusy({ message }),
        onFound: (titles) => ctl === my && setBusy({ titles, message: `${titles.length}편째 계획하는 중` }),
      },
    );
    if (!data || typeof data.planText !== "string" || !data.shorts) throw new ApiError("계획을 끝까지 받지 못했어요. 자료를 조금 줄이거나 다시 눌러 주세요", "BAD_OUTPUT");
    // 디자인: 주제, 자료 이름, 계획, 자료 앞부분의 낱말로 고르고, 사람이 직접 골랐으면 그것을 쓴다
    const auto = recommendDesign([topic, label, data.planText, source.slice(0, 8000)].join("\n"));
    const design = skin ? pickedDesign(skin, auto) : auto;
    id = addSeries({ kicker: "내 자료 · " + (label || topic || "주제").slice(0, 40), planText: data.planText, secs: Math.round(data.secs), cut: data.cut, usd: usage?.usd ?? 0, design, ...(from ?? {}) });
    used = true;
    aheadOff = false;
    if (ctl === my) set({ busy: null });
  } catch (e) {
    if (ctl === my) fail("plan", "", 0, e);
  } finally {
    if (ctl === my) ctl = null;
  }
  if (id) void makeShort(id, 1);
  return id;
}

/**
 * 같은 범위 새 문제: 이미 만든 편들의 계획으로 확인 문제를 더 만든다 (영상은 만들지 않는다).
 * 이 시리즈에서 이미 낸 문제(편의 확인 문제와 앞서 만든 새 문제)는 함께 보내 겹치지 않게 한다. 성공하면 새 묶음 번호, 아니면 -1.
 */
export async function makeQuiz(sid: string): Promise<number> {
  const s = getSeries(sid);
  if (gen.avail !== "ok" || !s || !s.plan || !makeRoom()) return -1;
  const ks = madeKs(s);
  if (!ks.length) return -1;
  const have = [...ks.flatMap((k) => (loadShort(sid, k)?.script.quiz || []).map((q) => q.q)), ...moreAsked(sid)];
  const my = new AbortController();
  ctl = my;
  set({ busy: { kind: "quiz", sid, k: 0, message: "같은 범위에서 새 문제를 고르는 중", titles: [], t0: Date.now() }, error: null });
  try {
    const { data } = await postStream<FilmQuizResult>(
      "/api/film/quiz",
      { planText: planToText(s.plan), have: have.slice(-FILM_LIMITS.quizHave), ks, n: FILM_LIMITS.quizN },
      { signal: my.signal, onStatus: (message) => ctl === my && setBusy({ message }) },
    );
    const seen = new Set(have);
    const qs = data && typeof data.lines === "string" ? quizLines(data.lines).filter((q) => ks.includes(q.k) && !seen.has(q.q)) : [];
    if (!qs.length) throw new ApiError("새 문제를 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
    const i = addMoreSet(sid, qs);
    used = true;
    if (ctl === my) set({ busy: null });
    return i;
  } catch (e) {
    if (ctl === my) fail("quiz", sid, 0, e);
    return -1;
  } finally {
    if (ctl === my) ctl = null;
  }
}

// ======================================================================================================
// v2 (FILM_V2, design-final §5.2): 쪽 그림 → 1단계 목록(묶음마다 동시에) → 2단계 지도 → 편마다 대본+공부 (동시에 3편까지)
// v1 길(makePlan, 한 번에 하나)은 그대로 두고, 만들기 화면이 FILM_V2일 때만 이 길을 부른다.
// ======================================================================================================

/** 동시에 쓰는 편 수 (localhost의 HTTP/1.1 연결 6개 안에서) */
const V2_CAP = 3;
/** 예산: 쪽마다 이만큼(달러). 넘을 것 같으면 남은 편은 눌러서 만들게 멈춘다 (§5.3 hard guard) */
export const USD_PER_PAGE = 0.024;
/** 1단계 묶음: 10쪽, 본문 1.4 MB, 그림 12장 가운데 먼저 닿는 것에서 끊는다 (§2.1) */
const CHUNK_PAGES = 10;
const CHUNK_BYTES = 1_400_000;

/** 화면에 보이는 v2 만들기의 상태 (gen.v2) */
export interface V2Run {
  /** 지도가 끝나 시리즈가 생기면 그 id. 그 전에는 "" */
  sid: string;
  stage: "read" | "inventory" | "map" | "write" | "paused" | "done" | "error" | "stopped";
  /** 지금 쓰는 편들 */
  jobs: { k: number; t0: number; message: string }[];
  /** 아직 시작하지 않은 편 */
  left: number[];
  /** 실패한 편 (눌러서 다시 만든다) */
  failed: number[];
  /** 볼 수 있는 편 */
  ready: number[];
  total: number;
  /** 지금까지 쓴 돈과 예산(달러) */
  usd: number;
  budget: number;
  t0: number;
  /** 지금 하는 일 한 줄 */
  message: string;
  /** 지도가 정한 편 제목 (흘러나오는 대로) */
  titles: string[];
}

/** 한 번의 기록 (내보내기와 화면의 secs/usd 표시) */
export interface RunLog {
  stage: "inventory" | "map" | "short";
  k?: number;
  pages?: number[];
  secs: number;
  usd: number;
  cacheRead: number;
  model: string;
}

/** 만들기 화면이 넘기는 것 */
export interface V2Source {
  topic: string;
  /** 자료 이름 (파일 이름) */
  label: string;
  /** 고른 디자인 ("": 지도의 LOOK을 쓴다) */
  skin: string;
  /** PDF 지문 (lib/pdf.ts hashBytes) */
  doc: string;
  /** 쪽 분류 (lib/pdf.ts pageKinds) */
  kinds: PageMeta[];
  /** 쪽 글 */
  pages: SourcePage[];
  /** 읽을 쪽 ("12-45", 비우면 전부) */
  range: string;
  file: string;
}

interface Job {
  ctl: AbortController;
  t0: number;
  message: string;
  /** 지도가 다 오기 전에 시작한 편: 그때의 제목 (지도가 끝난 뒤 바뀌었으면 다시 쓴다) */
  early?: string;
}

interface Ctx {
  sid: string;
  planText: string;
  ledgerText: string;
  doc: string;
  kinds: Map<number, PageKind>;
  text: Map<number, string>;
  npages: number;
  budget: number;
  spent: number;
  /** 편마다 든 돈 (남은 편의 비용을 어림한다) */
  shortUsd: number[];
  started: Set<number>;
  queue: number[];
  inflight: Map<number, Job>;
  /** 사람이 직접 누른 편: 예산으로 멈춘 뒤에도 만든다 */
  forced: Set<number>;
  failed: Set<number>;
  ready: Set<number>;
  /** 시리즈가 생기기 전에 끝난 편과 그때의 제목 (지도가 끝나면 저장한다) */
  held: Map<number, { r: { data: FilmShort2Result; usage?: Usage }; early?: string }>;
  /** 다 쓴 뒤 제목이 바뀌어 다시 써야 하는 편 */
  stale: Set<number>;
  waiters: Map<number, (ok: boolean) => void>;
  /** 시리즈가 생기기 전에 먼저 시작한 편이 실패한 이유 (시리즈가 생기면 화면에 알린다) */
  fatal?: { k: number; err: ApiError };
  paused: boolean;
  stopped: boolean;
  ctl: AbortController;
  log: RunLog[];
  t0: number;
}

let run2: Ctx | null = null;

const newCtx = (o: Partial<Ctx> & Pick<Ctx, "doc" | "kinds" | "text" | "npages">): Ctx => ({
  sid: "",
  planText: "",
  ledgerText: "",
  budget: USD_PER_PAGE * Math.max(1, o.npages),
  spent: 0,
  shortUsd: [],
  started: new Set(),
  queue: [],
  inflight: new Map(),
  forced: new Set(),
  failed: new Set(),
  ready: new Set(),
  held: new Map(),
  stale: new Set(),
  waiters: new Map(),
  paused: false,
  stopped: false,
  ctl: new AbortController(),
  log: [],
  t0: Date.now(),
  ...o,
});

const setRun = (patch: Partial<V2Run>): void => {
  if (gen.v2) set({ v2: { ...gen.v2, ...patch } });
};

/** 지금 쓰는 편들을 화면 상태에 옮긴다. busy에는 가장 앞 편을 둔다 (v1 화면의 "만드는 중" 표시) */
function syncJobs(c: Ctx): void {
  if (run2 !== c) return;
  const jobs = [...c.inflight.entries()].sort((a, b) => a[0] - b[0]).map(([k, j]) => ({ k, t0: j.t0, message: j.message }));
  const first = jobs[0];
  set({
    v2: gen.v2 ? { ...gen.v2, jobs, left: c.queue.slice(), failed: [...c.failed].sort((a, b) => a - b), ready: [...c.ready].sort((a, b) => a - b), usd: c.spent, budget: c.budget } : gen.v2,
    busy: c.sid && first ? { kind: "short", sid: c.sid, k: first.k, message: first.message, titles: [], t0: first.t0 } : gen.busy && gen.busy.kind === "plan" ? gen.busy : null,
  });
}

const logRun = (c: Ctx, row: Omit<RunLog, "secs"> & { t0: number }): void => {
  const { t0, ...rest } = row;
  const r: RunLog = { ...rest, secs: Math.round((Date.now() - t0) / 100) / 10 };
  c.log.push(r);
  // 캐시가 맞는지 (§5.2: 2편째부터 cacheRead > 0 이어야 한다)
  console.info("[film v2]", r.stage, r.k ?? r.pages?.join(",") ?? "", `${r.secs}s`, `$${r.usd.toFixed(4)}`, `cacheRead=${r.cacheRead}`, r.model);
};

/** 수식 쪽의 글 앞에 붙이는 말: 식 글자는 깨졌을 수 있다 (사진이 있으면 사진을, 없으면 목록의 FORMULA를 따른다) */
export const FORMULA_NOTE = "(수식 쪽: 식 글자가 깨졌을 수 있어요. 식은 사진이나 목록의 FORMULA를 따르세요)";

/** 쪽 글 ([p.N] 표시). 수식 쪽도 넣는다: 표·숫자·단계 글은 읽히고, 깨진 식은 사진과 FORMULA 줄이 바로잡는다 */
function srcText(c: Ctx, src: string): string {
  const want = pagesIn(src);
  const pages: SourcePage[] = [];
  for (const n of [...want].sort((a, b) => a - b)) {
    const t = c.text.get(n);
    if (!t || c.kinds.get(n) === "blank") continue;
    pages.push({ n, text: c.kinds.get(n) === "formula" ? `${FORMULA_NOTE}\n${t}` : t });
  }
  return withMarks(pages).slice(0, FILM_LIMITS.sourceChars);
}

/** 대본 모델에 보낼 쪽 사진: fig=, open= 쪽 먼저, 남은 자리에 src 안의 수식·그림 쪽 (앞쪽부터) */
export function writerImagePages(kinds: Map<number, string>, src: string, fig?: string, open?: string, cap: number = FILM_LIMITS.writerImages): number[] {
  const out: number[] = [];
  for (const n of [pageNo(fig), pageNo(open)]) if (n > 0 && !out.includes(n)) out.push(n);
  for (const n of [...pagesIn(src || "")].sort((a, b) => a - b)) {
    if (out.length >= cap) break;
    const k = kinds.get(n);
    if ((k === "formula" || k === "figure") && !out.includes(n)) out.push(n);
  }
  return out.slice(0, cap);
}

async function imageOf(c: Ctx, n: number): Promise<FilmPageImage | null> {
  if (!c.doc || n < 1) return null;
  const data = await pageBase64(c.doc, n);
  return data && data.length <= FILM_LIMITS.imageChars ? { type: "image/jpeg", data, p: n } : null;
}

/** 한 편을 쓴다: v2 대본 모델이 장면과 "=== STUDY" 아래 공부 줄을 한 번에. 다시 하면 나아질 오류면 한 번 더 */
async function writeShort(c: Ctx, k: number, planText: string, job: Job): Promise<{ data: FilmShort2Result; usage?: Usage }> {
  const plan = parsePlan(planText);
  const ps = plan.shorts[k - 1];
  const src = ps ? srcText(c, ps.src) : "";
  const images: FilmPageImage[] = [];
  for (const n of writerImagePages(c.kinds, ps?.src || "", ps?.fig, ps?.open)) {
    const im = await imageOf(c, n);
    if (im) images.push(im);
  }
  const body = { planText, ledgerText: c.ledgerText, k, ...(src ? { src } : {}), ...(images.length ? { images } : {}), spent: c.spent, ...(Number.isFinite(c.budget) && !c.forced.has(k) ? { budget: c.budget } : {}) };
  for (let attempt = 0; ; attempt++) {
    const t0 = Date.now();
    try {
      const r = await postStream<FilmShort2Result>("/api/film/short2", body, {
        signal: job.ctl.signal,
        onStatus: (message) => {
          job.message = message;
          syncJobs(c);
        },
      });
      if (!r.data || typeof r.data.raw !== "string" || !r.data.scenes) throw new ApiError("받은 대본을 읽지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
      logRun(c, { stage: "short", k, t0, usd: r.usage?.usd ?? 0, cacheRead: r.usage?.cacheRead ?? 0, model: r.data.model });
      return r;
    } catch (e) {
      if (attempt >= 1 || !(e instanceof ApiError) || !RETRYABLE.has(e.code) || job.ctl.signal.aborted) throw e;
    }
  }
}

/** 다 쓴 편을 저장한다 */
function land(c: Ctx, k: number, r: { data: FilmShort2Result; usage?: Usage }, early?: string): void {
  if (run2 !== c || c.stopped) return;
  if (!c.sid) {
    c.held.set(k, { r, ...(early ? { early } : {}) });
    return;
  }
  const usd = r.usage?.usd ?? 0;
  c.spent = Math.round((c.spent + usd) * 1e6) / 1e6;
  c.shortUsd.push(usd);
  addUsd(usd);
  if (c.stale.has(k)) {
    // 지도가 끝나 보니 이 편의 제목이 바뀌었다: 버리고 다시 쓴다
    c.stale.delete(k);
    c.started.delete(k);
    c.queue.unshift(k);
    return;
  }
  const d = r.data;
  addShort(c.sid, k, { raw: d.raw, ...(d.study && d.study.trim() ? { study: d.study } : {}), secs: Math.round(d.secs), calls: d.calls, fix: d.fix, errs: d.errs, usd, model: d.model });
  used = true;
  aheadOff = false;
  c.ready.add(k);
  c.failed.delete(k);
  shortReady(c.sid, k);
  c.waiters.get(k)?.(true);
  c.waiters.delete(k);
  guard(c);
}

/**
 * 예산 점검 (§5.3): 한 편이 끝날 때마다 한 편 평균으로 어림한다. 쓰는 중인 편과 다음 한 편까지 더해 쪽 수 × $0.024를 넘으면
 * 남은 편은 멈춘다 (예산 안에서 되는 만큼은 만들고, 나머지는 눌러서 만든다). 전체 어림(total)은 기록에 남긴다.
 */
function guard(c: Ctx): void {
  if (c.paused || !c.queue.length || !Number.isFinite(c.budget) || !c.shortUsd.length) return;
  const avg = c.shortUsd.reduce((a, b) => a + b, 0) / c.shortUsd.length;
  // 지금 막 끝난 편(아직 inflight에 있다)은 빼고 센다
  const busy = Math.max(0, c.inflight.size - 1);
  const projected = c.spent + avg * (busy + 1);
  if (projected <= c.budget) return;
  c.paused = true;
  const total = c.spent + avg * (busy + c.queue.length);
  console.info("[film v2] budget", "spent", c.spent.toFixed(3), "next", projected.toFixed(3), "total", total.toFixed(3), "budget", c.budget.toFixed(3));
}

function startJob(c: Ctx, k: number, planText: string, early?: string): void {
  c.started.add(k);
  c.failed.delete(k);
  const job: Job = { ctl: new AbortController(), t0: Date.now(), message: "계획한 그림으로 대본을 쓰기 시작하는 중", ...(early ? { early } : {}) };
  const off = () => job.ctl.abort();
  c.ctl.signal.addEventListener("abort", off);
  c.inflight.set(k, job);
  syncJobs(c);
  void writeShort(c, k, planText, job)
    .then((r) => land(c, k, r, early))
    .catch((e: unknown) => {
      c.started.delete(k);
      const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
      if (err.code === "BUDGET") {
        // 서버의 비용 상한 (§5.3): 실패가 아니라 멈춤. 이 편은 눌러서 만든다
        c.paused = true;
        if (!c.queue.includes(k)) c.queue.push(k);
      } else if (err.code !== "CANCELLED") {
        c.failed.add(k);
        console.info("[film v2] short", k, "failed", err.code, err.message);
        // 1편이 실패하면 화면에 알린다. 다른 편은 목록에서 눌러 다시 만든다. 시리즈가 생기기 전이면 생긴 뒤에 알린다
        if (c.sid && (k === 1 || c.forced.has(k))) set({ error: { kind: "short", sid: c.sid, k, message: err.message, code: err.code }, ...(DEAD.has(err.code) ? { avail: "none" as const } : {}) });
        else if (!c.sid && (k === 1 || DEAD.has(err.code)) && !c.fatal) c.fatal = { k, err };
        if (DEAD.has(err.code)) c.paused = true;
      } else if (!c.stopped && run2 === c) {
        // 이 편만 "그만"으로 멈췄다: 만들지 않은 편으로 남긴다 (다 만들었다고 하지 않게)
        c.failed.add(k);
      }
      c.waiters.get(k)?.(false);
      c.waiters.delete(k);
    })
    .finally(() => {
      c.ctl.signal.removeEventListener("abort", off);
      c.inflight.delete(k);
      c.forced.delete(k);
      pump(c);
    });
}

/** 빈자리(3편까지)에 다음 편을 넣는다. 예산으로 멈췄으면 사람이 누른 편만 */
function pump(c: Ctx): void {
  if (run2 !== c || c.stopped) return;
  if (c.sid) {
    for (let i = 0; i < c.queue.length && c.inflight.size < V2_CAP; ) {
      const k = c.queue[i];
      if (c.started.has(k) || c.ready.has(k)) {
        c.queue.splice(i, 1);
        // 이미 만든 편을 기다리던 사람에게는 바로 알린다 (쓰는 중이면 그 편이 끝날 때 알린다)
        if (!c.inflight.has(k)) {
          c.waiters.get(k)?.(c.ready.has(k));
          c.waiters.delete(k);
        }
        continue;
      }
      if (c.paused && !c.forced.has(k)) {
        i++;
        continue;
      }
      c.queue.splice(i, 1);
      startJob(c, k, c.planText);
    }
  }
  syncJobs(c);
  if (!c.sid || c.inflight.size) return;
  // 쓰는 편이 없다: 다 만들었거나, 예산으로 멈췄거나, 남은 편이 실패했다
  const left = c.queue.filter((k) => !c.ready.has(k));
  if (left.length && c.paused) {
    pauseProgress(left.length, `나머지 ${left.length}편은 눌러서 만들 수 있어요`);
    setRun({ stage: "paused", message: `나머지 ${left.length}편은 눌러서 만들 수 있어요` });
  } else if (!left.length) {
    const failed = c.failed.size;
    const message = failed ? `${c.ready.size}편을 만들었어요. ${failed}편은 만들지 못했어요` : "다 만들었어요";
    doneProgress(message);
    setRun({ stage: "done", message });
  }
  if (gen.busy && gen.busy.kind === "short" && gen.busy.sid === c.sid) set({ busy: null });
}

/** 1단계 묶음: 앞 2쪽은 맥락으로만 붙인다 */
async function inventoryChunks(c: Ctx, use: number[], topic: string): Promise<FilmInventoryRequest[]> {
  const out: FilmInventoryRequest[] = [];
  let cur: FilmInventoryRequest | null = null;
  let bytes = 0;
  const textOf = (n: number) => c.text.get(n) || "";
  for (let i = 0; i < use.length; i++) {
    const n = use[i];
    const kind = c.kinds.get(n) || "text";
    const img = needsImage({ kind }) ? await imageOf(c, n) : null;
    // 깨진 수식 쪽은 그림으로만 보낸다. 그림을 못 그렸으면 깨진 글이라도 보낸다
    const text = kind === "blank" ? "" : kind === "formula" && img ? "" : textOf(n);
    const add = text.length * 3 + (img ? img.data.length : 0) + 64;
    if (!cur || cur.pages.length >= CHUNK_PAGES || (cur.pages.length && bytes + add > CHUNK_BYTES) || (img && (cur.images?.length || 0) >= FILM_LIMITS.images)) {
      const ctx = use
        .slice(Math.max(0, i - 2), i)
        .filter((m) => c.kinds.get(m) !== "formula" && textOf(m))
        .map((m) => `[p.${m}]\n${textOf(m)}`)
        .join("\n\n")
        .slice(0, 6000);
      cur = { topic, pages: [], ...(ctx ? { context: ctx } : {}) };
      out.push(cur);
      bytes = 0;
    }
    cur.pages.push({ n, kind, ...(text ? { text: `[p.${n}]\n${text}` } : {}) });
    if (img) cur.images = [...(cur.images || []), img];
    bytes += add;
  }
  return out;
}

/** 개념 이름 후보: 정의·그림 ITEM의 앞부분 (게임에 쓴다) */
const termsOf = (ledgerText: string): { items: number; terms: string[] } => {
  const L = parseLedger(ledgerText);
  const terms = L.items
    .filter((x) => x.kind === "def" || x.kind === "figure" || x.kind === "formula")
    .map((x) => x.text.split(/[:：=(\[]/)[0].trim())
    .filter((t) => t.length >= 2 && t.length <= 16);
  return { items: L.items.length, terms };
};

/** 지도 표기에서 k편까지 SHORT 줄이 다 왔는지 (앞 편들이 모두 쓸 수 있을 만큼 채워져야 번호가 맞는다) */
function earlyTitle(partial: string, k: number): string {
  const plan = parsePlan(partial);
  if (!plan.series || plan.shorts.length < k) return "";
  const head = plan.shorts.slice(0, k);
  return head.every(isCompleteShort) ? earlyKey(head[k - 1]) : "";
}

/** 먼저 시작한 편이 지도 끝에도 같은 편인지 견줄 열쇠: 제목과 covers= (지도를 고치는 부름이 covers를 바꿀 수 있다) */
const earlyKey = (s: { title: string; covers?: string[] }): string => `${s.title}\u0001${(s.covers || []).join(",")}`;

/**
 * v2로 시리즈를 만든다 (§5.2). 성공하면 시리즈 id (지도가 끝난 때). 편들은 이어서 3편씩 만든다 (기다리지 않는다).
 * 만들기 화면은 이 동안 진행(lib/film/progress.ts)을 보여 주고, 1편이 준비되면 "보기"를 띄운다.
 */
export async function makeSeriesV2(inp: V2Source): Promise<string | null> {
  if (gen.avail !== "ok" || !makeRoom() || (run2 && !run2.stopped && gen.v2 && ["read", "inventory", "map", "write"].includes(gen.v2.stage))) return null;
  const want = pagesIn(inp.range);
  const use = inp.kinds.map((p) => p.n).filter((n) => !want.size || want.has(n));
  if (!use.length) return null;
  const c = newCtx({ doc: inp.doc, kinds: new Map(inp.kinds.map((p) => [p.n, p.kind])), text: new Map(inp.pages.map((p) => [p.n, p.text])), npages: use.length });
  run2 = c;
  const t0 = Date.now();
  startProgress("자료를 읽고 있어요");
  set({
    busy: { kind: "plan", sid: "", k: 0, message: "쪽 그림을 준비하는 중", titles: [], t0 },
    error: null,
    v2: { sid: "", stage: "read", jobs: [], left: [], failed: [], ready: [], total: 0, usd: 0, budget: c.budget, t0, message: "쪽 그림을 준비하는 중", titles: [] },
  });
  const topic = (inp.topic || inp.label).slice(0, FILM_LIMITS.topicChars);
  const live = () => run2 === c && !c.stopped;
  try {
    // ── 읽기: 그림 쪽과 깨진 수식 쪽의 그림 (파일을 고른 뒤 쉬는 틈에 이미 그리고 있다) ──
    const imgPages = use.filter((n) => needsImage({ kind: c.kinds.get(n) || "text" }));
    for (let i = 0; i < imgPages.length; i++) {
      await ensurePage(c.doc, imgPages[i]);
      if (!live()) throw new ApiError("취소했어요", "CANCELLED");
      stepProgress("read", (i + 1) / imgPages.length);
    }
    stepProgress("read", 1);

    // ── 1단계 목록: 묶음마다 동시에 ──
    const chunks = await inventoryChunks(c, use, topic);
    setRun({ stage: "inventory", message: `${use.length}쪽을 ${chunks.length}묶음으로 나눠 개념 목록을 만드는 중` });
    stepProgress("inventory", 0.02, "쪽마다 개념을 빠짐없이 찾는 중");
    let doneChunks = 0;
    /** 다시 해도 읽지 못한 묶음의 쪽 (나머지 묶음으로 시리즈를 만들고 기록에 남긴다) */
    const lost: number[] = [];
    let lastErr: unknown = null;
    const got = await Promise.all(
      chunks.map(async (req) => {
        const ct0 = Date.now();
        const pages = req.pages.map((p) => p.n);
        let res: { data: FilmInventoryResult; usage?: Usage } | null = null;
        for (let attempt = 0; !res; attempt++) {
          try {
            const r = await postStream<FilmInventoryResult>("/api/film/inventory", req, {
              signal: c.ctl.signal,
              onStatus: (message) => live() && setBusy({ message }),
            });
            if (!r.data || typeof r.data.ledgerText !== "string") throw new ApiError("개념 목록을 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
            res = r;
          } catch (e) {
            const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
            if (err.code === "CANCELLED" || DEAD.has(err.code) || c.ctl.signal.aborted) throw err;
            // 한 묶음이 잠깐 실패한 것으로 시리즈 전체를 버리지 않는다: 한 번 다시, 그래도 안 되면 그 쪽들만 빼고 간다
            if (attempt < 1 && RETRYABLE.has(err.code)) continue;
            lastErr = err;
            lost.push(...pages);
            doneChunks++;
            stepProgress("inventory", doneChunks / chunks.length, `개념 목록 ${doneChunks}/${chunks.length}묶음`);
            return null;
          }
        }
        const { data, usage } = res;
        c.spent += usage?.usd ?? 0;
        addUsd(usage?.usd ?? 0);
        logRun(c, { stage: "inventory", pages, t0: ct0, usd: usage?.usd ?? 0, cacheRead: usage?.cacheRead ?? 0, model: data.model });
        // 서버가 한 번 다시 읽은 뒤에도 남은 것은 기록만 한다 (지도와 점검 C2가 다시 본다)
        const chk = checkInventory(parseLedger(data.ledgerText), { pages: Math.max(...use), only: pages, figures: pages.filter((n) => c.kinds.get(n) === "figure"), blank: pages.filter((n) => c.kinds.get(n) === "blank") });
        if (!chk.ok) console.info("[film v2] inventory issues", pages[0] + "-" + pages[pages.length - 1], chk.issues.map((x) => x.msg));
        const t = termsOf(data.ledgerText);
        addTerms(t.items, t.terms);
        doneChunks++;
        stepProgress("inventory", doneChunks / chunks.length, `개념 목록 ${doneChunks}/${chunks.length}묶음`);
        return data.ledgerText;
      }),
    );
    if (!live()) throw new ApiError("취소했어요", "CANCELLED");
    const texts = got.filter((t): t is string => typeof t === "string");
    if (!texts.length) throw lastErr instanceof ApiError ? lastErr : new ApiError("개념 목록을 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
    if (lost.length) console.info("[film v2] inventory lost pages", lost.sort((a, b) => a - b).join(","));
    // 글자 수로 자르지 않는다: 줄 단위로 덜 중요한 줄부터 빼고, 뺀 쪽은 기록과 "다 담지 못함" 표시에 남긴다
    const fit = fitSeriesBlock(texts, FILM_LIMITS.ledgerChars);
    c.ledgerText = fit.text;
    if (fit.trimmed) console.info("[film v2] ledger trimmed to fit", FILM_LIMITS.ledgerChars, "dropped pages", fit.dropped.join(","));
    const missed = [...lost, ...fit.dropped];

    // ── 2단계 지도: 흘러나오는 SHORT 줄이 닫히면 1·2편을 바로 시작한다 ──
    setRun({ stage: "map", message: "목록을 보고 편을 나누는 중" });
    stepProgress("map", 0.05, "목록을 보고 편을 나누는 중");
    let partial = "";
    const mt0 = Date.now();
    const { data: map, usage: mapUsage } = await postStream<FilmMapResult>(
      "/api/film/map",
      { topic, ledgerText: c.ledgerText, pages: use.length },
      {
        signal: c.ctl.signal,
        onStatus: (message) => live() && setBusy({ message }),
        onFound: (titles) => {
          if (!live()) return;
          setBusy({ titles, message: `${titles.length}편째 나누는 중` });
          setRun({ titles });
          addTerms(0, titles);
          stepProgress("map", Math.min(0.9, titles.length / 12));
        },
        // 서버는 다 쓴 계획 줄을 delta로 보낸다. lib/api.ts가 글을 넘겨주면(두 번째 인자) 1·2편을 지도가 끝나기 전에 시작한다
        onDelta: (_chars: number, text?: string) => {
          if (!live() || typeof text !== "string") return;
          partial += text;
          for (const k of [1, 2]) {
            // 한 번 실패한 편은 지도가 끝난 뒤에 한 번만 다시 쓴다 (delta마다 다시 부르지 않게). 멈췄으면 시작하지 않는다
            if (c.paused || c.started.has(k) || c.failed.has(k) || c.ready.has(k) || c.held.has(k) || c.inflight.size >= V2_CAP) continue;
            const title = earlyTitle(partial, k);
            if (title) startJob(c, k, partial, title);
          }
        },
      },
    );
    if (!map || typeof map.planText !== "string" || !map.shorts) throw new ApiError("편 나누기를 끝까지 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
    c.spent += mapUsage?.usd ?? 0;
    addUsd(mapUsage?.usd ?? 0);
    logRun(c, { stage: "map", t0: mt0, usd: mapUsage?.usd ?? 0, cacheRead: mapUsage?.cacheRead ?? 0, model: map.model });
    if (!live()) throw new ApiError("취소했어요", "CANCELLED");
    c.planText = map.planText;
    const plan = usablePlan(parsePlan(map.planText, c.ledgerText));
    // 점검 C1–C3, C8 (§2.4): 고치는 부름은 서버 몫이라 여기서는 기록만 한다. 빠진 개념은 시리즈 화면이 카드로 보여 준다
    const figures = use.filter((n) => c.kinds.get(n) === "figure");
    const blank = use.filter((n) => c.kinds.get(n) === "blank");
    const cov = checkCoverage(plan, null, { pages: Math.max(...use), figures, blank });
    if (!cov.ok) console.info("[film v2] coverage", cov.issues.filter((x) => x.level === "error").map((x) => x.msg));

    // 먼저 시작한 편의 제목이 지도 끝에 바뀌었으면, 다 쓴 뒤 버리고 다시 쓴다 (시작한 편은 얼려 둔다)
    // 먼저 시작한 편은 지도 앞부분만 보고 썼다: SYNTH(비교)는 SHORT 줄 뒤에 오므로, 이 편이 맡은 SYNTH가 있어도 다시 쓴다
    const redo = (k: number, early: string) => !plan.shorts[k - 1] || earlyKey(plan.shorts[k - 1]) !== early || (plan.synth || []).some((y) => y.short === k);
    for (const [k, job] of c.inflight) if (job.early && redo(k, job.early)) c.stale.add(k);

    const design = inp.skin ? pickedDesign(inp.skin, recommendDesign([topic, inp.label].join("\n"))) : undefined;
    const last = inp.kinds.length ? inp.kinds[inp.kinds.length - 1].n : 0;
    const sid = addSeries({
      kicker: "내 자료 · " + (inp.label || topic || "주제").slice(0, 40),
      planText: map.planText,
      secs: Math.round((Date.now() - t0) / 1000),
      cut: map.cut || missed.length > 0,
      usd: c.spent,
      ...(design ? { design } : {}),
      ...(inp.file && last ? { file: inp.file, start: use[0], to: use[use.length - 1], last } : {}),
      ledgerText: c.ledgerText,
      ...(c.doc ? { doc: c.doc } : {}),
      pages: use.length,
      figures,
      blank,
    });
    c.sid = sid;
    used = true;
    aheadOff = false;
    setSeries(sid, plan.shorts.length);
    stepProgress("map", 1, "1편을 쓰는 중");
    stepProgress("short1", 0.05);
    set({ busy: null });
    setRun({ sid, stage: "write", total: plan.shorts.length, message: "편마다 대본을 쓰는 중" });
    // 먼저 끝난 편을 저장하고, 나머지 편을 줄 세운다
    for (const [k, h] of c.held) {
      if (h.early && redo(k, h.early)) c.stale.add(k);
      land(c, k, h.r);
    }
    c.held.clear();
    if (c.fatal) {
      const { k, err } = c.fatal;
      c.fatal = undefined;
      set({ error: { kind: "short", sid, k, message: err.message, code: err.code }, ...(DEAD.has(err.code) ? { avail: "none" as const } : {}) });
    }
    c.queue = plan.shorts.map((x) => x.n).filter((k) => !c.started.has(k) && !c.ready.has(k));
    pump(c);
    return sid;
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
    c.ctl.abort();
    if (run2 === c) {
      if (err.code === "CANCELLED") {
        failProgress("그만뒀어요");
        set({ busy: null, v2: gen.v2 ? { ...gen.v2, stage: "stopped", message: "그만뒀어요", jobs: [] } : null });
      } else {
        failProgress(err.message);
        aheadOff = true;
        set({ busy: null, v2: gen.v2 ? { ...gen.v2, stage: "error", message: err.message, jobs: [] } : null, error: { kind: "plan", sid: "", k: 0, message: err.message, code: err.code }, ...(DEAD.has(err.code) ? { avail: "none" as const } : {}) });
      }
    }
    return null;
  }
}

/** 만들기 화면의 "그만두기": 이 v2 만들기를 모두 멈춘다 (다 만든 편은 남는다) */
export function stopV2(): void {
  const c = run2;
  if (!c || c.stopped) return;
  c.stopped = true;
  // 다시 이어 만들 때(resumeV2, 사람이 누른 한 편) 남은 편이 저절로 시작하지 않게
  c.paused = true;
  c.ctl.abort();
  for (const [, w] of c.waiters) w(false);
  c.waiters.clear();
  const left = c.queue.length + c.inflight.size;
  set({ busy: null, v2: gen.v2 ? { ...gen.v2, stage: c.sid ? "paused" : "stopped", jobs: [], message: c.sid && left ? `나머지 ${left}편은 눌러서 만들 수 있어요` : "그만뒀어요" } : null });
  if (c.sid && left) pauseProgress(left, `나머지 ${left}편은 눌러서 만들 수 있어요`);
  else failProgress("그만뒀어요");
}

/** 예산이나 "그만두기"로 멈춘 뒤 "나머지 n편 만들기": 예산 점검 없이 남은 편을 이어 만든다 */
export function resumeV2(sid: string): boolean {
  if (pdfmOf(sid)) return resumePdfm(sid);
  const c = run2;
  if (!c || c.sid !== sid || gen.avail !== "ok") return false;
  if (c.stopped) {
    c.stopped = false;
    c.ctl = new AbortController();
  }
  c.paused = false;
  c.budget = Infinity;
  const total = getSeries(sid)?.plan?.shorts.length ?? 0;
  for (let k = 1; k <= total; k++) if (!c.ready.has(k) && !c.started.has(k) && !c.queue.includes(k) && !entryOk(sid, k)) c.queue.push(k);
  setRun({ stage: "write", message: "편마다 대본을 쓰는 중", budget: c.budget });
  pump(c);
  return true;
}

const entryOk = (sid: string, k: number): boolean => !!getSeries(sid)?.shorts[k];

/** 다시 연 v2 시리즈의 한 편을 만들 때: 저장한 목록과 쪽 정보로 문맥을 다시 짠다 */
async function ctxFor(sid: string): Promise<Ctx | null> {
  const s = getSeries(sid);
  const info = sourceInfoOf(sid);
  if (!s || !s.plan || !info) return null;
  const dp = info.doc ? await docPages(info.doc) : null;
  const c = newCtx({
    doc: info.doc,
    kinds: new Map((dp?.kinds || []).map((p) => [p.n, p.kind])),
    text: new Map(Object.entries(dp?.text || {}).map(([n, t]) => [Number(n), t])),
    npages: info.pages || 1,
    sid,
    planText: s.planText,
    ledgerText: info.ledgerText,
  });
  // 사람이 하나씩 누르는 만들기라 예산으로 막지 않는다
  c.budget = Infinity;
  for (const k of madeKs(s)) c.ready.add(k);
  return c;
}

/** v2 시리즈의 k편 만들기 (사람이 누른 것). 미리 만들기(ahead)는 v2 만들기가 3편씩 알아서 하므로 하지 않는다 */
async function makeShortV2(sid: string, k: number, opts: { ahead?: boolean; redo?: boolean }): Promise<boolean> {
  if (opts.ahead) return false;
  let c = run2 && run2.sid === sid ? run2 : null;
  if (!c) {
    // 다른 v2 만들기가 한창이면 기다리게 한다
    if (run2 && !run2.stopped && (run2.inflight.size || (gen.v2 && ["read", "inventory", "map"].includes(gen.v2.stage)))) return false;
    c = await ctxFor(sid);
    if (!c) return false;
    run2 = c;
    set({ v2: { sid, stage: "write", jobs: [], left: [], failed: [], ready: [...c.ready], total: getSeries(sid)?.plan?.shorts.length ?? 0, usd: 0, budget: c.budget, t0: Date.now(), message: "", titles: [] } });
  }
  if (c.stopped) {
    c.stopped = false;
    c.ctl = new AbortController();
  }
  if (c.inflight.has(k)) return new Promise((res) => c!.waiters.set(k, res));
  if (opts.redo) c.ready.delete(k);
  c.started.delete(k);
  c.forced.add(k);
  c.failed.delete(k);
  c.queue = [k, ...c.queue.filter((x) => x !== k)];
  clearGenError();
  const p = new Promise<boolean>((res) => c!.waiters.set(k, res));
  pump(c);
  // 빈자리가 없어 아직 시작하지 못했어도 기다린다 (앞 편이 끝나면 들어간다)
  return p;
}

/** v2 만들기에서 이 편을 쓰는 중인지 (시리즈 화면의 "만드는 중" 표시) */
export const jobOf = (g: GenState, sid: string, k: number): { k: number; t0: number; message: string } | null => (g.v2 && g.v2.sid === sid ? g.v2.jobs.find((j) => j.k === k) ?? null : null);

/** 이번 v2 만들기의 기록을 JSON 파일로 내려받는다 (run-live, 점검 보고서용) */
export function exportRun(sid: string): boolean {
  const s = getSeries(sid);
  const info = sourceInfoOf(sid);
  if (!s || !info || typeof document === "undefined") return false;
  const c = run2 && run2.sid === sid ? run2 : null;
  const shorts: Record<number, { raw: string; usd: number; secs: number; model: string; errs: number }> = {};
  for (const k of madeKs(s)) {
    const e = s.shorts[k];
    if (e && e.from === "mine") shorts[k] = { raw: e.raw, usd: e.made.usd, secs: e.made.secs, model: e.made.model, errs: e.made.errs };
  }
  const out = {
    sid,
    at: new Date().toISOString(),
    title: s.title,
    pages: info.pages,
    figures: info.figures,
    blank: info.blank,
    budget: USD_PER_PAGE * Math.max(1, info.pages),
    usd: c ? c.spent : undefined,
    secs: c ? Math.round((Date.now() - c.t0) / 1000) : undefined,
    log: c ? c.log : [],
    ledgerText: info.ledgerText,
    planText: s.planText,
    shorts,
  };
  try {
    const url = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `studytok-run-${sid}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    return true;
  } catch {
    return false;
  }
}

/** 끝났거나 멈춘 v2 만들기를 화면에서 치운다 (만들기 화면의 "새로 만들기"). 만들던 편이 있으면 그대로 두고 화면만 비운다 */
export function dismissV2(): void {
  if (!gen.v2) return;
  if (run2 && (run2.inflight.size || ["read", "inventory", "map"].includes(gen.v2.stage))) return;
  set({ v2: null });
}


// ───────────────────────── 원본 PDF 모션그래픽 (1202_C) ─────────────────────────
// 쪽 고르기는 코드가 한다 (공식이 몰린 연속 1~2쪽, 세트·범위는 lib/film/sets.ts). 12/3부터 편마다 한 편 숏폼과 같은 새 엔진(lib/pdfm):
// 쪽 단어·개념 지도(lib/film/pdfm2.ts) → /api/film/pdfm (자료 캐시 + 패치 한 번, 편당 $0.05 안) → 재생은 components/film/pdfm/player2.ts.
// 시간·위치·색·계산은 재생기가 정한다. 편 2개씩 동시에 쓴다. 비용은 진행 상황(디버그 창)에만 남긴다. 예전 편(pdfm.v 없음)은 예전 장면 틀로 재생한다.
const PDFM_CAP = 2;

/** 시리즈 계획 줄: 편마다 쪽 묶음 하나 (제목은 대본이 오면 바꾼다) */
const pdfmLabel = (w: number[]): string => `p.${w[0]}${w.length > 1 ? "–" + w[w.length - 1] : ""}`;
function pdfmPlanText(series: string, windows: number[][], titles: Record<number, string> = {}): string {
  const out = [`SERIES ${series}`];
  windows.forEach((w, i) => {
    const t = (titles[i + 1] || `${pdfmLabel(w)} 공식 풀이`).replace(/[|\n]/g, " ");
    out.push(`SHORT ${i + 1} | ${t} | concept=${t} | src=${w[0]}-${w[w.length - 1]}`);
    out.push("STEP 1 교재 쪽에서 오늘의 공식 찾기 => 원본 그대로");
    out.push("STEP 2 공식 조각마다 뜻 풀기 => 왜 그렇게 계산하는지");
    out.push("STEP 3 퀴즈로 확인 => 힌트는 공식 자리");
  });
  return out.join("\n") + "\n";
}

type Written = { script: PdfmScript; raw: string; usd: number; secs: number; model: string; v?: number; pages?: number[] };
/** 새 엔진 대본 오류 (lib/pdfm/make의 {code, message}) → 화면 오류 */
const PDFM_ERR: Record<string, string> = {
  net: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요",
  bad_output: "대본이 이상하게 왔어요. 다시 눌러 주세요",
  TIMEOUT: "대본이 늦어지고 있어요. 다시 눌러 주세요",
  LIMIT: "오늘 만들 수 있는 횟수를 다 썼어요. 내일 다시 해 주세요",
  TOO_BIG: "이 쪽은 글이 너무 많아 한 편으로 만들 수 없어요. 범위를 좁혀 주세요",
};
function pdfmErr(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const x = (e || {}) as { code?: string; message?: string };
  const code = x.code === "net" ? "NETWORK" : x.code === "bad_output" ? "BAD_OUTPUT" : x.code || "NETWORK";
  return new ApiError(PDFM_ERR[x.code || ""] || x.message || "대본을 만들지 못했어요. 다시 눌러 주세요", code);
}

/**
 * 한 편 쓰기 (12/3 이관: 한 편 숏폼과 같은 새 엔진). 편 쪽을 lib/pdfm/read로 읽어(단어·곁글·개념 지도·장면 예산) /api/film/pdfm 에 보낸다:
 * 자료 캐시 + 문제가 있으면 패치 한 번, 합계 $0.05 안 (lib/pdfm/make writeScript). 예시 모드면 원문 낱말로만 짠 대본.
 * 파일이 닫혔고 남긴 쪽 단어도 없으면(예전 시리즈) 예전 길로 쓴다.
 */
async function writePdfm(doc: string, pages: number[], signal: AbortSignal, onStatus: (m: string) => void): Promise<Written> {
  const t0 = Date.now();
  onStatus("쪽마다 글과 개념을 읽는 중");
  const pp = await episodePages(doc, pages, false);
  if (signal.aborted) throw new ApiError("취소했어요", "CANCELLED");
  if (!pp) {
    console.info("[film pdfm] 새 엔진 쪽 단어가 없어 예전 길로 써요", pages.join(","));
    return writePdfmOld(doc, pages, signal, onStatus);
  }
  onStatus("대본을 쓰는 중");
  let w;
  try {
    w = await writeScript(pp, pages, { alive: () => !signal.aborted, signal, stage: (x) => onStatus(x === "build" ? "장면을 맞춰 보는 중" : "빠진 장면을 고치는 중") });
  } catch (e) {
    throw signal.aborted ? new ApiError("취소했어요", "CANCELLED") : pdfmErr(e);
  }
  if (!w || signal.aborted) throw new ApiError("취소했어요", "CANCELLED");
  let script = w.script;
  let T = w.r.T;
  if (w.mock) {
    script = mockScript(pp, w.picked.length ? w.picked : pages);
    T = dryBuild(pp, script).T;
  }
  console.info("[film pdfm]", pages.join(","), `${((Date.now() - t0) / 1000).toFixed(1)}s`, `$${w.usd.toFixed(4)}`, w.model, `영상 ${T.toFixed(1)}s`, ...w.stats.log.slice(0, 3));
  if (T < 8) throw new ApiError("이 쪽으로는 장면을 거의 만들지 못했어요. 다시 눌러 주세요", "THIN");
  // 예산($0.05) 때문에 뒤 쪽을 뺐으면(writeScript fitInput) 보낸 쪽만 이 편의 쪽으로 남긴다
  const used = w.picked.length && w.picked.length < pages.length ? w.picked : pages;
  if (used !== pages) console.info("[film pdfm] 예산 때문에 쪽을 줄였어요", pages.join(","), "→", used.join(","));
  return { script, raw: pdfmShell(script, used), usd: w.usd, secs: Math.round((Date.now() - t0) / 1000), model: w.model, v: PDFM_V2, pages: used };
}

/** 예전 길 (파일이 닫혔고 새 엔진 쪽 단어도 남지 않은 예전 시리즈만): 쪽 글 조각으로 단어를 짜서 /api/film/pdfm/series 를 부른다 */
async function writePdfmOld(doc: string, pages: number[], signal: AbortSignal, onStatus: (m: string) => void): Promise<Written> {
  const texts = await pageTextsOf(doc);
  const pp: { n: number; words: ReturnType<typeof wordsOf> }[] = [];
  for (const n of pages) {
    const img = await hiresUrl(doc, n);
    pp.push({ n, words: wordsOf(texts[n] || [], img ? img.h / img.w : 1.414) });
  }
  const input = pdfmInput(pp);
  const t0 = Date.now();
  const { data, usage } = await postStream<{ text: string; secs: number; model: string }>("/api/film/pdfm/series", { input, pages }, { signal, onStatus });
  if (!data || typeof data.text !== "string") throw new ApiError("대본을 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
  let script: PdfmScript;
  try {
    script = parsePdfm(data.text);
  } catch {
    throw new ApiError("받은 대본을 읽지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT");
  }
  const usd = usage?.usd ?? pdfmUsd(input, data.text);
  console.info("[film pdfm]", pages.join(","), `${((Date.now() - t0) / 1000).toFixed(1)}s`, `$${usd.toFixed(4)}`, `in≈${input.length}자`, data.model);
  return { script, raw: pdfmShell(script, pages), usd, secs: Math.round((Date.now() - t0) / 1000), model: data.model };
}

/** 다 쓴 편을 저장하고, 시리즈 목록의 편 이름을 대본 제목으로 바꾼다 */
function landPdfm(sid: string, k: number, pages: number[], r: Written): void {
  addShort(sid, k, { raw: r.raw, secs: r.secs, calls: 1, fix: "", errs: 0, usd: r.usd, model: r.model, pdfm: { pages, script: r.script, ...(r.v ? { v: r.v } : {}) } });
  const pm = pdfmOf(sid);
  const s = getSeries(sid);
  if (pm && s && s.plan) {
    const titles: Record<number, string> = {};
    s.plan.shorts.forEach((x, i) => (titles[i + 1] = x.title));
    if (r.script.title) titles[k] = String(r.script.title).slice(0, 40);
    updatePlanText(sid, pdfmPlanText(s.plan.series, pm.windows, titles));
  }
}

function startPdfm(c: Ctx, k: number): void {
  const pm = pdfmOf(c.sid);
  const pages = pm?.windows[k - 1];
  if (!pm || !pages) return;
  c.started.add(k);
  c.failed.delete(k);
  const job: Job = { ctl: new AbortController(), t0: Date.now(), message: `${pdfmLabel(pages)} 공식을 푸는 대본을 쓰는 중` };
  const off = () => job.ctl.abort();
  c.ctl.signal.addEventListener("abort", off);
  c.inflight.set(k, job);
  syncJobs(c);
  const t0 = Date.now();
  void writePdfm(c.doc, pages, job.ctl.signal, (m) => {
    job.message = m;
    syncJobs(c);
  })
    .then((r) => {
      if (run2 !== c || c.stopped) return;
      c.spent = Math.round((c.spent + r.usd) * 1e6) / 1e6;
      c.shortUsd.push(r.usd);
      addUsd(r.usd);
      logRun(c, { stage: "short", k, pages, t0, usd: r.usd, cacheRead: 0, model: r.model });
      landPdfm(c.sid, k, r.pages || pages, r);
      used = true;
      aheadOff = false;
      c.ready.add(k);
      shortReady(c.sid, k);
      c.waiters.get(k)?.(true);
      c.waiters.delete(k);
    })
    .catch((e: unknown) => {
      c.started.delete(k);
      const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
      if (err.code !== "CANCELLED" || (!c.stopped && run2 === c)) c.failed.add(k);
      if (err.code !== "CANCELLED") {
        console.info("[film pdfm] short", k, "failed", err.code, err.message);
        if (k === 1 || c.forced.has(k)) set({ error: { kind: "short", sid: c.sid, k, message: err.message, code: err.code }, ...(DEAD.has(err.code) ? { avail: "none" as const } : {}) });
        if (DEAD.has(err.code)) c.paused = true;
      }
      c.waiters.get(k)?.(false);
      c.waiters.delete(k);
    })
    .finally(() => {
      c.ctl.signal.removeEventListener("abort", off);
      c.inflight.delete(k);
      c.forced.delete(k);
      pumpPdfm(c);
    });
}

function pumpPdfm(c: Ctx): void {
  if (run2 !== c || c.stopped) return;
  while (c.queue.length && c.inflight.size < PDFM_CAP) {
    const k = c.queue.shift()!;
    if (c.ready.has(k) || c.started.has(k)) continue;
    if (c.paused && !c.forced.has(k)) {
      c.queue.unshift(k);
      break;
    }
    startPdfm(c, k);
  }
  syncJobs(c);
  if (c.inflight.size) return;
  const left = c.queue.filter((k) => !c.ready.has(k));
  if (left.length && c.paused) {
    pauseProgress(left.length, `나머지 ${left.length}편은 눌러서 만들 수 있어요`);
    setRun({ stage: "paused", message: `나머지 ${left.length}편은 눌러서 만들 수 있어요` });
  } else if (!left.length) {
    const message = c.failed.size ? `${c.ready.size}편을 만들었어요. ${c.failed.size}편은 만들지 못했어요` : "다 만들었어요";
    doneProgress(message);
    setRun({ stage: "done", message });
    console.info("[film pdfm] 합계", `${c.ready.size}편`, `${Math.round((Date.now() - c.t0) / 1000)}s`, `$${c.spent.toFixed(4)}`);
  }
  if (gen.busy && gen.busy.kind === "short" && gen.busy.sid === c.sid) set({ busy: null });
}

/** 원본 PDF 모션그래픽으로 시리즈를 만든다: 공식 쪽 고르기(코드) → 편마다 대본 한 번 (Sonnet) */
export async function makeSeriesPdfm(inp: V2Source): Promise<string | null> {
  if (gen.avail !== "ok" || !makeRoom() || (run2 && !run2.stopped && gen.v2 && ["read", "inventory", "map", "write"].includes(gen.v2.stage))) return null;
  const want = pagesIn(inp.range);
  const use = inp.kinds.map((p) => p.n).filter((n) => !want.size || want.has(n));
  if (!use.length) return null;
  const c = newCtx({ doc: inp.doc, kinds: new Map(inp.kinds.map((p) => [p.n, p.kind])), text: new Map(inp.pages.map((p) => [p.n, p.text])), npages: use.length });
  c.budget = Infinity;
  run2 = c;
  const t0 = Date.now();
  startProgress("자료를 읽고 있어요");
  set({
    busy: { kind: "plan", sid: "", k: 0, message: "쪽마다 글과 공식 자리를 읽는 중", titles: [], t0 },
    error: null,
    v2: { sid: "", stage: "read", jobs: [], left: [], failed: [], ready: [], total: 0, usd: 0, budget: c.budget, t0, message: "쪽마다 글과 공식 자리를 읽는 중", titles: [] },
  });
  const live = () => run2 === c && !c.stopped;
  try {
    // ── 읽기: 쪽 글과 자리 (파일을 고를 때 이미 읽어 두었다) ──
    const texts = await pageTextsOf(c.doc);
    stepProgress("read", 1);
    if (!live()) throw new ApiError("취소했어요", "CANCELLED");

    // ── 공식 쪽 찾기: 코드만 (AI 없음) ──
    setRun({ stage: "inventory", message: "공식이 몰린 쪽을 찾는 중" });
    const scores = new Map<number, number>();
    const chars = new Map<number, number>();
    for (const n of use) {
      scores.set(n, formulaScore(wordsOf(texts[n] || [], 1.414)));
      chars.set(n, (c.text.get(n) || "").length);
    }
    // 8쪽에 한 편, 6편이 한 세트 (12/3 결정). 1세트만 지금 만들고, 나머지 세트는 사람이 누를 때 만든다
    const sets = setsOf(use, scores, chars);
    const windows = sets.length ? sets[0].w : [];
    console.info("[film pdfm] 공식 점수", [...scores.entries()].filter(([, v]) => v >= 6).map(([n, v]) => `p${n}:${v}`).join(" "), "→", sets.map((x, i) => `${i + 1}세트 p${x.from}-${x.to}: ${x.w.map((w) => w.join("-")).join(", ")}`).join(" / "));
    if (!windows.length) throw new ApiError("읽을 글자가 있는 쪽을 찾지 못했어요. 다른 자료로 해 주세요", "BAD_INPUT");
    const formulaPages = [...scores.values()].filter((v) => v >= 6).length;
    addTerms(formulaPages, []);
    stepProgress("inventory", 1, `공식 쪽 ${formulaPages}곳을 찾았어요`);

    // ── 편 나누기: 쪽 묶음마다 한 편 ──
    const titles = windows.map((w) => `${pdfmLabel(w)} 공식 풀이`);
    setRun({ stage: "map", message: "편을 나누는 중", titles });
    addTerms(0, titles);
    // 편에 쓸 쪽 그림을 미리 그려 둔다 (재생기가 바로 띄운다)
    const all = [...new Set(windows.flat())];
    for (let i = 0; i < all.length; i++) {
      await hiresUrl(c.doc, all[i]);
      // 새 엔진 쪽 단어·개념 지도도 남겨 둔다 (파일을 닫은 뒤에도 편을 다시 쓸 수 있게)
      await pageData(c.doc, all[i]);
      if (!live()) throw new ApiError("취소했어요", "CANCELLED");
      stepProgress("map", (i + 1) / all.length);
    }
    const series = (inp.label || inp.topic || "내 자료").replace(/\.[a-z0-9]+$/i, "").slice(0, 40);
    const last = inp.kinds.length ? inp.kinds[inp.kinds.length - 1].n : 0;
    const sid = addSeries({
      kicker: "내 자료 · " + (inp.label || inp.topic || "주제").slice(0, 40),
      planText: pdfmPlanText(series, windows),
      secs: Math.round((Date.now() - t0) / 1000),
      cut: sets.length > 1,
      usd: 0,
      ...(inp.file && last ? { file: inp.file, start: use[0], to: sets.length > 1 ? sets[0].to : use[use.length - 1], last } : {}),
      doc: c.doc,
      pages: use.length,
      pdfm: windows,
      ...(sets.length > 1 ? { pdfmSets: sets, pdfmOpen: 1 } : {}),
    });
    if (sets.length > 1) prerenderSet(c.doc, sets[1]);
    c.sid = sid;
    used = true;
    aheadOff = false;
    setSeries(sid, windows.length);
    stepProgress("map", 1, "1편을 쓰는 중");
    stepProgress("short1", 0.05);
    set({ busy: null });
    setRun({ sid, stage: "write", total: windows.length, message: "편마다 대본을 쓰는 중" });
    c.queue = windows.map((_, i) => i + 1);
    pumpPdfm(c);
    return sid;
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError("연결이 잠깐 끊겼어요. 다시 눌러 주세요", "NETWORK");
    c.ctl.abort();
    if (run2 === c) {
      if (err.code === "CANCELLED") {
        failProgress("그만뒀어요");
        set({ busy: null, v2: gen.v2 ? { ...gen.v2, stage: "stopped", message: "그만뒀어요", jobs: [] } : null });
      } else {
        failProgress(err.message);
        set({ busy: null, v2: gen.v2 ? { ...gen.v2, stage: "error", message: err.message, jobs: [] } : null, error: { kind: "plan", sid: "", k: 0, message: err.message, code: err.code } });
      }
    }
    return null;
  }
}

/** 다음 세트의 쪽 그림을 쉬는 틈에 미리 그린다 (파일이 열려 있는 동안만. 나중에 파일 없이 그 세트를 만들 수 있게) */
function prerenderSet(doc: string, set: PdfmSet | undefined): void {
  if (!set) return;
  const ns = [...new Set(set.w.flat())];
  void (async () => {
    for (const n of ns) {
      if (openDocId() !== doc) return;
      await new Promise((r) => setTimeout(r, 300));
      await hiresUrl(doc, n).catch(() => null);
      await pageData(doc, n).catch(() => null);
    }
  })();
}

/**
 * 다음 세트 만들기 (사람이 "n세트 만들기"를 눌렀을 때). 쪽 그림이 없고 파일도 닫혔으면 "file" (파일을 다시 골라 달라고 한다).
 * 비용은 편마다 같다: 이 세트의 편 수만큼 대본을 쓴다.
 */
export async function makeNextSetPdfm(sid: string): Promise<"ok" | "file" | "busy" | "none"> {
  const nx = nextSetOf(sid);
  const pm = pdfmOf(sid);
  const s = getSeries(sid);
  if (!nx || !pm || !s || !s.plan) return "none";
  if (gen.avail !== "ok" || (run2 && run2.sid !== sid && !run2.stopped && run2.inflight.size)) return "busy";
  for (const n of new Set(nx.w.flat())) if (!(await hiresUrl(pm.doc, n).catch(() => null))) return "file";
  const titles: Record<number, string> = {};
  s.plan.shorts.forEach((x, i) => (titles[i + 1] = x.title));
  const series = s.plan.series;
  const ks = openNextSet(sid, (w) => pdfmPlanText(series, w, titles));
  if (!ks.length) return "none";
  const after = getSeries(sid);
  if (after) setSeries(sid, totalOf(after));
  const more = nextSetOf(sid);
  if (more) prerenderSet(pm.doc, { from: more.from, to: more.to, w: more.w });
  resumePdfm(sid);
  return "ok";
}

/** 원본 PDF 시리즈의 문맥 (다시 연 시리즈에서 한 편을 누를 때) */
function pdfmCtx(sid: string): Ctx | null {
  const pm = pdfmOf(sid);
  const s = getSeries(sid);
  if (!pm || !s) return null;
  const c = newCtx({ doc: pm.doc, kinds: new Map(), text: new Map(), npages: 1, sid });
  c.budget = Infinity;
  for (const k of madeKs(s)) c.ready.add(k);
  return c;
}

function resumePdfm(sid: string): boolean {
  let c = run2 && run2.sid === sid ? run2 : null;
  if (!c) {
    c = pdfmCtx(sid);
    if (!c) return false;
    run2 = c;
  }
  if (c.stopped) {
    c.stopped = false;
    c.ctl = new AbortController();
  }
  c.paused = false;
  const total = pdfmOf(sid)?.windows.length ?? 0;
  for (let k = 1; k <= total; k++) if (!c.ready.has(k) && !c.started.has(k) && !c.queue.includes(k) && !entryOk(sid, k)) c.queue.push(k);
  set({ v2: { sid, stage: "write", jobs: [], left: c.queue.slice(), failed: [], ready: [...c.ready], total, usd: c.spent, budget: c.budget, t0: Date.now(), message: "편마다 대본을 쓰는 중", titles: [] } });
  pumpPdfm(c);
  return true;
}

async function makeShortPdfm(sid: string, k: number, opts: { ahead?: boolean; redo?: boolean }): Promise<boolean> {
  if (opts.ahead) return false;
  let c = run2 && run2.sid === sid ? run2 : null;
  if (!c) {
    if (run2 && !run2.stopped && run2.inflight.size) return false;
    c = pdfmCtx(sid);
    if (!c) return false;
    run2 = c;
    set({ v2: { sid, stage: "write", jobs: [], left: [], failed: [], ready: [...c.ready], total: pdfmOf(sid)?.windows.length ?? 0, usd: 0, budget: c.budget, t0: Date.now(), message: "", titles: [] } });
  }
  if (c.stopped) {
    c.stopped = false;
    c.ctl = new AbortController();
  }
  if (c.inflight.has(k)) return new Promise((res) => c!.waiters.set(k, res));
  if (opts.redo) c.ready.delete(k);
  c.started.delete(k);
  c.forced.add(k);
  c.failed.delete(k);
  c.queue = [k, ...c.queue.filter((x) => x !== k)];
  clearGenError();
  const p = new Promise<boolean>((res) => c!.waiters.set(k, res));
  pumpPdfm(c);
  return p;
}
