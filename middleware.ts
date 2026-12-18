// 12/18 발표 끝: 배포 데모에서 새로 만들기를 닫는다 (오너 요청: "누가 만드려고 시도하면 클로드 콘솔 크레딧이 부족하다는 메시지 띄우고 더 못 만들게").
// AI를 부르는 API(POST)와 ai-check 핑은 모두 402로 막는다. 예시 채널·미리 만든 쇼츠·음성 파일은 정적 파일이라 그대로 열린다.
// 다시 열려면 Vercel 환경변수 STUDYTOK_OPEN=1 (그리고 public/text/claude-shim.js의 CLOSED = false).
import { NextResponse, type NextRequest } from "next/server";

const MSG = "Claude 콘솔 크레딧이 부족해서 지금은 새 숏폼을 만들 수 없어요";

export function middleware(req: NextRequest) {
  if (process.env.STUDYTOK_OPEN === "1") return NextResponse.next();
  const { pathname, searchParams } = req.nextUrl;
  if (pathname === "/api/report" || pathname.startsWith("/api/tts") || pathname.startsWith("/api/health") || pathname === "/api/film/health") return NextResponse.next();
  const ping = pathname === "/api/text/ai-check" && searchParams.get("ping") === "1";
  if (req.method !== "POST" && !ping) return NextResponse.next();
  return NextResponse.json({ code: "no_credit", message: MSG }, { status: 402, headers: { "cache-control": "no-store" } });
}
export const config = { matcher: "/api/:path*" };
