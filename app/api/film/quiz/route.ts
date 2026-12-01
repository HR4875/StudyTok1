// 같은 범위 새 문제 API: 시리즈 계획 + 이미 낸 문제 → 겹치지 않는 확인 문제 몇 개 (NDJSON 스트림). 영상은 만들지 않는다.
import { LIMITS } from "@/lib/models";
import type { FilmQuizResult } from "@/lib/film/types";
import { AiError } from "@/lib/server/claude";
import { mockQuiz } from "@/lib/server/film/mock";
import { runQuiz } from "@/lib/server/film/pipeline";
import { parseQuizRequest } from "@/lib/server/film/request";
import { isMock, jsonError, ndjson, preflight, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const blocked = preflight(req, 1);
  if (blocked) return blocked;
  let body: ReturnType<typeof parseQuizRequest>;
  try {
    body = parseQuizRequest(await readJson(req, LIMITS.maxBodyBytes));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  return ndjson(req, async (send, signal) => {
    if (isMock()) {
      send({ type: "done", data: (await mockQuiz(body.have, body.ks, body.n, send)) satisfies FilmQuizResult });
      return;
    }
    const { data, usage } = await runQuiz(body.plan, body.have, body.ks, body.n, send, signal);
    send({ type: "done", data: data satisfies FilmQuizResult, usage });
  });
}
