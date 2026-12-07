"use client";
// 원문 나란히 보기 만들기 (12/7): 기기에서 PDF 읽기 → 이어진 쪽을 바이트 상한까지 → 쪽 그림 → 글 블록 나누기(코드) →
// Sonnet 한 번(블록 묶어 쉬운 설명) → 빠진 블록은 원문 그대로 채우기 → 저장 → #m-<id>에서 재생 (components/pdfm/SideView).
import { pagesOf, readDoc } from "./read";
import { getJob, saveVideo, setDebug, setJob } from "./store";
import { IMG_TOK_MAX, SIDE_MAX_BLOCKS, SIDE_MAX_BYTES, SIDE_MAX_PAGES, blocksOf, fillInput, fillRaw, imgTok, mergeFill, missingOf, parseSide, sideInput, sortItems, type SBlock } from "./side";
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

const loadImg = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const el = new Image();
    el.onload = () => ok(el);
    el.onerror = no;
    el.src = src;
  });

/** 그림·식(·표) 블록 자리를 쪽 그림에서 잘라 JPEG base64로. 이미지 토큰 상한 안에서 그림 → 식 → 표 차례로 고르고, 블록 차례로 번호를 매긴다 */
async function cropsOf(pages: Pages, blocks: SBlock[]): Promise<{ map: Map<number, number>; imgs: string[]; tok: number }> {
  const want = [...blocks.filter((b) => b.kind === "fig"), ...blocks.filter((b) => b.kind === "eq"), ...blocks.filter((b) => b.kind === "tab")];
  const els = new Map<number, HTMLImageElement>();
  const got: { id: number; d: string }[] = [];
  let tok = 0;
  for (const b of want) {
    if (got.length >= 12) break;
    const pd = pages[b.p];
    if (!pd || !b.box) continue;
    let el = els.get(b.p);
    if (!el) {
      try {
        el = await loadImg(pd.img);
      } catch {
        continue;
      }
      els.set(b.p, el);
    }
    const sx = el.naturalWidth / pd.w;
    const pad = 4;
    const x0 = Math.max(0, b.box[0] - pad) * sx;
    const y0 = Math.max(0, b.box[1] - pad) * sx;
    const x1 = Math.min(pd.w, b.box[2] + pad) * sx;
    const y1 = Math.min(pd.h, b.box[3] + pad) * sx;
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (bw < 8 || bh < 8) continue;
    const maxSide = b.kind === "fig" ? 640 : b.kind === "eq" ? 760 : 820;
    let sc = Math.min(1, maxSide / Math.max(bw, bh));
    let t = imgTok(bw * sc, bh * sc);
    if (tok + t > IMG_TOK_MAX) {
      if (b.kind === "tab") continue;
      const sc2 = sc * Math.sqrt(Math.max(0, IMG_TOK_MAX - tok) / t);
      if (sc2 < sc * 0.55) continue;
      sc = sc2;
      t = imgTok(bw * sc, bh * sc);
    }
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(bw * sc));
    c.height = Math.max(1, Math.round(bh * sc));
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(el, x0, y0, bw, bh, 0, 0, c.width, c.height);
    got.push({ id: b.id, d: c.toDataURL("image/jpeg", 0.8).split(",")[1] });
    tok += t;
  }
  got.sort((a, b) => a.id - b.id);
  return { map: new Map(got.map((g, i) => [g.id, i + 1])), imgs: got.map((g) => g.d), tok };
}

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
    let blocks = blocksOf(pages, picked, dropped);
    let input = sideInput(blocks);
    // 블록 틀(번호)이 붙어 상한을 넘으면 뒤 쪽을 뺀다
    const dropLast = () => {
      const p = picked.pop()!;
      rest.unshift(p);
      delete pages[p];
      delete dropped[String(p)];
      blocks = blocks.filter((b) => b.p !== p);
    };
    while ((bytes(input) > SIDE_MAX_BYTES || blocks.length > SIDE_MAX_BLOCKS) && picked.length > 1) {
      dropLast();
      input = sideInput(blocks);
    }
    const ask = async (body: { input: string; fill?: boolean; imgs?: string[]; spent?: number }) => {
      let res: Response;
      try {
        res = await fetch("/api/film/pdfm-side", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      } catch {
        throw { code: "net" };
      }
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw { code: j.code || "net", message: j.error || j.message };
      return j as { text?: string; usage?: { usd?: number }; model?: string; mock?: boolean; truncated?: boolean };
    };
    // 그림·식 이미지를 붙여 묻는다. 서버가 비용 상한($0.08)에 안 든다고 하면(TOO_BIG) 뒤 쪽을 빼고 다시 (AI 호출 전이라 비용 없음)
    let crops = await cropsOf(pages, blocks);
    let j: Awaited<ReturnType<typeof ask>>;
    for (;;) {
      input = sideInput(blocks, crops.map);
      setJob({ ...getJob()!, stage: "write", tWrite: Date.now(), chars: input.length });
      try {
        j = await ask({ input, imgs: crops.imgs });
        break;
      } catch (e) {
        if ((e as { code?: string }).code !== "TOO_BIG" || picked.length <= 1) throw e;
        dropLast();
        crops = await cropsOf(pages, blocks);
      }
    }
    if (!alive()) return null;
    const { script, aiItems } = parseSide(String(j.text || ""), blocks, pages);
    sortItems(script, blocks, pages);
    let usd = j.usage?.usd || 0;
    // 빠짐·오류 검수 (늘 한다): 검수 AI가 블록 원문·이미지와 붙은 풀이를 대조해 빠진 내용은 더하고 틀린 풀이는 고친다.
    // 그 뒤에도 풀이가 없는 블록은 앱이 원문 그대로 올린다 (fillRaw)
    const miss1 = missingOf(blocks, script).length;
    let fillN = 0;
    let fixN = 0;
    try {
      const f = await ask({ input: fillInput(blocks, script, crops.map), fill: true, imgs: crops.imgs, spent: usd });
      usd += f.usage?.usd || 0;
      const m = mergeFill(script, String(f.text || ""), blocks, pages);
      fillN = m.added;
      fixN = m.fixed;
    } catch {
      /* 검수 호출 실패: 원문 그대로 채움 */
    }
    if (!alive()) return null;
    const raw = fillRaw(script, blocks);
    setJob({ ...getJob()!, stage: "build" });
    const title = script.title || name.replace(/\.pdf$/i, "");
    script.title = title;
    const filled = raw;
    const sideStats = { usd, ms: Date.now() - T0, model: j.model || "", blocks: blocks.length, filled, aiCards: aiItems, pages: picked, mock: !!j.mock, miss1, fillN, fixN, imgs: crops.imgs.length };
    const kinds = ["fig", "eq", "tab"].map((k) => blocks.filter((b) => b.kind === k).length);
    setDebug({ note: `원문 나란히: p.${picked.join(", ")} · 블록 ${blocks.length}개 (그림 ${kinds[0]} · 식 ${kinds[1]} · 표 ${kinds[2]}, 이미지 ${crops.imgs.length}장 ≈${crops.tok}토큰) · 항목 ${aiItems} · 첫 호출 뒤 풀이 없는 블록 ${miss1} · 검수가 더한 항목 ${fillN} · 고친 항목 ${fixN} · 끝까지 빠져 원문 그대로 ${raw} · $${usd.toFixed(4)}${j.truncated ? " · 출력 잘림" : ""}${rest.length ? ` · 남은 쪽 ${rest.length}` : ""}` });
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
