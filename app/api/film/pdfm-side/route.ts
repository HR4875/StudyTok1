// 원문 나란히 보기 설명 API (12/7): 기기가 나눈 글 블록(번호 + 글자) → Sonnet 한 번이 블록을 묶어 쉬운 설명을 쓴다.
// 쪽 그림은 보내지 않는다. 블록 나누기·빠진 블록 채우기·화면 나누기는 기기(lib/pdfm/side.ts)가 한다.
// 비용: 지시문이 짧아 캐시하지 않는다. 자료 26KB(약 1만 토큰, $0.02) + 출력 상한 4,000토큰($0.04) → 최악 $0.06, 보통 5쪽에 $0.02~0.03.
import { AiError, callText } from "@/lib/server/claude";
import { isMock, jsonError, preflight, readJson } from "@/lib/server/http";
import { SIDE_MAX_BYTES, SIDE_PROMPT, sideOutMax } from "@/lib/pdfm/side";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = "claude-sonnet-5-5";

export async function POST(req: Request) {
  const blocked = preflight(req, 1);
  if (blocked) return blocked;
  let input = "";
  let n = 0;
  try {
    const body = await readJson<{ input?: unknown }>(req, 120_000);
    input = typeof body.input === "string" ? body.input : "";
    if (!input.includes("## p")) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
    if (new TextEncoder().encode(input).length > SIDE_MAX_BYTES * 1.1) throw new AiError("자료가 너무 커요", "TOO_BIG", 413);
    n = (input.match(/^\[\d+\]/gm) || []).length;
    if (!n) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  const t0 = Date.now();
  if (isMock()) {
    // 개발용: AI 없이 블록마다 빈 설명 (화면은 원문 그대로 카드로 채운다)
    await new Promise((r) => setTimeout(r, 600));
    return Response.json({ text: '{"title":"","cards":[]}', usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 }, model: "mock", ms: Date.now() - t0, mock: true });
  }
  try {
    const r = await callText({
      model: MODEL,
      effort: "low",
      system: SIDE_PROMPT,
      user: "# 자료\n" + input + "\n\nJSON만 출력. 코드 펜스 없이.",
      think: false,
      maxTokens: sideOutMax(n),
      deadlineMs: 55_000,
      tag: "pdfm-side",
      signal: req.signal,
    });
    return Response.json({ text: r.text, usage: r.usage, model: r.model, ms: Date.now() - t0, truncated: r.truncated }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("설명을 만들지 못했어요", "AI_ERROR", 502);
    return jsonError(err.status, err.message, err.code);
  }
}
