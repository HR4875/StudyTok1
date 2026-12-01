// 모션 쇼츠 API의 요청 본문을 믿지 않고 다시 다듬는다 (크기·개수 제한 포함).
import { parsePlan, usablePlan, type SeriesPlan } from "../../film/plan";
import { FILM_LIMITS, type FilmImage, type FilmPlanRequest } from "../../film/types";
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
    for (const x of b.images.slice(0, FILM_LIMITS.images)) {
      const o = obj(x);
      const type = o.type === "image/png" || o.type === "image/webp" ? o.type : o.type === "image/jpeg" ? "image/jpeg" : null;
      if (type && typeof o.data === "string" && o.data.length <= FILM_LIMITS.imageChars && /^[A-Za-z0-9+/]+=*$/.test(o.data.slice(0, 4000))) images.push({ type, data: o.data });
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
