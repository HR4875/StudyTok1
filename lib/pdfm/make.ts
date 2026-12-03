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
export function dryBuild(pages: Pages, script: PdfmScript): { T: number; log: string[]; ms: number } {
  const box = document.createElement("div");
  const pin = document.createElement("div");
  const lay = document.createElement("div");
  const dim = document.createElement("div");
  box.append(pin, lay, dim);
  const t = performance.now();
  const p = createPlayer({ pin, lay, dim });
  const r = p.build(pages, script) as { T: number; log: string[] };
  return { ...r, ms: performance.now() - t };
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
    let res: Response;
    try {
      res = await fetch("/api/film/pdfm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }) });
    } catch {
      throw { code: "net" };
    }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw { code: j.code || "http_" + res.status, message: j.message };
    if (!alive()) return null;
    const tScript = (performance.now() - t1) / 1000;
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
    setJob({ ...getJob()!, stage: "build" });
    const r = dryBuild(pages, script);
    const u = j.usage || {};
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
      model: j.model || "?",
      videoS: r.T,
      log: r.log,
      mock: !!j.mock,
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
