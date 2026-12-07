"use client";
// 원문 나란히 보기 만들기 (12/7): 기기에서 PDF 읽기 → 이어진 쪽을 바이트 상한까지 → 쪽 그림 → 글 블록 나누기(코드) →
// Sonnet 한 번(블록 묶어 쉬운 설명) → 빠진 블록은 원문 그대로 채우기 → 저장 → #m-<id>에서 재생 (components/pdfm/SideView).
import { pagesOf, readDoc } from "./read";
import { getJob, saveVideo, setDebug, setJob } from "./store";
import { SIDE_MAX_BYTES, SIDE_MAX_PAGES, blocksOf, parseSide, sideInput } from "./side";
import type { Pages } from "./types";

let seq = 0;
/** 마지막으로 만든 PDF (다음 쪽 이어서 만들기). 탭을 닫으면 사라진다 */
let last: { buf: ArrayBuffer; name: string } | null = null;
export const canContinue = (name: string) => !!last && last.name === name;

const ERR: Record<string, string> = {
  NO_KEY: "지금은 새로 만들 수 없어요.",
  LIMIT: "오늘 만들 수 있는 횟수를 다 썼어요. 내일 다시 해 주세요.",
  TOO_BIG: "자료가 너무 커요. 범위를 줄여 주세요.",
  TIMEOUT: "설명이 늦어지고 있어요. 한 번 더 눌러 주세요.",
  no_text: "이 PDF에서 글자를 읽지 못했어요. 글자가 있는 PDF로 해 주세요.",
  net: "서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.",
};

const bytes = (t: string) => new TextEncoder().encode(t).length;

/** PDF → 원문 나란히 보기 한 편. want: 고른 쪽들(범위). 없으면 글자 있는 첫 쪽부터. 바이트·쪽 상한을 넘는 뒤 쪽은 rest로 남긴다 */
export async function makeSideFromPdf(buf: ArrayBuffer, name: string, want?: number[]): Promise<string | null> {
  const my = ++seq;
  const alive = () => my === seq;
  last = { buf: buf.slice(0), name };
  const T0 = Date.now();
  setJob({ stage: "read", file: name, read: [0, 0], picked: [], t0: T0 });
  try {
    const o = await readDoc(buf, name, (i, n) => alive() && setJob({ ...getJob()!, read: [i, n] }));
    if (!alive()) return null;
    const all = Object.keys(o.info)
      .map(Number)
      .sort((a, b) => a - b);
    const cand = (want && want.length ? want.filter((p) => o.info[p]) : all).filter((p) => (o.info[p]?.words.length || 0) > 0);
    if (!cand.some((p) => o.info[p].words.length > 20)) throw { code: "no_text" };
    // 이어진 쪽을 앞에서부터: 글자 바이트 상한까지 (첫 쪽은 늘 넣는다)
    const picked: number[] = [];
    let size = 0;
    for (const p of cand) {
      const b = bytes(o.info[p].words.map((w) => w[4]).join(" ")) + 200;
      if (picked.length && (size + b > SIDE_MAX_BYTES * 0.92 || picked.length >= SIDE_MAX_PAGES)) break;
      picked.push(p);
      size += b;
    }
    const rest = cand.filter((p) => !picked.includes(p));
    o.picked = picked;
    setJob({ ...getJob()!, stage: "pick", picked });
    const pages: Pages = await pagesOf(o);
    void o.doc.destroy();
    if (!alive()) return null;
    const dropped: Record<string, string[]> = {};
    const blocks = blocksOf(pages, picked, dropped);
    let input = sideInput(blocks);
    // 블록 틀(번호)이 붙어 상한을 넘으면 뒤 쪽을 뺀다
    while (bytes(input) > SIDE_MAX_BYTES && picked.length > 1) {
      const p = picked.pop()!;
      rest.unshift(p);
      delete pages[p];
      blocks.splice(0, blocks.length, ...blocks.filter((b) => b.p !== p));
      input = sideInput(blocks);
    }
    setJob({ ...getJob()!, stage: "write", tWrite: Date.now(), chars: input.length });
    let res: Response;
    try {
      res = await fetch("/api/film/pdfm-side", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input }) });
    } catch {
      throw { code: "net" };
    }
    const j = await res.json().catch(() => ({}));
    if (!alive()) return null;
    if (!res.ok) throw { code: j.code || "net", message: j.error || j.message };
    const { script, filled, aiCards } = parseSide(String(j.text || ""), blocks);
    setJob({ ...getJob()!, stage: "build" });
    const title = script.title || name.replace(/\.pdf$/i, "");
    script.title = title;
    const sideStats = { usd: j.usage?.usd || 0, ms: Date.now() - T0, model: j.model || "", blocks: blocks.length, filled, aiCards, pages: picked, mock: !!j.mock };
    setDebug({ note: `원문 나란히: p.${picked.join(", ")} · 블록 ${blocks.length}개 · AI 카드 ${aiCards} · 원문 그대로 채움 ${filled} · $${sideStats.usd.toFixed(4)}${j.truncated ? " · 출력 잘림" : ""}${rest.length ? ` · 남은 쪽 ${rest.length}` : ""}` });
    const id = await saveVideo({ title, file: name, pages, script: { title, scenes: [] }, side: { blocks, script, rest, dropped }, sideStats });
    if (!alive()) return null;
    setJob({ ...getJob()!, stage: "done", id });
    return id;
  } catch (e) {
    if (!alive()) return null;
    const x = (e || {}) as { code?: string; message?: string };
    console.warn("[pdfm-side] 만들기 실패", e);
    const code = x.code || (e instanceof Error ? e.name : "unknown");
    setDebug({ note: `원문 나란히 만들기 실패 (${code}${x.message ? ": " + String(x.message).slice(0, 160) : ""})` });
    setJob({ ...getJob()!, stage: "error", err: ERR[code] || x.message || "만들지 못했어요. 한 번 더 눌러 주세요.", errCode: code });
    return null;
  }
}

/** 남은 쪽 이어서 만들기 (같은 탭에서 만든 PDF일 때만) */
export function continueSide(name: string, rest: number[]): boolean {
  if (!last || last.name !== name || !rest.length) return false;
  void makeSideFromPdf(last.buf.slice(0), last.name, rest);
  return true;
}
