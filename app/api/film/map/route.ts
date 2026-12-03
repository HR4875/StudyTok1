// 모션 쇼츠 v2 (FILM_V2) 2단계 API: 시리즈 블록(자료 목록) → 짧은 지도 (NDJSON 스트림). design-final §2.3
// 흘러나오는 동안 편 제목을 found로, 다 쓴 계획 줄을 delta로 보낸다 (delta를 이어 붙이면 지금까지의 계획: 편 1·2를 먼저 시작할 수 있다).
// v1 /api/film/plan 은 그대로 있다.
import { v2RoutesOff } from "@/lib/film/flags";
import { LIMITS } from "@/lib/models";
import { FILM_WEIGHTS } from "@/lib/rateLimit";
import type { FilmMapRequest, FilmMapResult } from "@/lib/film/types";
import { AiError } from "@/lib/server/claude";
import { mockMap } from "@/lib/server/film/mock";
import { runMap } from "@/lib/server/film/pipeline";
import { parseMapRequest } from "@/lib/server/film/request";
import { isMock, jsonError, ndjson, preflight, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  // FILM_V2=0: v2를 모두 끈 배포 (§7). 이 경로는 없는 것처럼 답한다
  if (v2RoutesOff()) return jsonError(404, "이 기능은 꺼져 있어요", "OFF");
  const blocked = preflight(req, FILM_WEIGHTS.map);
  if (blocked) return blocked;
  let body: FilmMapRequest;
  try {
    body = parseMapRequest(await readJson(req, LIMITS.maxBodyBytes));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }

  return ndjson(req, async (send, signal) => {
    if (isMock()) {
      send({ type: "done", data: (await mockMap(body, send)) satisfies FilmMapResult });
      return;
    }
    const { data, usage } = await runMap(body, send, signal);
    send({ type: "done", data: data satisfies FilmMapResult, usage });
  });
}
