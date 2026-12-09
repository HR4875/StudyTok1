// Claude 호출은 이 파일 한 곳에서만 한다. API 키는 서버 환경변수(ANTHROPIC_API_KEY)에만 있다.
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { DEFAULT_EFFORT, MODELS, estimateCost, findModel } from "../models";
import type { Usage } from "../schema";
import { toStrictJsonSchema } from "./jsonSchema";

export type Effort = "low" | "medium" | "high";

export class AiError extends Error {
  code: string;
  status: number;
  usage?: Usage;
  constructor(message: string, code: string, status = 500, usage?: Usage) {
    super(message);
    this.code = code;
    this.status = status;
    this.usage = usage;
  }
}

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new AiError("AI 키가 아직 설정되지 않았어요", "NO_KEY", 503);
  // 429·529·5xx는 SDK가 2번까지 알아서 다시 시도한다
  client ??= new Anthropic({ maxRetries: 2, timeout: 290_000 });
  return client;
}

export function zeroUsage(): Usage {
  return { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 };
}

export function sumUsage(...list: (Usage | undefined)[]): Usage {
  const t = zeroUsage();
  for (const u of list) {
    if (!u) continue;
    t.calls += u.calls;
    t.input += u.input;
    t.output += u.output;
    t.cacheRead += u.cacheRead;
    t.cacheWrite += u.cacheWrite;
    t.usd += u.usd;
  }
  t.usd = Math.round(t.usd * 1e6) / 1e6;
  return t;
}

function toUsage(model: string, u: Anthropic.Beta.BetaUsage | undefined): Usage {
  const input = u?.input_tokens ?? 0;
  const output = u?.output_tokens ?? 0;
  const cacheRead = u?.cache_read_input_tokens ?? 0;
  const cacheWrite = u?.cache_creation_input_tokens ?? 0;
  // 1시간 캐시 쓰기는 입력가의 2배다 (5분은 1.25배로 estimateCost에 들어 있다): 그 차이만 더한다
  const hour = u?.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const m = findModel(model) ?? MODELS[0];
  const extra = hour ? (hour * (m.inputPerM * 2 - m.cacheWritePerM)) / 1_000_000 : 0;
  return { calls: 1, input, output, cacheRead, cacheWrite, usd: estimateCost(model, { input, output, cacheRead, cacheWrite }) + extra };
}

/** 캐시되는 지시문 한 덩어리. ttl을 안 주면 5분 */
export interface SystemBlock {
  text: string;
  ttl?: "5m" | "1h";
}

const cacheOf = (ttl: "5m" | "1h" | undefined): Anthropic.Beta.BetaCacheControlEphemeral => (ttl === "1h" ? { type: "ephemeral", ttl: "1h" } : { type: "ephemeral" });

/** 글 하나면 예전과 똑같이 한 덩어리로 캐시한다. 여러 덩어리면 덩어리마다 캐시 표시를 단다.
 *  API는 긴 TTL이 짧은 TTL보다 앞에 와야 받으므로, 뒤에 1h가 있으면 앞 덩어리도 1h로 올린다. */
function systemParam(system: string | SystemBlock[]): Anthropic.Beta.BetaTextBlockParam[] {
  if (typeof system === "string") return [{ type: "text", text: system, cache_control: { type: "ephemeral" } }];
  const hourAt = system.map((b) => b.ttl === "1h").lastIndexOf(true);
  return system.map((b, i) => ({ type: "text" as const, text: b.text, cache_control: cacheOf(i <= hourAt ? "1h" : b.ttl) }));
}

/** 호출 기록 한 줄: 걸린 시간, 토큰, 캐시 읽기/쓰기, 비용, 끝난 까닭, anthropic-ratelimit-* 머리글 */
function logCall(tag: string, model: string, t0: number, usage: Usage, stop: string | null, headers: Headers | undefined): void {
  const rl: Record<string, string> = {};
  headers?.forEach((v, k) => {
    if (k.startsWith("anthropic-ratelimit-")) rl[k.slice("anthropic-ratelimit-".length)] = v;
  });
  console.info(
    "[film]",
    JSON.stringify({
      tag,
      model,
      secs: Math.round((Date.now() - t0) / 100) / 10,
      in: usage.input,
      out: usage.output,
      cacheRead: usage.cacheRead,
      cacheWrite: usage.cacheWrite,
      usd: Math.round(usage.usd * 1e5) / 1e5,
      stop,
      ...(Object.keys(rl).length ? { rl } : {}),
    }),
  );
}

// 서버측 fallback 베타가 이 조직에서 막혀 있으면(400) 다음부터는 빼고 부른다
let fallbackBetaBlocked = false;

export interface JsonCall {
  model: string;
  effort?: Effort;
  /** 길고 바뀌지 않는 지시문 (캐시됨) */
  system: string;
  user: Anthropic.Beta.BetaContentBlockParam[];
  schema: z.ZodType;
  maxTokens: number;
  deadlineMs: number;
  signal?: AbortSignal;
  /** 답 글자가 나오는 동안: 지금까지 받은 답 전체 (진행 표시용) */
  onText?: (text: string) => void;
}

export interface JsonResult {
  raw: unknown;
  usage: Usage;
  model: string;
}

export async function callJson(c: JsonCall): Promise<JsonResult> {
  const m = findModel(c.model) ?? MODELS[0];
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, c.deadlineMs);
  const onAbort = () => ctrl.abort();
  c.signal?.addEventListener("abort", onAbort);

  const attempt = async (withFallback: boolean) => {
    const stream = getClient().beta.messages.stream(
      {
        model: m.id,
        max_tokens: c.maxTokens,
        system: [{ type: "text", text: c.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: c.user }],
        output_config: {
          effort: c.effort ?? DEFAULT_EFFORT,
          format: { type: "json_schema", schema: toStrictJsonSchema(c.schema) },
        },
        ...(withFallback ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      },
      { signal: ctrl.signal },
    );
    let text = "";
    stream.on("text", (d) => {
      text += d;
      c.onText?.(text);
    });
    return stream.finalMessage();
  };

  try {
    let msg: Anthropic.Beta.BetaMessage;
    const useFallback = m.serverFallback && !fallbackBetaBlocked;
    try {
      msg = await attempt(useFallback);
    } catch (e) {
      if (useFallback && e instanceof Anthropic.BadRequestError && /beta|fallback/i.test(e.message)) {
        fallbackBetaBlocked = true;
        msg = await attempt(false);
      } else throw e;
    }
    const usage = toUsage(m.id, msg.usage);
    if (msg.stop_reason === "refusal") {
      throw new AiError("이 내용은 AI가 카드로 만들 수 없다고 했어요", "REFUSED", 422, usage);
    }
    const text = msg.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (msg.stop_reason === "max_tokens") throw new AiError("AI 답이 너무 길어 잘렸어요", "BAD_OUTPUT", 502, usage);
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new AiError("AI 답을 읽지 못했어요", "BAD_OUTPUT", 502, usage);
    }
    return { raw, usage, model: msg.model };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (timedOut) throw new AiError("AI가 너무 오래 걸렸어요", "TIMEOUT", 504);
    if (c.signal?.aborted || e instanceof Anthropic.APIUserAbortError) throw new AiError("취소했어요", "CANCELLED", 499);
    throw mapSdkError(e);
  } finally {
    clearTimeout(timer);
    c.signal?.removeEventListener("abort", onAbort);
  }
}

/** 생각을 끄는 설정. 모델마다 다르고, 끌 수 없는 모델(Opus 5.5 등)은 설정을 보내지 않고 effort로만 조절한다. */
const THINK_OFF: Record<string, Anthropic.Beta.BetaThinkingConfigParam> = {
  "claude-sonnet-5-5": { type: "between_tools" },
  // Haiku 5.5는 생각이 기본으로 켜져 있다. 끄지 않으면 생각 토큰이 max_tokens를 먹어 JSON이 잘린다 (effort high 이하에서만 disabled 허용)
  "claude-haiku-5-5": { type: "disabled" } as Anthropic.Beta.BetaThinkingConfigParam,
};

export interface TextCall {
  model: string;
  effort?: Effort;
  /** 길고 바뀌지 않는 지시문 (캐시됨). 여러 덩어리면 덩어리마다 캐시 표시를 단다 (v2 대본: 규칙 + 예시 묶음) */
  system: string | SystemBlock[];
  /** 사용자 메시지 맨 앞에 두고 캐시하는 글 (v2: 시리즈 블록). 사진과 user는 그 뒤에 온다 */
  cached?: SystemBlock;
  user: string;
  /** 글보다 앞에 붙이는 사진 (교재·필기 사진) */
  images?: { type: "image/jpeg" | "image/png" | "image/webp"; data: string }[];
  /** 주면 호출이 끝날 때 토큰·캐시·한도 머리글을 서버 기록에 한 줄 남긴다 */
  tag?: string;
  /** true: 답하기 전에 생각한다 (길을 정하는 기획). false: 생각 없이 바로 쓴다 (정해진 길을 옮기는 대본) */
  think: boolean;
  /** 생각에 쓴 토큰도 여기에 들어간다 */
  maxTokens: number;
  deadlineMs: number;
  signal?: AbortSignal;
  /** 답 글자가 나오는 동안: 지금까지 받은 답 전체 (진행 표시용) */
  onText?: (text: string) => void;
}

export interface TextResult {
  text: string;
  usage: Usage;
  model: string;
  /** 답이 max_tokens에 걸려 중간에 끊겼다 */
  truncated: boolean;
}

/** 글 표기로 답을 받는 호출 (모션 쇼츠의 계획과 대본). JSON 틀을 강제하지 않아 같은 내용을 절반쯤의 출력 토큰으로 받는다. */
export async function callText(c: TextCall): Promise<TextResult> {
  const m = findModel(c.model) ?? MODELS[0];
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, c.deadlineMs);
  const onAbort = () => ctrl.abort();
  c.signal?.addEventListener("abort", onAbort);
  const thinking: Anthropic.Beta.BetaThinkingConfigParam | undefined = c.think ? { type: "adaptive" } : THINK_OFF[m.id];
  const t0 = Date.now();
  const images: Anthropic.Beta.BetaContentBlockParam[] = (c.images || []).map((im) => ({ type: "image" as const, source: { type: "base64" as const, media_type: im.type, data: im.data } }));
  const content: string | Anthropic.Beta.BetaContentBlockParam[] = c.cached
    ? [{ type: "text", text: c.cached.text, cache_control: cacheOf(c.cached.ttl) }, ...images, { type: "text", text: c.user }]
    : images.length
      ? [...images, { type: "text", text: c.user }]
      : c.user;

  try {
    const stream = getClient().beta.messages.stream(
      {
        model: m.id,
        max_tokens: c.maxTokens,
        // 빈 지시문("")이면 system을 보내지 않는다 (TEXT 앱의 sample: 프롬프트 전체가 사용자 메시지에 있다)
        ...(c.system === "" ? {} : { system: systemParam(c.system) }),
        messages: [{ role: "user", content }],
        output_config: { effort: c.effort ?? DEFAULT_EFFORT },
        ...(thinking ? { thinking } : {}),
      },
      { signal: ctrl.signal },
    );
    let seen = "";
    stream.on("text", (d) => {
      seen += d;
      c.onText?.(seen);
    });
    const msg = await stream.finalMessage();
    const usage = toUsage(m.id, msg.usage);
    if (c.tag) logCall(c.tag, msg.model, t0, usage, msg.stop_reason, stream.response?.headers);
    if (msg.stop_reason === "refusal") throw new AiError("이 내용으로는 만들 수 없다는 응답을 받았어요. 다른 자료나 주제로 해 보세요", "REFUSED", 422, usage);
    const text = msg.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    return { text, usage, model: msg.model, truncated: msg.stop_reason === "max_tokens" };
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (timedOut) throw new AiError("AI가 너무 오래 걸렸어요", "TIMEOUT", 504);
    if (c.signal?.aborted || e instanceof Anthropic.APIUserAbortError) throw new AiError("취소했어요", "CANCELLED", 499);
    throw mapSdkError(e);
  } finally {
    clearTimeout(timer);
    c.signal?.removeEventListener("abort", onAbort);
  }
}

function mapSdkError(e: unknown): AiError {
  if (e instanceof Anthropic.AuthenticationError) return new AiError("AI 키가 올바르지 않아요. 관리자에게 알려 주세요", "BAD_KEY", 503);
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError("이 AI 키로는 이 모델을 쓸 수 없어요", "BAD_KEY", 503);
  if (e instanceof Anthropic.NotFoundError) return new AiError("AI 모델을 찾지 못했어요", "BAD_MODEL", 503);
  if (e instanceof Anthropic.RateLimitError) return new AiError("지금 요청이 몰렸어요. 잠시 뒤 다시 해 주세요", "BUSY", 429);
  if (e instanceof Anthropic.APIConnectionTimeoutError) return new AiError("AI 응답이 너무 늦어요", "TIMEOUT", 504);
  if (e instanceof Anthropic.APIConnectionError) return new AiError("AI 서버에 연결하지 못했어요", "NETWORK", 502);
  if (e instanceof Anthropic.InternalServerError) return new AiError("AI 서버가 바빠요. 잠시 뒤 다시 해 주세요", "OVERLOADED", 503);
  if (e instanceof Anthropic.APIError) {
    if (e.status === 402) return new AiError("AI 사용 크레딧이 부족해요. 관리자에게 알려 주세요", "NO_CREDIT", 503);
    if (e.status === 413) return new AiError("자료가 너무 커요. 쪽 범위를 줄여 주세요", "TOO_BIG", 413);
    if (e instanceof Anthropic.BadRequestError && /credit|billing/i.test(e.message)) {
      return new AiError("AI 사용 크레딧이 부족해요. 관리자에게 알려 주세요", "NO_CREDIT", 503);
    }
    return new AiError("AI 요청이 거절됐어요", "BAD_REQUEST", 502);
  }
  return new AiError("알 수 없는 오류가 났어요", "SERVER", 500);
}
