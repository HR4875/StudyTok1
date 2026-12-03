// 원본 PDF 모션그래픽 한 편, 예전 길 (1202_C): 쪽 단어 목록 → 대본 JSON (NDJSON 스트림). lib/server/film/pdfm.ts
// 12/3부터 시리즈 편은 /api/film/pdfm(새 엔진)으로 쓴다. 이 길은 파일이 닫혔고 새 엔진 쪽 단어도 남지 않은 예전 시리즈의 편을 다시 만들 때만 쓴다.
import { LIMITS } from "@/lib/models";
import { FILM_WEIGHTS } from "@/lib/rateLimit";
import type { FilmPdfmResult } from "@/lib/film/types";
import { AiError } from "@/lib/server/claude";
import { parsePdfmRequest, runPdfm } from "@/lib/server/film/pdfm";
import { isMock, jsonError, ndjson, preflight, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const noKey = preflight(req, 0);
  if (noKey) return noKey;
  let body;
  try {
    body = parsePdfmRequest(await readJson(req, LIMITS.maxBodyBytes));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  const blocked = preflight(req, FILM_WEIGHTS.short);
  if (blocked) return blocked;
  return ndjson(req, async (send, signal) => {
    if (isMock()) {
      send({ type: "error", message: "예시 모드에서는 원본 PDF 대본을 쓰지 않아요", code: "OFF" });
      return;
    }
    const { data, usage } = await runPdfm(body, send, signal);
    send({ type: "done", data: data satisfies FilmPdfmResult, usage });
  });
}
