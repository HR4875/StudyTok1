// "내용이 이상해요" 신고를 서버 로그에 남긴다 (레드팀·발표 근거용). Vercel 로그에서 "[report]"로 찾는다.
// 덱·편 제목, 개념 이름, 쪽, 이유, 시각만 받는다. 원문·개인 정보는 받지 않고, IP도 남기지 않는다.
import { clientIp } from "@/lib/server/http";

export const dynamic = "force-dynamic";

const REASONS = new Set(["wrong", "notInSource", "unclear"]);
const per = new Map<string, { day: string; n: number }>();

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function POST(req: Request) {
  // 하루 IP당 60건까지 (같은 IP 여러 명 고려). 넘으면 조용히 받지 않는다
  const day = new Date().toISOString().slice(0, 10);
  const ip = clientIp(req);
  const b = per.get(ip);
  if (!b || b.day !== day) {
    if (per.size > 5000) per.clear();
    per.set(ip, { day, n: 1 });
  } else if (++b.n > 60) return Response.json({ ok: false, error: "TOO_MANY" }, { status: 429 });

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    if (text.length > 4000) return Response.json({ ok: false, error: "TOO_LARGE" }, { status: 413 });
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "BAD_JSON" }, { status: 400 });
  }
  const reason = str(body.reason, 20);
  if (!REASONS.has(reason)) return Response.json({ ok: false, error: "BAD_REASON" }, { status: 400 });
  const at = typeof body.at === "number" && Number.isFinite(body.at) ? new Date(body.at).toISOString() : new Date().toISOString();
  const entry = {
    app: body.app === "classic" ? "classic" : "film",
    deck: str(body.deck, 120),
    term: str(body.term, 120),
    pages: str(body.pages, 40),
    reason,
    sample: body.sample === true,
    at,
  };
  console.log("[report] " + JSON.stringify(entry));
  return Response.json({ ok: true });
}
