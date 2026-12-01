// 모션 쇼츠 v2 (FILM_V2) 1단계 API: 약 10쪽 한 묶음 → 자료 목록 (NDJSON 스트림). 묶음들은 브라우저가 동시에 보낸다.
// 답은 ITEM / FIG / SYMBOL / FORMULA / … 줄 (lib/film/ledger.ts 의 parseLedger로 읽는다). design-final §2.2
import { LIMITS } from "@/lib/models";
import { FILM_WEIGHTS } from "@/lib/rateLimit";
import type { FilmInventoryRequest, FilmInventoryResult } from "@/lib/film/types";
import { AiError } from "@/lib/server/claude";
import { mockInventory } from "@/lib/server/film/mock";
import { runInventory } from "@/lib/server/film/pipeline";
import { parseInventoryRequest } from "@/lib/server/film/request";
import { isMock, jsonError, ndjson, preflight, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  // 한 묶음은 생각 없이 한 번이라 하루 한도에서 0.25회로 센다
  const blocked = preflight(req, FILM_WEIGHTS.inventory);
  if (blocked) return blocked;
  let body: FilmInventoryRequest;
  try {
    body = parseInventoryRequest(await readJson(req, LIMITS.maxBodyBytes));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }

  return ndjson(req, async (send, signal) => {
    if (isMock()) {
      send({ type: "done", data: (await mockInventory(body, send)) satisfies FilmInventoryResult });
      return;
    }
    const { data, usage } = await runInventory(body, send, signal);
    send({ type: "done", data: data satisfies FilmInventoryResult, usage });
  });
}
