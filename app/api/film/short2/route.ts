// 모션 쇼츠 v2 (FILM_V2) 3단계 API: 지도의 k편 → 장면 + "=== STUDY" 공부 줄 한 번에 (NDJSON 스트림). design-final §5.2
// 지시문 두 덩어리와 시리즈 블록은 캐시된다. 자동 점검에 걸리면 한 번만 고친다. v1 /api/film/short 는 그대로 있다.
import { v2RoutesOff } from "@/lib/film/flags";
import { LIMITS } from "@/lib/models";
import { FILM_WEIGHTS, chargeRateLimit } from "@/lib/rateLimit";
import type { FilmShort2Result } from "@/lib/film/types";
import { AiError } from "@/lib/server/claude";
import { mockShort2 } from "@/lib/server/film/mock";
import { SHORT_EST_USD, runShortV2 } from "@/lib/server/film/pipeline";
import { parseShort2Request, type Short2Parsed } from "@/lib/server/film/request";
import { clientIp, isMock, jsonError, ndjson, preflight, readJson } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 미리 만드는 요청이 남겨 두는 몫: 하루 한도의 마지막 5분의 1은 사람이 직접 누른 만들기에만 쓴다 */
const AHEAD_SPARE = 0.2;

export async function POST(req: Request) {
  // FILM_V2=0: v2를 모두 끈 배포 (§7). 이 경로는 없는 것처럼 답한다
  if (v2RoutesOff()) return jsonError(404, "이 기능은 꺼져 있어요", "OFF");
  // 키가 없으면 본문을 읽기 전에 돌려보낸다 (횟수는 아직 세지 않는다: 미리 만드는 요청인지는 본문에 있다)
  const noKey = preflight(req, 0);
  if (noKey) return noKey;
  let body: Short2Parsed;
  try {
    body = parseShort2Request(await readJson(req, LIMITS.maxBodyBytes));
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  // 비용 상한 (§5.3): 저절로 만드는 편(예산을 같이 보낸 요청)은 이 시리즈의 상한을 넘기지 않는다.
  // 사람이 직접 누른 편은 예산을 보내지 않으므로 만든다.
  if (body.budget > 0 && body.spent + SHORT_EST_USD > body.budget)
    return jsonError(402, "예상 비용을 넘어서 나머지 편은 눌러서 만들어요", "BUDGET");
  const blocked = preflight(req, FILM_WEIGHTS.short, body.ahead ? AHEAD_SPARE : 0);
  if (blocked) return blocked;

  return ndjson(req, async (send, signal) => {
    if (isMock()) {
      send({ type: "done", data: (await mockShort2(body.plan, body.k, send)) satisfies FilmShort2Result });
      return;
    }
    const { data, usage } = await runShortV2(body, send, signal);
    // 자동 점검 뒤 한 번 더 고쳤으면 그 몫(0.5회)을 나중에 센다
    if (data.calls > 1) chargeRateLimit(clientIp(req), FILM_WEIGHTS.patch);
    send({ type: "done", data: data satisfies FilmShort2Result, usage });
  });
}
