// TEXT 앱(public/text)의 window.claude.use("sample")를 받는 API. public/text/claude-shim.js가 부른다.
// 요청: { input: string, images?: {type, data(base64)}[], modelTier?: "quick"|"default"|"complex", effort? }
// 응답: NDJSON 한 줄씩 {t: 새 글자} … 마지막에 {done: true, truncated, model}. 도중 오류는 {error: {code, message}}.
// 시작 전 오류는 JSON {code, message}와 알맞은 상태 코드. code는 claude.ai sample과 같은 이름을 쓴다 (not_granted, rate_limited …).
import { AiError, callText, type Effort } from "@/lib/server/claude";
import { clientIp } from "@/lib/server/http";
import { checkRateLimit } from "@/lib/rateLimit";
import { findModel } from "@/lib/models";
import { callGemini, geminiEnabled, geminiPlanModel } from "@/lib/server/gemini";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_INPUT_CHARS = 400_000;
const MAX_IMAGES = 8;
const MAX_IMAGE_BYTES = 5_000_000;
// 사진 8장 × 5MB(base64로 약 1.37배) + 글. Vercel 함수는 실제로 요청 본문 약 4.5MB에서 먼저 막는다 (shim이 사진을 줄여 보낸다)
const MAX_BODY_BYTES = 60_000_000;
const MEDIA = new Set(["image/jpeg", "image/png", "image/webp"]);

// 숏폼 엔진: 설계 Opus, 제작 Haiku (12/9 오너 결정: "Opus 설계 + Haiku 제작")
// Opus 5.5는 생각(thinking)을 끌 수 없다. 그래서 설계는 effort low로 생각 길이를 줄인다 (생각 토큰도 출력 요금 $20/M)
// 제작·옮겨 적기(Haiku)는 생각을 끄고 effort medium
// Vercel 환경변수로 단계별 모델을 바꿀 수 있다: TEXT_MODEL_PLAN(설계 = complex), TEXT_MODEL_MAKE(제작·옮겨 적기 = default·quick)
// 앱 주소의 ?plan=haiku|sonnet / ?make=haiku|sonnet 로 한 번만 바꿔 시험할 수도 있다 (주소로는 Opus를 고를 수 없다: 비용 보호)
const CHEAP = new Set(["claude-sonnet-5-5", "claude-haiku-5-5"]);
const ALLOWED = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"]);
const envModel = (v: string | undefined, d: string) => (v && ALLOWED.has(v) ? v : d);
const envEffort = (v: string | undefined, d: Effort): Effort => (v === "low" || v === "medium" || v === "high" ? (v as Effort) : d);
const TIERS = {
  quick: { model: envModel(process.env.TEXT_MODEL_MAKE, "claude-haiku-5-5"), think: false, maxTokens: 16000, effort: "medium" as Effort },
  default: { model: envModel(process.env.TEXT_MODEL_MAKE, "claude-haiku-5-5"), think: false, maxTokens: 16000, effort: "medium" as Effort },
  complex: { model: envModel(process.env.TEXT_MODEL_PLAN, "claude-opus-5-5"), think: false, maxTokens: 24000, effort: envEffort(process.env.TEXT_PLAN_EFFORT, "low") },
};
type Tier = keyof typeof TIERS;

/** 글자 수로 센 대략의 토큰 (엔진의 추정과 같은 식: ASCII/4 + 그 밖의 글자 × 0.8) */
function estTokens(t: string): number {
  let a = 0, b = 0;
  for (let i = 0; i < t.length; i++) (t.charCodeAt(i) < 128 ? a++ : b++);
  return Math.round(a / 4 + b * 0.8);
}

function fail(status: number, code: string, message: string): Response {
  return Response.json({ code, message }, { status, headers: { "cache-control": "no-store" } });
}

/** lib/server/claude.ts의 AiError 코드 → claude.ai sample의 오류 코드 */
function sampleCode(e: AiError): string {
  switch (e.code) {
    case "NO_KEY":
    case "BAD_KEY":
    case "NO_CREDIT":
      return "not_granted";
    case "BUSY":
      return "rate_limited";
    case "TOO_BIG":
      return "prompt_too_large";
    case "CANCELLED":
      return "cancelled";
    case "TIMEOUT":
      return "timeout";
    case "REFUSED":
      return "refused";
    default:
      return "upstream_error";
  }
}

interface Body {
  input?: unknown;
  images?: unknown;
  modelTier?: unknown;
  effort?: unknown;
  model?: unknown;
  provider?: unknown;
}

const isMockMode = () => process.env.TEXT_SAMPLE_MOCK === "1";

/** 12/11 운영: 쇼츠 한 편마다 보내는 글의 97%는 매번 똑같은 작가 지침(규칙 + 예시)이고, 교재 내용은 맨 끝 <이번 쪽> 뒤에만 있다.
 *  앞의 지침을 따로 떼어 캐시 표시를 달면 5분 안의 다음 호출부터 그 부분을 캐시 읽기 요금으로 낸다.
 *  맨 앞의 [[TGE1203:… p=N]] 표시는 쪽마다 달라서 앞부분에 두면 캐시가 깨진다. 그래서 뒤쪽(교재 부분)으로 옮긴다.
 *  짧은 글이나 <이번 쪽>이 없는 글은 그대로 보낸다. */
const CACHE_MARK = "\n<이번 쪽>\n";
const CACHE_MIN_CHARS = 8000;
function splitForCache(input: string): { prefix: string; user: string } | null {
  const at = input.lastIndexOf(CACHE_MARK);
  if (at < CACHE_MIN_CHARS) return null;
  let prefix = input.slice(0, at + 1);
  let user = input.slice(at + 1);
  const tag = /^\[\[TGE1203:[^\]\n]*\]\]\n/.exec(prefix);
  if (tag) {
    prefix = prefix.slice(tag[0].length);
    user = tag[0] + user;
  }
  return prefix.length >= CACHE_MIN_CHARS ? { prefix, user } : null;
}

export async function POST(req: Request) {
  const mock = isMockMode();
  if (!process.env.ANTHROPIC_API_KEY && !mock) return fail(503, "not_granted", "AI 키가 아직 설정되지 않았어요");

  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_BODY_BYTES) return fail(413, "prompt_too_large", "자료가 너무 커요. 범위를 줄여 주세요");
  let body: Body;
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return fail(413, "prompt_too_large", "자료가 너무 커요. 범위를 줄여 주세요");
    body = JSON.parse(raw) as Body;
  } catch {
    return fail(400, "bad_request", "요청 형식이 잘못됐어요");
  }
  if (typeof body?.input !== "string" || !body.input.trim()) return fail(400, "bad_request", "보낼 글이 비어 있어요");
  const input = body.input;
  if (input.length > MAX_INPUT_CHARS) return fail(413, "prompt_too_large", "자료가 너무 길어요. 범위를 줄여 주세요");

  const images: { type: "image/jpeg" | "image/png" | "image/webp"; data: string }[] = [];
  if (body.images != null) {
    if (!Array.isArray(body.images)) return fail(400, "bad_request", "사진 형식이 잘못됐어요");
    if (body.images.length > MAX_IMAGES) return fail(413, "image_rejected", `사진은 한 번에 ${MAX_IMAGES}장까지 보낼 수 있어요`);
    for (const im of body.images as { type?: unknown; data?: unknown }[]) {
      if (!im || typeof im.type !== "string" || typeof im.data !== "string" || !MEDIA.has(im.type)) {
        return fail(400, "image_rejected", "보낼 수 없는 사진 형식이에요");
      }
      if (Math.floor((im.data.length * 3) / 4) > MAX_IMAGE_BYTES) return fail(413, "image_rejected", "사진 한 장이 너무 커요 (5MB까지)");
      images.push({ type: im.type as "image/jpeg" | "image/png" | "image/webp", data: im.data });
    }
  }

  const tierName: Tier = body.modelTier === "quick" || body.modelTier === "complex" ? body.modelTier : "default";
  let tier = typeof body.model === "string" && CHEAP.has(body.model) ? { ...TIERS[tierName], model: body.model } : TIERS[tierName];
  // Haiku는 한 호출 입력이 커지면 단가가 크게 오른다: 추정 9만 토큰을 넘으면 그 호출만 Sonnet으로
  if (tier.model === "claude-haiku-5-5" && estTokens(input) + images.length * 1600 > 90_000) tier = { ...tier, model: "claude-sonnet-5-5" };
  if (!findModel(tier.model)) return fail(500, "upstream_error", "AI 모델 설정이 잘못됐어요");
  // 노력은 서버가 정한다 (설계 low, 제작 medium). 앱이 보낸 effort는 쓰지 않는다
  const effort: Effort = tier.effort;
  // 설계(complex)는 Gemini로 (12/9 오너 결정: "Hydrogen 설계 + Haiku 작성"). Vercel에 GEMINI_API_KEY만 넣으면 켜진다.
  // 다시 Claude로 설계하려면 DESIGN_PROVIDER=claude. 키가 없거나 Gemini가 글을 하나도 못 주면 Claude로 설계한다
  const useGemini = tierName === "complex" && geminiEnabled() && process.env.DESIGN_PROVIDER !== "claude";

  if (!mock) {
    // lib/rateLimit.ts: IP당 하루 한도 (DAILY_LIMIT, 기본 150). 생각을 켜는 complex는 2회로 센다
    const rl = checkRateLimit(clientIp(req), tierName === "complex" ? 2 : 1);
    if (!rl.ok) return fail(429, "rate_limited", `오늘 쓸 수 있는 횟수(${rl.limit}회)를 다 썼어요. 내일 다시 해 주세요`);
  }

  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (o: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(o === null ? "\n" : JSON.stringify(o) + "\n"));
        } catch {
          closed = true;
        }
      };
      // 생각하는 동안 글자가 한동안 안 나와도 연결이 끊기지 않게 빈 줄을 보낸다
      const beat = setInterval(() => write(null), 8000);
      try {
        if (mock) {
          await mockReply(input, images.length, tierName, (t) => write({ t }), req.signal);
          write({ done: true, truncated: false, model: "mock" });
          return;
        }
        let sent = 0;
        const onText = (seen: string) => {
          if (seen.length > sent) {
            write({ t: seen.slice(sent) });
            sent = seen.length;
          }
        };
        let geminiNote = "";
        if (tierName === "complex" && !useGemini) geminiNote = geminiEnabled() ? "DESIGN_PROVIDER=claude" : "GEMINI_API_KEY 없음";
        if (useGemini) {
          try {
            // 12/9 로그: 설계자 여럿이 동시에 부르면 Gemini가 가끔 503(과부하)을 준다. 글을 받기 전이면 잠깐 쉬고 두 번까지 다시 부른다
            let g: Awaited<ReturnType<typeof callGemini>> | null = null;
            for (let attempt = 0; ; attempt++) {
              try {
                g = await callGemini({ model: geminiPlanModel(), user: input, images, maxTokens: tier.maxTokens, deadlineMs: 285_000, signal: req.signal, onText });
                break;
              } catch (re) {
                const rerr = re instanceof AiError ? re : null;
                const busy = rerr && (rerr.code === "BUSY" || /\((503|500|502|504)\)/.test(rerr.message));
                if (!busy || sent > 0 || attempt >= 2 || req.signal.aborted) throw re;
                console.warn("[text/sample] Gemini 바쁨, 다시 시도", attempt + 1, rerr?.message);
                await new Promise((r) => setTimeout(r, 1500 * (attempt + 1) + Math.random() * 800));
              }
            }
            if (!g) throw new AiError("Gemini 응답이 없어요", "UPSTREAM", 502);
            if (g.text.length > sent) write({ t: g.text.slice(sent) });
            write({ done: true, truncated: g.truncated, model: g.model, usage: g.usage });
            return;
          } catch (ge) {
            // 글을 하나도 못 받았으면 Claude 설계로 넘어간다 (받은 뒤라면 그대로 오류)
            const gerr = ge instanceof AiError ? ge : null;
            if (sent > 0 || gerr?.code === "CANCELLED" || gerr?.code === "REFUSED") throw ge;
            console.warn("[text/sample] Gemini 실패, Claude로 설계", gerr?.code, gerr?.message);
            geminiNote = `Gemini 실패: ${gerr?.code ?? ""} ${String(gerr?.message ?? ge).slice(0, 160)}`;
          }
        }
        const cut = splitForCache(input);
        const res = await callText({
          model: tier.model,
          effort,
          system: "",
          user: cut ? cut.user : input,
          ...(cut ? { cached: { text: cut.prefix } } : {}),
          images,
          think: tier.think,
          maxTokens: tier.maxTokens,
          deadlineMs: 285_000,
          signal: req.signal,
          tag: `text-${tierName}`,
          onText: (seen) => {
            if (seen.length > sent) {
              write({ t: seen.slice(sent) });
              sent = seen.length;
            }
          },
        });
        if (res.text.length > sent) write({ t: res.text.slice(sent) });
        // usage: Anthropic이 돌려준 실제 토큰과 그 값으로 센 달러 (Claude Console 청구와 같은 기준)
        // 설계(complex)가 Claude로 갔으면 왜 Gemini가 아니었는지 함께 보낸다 (디버그 기록에서 보임)
        write({ done: true, truncated: res.truncated, model: res.model, usage: res.usage, ...(geminiNote ? { note: geminiNote } : {}) });
      } catch (e) {
        const err = e instanceof AiError ? e : null;
        if (!err) console.error("[text/sample]", e);
        write({ error: { code: err ? sampleCode(err) : "upstream_error", message: err?.message ?? "서버에서 오류가 났어요" } });
      } finally {
        clearInterval(beat);
        closed = true;
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(stream, {
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store, no-transform",
      "x-accel-buffering": "no",
    },
  });
}

/** TEXT_SAMPLE_MOCK=1: 키 없이 스트림 경로를 끝까지 시험하는 정해진 JSON 답 (코드 펜스로 감싸 shim의 json 처리도 확인한다) */
async function mockReply(input: string, images: number, tier: Tier, emit: (t: string) => void, signal: AbortSignal): Promise<void> {
  const reply = "```json\n" + JSON.stringify({ ok: true, mock: true, tier, images, chars: input.length, echo: input.slice(0, 40), items: ["하나", "둘", "셋"] }, null, 1) + "\n```";
  for (let i = 0; i < reply.length; i += 12) {
    if (signal.aborted) throw new AiError("취소했어요", "CANCELLED", 499);
    emit(reply.slice(i, i + 12));
    await new Promise((r) => setTimeout(r, 15));
  }
}
