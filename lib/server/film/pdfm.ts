// 원본 PDF 모션그래픽 한 편: 쪽 단어 목록 → Sonnet 한 번 → 대본 JSON (lib/film/pdfm.ts). 자동 고치기 없이 한 번만 부른다:
// 틀린 장면은 재생기가 빼고 나머지로 만든다 (건당 비용을 $0.05 아래로 묶어 두는 이유).
import { PDFM_SYSTEM } from "../../film/pdfm";
import type { FilmPdfmRequest, FilmPdfmResult } from "../../film/types";
import type { StreamEvent, Usage } from "../../schema";
import { AiError, callText } from "../claude";
import { filmModel } from "./pipeline";

type Send = (ev: StreamEvent<unknown>) => void;

/** 들어온 요청을 고른다 (입력 상한: 쪽 3장 × 단어 400개 ≈ 20k자) */
export function parsePdfmRequest(body: unknown): FilmPdfmRequest {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const input = typeof b.input === "string" ? b.input : "";
  if (!input.trim()) throw new AiError("쪽 글이 비어 있어요", "BAD_REQUEST", 400);
  if (input.length > 24000) throw new AiError("쪽 글이 너무 길어요", "TOO_BIG", 413);
  const pages = Array.isArray(b.pages) ? b.pages.map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 3) : [];
  return { input, pages };
}

export async function runPdfm(req: FilmPdfmRequest, send: Send, signal: AbortSignal): Promise<{ data: FilmPdfmResult; usage: Usage }> {
  const t0 = Date.now();
  let shown = 0;
  const r = await callText({
    model: filmModel(),
    system: PDFM_SYSTEM,
    user: `# 자료\n${req.input}\n\nJSON만 출력. 코드 펜스 없이.`,
    tag: "pdfm",
    think: false,
    maxTokens: 3000,
    deadlineMs: 90_000,
    signal,
    onText: (text) => {
      const n = (text.match(/"type"\s*:/g) || []).length;
      if (n !== shown) {
        shown = n;
        send({ type: "status", message: `장면 ${n}개째 쓰는 중` });
      }
    },
  });
  if (!r.text.trim()) throw new AiError("대본을 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502);
  return { data: { text: r.text, secs: Math.round((Date.now() - t0) / 100) / 10, model: r.model }, usage: r.usage };
}
