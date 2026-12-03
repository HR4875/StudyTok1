"use client";
// 원본 PDF 모션그래픽 만들기 흐름: 기기에서 PDF 읽기 → 공식 쪽 자동 고르기 → 쪽 그림 → Sonnet 대본 한 번 → 장면 조립 검사 → 저장 → 재생.
import { findModel } from "../models";
import { createPlayer } from "./player";
import { inputOf, pagesOf, readDoc } from "./read";
import { getJob, saveVideo, setDebug, setJob } from "./store";
import { doneOf, type MakeStats, type Pages, type PdfmScript } from "./types";

const KRW_PER_USD = 1430;
export const krw = (usd: number) => Math.round(usd * KRW_PER_USD);

let seq = 0;
export function cancelMake() {
  seq++;
  setJob(null);
}

type Fail = { type: string; reason: string };
export interface Dry {
  T: number;
  log: string[];
  ms: number;
  dropped: number;
  /** 코드 검사에서 빠진 장면 (player가 fails를 주면 그것, 없으면 로그 "x 장면을 뺐어요: …"에서) */
  fails: Fail[];
  /** 빠진 table·steps·quiz 수 (95초 길이로 자른 것은 빼고) */
  lost: { ts: number; quiz: number };
  /** ★ 필수 개념: 전체 수와 못 다룬 것 ("p2 [c8] 총수입") */
  star: { all: number; miss: string[] };
  /** 살아남은 장면 수 */
  built: number;
}
/** 장면 틀로 한 번 조립해 본다: 영상 길이, 코드 검사에서 뺀 장면, ★ 필수 개념을 다뤘는지 */
export function dryBuild(pages: Pages, script: PdfmScript): Dry {
  const box = document.createElement("div");
  const pin = document.createElement("div");
  const lay = document.createElement("div");
  const dim = document.createElement("div");
  box.append(pin, lay, dim);
  const t = performance.now();
  const p = createPlayer({ pin, lay, dim });
  const r = p.build(pages, script) as { T: number; log: string[]; dropped?: number; fails?: Fail[]; scenes?: { type: string }[]; coverage?: Record<string, number[]> };
  // 95초를 넘겨 자른 장면("길이:")은 대본을 다시 받아도 나아지지 않으므로 빠진 장면 수에서 뺀다
  const cuts = r.log.filter((x) => x.startsWith("길이:"));
  const fails: Fail[] = Array.isArray(r.fails)
    ? r.fails.map((f) => ({ type: String(f?.type || "?"), reason: String(f?.reason || "") }))
    : r.log.flatMap((x) => {
        const m = /^(\S+) 장면을 뺐어요: (.*)$/.exec(x);
        return m ? [{ type: m[1], reason: m[2] }] : [];
      });
  const n = (ss: { type: string }[] | undefined, re: RegExp) => (ss || []).filter((s) => re.test(s?.type)).length;
  const sc = script?.scenes || [];
  const lost = r.scenes
    ? { ts: Math.max(0, n(sc, /^(table|steps)$/) - n(r.scenes, /^(table|steps)$/)), quiz: Math.max(0, n(sc, /^quiz$/) - n(r.scenes, /^quiz$/) - cuts.filter((x) => / quiz 장면/.test(x)).length) }
    : { ts: fails.filter((f) => /^(table|steps)$/.test(f.type)).length, quiz: fails.filter((f) => f.type === "quiz").length };
  // ★: 끝 화면 체크리스트와 같은 기준(doneOf)으로 센다
  let all = 0;
  const miss: string[] = [];
  for (const [pg, d] of Object.entries(pages)) {
    const cov = new Set(r.coverage?.[pg] || []);
    for (const c of d.concepts || [])
      if (c.star) {
        all++;
        if (!doneOf(c, cov)) miss.push(`p${pg} [${c.id}] ${c.label.slice(0, 20)}`);
      }
  }
  return { T: r.T, log: r.log, dropped: Math.max(0, (r.dropped ?? 0) - cuts.length), ms: performance.now() - t, fails, lost, star: { all, miss }, built: r.scenes ? r.scenes.length : Math.max(0, sc.length - (r.dropped ?? 0)) };
}

/** 장면이 이만큼 빠지면 대본을 한 번 다시 받는다 */
const RETRY_DROPS = 3;
/** ★ 필수 개념을 이보다 많이 못 다루면 다시 받는다 */
const RETRY_STAR_MISS = 2;
/** 영상당 비용 상한 (첫 대본 + 재요청 합계) */
const MAX_USD = 0.05;
/** 재요청 출력 토큰이 이보다 적게 남으면 다시 받지 않는다 (대본은 보통 900~1,300토큰: 잘리면 JSON이 깨진다) */
const RETRY_MIN_OUT = 1400;
/** 재요청 출력 상한: (남은 예산 − 재요청 입력값(첫 입력 + 고칠 거리, 10% 여유)) ÷ 출력 단가. 최악(상한까지 출력)에도 합계 $0.05 아래. 모자라면 0 */
function retryBudget(model: string, u: Usage, extraChars: number): number {
  const m = findModel(model) ?? findModel("claude-sonnet-5-5");
  if (!m) return 0;
  const inTok = (u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0) + Math.ceil(extraChars / 1.5);
  const left = MAX_USD - (u.usd || 0) - (inTok * 1.1 * m.inputPerM) / 1e6 - 0.0005;
  const out = Math.floor((left * 1e6) / m.outputPerM);
  return out >= RETRY_MIN_OUT ? Math.min(2500, out) : 0;
}

/** 다시 받을 까닭 (없으면 빈 목록): 장면 3개 이상 빠짐 · table/steps 빠짐 · 퀴즈 검사에서 빠짐 · ★ 3개 이상 못 다룸 */
function problemsOf(r: Dry): string[] {
  const out: string[] = [];
  if (r.dropped >= RETRY_DROPS) out.push(`장면 ${r.dropped}개가 장면 틀에 맞지 않아 빠졌어요`);
  if (r.lost.ts) out.push(`table·steps 장면 ${r.lost.ts}개가 빠졌어요`);
  if (r.lost.quiz) out.push(`퀴즈 ${r.lost.quiz}개가 빠졌어요 (hint.ids는 앞 장면에서 짚은 자리여야 해요)`);
  if (r.star.miss.length > RETRY_STAR_MISS) out.push(`★ 필수 ${r.star.all}개 중 ${r.star.miss.length}개에 어느 장면 ids도 닿지 않았어요`);
  return out;
}
/** 재요청 끝에 붙일 고칠 거리 (구체적으로): 문제 줄 + 빠진 장면의 까닭 + 못 다룬 ★ */
function fixNote(r: Dry, probs: string[]): string {
  const fl = r.fails.slice(0, 6).map((f) => `- ${f.type} 장면 빠짐: ${f.reason.slice(0, 80)}`);
  const st = r.star.miss.length > RETRY_STAR_MISS ? ["못 다룬 ★ (각각 장면 ids로 닿게, 예제는 마지막 답 줄까지):", ...r.star.miss.slice(0, 10).map((x) => "- " + x)] : [];
  return `\n\n# 다시 쓰기\n앞 대본의 문제:\n${[...probs.map((x) => "- " + x), ...fl, ...st].join("\n")}\nids는 위 자료의 단어 번호만(범위는 문자열 "a-b"), 장면 형식은 지시문 그대로 지켜서 전체 대본을 다시 써 주세요.`;
}
/** 두 대본 중 나은 것: 살아남은 장면 수, 같으면 다룬 ★ 수 */
const scoreOf = (r: Dry) => r.built * 100 + (r.star.all - r.star.miss.length);

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; usd: number };
type Bad = { code: string; message?: string; raw?: string; stop?: string };
/** 대본 API 한 번: Sonnet 대본(JSON)과 사용량. JSON이 깨지면 원문과 stop_reason을 실어 던진다 (디버그 창) */
async function askScript(input: string, maxTokens?: number): Promise<{ script: PdfmScript; usage: Usage; model: string; mock: boolean; stop: string }> {
  let res: Response;
  try {
    res = await fetch("/api/film/pdfm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(maxTokens ? { input, maxTokens } : { input }) });
  } catch {
    throw { code: "net" };
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw { code: j.code || "http_" + res.status, message: j.message };
  const raw = String(j.text || "");
  const stop = String(j.stop_reason || (j.truncated ? "max_tokens" : "?"));
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b < a) throw { code: "bad_output", message: "대본 JSON을 찾지 못했어요", raw, stop } as Bad;
  let script: PdfmScript;
  try {
    script = JSON.parse(raw.slice(a, b + 1));
  } catch (e) {
    throw { code: "bad_output", message: "대본 JSON이 깨졌어요: " + (e as Error).message, raw, stop } as Bad;
  }
  if (!script || !Array.isArray(script.scenes)) throw { code: "bad_output", message: "대본에 scenes가 없어요", raw, stop } as Bad;
  const u = j.usage || {};
  return {
    script,
    usage: { input: u.input || 0, output: u.output || 0, cacheRead: u.cacheRead || 0, cacheWrite: u.cacheWrite || 0, usd: u.usd || 0 },
    model: j.model || "?",
    mock: !!j.mock,
    stop,
  };
}
/** 디버그 창 note 끝: 깨진 대본의 stop_reason과 원문 (DebugPanel이 RAW_MARK 뒤를 접어 보인다) */
export const RAW_MARK = "\n--- 원문 ---\n";
const rawNote = (x: Bad) => (x.raw != null ? `\nstop_reason ${x.stop || "?"} · ${x.raw.length}자${RAW_MARK}${x.raw.slice(0, 12000)}` : "");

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
    let rawDbg = "";
    // 문제(장면 3개 이상 빠짐 · table/steps 빠짐 · 퀴즈 빠짐 · ★ 3개 이상 못 다룸)가 있으면 같은 길로 딱 한 번만 다시 받는다 (고칠 거리를 덧붙여서).
    // 살아남은 장면이 많은 쪽, 같으면 ★을 더 다룬 쪽을 쓴다. 비용: 재요청 출력 상한을 남은 예산으로 정해 최악에도 합계 $0.05 아래 (retryBudget)
    const probs = problemsOf(r);
    const fix = probs.length ? fixNote(r, probs) : "";
    const outMax = probs.length && !call.mock ? retryBudget(call.model, call.usage, fix.length) : 0;
    if (probs.length && !call.mock && outMax) {
      const t2 = performance.now();
      try {
        setJob({ ...getJob()!, stage: "write" });
        const c2 = await askScript(input + fix, outMax);
        if (!alive()) return null;
        tScript += (performance.now() - t2) / 1000;
        for (const k of ["input", "output", "cacheRead", "cacheWrite", "usd"] as const) u[k] = (u[k] || 0) + (c2.usage[k] || 0);
        setJob({ ...getJob()!, stage: "build" });
        const r2 = dryBuild(pages, c2.script);
        const better = r2.T >= 8 && (scoreOf(r2) > scoreOf(r) || (scoreOf(r2) === scoreOf(r) && r2.T > r.T));
        const desc = (x: Dry) => `장면 ${x.built}개(${x.dropped}개 빠짐)·★ ${x.star.all - x.star.miss.length}/${x.star.all}`;
        retryNote = `재요청 1번 (${probs.join(" · ")}): 처음 ${desc(r)} → 다시 쓴 대본 ${desc(r2)} (${better ? "다시 쓴 대본" : "처음 대본"} 사용) · 재요청 비용 $${(c2.usage.usd || 0).toFixed(4)}`;
        if (better) {
          script = c2.script;
          r = { ...r2, ms: r.ms + r2.ms };
        } else r = { ...r, ms: r.ms + r2.ms };
      } catch (e) {
        if (!alive()) return null;
        // 다시 받기가 실패해도 처음 대본으로 이어 간다
        retryNote = `재요청 1번 실패 (${(e as Bad)?.code || "?"}) · 처음 대본 사용`;
        rawDbg = rawNote((e || {}) as Bad);
      }
    } else if (probs.length) retryNote = call.mock ? "재요청 안 함 (가짜 AI)" : `재요청 안 함 (${probs.join(" · ")}): 첫 대본 비용 $${call.usage.usd.toFixed(4)} · 남은 예산으로 출력 ${RETRY_MIN_OUT}토큰을 못 받아서`;
    const starNote = r.star.all ? `★ 필수 ${r.star.all - r.star.miss.length}/${r.star.all} 다룸${r.star.miss.length ? " · 못 다룸: " + r.star.miss.join(", ") : ""}` : "";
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
      log: [...(retryNote ? [retryNote] : []), ...(starNote ? [starNote] : []), ...r.log],
      mock: call.mock,
    };
    setDebug({ stats, script, note: rawDbg ? "재요청 대본이 깨졌어요" + rawDbg : "" });
    if (r.T < 8) throw { code: "thin" };
    const id = await saveVideo({ title: script.title || name, file: name, pages, script, stats });
    if (!alive()) return null;
    setJob({ ...getJob()!, stage: "done", id });
    return id;
  } catch (e) {
    if (!alive()) return null;
    const x = (e || {}) as Bad;
    console.warn("[pdfm] 만들기 실패", e);
    const code = x.code || (e instanceof Error ? e.name : "unknown");
    setDebug({ note: `만들기 실패 (${code}${x.message ? ": " + String(x.message).slice(0, 160) : ""})` + rawNote(x) });
    setJob({ ...getJob()!, stage: "error", err: ERR[code] || x.message || "만들지 못했어요. 한 번 더 눌러 주세요.", errCode: code });
    return null;
  }
}
