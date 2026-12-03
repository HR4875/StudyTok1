"use client";
// 원본 PDF 모션그래픽 만들기 흐름: 기기에서 PDF 읽기 → 공식 쪽 자동 고르기 → 쪽 그림 → Sonnet 대본 한 번 → 장면 조립 검사 → 저장 → 재생.
import { createPlayer } from "./player";
import { inputOf, pagesOf, readDoc } from "./read";
import { getJob, saveVideo, setDebug, setJob } from "./store";
import type { MakeStats, Pages, PdfmScript } from "./types";

const KRW_PER_USD = 1430;
export const krw = (usd: number) => Math.round(usd * KRW_PER_USD);

let seq = 0;
export function cancelMake() {
  seq++;
  setJob(null);
}

/** 장면 틀로 한 번 조립해 본다: 영상 길이와 코드 검사에서 뺀 장면 */
export function dryBuild(pages: Pages, script: PdfmScript): { T: number; log: string[]; ms: number; dropped: number } {
  const box = document.createElement("div");
  const pin = document.createElement("div");
  const lay = document.createElement("div");
  const dim = document.createElement("div");
  box.append(pin, lay, dim);
  const t = performance.now();
  const p = createPlayer({ pin, lay, dim });
  const r = p.build(pages, script) as { T: number; log: string[]; dropped?: number };
  // 95초를 넘겨 자른 장면("길이:")은 대본을 다시 받아도 나아지지 않으므로 빠진 장면 수에서 뺀다
  const cut = r.log.filter((x) => x.startsWith("길이:")).length;
  return { T: r.T, log: r.log, dropped: Math.max(0, (r.dropped ?? 0) - cut), ms: performance.now() - t };
}

/** 장면이 이만큼 빠지면 대본을 한 번 다시 받는다 */
const RETRY_DROPS = 3;
/** 첫 대본 비용이 이보다 크면 다시 받지 않는다 (두 번 합쳐 영상당 $0.05 아래) */
const RETRY_MAX_USD = 0.023; // 재요청 입력은 빠진 까닭 몇 줄만 늘어 처음과 거의 같은 값: 2배 + 여유가 $0.05 아래

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; usd: number };
/** 대본 API 한 번: Sonnet 대본(JSON)과 사용량 */
async function askScript(input: string): Promise<{ script: PdfmScript; usage: Usage; model: string; mock: boolean }> {
  let res: Response;
  try {
    res = await fetch("/api/film/pdfm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }) });
  } catch {
    throw { code: "net" };
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw { code: j.code || "http_" + res.status, message: j.message };
  const raw = String(j.text || "");
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b < a) throw { code: "bad_output", message: "대본 JSON을 찾지 못했어요" };
  let script: PdfmScript;
  try {
    script = JSON.parse(raw.slice(a, b + 1));
  } catch (e) {
    throw { code: "bad_output", message: "대본 JSON이 깨졌어요: " + (e as Error).message };
  }
  const u = j.usage || {};
  return {
    script,
    usage: { input: u.input || 0, output: u.output || 0, cacheRead: u.cacheRead || 0, cacheWrite: u.cacheWrite || 0, usd: u.usd || 0 },
    model: j.model || "?",
    mock: !!j.mock,
  };
}

const ERR: Record<string, string> = {
  NO_KEY: "지금은 새로 만들 수 없어요. 예시는 그대로 볼 수 있어요.",
  LIMIT: "오늘 만들 수 있는 횟수를 다 썼어요. 내일 다시 해 주세요.",
  TOO_BIG: "자료가 너무 커요. 다른 PDF로 해 보세요.",
  TIMEOUT: "대본이 늦어지고 있어요. 한 번 더 눌러 주세요.",
  bad_output: "대본이 이상하게 왔어요. 한 번 더 눌러 주세요.",
  no_text: "이 PDF에서 글자를 읽지 못했어요. 글자가 있는 PDF로 해 주세요.",
  thin: "이 자료로는 장면을 거의 만들지 못했어요. 글자가 더 많은 다른 쪽이나 PDF로 해 보세요.",
  net: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.",
};

export async function makeFromPdf(buf: ArrayBuffer, name: string, fixed?: number[]): Promise<string | null> {
  const my = ++seq;
  const alive = () => my === seq;
  const T0 = performance.now();
  setJob({ stage: "read", file: name, read: [0, 0], picked: [], t0: Date.now() });
  try {
    const o = await readDoc(buf, name, (i, n) => alive() && setJob({ ...getJob()!, read: [i, n] }), fixed);
    if (!alive()) return null;
    if (!Object.values(o.info).some((x) => x.words.length > 20)) throw { code: "no_text" };
    setJob({ ...getJob()!, stage: "pick", picked: o.picked });
    const pages = await pagesOf(o);
    void o.doc.destroy();
    if (!alive()) return null;
    const tFirst = (performance.now() - T0) / 1000;
    setJob({ ...getJob()!, stage: "write", tWrite: Date.now() });
    const input = inputOf(pages, o.picked);
    const t1 = performance.now();
    const call = await askScript(input);
    if (!alive()) return null;
    let tScript = (performance.now() - t1) / 1000;
    setJob({ ...getJob()!, stage: "build" });
    let script = call.script;
    let r = dryBuild(pages, script);
    const u = { ...call.usage };
    let retryNote = "";
    // 장면이 3개 이상 빠지면 같은 길로 딱 한 번만 다시 받는다 (빠진 까닭을 덧붙여서). 장면이 덜 빠진 쪽을 쓴다.
    // 비용: 첫 대본이 $0.025를 넘었으면 다시 받지 않는다 (영상당 $0.05 아래)
    if (r.dropped >= RETRY_DROPS && !call.mock && call.usage.usd <= RETRY_MAX_USD) {
      const why = r.log
        .filter((x) => /장면을 뺐어요|모르는 종류/.test(x))
        .slice(0, 6)
        .map((x) => "- " + x.slice(0, 90))
        .join("\n");
      const t2 = performance.now();
      try {
        setJob({ ...getJob()!, stage: "write" });
        const c2 = await askScript(input + `\n\n# 다시 쓰기\n앞 대본은 장면 ${r.dropped}개가 앱의 장면 틀에 맞지 않아 빠졌어요.\n${why}\nids는 위 자료에 있는 단어 번호만, 장면 형식은 지시문 그대로 지켜서 다시 써 주세요.`);
        if (!alive()) return null;
        tScript += (performance.now() - t2) / 1000;
        for (const k of ["input", "output", "cacheRead", "cacheWrite", "usd"] as const) u[k] = (u[k] || 0) + (c2.usage[k] || 0);
        setJob({ ...getJob()!, stage: "build" });
        const r2 = dryBuild(pages, c2.script);
        const better = r2.T >= 8 && (r2.dropped < r.dropped || (r2.dropped === r.dropped && r2.T > r.T));
        retryNote = `재요청 1번: 처음 대본 ${r.dropped}개 빠짐 → 다시 쓴 대본 ${r2.dropped}개 빠짐 (${better ? "다시 쓴 대본" : "처음 대본"} 사용) · 재요청 비용 $${(c2.usage.usd || 0).toFixed(4)}`;
        if (better) {
          script = c2.script;
          r = { ...r2, ms: r.ms + r2.ms };
        } else r = { ...r, ms: r.ms + r2.ms };
      } catch (e) {
        if (!alive()) return null;
        // 다시 받기가 실패해도 처음 대본으로 이어 간다
        retryNote = `재요청 1번 실패 (${(e as { code?: string })?.code || "?"}) · 처음 대본 사용`;
      }
    } else if (r.dropped >= RETRY_DROPS) retryNote = call.mock ? "재요청 안 함 (가짜 AI)" : `재요청 안 함: 첫 대본 비용 $${call.usage.usd.toFixed(4)}가 커서`;
    const stats: MakeStats = {
      file: name,
      pages: o.picked,
      pickNote: o.pickNote,
      firstScreenS: tFirst,
      scriptS: tScript,
      buildMs: r.ms,
      inTok: (u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0),
      outTok: u.output || 0,
      cacheRead: u.cacheRead || 0,
      usd: u.usd || 0,
      model: call.model || "?",
      videoS: r.T,
      log: retryNote ? [retryNote, ...r.log] : r.log,
      mock: call.mock,
    };
    setDebug({ stats, script, note: "" });
    if (r.T < 8) throw { code: "thin" };
    const id = await saveVideo({ title: script.title || name, file: name, pages, script, stats });
    if (!alive()) return null;
    setJob({ ...getJob()!, stage: "done", id });
    return id;
  } catch (e) {
    if (!alive()) return null;
    const x = (e || {}) as { code?: string; message?: string };
    console.warn("[pdfm] 만들기 실패", e);
    const code = x.code || (e instanceof Error ? e.name : "unknown");
    setDebug({ note: `만들기 실패 (${code}${x.message ? ": " + String(x.message).slice(0, 160) : ""})` });
    setJob({ ...getJob()!, stage: "error", err: ERR[code] || x.message || "만들지 못했어요. 한 번 더 눌러 주세요.", errCode: code });
    return null;
  }
}
