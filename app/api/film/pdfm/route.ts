// 원본 PDF 모션그래픽 대본 API (1202_C 방식): 기기에서 고른 1~3쪽의 단어 목록 → Sonnet이 짧은 대본(JSON) 한 번.
// 쪽 그림은 보내지 않는다. 움직임은 브라우저의 장면 틀(lib/pdfm/player.ts)이 정한다.
import { AiError, callText } from "@/lib/server/claude";
import { isMock, jsonError, preflight, readJson } from "@/lib/server/http";
import { SAMPLE, SYSTEM_PROMPT } from "@/lib/pdfm/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = "claude-sonnet-5-5";

export async function POST(req: Request) {
  const blocked = preflight(req, 1);
  if (blocked) return blocked;
  let input = "";
  try {
    const body = await readJson<{ input?: unknown }>(req, 200_000);
    input = typeof body.input === "string" ? body.input.slice(0, 60_000) : "";
    if (!input.includes("## p")) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  const t0 = Date.now();
  if (isMock()) {
    // 개발용: AI 없이 9강 예시 대본을 돌려준다 (9강 17~19쪽이 아니면 장면 일부가 빠진다)
    await new Promise((r) => setTimeout(r, 1500));
    return Response.json({ text: JSON.stringify(SAMPLE.script), usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 }, model: "mock", ms: Date.now() - t0, mock: true });
  }
  try {
    const r = await callText({
      model: MODEL,
      effort: "low",
      system: SYSTEM_PROMPT,
      user: "# 자료\n" + input + "\n\nJSON만 출력. 코드 펜스 없이.",
      think: false,
      maxTokens: 6000,
      deadlineMs: 55_000,
      tag: "pdfm",
      signal: req.signal,
    });
    return Response.json({ text: r.text, usage: r.usage, model: r.model, ms: Date.now() - t0, truncated: r.truncated }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("대본을 만들지 못했어요", "AI_ERROR", 502);
    return jsonError(err.status, err.message, err.code);
  }
}
