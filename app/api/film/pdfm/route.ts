// 원본 PDF 모션그래픽 대본 API (1202_C 방식): 기기에서 고른 1~3쪽의 단어 목록 → Sonnet이 짧은 대본(JSON) 한 번.
// 쪽 그림은 보내지 않는다. 움직임은 브라우저의 장면 틀(lib/pdfm/player.ts)이 정한다.
// 비용 ($0.05/영상): 첫 호출 출력 상한은 입력 어림(시스템 캐시가 식은 최악 = 쓰기값)으로 정한다 (planOf).
// 자료(input)는 그래도 출력 1,800토큰 이상이 남을 때만 캐시 블록으로 보낸다: 첫 호출은 캐시 쓰기(1.25배), 패치 재요청은 캐시 읽기(0.1배).
// 남지 않아도(큰 자료) 출력 여유가 1,400토큰 이상이면 캐시한다 (6라운드: 패치가 거의 늘 필요한데, 캐시하지 않으면 패치가 자료를 입력가로 다시 내야 해서 $0.05를 넘어 막힌다).
// 그보다도 남지 않으면 캐시하지 않는다: 캐시 쓰기 덤을 안 내고, 패치 재요청도 사실상 못 한다.
// 출력 여유가 900토큰도 안 남으면(대본이 잘린다) 부르지 않고 413 TOO_BIG: 기기(lib/pdfm/make writeScript)가 개념 지도를 빼거나 쪽을 줄여 같은 식(firstPlan)으로 미리 맞춘다.
// 자료 글자 수 상한(60,000자)도 넘으면 자르지 않고 TOO_BIG.
import { AiError, callText } from "@/lib/server/claude";
import { isMock, jsonError, preflight, readJson } from "@/lib/server/http";
import { findModel } from "@/lib/models";
import { SAMPLE, SYSTEM_PROMPT } from "@/lib/pdfm/prompt";
import { MAX_USD, OUT_MIN, estTok, firstPlan } from "@/lib/pdfm/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = "claude-sonnet-5-5";
const PR = findModel(MODEL)!;
const SYS_TOK = estTok(SYSTEM_PROMPT);
const TAIL = "JSON만 출력. 코드 펜스 없이.";
/** 이 서버 프로세스가 지시문을 마지막으로 캐시에 올린 때. 4분 안이면 시스템 캐시가 따뜻하다고 본다 (API 캐시 5분, 맞을 때마다 연장) */
let sysAt = 0;
/** 큰 자료도 첫 호출 출력 여유가 이만큼 남으면 자료를 캐시한다 (대본은 900~1,300토큰, 62초 목표라 더 짧다) */
const CACHE_PATCH_OUT = 1400;
/** 첫 호출 계획: 자료를 캐시할지, 출력 상한, 최악 비용 어림. 시스템 캐시가 식었으면 시스템도 쓰기값으로 친다.
 *  firstPlan이 캐시하지 않기로 한 큰 자료(u04 차가운 캐시 등)도 캐시한 꼴의 출력 여유가 CACHE_PATCH_OUT 이상이면 캐시한다:
 *  첫 호출은 자료 쓰기값(1.25배)만큼 더 들지만 최악 비용은 여전히 $0.05 안이고(출력 상한을 여유만큼으로), 패치는 자료를 읽기값(0.05배)으로 받아 예산 안에 든다 */
function planOf(input: string) {
  const warm = Date.now() - sysAt < 240_000;
  const p = firstPlan(estTok("# 자료\n" + input), SYS_TOK, PR, warm);
  if (p.cache) return p;
  const W = PR.cacheWritePerM / 1e6, I = PR.inputPerM / 1e6, O = PR.outputPerM / 1e6, R = PR.cacheReadPerM / 1e6;
  const inC = p.sys * (warm ? R : W) + p.mat * W + 30 * I;
  const room = Math.floor((MAX_USD - inC - 0.0005) / O);
  if (room < CACHE_PATCH_OUT) return p;
  const maxTokens = Math.min(2500, room);
  return { ...p, cache: true, room, maxTokens, estUsd: inC + maxTokens * O, ok: room >= OUT_MIN };
}
const MAX_IN = 60_000;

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
    input = typeof body.input === "string" ? body.input : "";
    if (!input.includes("## p")) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
    if (input.length > MAX_IN) throw new AiError("자료가 너무 커요", "TOO_BIG", 413);
    plan = planOf(input);
    // 첫 호출이 $0.05 안에서 대본(900토큰 이상)을 못 받으면 부르지 않는다. 패치는 아래에서 남은 예산으로 따로 막는다
    if (!patch && !plan.ok) throw new AiError("자료가 너무 커요", "TOO_BIG", 413);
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
    // 7라운드: 패치는 캐시 읽기값으로 막았으니, 캐시를 못 읽고 다시 썼으면 서버 기록에 경보를 남긴다 (그때는 $0.05 어림이 빗나갈 수 있다)
    if (patch && plan.cache && r.usage.cacheWrite > r.usage.cacheRead) console.warn(`[pdfm] patch cache miss: read ${r.usage.cacheRead} write ${r.usage.cacheWrite} usd ${r.usage.usd}`);
    // stop_reason: 거절은 callText가 오류로 던지므로 여기서는 잘림(max_tokens)과 정상 끝만 남는다. 원문(text)은 늘 돌려줘 JSON이 깨져도 디버그 창에서 본다
    return Response.json({ text: r.text, usage: r.usage, model: r.model, ms: Date.now() - t0, truncated: r.truncated, stop_reason: r.truncated ? "max_tokens" : "end_turn", plan: { cache: plan.cache, maxTokens, estUsd: +plan.estUsd.toFixed(5), over: plan.room < 1300 } }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("대본을 만들지 못했어요", "AI_ERROR", 502);
    return jsonError(err.status, err.message, err.code);
  }
}
