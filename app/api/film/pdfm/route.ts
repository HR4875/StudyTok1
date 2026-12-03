// 원본 PDF 모션그래픽 대본 API (1202_C 방식): 기기에서 고른 1~3쪽의 단어 목록 → Sonnet이 짧은 대본(JSON) 한 번.
// 쪽 그림은 보내지 않는다. 움직임은 브라우저의 장면 틀(lib/pdfm/player.ts)이 정한다.
// 비용 ($0.05/영상): 첫 호출 출력 상한은 입력 어림(시스템 캐시가 식은 최악 = 쓰기값)으로 정한다 (planOf).
// 자료(input)는 그래도 출력 1,800토큰 이상이 남을 때만 캐시 블록으로 보낸다: 첫 호출은 캐시 쓰기(1.25배), 패치 재요청은 캐시 읽기(0.1배).
// 남지 않으면(큰 자료) 캐시하지 않는다: 캐시 쓰기 덤을 안 내고, 패치 재요청도 사실상 못 한다.
import { AiError, callText } from "@/lib/server/claude";
import { isMock, jsonError, preflight, readJson } from "@/lib/server/http";
import { findModel } from "@/lib/models";
import { SAMPLE, SYSTEM_PROMPT } from "@/lib/pdfm/prompt";
import { MAX_USD, estTok } from "@/lib/pdfm/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = "claude-sonnet-5-5";
const PR = findModel(MODEL)!;
const SYS_TOK = estTok(SYSTEM_PROMPT);
const TAIL = "JSON만 출력. 코드 펜스 없이.";
/** 자료를 캐시할 만큼 출력 여유가 남는 기준 (대본 900~1,300토큰 + 여유) */
const CACHE_MIN_OUT = 1800;
/** 이 서버 프로세스가 지시문을 마지막으로 캐시에 올린 때. 4분 안이면 시스템 캐시가 따뜻하다고 본다 (API 캐시 5분, 맞을 때마다 연장) */
let sysAt = 0;
/** 첫 호출 계획: 자료를 캐시할지, 출력 상한, 최악 비용 어림. 시스템 캐시가 식었으면 시스템도 쓰기값으로 친다 */
function planOf(input: string) {
  const mat = estTok("# 자료\n" + input);
  const W = PR.cacheWritePerM / 1e6, I = PR.inputPerM / 1e6, O = PR.outputPerM / 1e6, R = PR.cacheReadPerM / 1e6;
  const sysUsd = SYS_TOK * (Date.now() - sysAt < 240_000 ? R : W);
  const inC = sysUsd + mat * W + 30 * I;
  const inP = sysUsd + (mat + 30) * I;
  const cap = (x: number) => Math.floor((MAX_USD - x - 0.0005) / O);
  const cache = cap(inC) >= CACHE_MIN_OUT;
  const inUsd = cache ? inC : inP;
  // 상한 2500. 어림이 이미 예산을 거의 먹으면 900까지는 둔다 (그보다 적으면 대본이 잘린다: 기록에 over 표시)
  const maxTokens = Math.max(900, Math.min(2500, cap(inUsd)));
  return { cache, mat, sys: SYS_TOK, maxTokens, estUsd: inUsd + maxTokens * O, over: cap(inUsd) < 900 };
}

export async function POST(req: Request) {
  const blocked = preflight(req, 1);
  if (blocked) return blocked;
  let input = "";
  let maxTokens = 2500;
  let patch = "";
  let plan: ReturnType<typeof planOf>;
  try {
    const body = await readJson<{ input?: unknown; maxTokens?: unknown; patch?: unknown; spent?: unknown; cache?: unknown }>(req, 200_000);
    // patch: 패치 재요청 지시(앞 대본 + 고칠 거리). spent: 첫 호출에 실제로 쓴 USD
    patch = typeof body.patch === "string" ? body.patch.slice(0, 12_000) : "";
    input = typeof body.input === "string" ? body.input.slice(0, 60_000) : "";
    if (!input.includes("## p")) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
    plan = planOf(input);
    maxTokens = plan.maxTokens;
    if (patch) {
      // 패치는 첫 호출과 같은 캐시 꼴이어야 캐시가 맞는다: 첫 호출의 plan.cache를 그대로 받는다
      if (typeof body.cache === "boolean") plan = { ...plan, cache: body.cache };
      // 서버에서도 한 번 더 막는다: 첫 호출 비용 + 패치 어림(캐시한 부분은 읽기값, 고칠 거리는 1글자 1토큰) + 출력 상한이 $0.05를 넘으면 받지 않는다
      const spent = typeof body.spent === "number" && isFinite(body.spent) && body.spent >= 0 ? body.spent : MAX_USD;
      const pre = plan.cache ? plan.sys + plan.mat : plan.sys;
      const inUsd = ((pre * PR.cacheReadPerM + ((plan.cache ? 0 : plan.mat) + patch.length + 30) * PR.inputPerM) / 1e6) * 1.1;
      const room = Math.floor(((MAX_USD - spent - inUsd - 0.0005) * 1e6) / PR.outputPerM);
      const want = typeof body.maxTokens === "number" && isFinite(body.maxTokens) ? Math.floor(body.maxTokens) : 700;
      maxTokens = Math.min(900, want, room);
      if (maxTokens < 500) throw new AiError("남은 예산이 모자라 다시 받지 않아요", "BUDGET", 402);
    }
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  const t0 = Date.now();
  if (isMock()) {
    // 개발용: AI 없이 9강 예시 대본을 돌려준다 (9강 17~19쪽이 아니면 장면 일부가 빠진다)
    await new Promise((r) => setTimeout(r, 1500));
    return Response.json({ text: patch ? '{"replace":[],"add":[]}' : JSON.stringify(SAMPLE.script), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 }, model: "mock", ms: Date.now() - t0, mock: true });
  }
  try {
    const r = await callText({
      model: MODEL,
      effort: "low",
      system: SYSTEM_PROMPT,
      // 자료 블록은 첫 호출과 패치에서 글자 하나까지 같아야 캐시가 맞는다 (패치는 첫 호출의 cache 꼴을 그대로 받는다)
      ...(plan.cache ? { cached: { text: "# 자료\n" + input }, user: patch || TAIL } : { user: "# 자료\n" + input + "\n\n" + (patch || TAIL) }),
      think: false,
      maxTokens, // 첫 호출: 입력 어림으로 정한 상한(최대 2500, 실제 대본은 900~1,300토큰). 패치: 남은 예산만큼(최대 900)
      deadlineMs: 55_000,
      tag: patch ? "pdfm-patch" : "pdfm",
      signal: req.signal,
    });
    if (r.usage.cacheRead + r.usage.cacheWrite > 0) sysAt = Date.now();
    // stop_reason: 거절은 callText가 오류로 던지므로 여기서는 잘림(max_tokens)과 정상 끝만 남는다. 원문(text)은 늘 돌려줘 JSON이 깨져도 디버그 창에서 본다
    return Response.json({ text: r.text, usage: r.usage, model: r.model, ms: Date.now() - t0, truncated: r.truncated, stop_reason: r.truncated ? "max_tokens" : "end_turn", plan: { cache: plan.cache, maxTokens, estUsd: +plan.estUsd.toFixed(5), over: plan.over } }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("대본을 만들지 못했어요", "AI_ERROR", 502);
    return jsonError(err.status, err.message, err.code);
  }
}
