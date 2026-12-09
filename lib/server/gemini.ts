// Google Gemini API (REST, 스트리밍)로 글을 받는 호출. 설계(complex) 단계에서만 쓴다.
// 12/9 오너: "외부 AI API 연결" 연구 결과 설계 = Gemini 4 Hydrogen(생각 LOW), 제작 = Claude Haiku 유지가 비용 -50% 안팎.
// 켜는 법(Vercel 환경변수): GEMINI_API_KEY만 넣으면 설계가 Gemini로 간다 (끄려면 DESIGN_PROVIDER=claude). 모델은 GEMINI_PLAN_MODEL(기본 gemini-4-hydrogen).
// 키는 서버 환경변수에만 둔다. SDK 없이 fetch로 부른다(의존성 추가 없음).
import { AiError } from "@/lib/server/claude";

export interface GeminiUsage {
  calls: number;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  usd: number;
  thoughts: number;
}

/** 100만 토큰당 달러 [입력, 출력]. 생각 토큰은 출력 단가로 청구된다 (2026-12 공식 가격, 연구 보고서 기준) */
const PRICE: Record<string, [number, number]> = {
  "gemini-4-hydrogen": [1.5, 7.5],
  "gemini-4-neon": [3, 15],
  "gemini-4-carbon": [4, 20],
  "gemini-3.8-flash": [0.75, 3.75],
  "gemini-3.5-flash-lite": [0.3, 2.5],
};

export const geminiEnabled = () => !!process.env.GEMINI_API_KEY;
export const geminiPlanModel = () => process.env.GEMINI_PLAN_MODEL || "gemini-4-hydrogen";

export interface GeminiCall {
  model: string;
  user: string;
  images?: { type: string; data: string }[];
  maxTokens: number;
  deadlineMs: number;
  signal?: AbortSignal;
  onText?: (seen: string) => void;
}

export async function callGemini(c: GeminiCall): Promise<{ text: string; usage: GeminiUsage; model: string; truncated: boolean }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("Gemini 키가 없어요", "NO_KEY", 503);
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, c.deadlineMs);
  const onAbort = () => ctrl.abort();
  c.signal?.addEventListener("abort", onAbort);
  const parts: unknown[] = [...(c.images || []).map((im) => ({ inline_data: { mime_type: im.type, data: im.data } })), { text: c.user }];
  const body = {
    contents: [{ role: "user", parts }],
    // Gemini 4는 생각을 끌 수 없다. 가장 낮은 LOW로 고정 (MINIMAL·thinking_budget·temperature를 보내면 400)
    generationConfig: { maxOutputTokens: c.maxTokens, thinkingConfig: { thinkingLevel: "LOW" } },
  };
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.model)}:streamGenerateContent?alt=sse`;
  let seen = "";
  let finish = "";
  let um: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number; cachedContentTokenCount?: number } = {};
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) {
      const msg = await res.text().catch(() => "");
      const code = res.status === 429 ? "BUSY" : res.status === 400 && /too long|token/i.test(msg) ? "TOO_BIG" : res.status === 401 || res.status === 403 ? "BAD_KEY" : "UPSTREAM";
      let detail = "";
      try {
        detail = String(JSON.parse(msg)?.error?.message || "").slice(0, 200);
      } catch {
        detail = msg.slice(0, 200);
      }
      throw new AiError(`Gemini 오류 (${res.status})${detail ? ": " + detail : ""}`, code, res.status === 429 ? 429 : 502);
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        let ev: {
          candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
          usageMetadata?: typeof um;
          promptFeedback?: { blockReason?: string };
        };
        try {
          ev = JSON.parse(line.slice(5).trim());
        } catch {
          continue;
        }
        if (ev.promptFeedback?.blockReason) throw new AiError("이 내용으로는 만들 수 없다는 응답을 받았어요", "REFUSED", 422);
        const cand = ev.candidates?.[0];
        for (const p of cand?.content?.parts ?? []) {
          if (p.thought || typeof p.text !== "string") continue; // 생각 요약은 보내지 않는다
          seen += p.text;
          c.onText?.(seen);
        }
        if (cand?.finishReason) finish = cand.finishReason;
        if (ev.usageMetadata) um = ev.usageMetadata;
      }
    }
  } catch (e) {
    if (e instanceof AiError) throw e;
    if (timedOut) throw new AiError("AI가 너무 오래 걸렸어요", "TIMEOUT", 504);
    if (c.signal?.aborted) throw new AiError("취소했어요", "CANCELLED", 499);
    throw new AiError("Gemini 서버에 연결하지 못했어요", "NETWORK", 502);
  } finally {
    clearTimeout(timer);
    c.signal?.removeEventListener("abort", onAbort);
  }
  if (finish === "SAFETY" || finish === "PROHIBITED_CONTENT") throw new AiError("이 내용으로는 만들 수 없다는 응답을 받았어요", "REFUSED", 422);
  const pr = PRICE[c.model] ?? PRICE["gemini-4-hydrogen"];
  const input = um.promptTokenCount ?? 0;
  const thoughts = um.thoughtsTokenCount ?? 0;
  const output = (um.candidatesTokenCount ?? 0) + thoughts;
  const usage: GeminiUsage = { calls: 1, input, output, cacheRead: um.cachedContentTokenCount ?? 0, cacheWrite: 0, thoughts, usd: (input * pr[0] + output * pr[1]) / 1_000_000 };
  console.log(`[gemini] ${c.model} in=${input} out=${output} (생각 ${thoughts}) $${usage.usd.toFixed(4)} finish=${finish}`);
  return { text: seen, usage, model: c.model, truncated: finish === "MAX_TOKENS" };
}
