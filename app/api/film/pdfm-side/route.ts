// 원문 나란히 보기 설명 API (12/7): 기기가 나눈 글 블록(번호 + 글자)과 그림·식 자리를 잘라 온 이미지 → Sonnet이 블록마다 쉬운 설명을 쓴다.
// fill(두 번째 호출, 늘 한다): 빠짐·오류 검수. 블록 원문 + 붙은 풀이 + 같은 이미지 → 빠진 항목을 더하고 틀린 풀이를 고친다.
// 비용: 두 호출 합이 편당 $0.08 안이 되게 서버가 출력 상한을 정한다 (입력 토큰은 보수적으로 어림).
// 첫 호출은 검수 몫(검수 입력 ≈ 첫 입력 + 첫 출력, 검수 출력 상한)을 남기고, 검수 호출은 기기가 알려 준 첫 호출 비용을 뺀 나머지 안에서.
import { AiError, callText } from "@/lib/server/claude";
import { isMock, jsonError, preflight, readJson } from "@/lib/server/http";
import { FILL_PROMPT, PAGE_USD, SIDE_MAX_BYTES, SIDE_MAX_USD, SIDE_PROMPT, fillOutMax, imgTok, sideOutMax } from "@/lib/pdfm/side";
import { estTok } from "@/lib/pdfm/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODEL = "claude-sonnet-5-5";
/** Sonnet 5.5 값 ($/토큰) */
const IN = 2 / 1e6;
const OUT = 10 / 1e6;
const IMG_MAX = 12;
const IMG_B64_MAX = 200_000;
/** 첫 호출 출력이 이보다 적게 남으면 자료가 너무 크다 (기기가 쪽을 줄여 다시 묻는다) */
const OUT_MIN = 900;

/** JPEG 가로·세로 (SOF 표지에서) */
function jpegSize(b64: string): [number, number] | null {
  const b = Buffer.from(b64.slice(0, 80_000), "base64");
  for (let i = 2; i + 9 < b.length; ) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

export async function POST(req: Request) {
  const blocked = preflight(req, 1);
  if (blocked) return blocked;
  let input = "";
  let n = 0;
  let nOut = 0;
  let fill = false;
  let spent = 0;
  let imgs: string[] = [];
  let imgT = 0;
  /** 이 편 비용 상한: 기기가 문서 전체 예산(쪽당 PAGE_USD)에서 나눠 준 몫. 서버는 쪽 수 × 2.5배와 $0.08 안으로만 받는다 */
  let cap = SIDE_MAX_USD;
  try {
    const body = await readJson<{ input?: unknown; fill?: unknown; imgs?: unknown; spent?: unknown; cap?: unknown }>(req, 3_000_000);
    input = typeof body.input === "string" ? body.input : "";
    fill = body.fill === true;
    spent = typeof body.spent === "number" && isFinite(body.spent) ? Math.max(0, body.spent) : 0;
    if (!input.includes("## p")) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
    const nPages = (input.match(/^## p/gm) || []).length;
    const want = typeof body.cap === "number" && isFinite(body.cap) ? body.cap : SIDE_MAX_USD;
    cap = Math.min(SIDE_MAX_USD, nPages * PAGE_USD * 2.5, Math.max(0.006, want));
    const bytes = new TextEncoder().encode(input).length;
    if (bytes > SIDE_MAX_BYTES * (fill ? 1.7 : 1.1)) throw new AiError("자료가 너무 커요", "TOO_BIG", 413);
    n = (input.match(/^\[\d+\]/gm) || []).length;
    // 글자 없는 그림(이미지 속 표·양식)은 풀어 쓸 게 많다: 블록 8개 몫으로 센다
    nOut = n + 8 * (input.match(/〈그림·이미지 \d+〉[^\n]*\(글자 없음/g) || []).length;
    if (!n) throw new AiError("자료가 비어 있어요", "BAD_REQUEST", 400);
    imgs = (Array.isArray(body.imgs) ? body.imgs : []).filter((x): x is string => typeof x === "string" && x.length < IMG_B64_MAX && /^[A-Za-z0-9+/=]+$/.test(x.slice(0, 200))).slice(0, IMG_MAX);
    for (const d of imgs) {
      const sz = jpegSize(d);
      if (!sz) throw new AiError("이미지를 읽지 못했어요", "BAD_REQUEST", 400);
      imgT += imgTok(sz[0], sz[1]);
    }
    if (imgT > 3800) throw new AiError("이미지가 너무 커요", "TOO_BIG", 413);
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("요청을 읽지 못했어요", "BAD_REQUEST", 400);
    return jsonError(err.status, err.message, err.code);
  }
  const user = `# 자료${imgs.length ? ` (첨부 이미지 ${imgs.length}장, 차례대로 이미지 1~${imgs.length})` : ""}\n${input}\n\nJSON만 출력. 코드 펜스 없이.`;
  const inTok = estTok(fill ? FILL_PROMPT : SIDE_PROMPT) + estTok(user) + imgT + 20;
  // 지시문은 캐시로 읽는다 (같은 문서의 다음 편부터 0.1배). 실제 쓴 값은 usage로 기기 장부에 다시 맞춘다
  const inUsd = (estTok(fill ? FILL_PROMPT : SIDE_PROMPT) * 0.15 + estTok(user) + imgT + 20) * IN;
  let maxTokens: number;
  if (!fill) {
    // 검수 몫: 검수 입력 ≈ 이 입력 + 이 출력, 검수 출력 상한
    const fillOut = fillOutMax(n);
    // 검수는 앱이 빈 곳을 찾을 때만 부른다: 검수 몫은 출력 상한의 1/4만 남긴다 (안 쓰면 다음 편으로 넘어감)
    const room = Math.floor((cap - 0.001 - inUsd - (inUsd + fillOut * OUT) * 0.25) / (OUT + IN * 0.25));
    maxTokens = Math.min(sideOutMax(nOut), room);
    if (maxTokens < Math.min(OUT_MIN, 300 + n * 25)) return jsonError(413, "자료가 너무 커요", "TOO_BIG");
  } else {
    const room = Math.floor((cap - 0.0005 - spent - inUsd) / OUT);
    maxTokens = Math.min(fillOutMax(n), room);
    if (maxTokens < 150) return Response.json({ text: '{"items":[]}', usage: { usd: 0 }, model: "", ms: 0, skipped: true });
  }
  const t0 = Date.now();
  if (isMock()) {
    // 개발용: AI 없이 빈 설명 (화면은 원문 그대로 채운다)
    await new Promise((r) => setTimeout(r, 600));
    return Response.json({ text: fill ? '{"items":[]}' : '{"title":"","cards":[]}', usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, usd: 0 }, model: "mock", ms: Date.now() - t0, mock: true, maxTokens, inTok });
  }
  try {
    const r = await callText({
      model: MODEL,
      effort: "low",
      system: fill ? FILL_PROMPT : SIDE_PROMPT,
      user,
      images: imgs.map((data) => ({ type: "image/jpeg" as const, data })),
      think: false,
      maxTokens,
      deadlineMs: 55_000,
      tag: fill ? "pdfm-side-fill" : "pdfm-side",
      signal: req.signal,
    });
    return Response.json({ text: r.text, usage: r.usage, model: r.model, ms: Date.now() - t0, truncated: r.truncated }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    const err = e instanceof AiError ? e : new AiError("설명을 만들지 못했어요", "AI_ERROR", 502);
    return jsonError(err.status, err.message, err.code);
  }
}
