// 모션 쇼츠 상태: 예시 모드(MOCK_AI)인지, 어떤 모델을 부르는지, v2가 서버에서 켜졌는지. 발표 전에 mock:false를 확인한다 (design-final §0, §5.4)
import type { FilmHealth } from "@/lib/film/types";
import { FILM_V2_SERVER } from "@/lib/film/flags";
import { filmModel } from "@/lib/server/film/pipeline";
import { isMock } from "@/lib/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const data: FilmHealth = { mock: isMock(), model: isMock() ? "mock" : filmModel(), v2: FILM_V2_SERVER };
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}
