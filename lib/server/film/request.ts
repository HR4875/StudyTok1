// 모션 쇼츠 API의 요청 본문을 믿지 않고 다시 다듬는다 (크기·개수 제한 포함).
import { parsePlan, usablePlan, type SeriesPlan } from "../../film/plan";
import { FILM_LIMITS, type FilmImage, type FilmInventoryRequest, type FilmInvPage, type FilmMapRequest, type FilmPageImage, type FilmPlanRequest, type PageKind } from "../../film/types";
import { cleanStr } from "../../text";
import { AiError } from "../claude";

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** 줄바꿈과 탭만 남기고 나머지 제어 문자는 뺀다 */
const plain = (v: unknown, max: number): string =>
  typeof v === "string"
    ? v
        .replace(/\r/g, "")
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g, "")
        .slice(0, max)
    : "";

export function parsePlanRequest(body: unknown): FilmPlanRequest {
  const b = obj(body);
  const topic = cleanStr(b.topic, FILM_LIMITS.topicChars);
  const source = plain(b.source, FILM_LIMITS.sourceChars).trim();
  const letters = source.replace(/\s/g, "").length;
  const images: FilmImage[] = [];
  if (Array.isArray(b.images))
    for (const x of b.images.slice(0, FILM_LIMITS.v1Images)) {
      const o = obj(x);
      const type = o.type === "image/png" || o.type === "image/webp" ? o.type : o.type === "image/jpeg" ? "image/jpeg" : null;
      if (type && typeof o.data === "string" && o.data.length <= FILM_LIMITS.v1ImageChars && /^[A-Za-z0-9+/]+=*$/.test(o.data.slice(0, 4000))) images.push({ type, data: o.data });
    }
  if (!topic && letters < 200 && !images.length) throw new AiError("주제를 쓰거나, 글자가 200자 넘는 자료나 사진을 넣어 주세요", "EMPTY", 400);
  const max = Math.min(FILM_LIMITS.planMax, Math.max(1, Math.round(Number(b.max)) || FILM_LIMITS.planDefault));
  return { topic, source: letters >= 40 ? source : "", max, ...(images.length ? { images } : {}) };
}

/** ahead: 사람이 누른 것이 아니라 앞 편을 보는 동안 미리 만드는 요청 */
export function parseShortRequest(body: unknown): { plan: SeriesPlan; k: number; ahead: boolean } {
  const b = obj(body);
  const planText = plain(b.planText, FILM_LIMITS.planChars);
  const plan = usablePlan(parsePlan(planText));
  if (!plan.series || !plan.shorts.length) throw new AiError("시리즈 계획을 읽지 못했어요", "BAD_REQUEST", 400);
  const k = Math.round(Number(b.k));
  if (!Number.isFinite(k) || k < 1 || k > plan.shorts.length) throw new AiError("없는 편이에요", "BAD_REQUEST", 400);
  return { plan, k, ahead: b.ahead === true };
}

/** 같은 범위 새 문제: 계획, 이미 낸 문제(겹치지 않게), 문제를 낼 편 */
export function parseQuizRequest(body: unknown): { plan: SeriesPlan; have: string[]; ks: number[]; n: number } {
  const b = obj(body);
  const plan = usablePlan(parsePlan(plain(b.planText, FILM_LIMITS.planChars)));
  if (!plan.series || !plan.shorts.length) throw new AiError("시리즈 계획을 읽지 못했어요", "BAD_REQUEST", 400);
  const have = (Array.isArray(b.have) ? b.have : []).filter((x): x is string => typeof x === "string").slice(-FILM_LIMITS.quizHave).map((x) => plain(x, 200).replace(/\n/g, " "));
  const all = plan.shorts.map((_, i) => i + 1);
  const ks0 = (Array.isArray(b.ks) ? b.ks : []).map((x) => Math.round(Number(x))).filter((k) => all.includes(k));
  const ks = ks0.length ? [...new Set(ks0)].sort((x, y) => x - y) : all;
  const n = Math.min(10, Math.max(1, Math.round(Number(b.n)) || FILM_LIMITS.quizN));
  return { plan, have, ks, n };
}

// ── v2 (FILM_V2): 자료 목록 → 짧은 지도 → 편마다 대본+공부 (design-final §2.2, §2.3, §5.2) ──

/** 한 묶음의 쪽 수 상한 (보통 10쪽, 바이트 규칙으로 더 작아진다) */
const INV_PAGES = 24;
/** 한 쪽 글자 수 상한 */
const PAGE_CHARS = 12_000;
const KINDS: readonly PageKind[] = ["blank", "figure", "formula", "text"];
const int = (v: unknown): number => Math.round(Number(v));

/** 쪽 번호가 붙은 사진들: 형식이 맞는 것만, FILM_LIMITS.images 장까지, 쪽 순서로 */
function pageImages(v: unknown): FilmPageImage[] {
  const out: FilmPageImage[] = [];
  if (!Array.isArray(v)) return out;
  for (const x of v.slice(0, FILM_LIMITS.images)) {
    const o = obj(x);
    const type = o.type === "image/png" || o.type === "image/webp" ? o.type : o.type === "image/jpeg" ? "image/jpeg" : null;
    const p = int(o.p);
    if (type && Number.isFinite(p) && p >= 1 && typeof o.data === "string" && o.data.length <= FILM_LIMITS.imageChars && /^[A-Za-z0-9+/]+=*$/.test(o.data.slice(0, 4000)))
      out.push({ type, data: o.data, p });
  }
  return out.sort((a, b) => a.p - b.p);
}

/** POST /api/film/inventory: 한 묶음의 쪽들, 그 쪽들의 사진, 앞 2쪽 맥락 */
export function parseInventoryRequest(body: unknown): FilmInventoryRequest {
  const b = obj(body);
  const topic = cleanStr(b.topic, FILM_LIMITS.topicChars);
  const seen = new Set<number>();
  const pages: FilmInvPage[] = [];
  for (const x of Array.isArray(b.pages) ? b.pages.slice(0, INV_PAGES) : []) {
    const o = obj(x);
    const n = int(o.n);
    if (!Number.isFinite(n) || n < 1 || n > 5000 || seen.has(n)) continue;
    seen.add(n);
    const kind: PageKind = KINDS.includes(o.kind as PageKind) ? (o.kind as PageKind) : "text";
    const text = plain(o.text, PAGE_CHARS).trim();
    pages.push(text ? { n, kind, text } : { n, kind });
  }
  if (!pages.length) throw new AiError("목록을 만들 쪽이 없어요", "EMPTY", 400);
  pages.sort((x, y) => x.n - y.n);
  const images = pageImages(b.images).filter((im) => seen.has(im.p));
  const context = plain(b.context, 6000).trim();
  return { topic, pages, ...(images.length ? { images } : {}), ...(context ? { context } : {}) };
}

/** POST /api/film/map: 시리즈 블록과 자료의 쪽 수 */
export function parseMapRequest(body: unknown): FilmMapRequest {
  const b = obj(body);
  const topic = cleanStr(b.topic, FILM_LIMITS.topicChars);
  const ledgerText = plain(b.ledgerText, FILM_LIMITS.ledgerChars).trim();
  if (!/^\s*ITEM\s/m.test(ledgerText)) throw new AiError("자료 목록을 읽지 못했어요", "BAD_REQUEST", 400);
  const pages = Math.min(5000, Math.max(1, int(b.pages) || 1));
  return { topic, ledgerText: ledgerText + "\n", pages };
}

export interface Short2Parsed {
  /** 시리즈 블록이 붙은 v2 계획 (parsePlan(planText, ledgerText)) */
  plan: SeriesPlan;
  /** 보낸 시리즈 블록 그대로 (캐시되는 부분이라 한 글자도 바꾸지 않는다) */
  ledgerText: string;
  /** /api/film/map 이 돌려준 계획 표기 (SHORT 줄을 그대로 읽어 브리프에 넣는다) */
  planText: string;
  k: number;
  src: string;
  images: FilmPageImage[];
  ahead: boolean;
  /** 이 시리즈에 지금까지 쓴 돈(USD)과 상한. 미리 만드는 요청이 상한을 넘으면 서버가 막는다 */
  spent: number;
  budget: number;
}

/** POST /api/film/short2: 계획, 시리즈 블록, 몇 편, 그 편의 원문 글과 그림 쪽 사진 */
export function parseShort2Request(body: unknown): Short2Parsed {
  const b = obj(body);
  const planText = plain(b.planText, FILM_LIMITS.planChars);
  // 시리즈 블록은 캐시 열쇠라 줄바꿈 정리 말고는 손대지 않는다 (trim도 하지 않는다)
  const ledgerText = plain(b.ledgerText, FILM_LIMITS.ledgerChars);
  if (!/^\s*ITEM\s/m.test(ledgerText)) throw new AiError("자료 목록이 없어요. 처음부터 다시 만들어 주세요", "BAD_REQUEST", 400);
  const plan = usablePlan(parsePlan(planText, ledgerText));
  if (!plan.series || !plan.shorts.length) throw new AiError("시리즈 계획을 읽지 못했어요", "BAD_REQUEST", 400);
  const k = int(b.k);
  if (!Number.isFinite(k) || k < 1 || k > plan.shorts.length) throw new AiError("없는 편이에요", "BAD_REQUEST", 400);
  const usd = (v: unknown) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  return {
    plan,
    ledgerText,
    planText,
    k,
    src: plain(b.src, FILM_LIMITS.sourceChars).trim(),
    images: pageImages(b.images).slice(0, FILM_LIMITS.writerImages),
    ahead: b.ahead === true,
    spent: usd(b.spent),
    budget: usd(b.budget),
  };
}
