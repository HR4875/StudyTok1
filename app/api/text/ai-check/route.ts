// 12/9 오너: "제미나이 연결 된건지 확실하게". 배포된 서버가 설계에 무엇을 쓰는지 보여 준다 (키 값은 절대 보여 주지 않는다).
// GET /api/text/ai-check          → 키가 있는지(있음/없음), 설계 모델, DESIGN_PROVIDER
// GET /api/text/ai-check?ping=1   → Gemini에 아주 짧은 글 하나를 실제로 보내 본다 (몇 토큰, IP당 하루 한도에 1회로 셈)
import { clientIp } from "@/lib/server/http";
import { checkRateLimit } from "@/lib/rateLimit";
import { callGemini, geminiEnabled, geminiPlanModel } from "@/lib/server/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const url = new URL(req.url);
  const provider = process.env.DESIGN_PROVIDER || "";
  const info = {
    vercelEnv: process.env.VERCEL_ENV || "local",
    geminiKey: geminiEnabled() ? "있음" : "없음",
    anthropicKey: process.env.ANTHROPIC_API_KEY ? "있음" : "없음",
    designProvider: provider || "(비어 있음)",
    planModel: geminiPlanModel(),
    designUses: geminiEnabled() && provider !== "claude" ? "Gemini (실패하면 Claude로 넘어감)" : "Claude",
  };
  if (url.searchParams.get("ping") !== "1") return Response.json(info, { headers: { "cache-control": "no-store" } });
  if (!geminiEnabled()) return Response.json({ ...info, ping: "키가 없어서 보내지 않았어요" }, { headers: { "cache-control": "no-store" } });
  const rl = checkRateLimit(clientIp(req), 1);
  if (!rl.ok) return Response.json({ ...info, ping: "오늘 시험 횟수를 다 썼어요" }, { status: 429 });
  const t0 = Date.now();
  try {
    const g = await callGemini({ model: geminiPlanModel(), user: "Reply with the single word OK.", maxTokens: 400, deadlineMs: 45_000 });
    return Response.json({ ...info, ping: "성공", reply: g.text.slice(0, 40), usage: g.usage, ms: Date.now() - t0 }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e as { code?: string; message?: string };
    return Response.json({ ...info, ping: "실패", code: err.code || "ERROR", message: String(err.message || e).slice(0, 300), ms: Date.now() - t0 }, { headers: { "cache-control": "no-store" } });
  }
}
