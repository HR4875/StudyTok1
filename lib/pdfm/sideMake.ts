"use client";
// 원문 나란히 보기 만들기 (12/7): 기기에서 PDF 읽기 → 이어진 쪽을 바이트 상한까지 → 쪽 그림 → 글 블록 나누기(코드) →
// Sonnet 한 번(블록 묶어 쉬운 설명) → 빠진 블록은 원문 그대로 채우기 → 저장 → #m-<id>에서 재생 (components/pdfm/SideView).
import { pagesOf, readDoc, render } from "./read";
import { getJob, getSeries, saveVideo, setDebug, setJob, setSeries, type PartState, type Series } from "./store";
import { IMG_TOK_MAX, PAGE_USD, SIDE_MAX_BLOCKS, SIDE_MAX_BYTES, SIDE_MAX_PAGES, SIDE_MAX_USD, blocksOf, coverPage, fillInput, thumbDiff, thumbOf, fillNeed, fillRaw, imgTok, mergeFill, missingOf, parseSide, sideInput, sortItems, type SBlock } from "./side";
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
  // 차례: 도식 그림 → 식 → 표 → 사진 (사진은 작게: 무엇을 보여 주는지만 알면 된다)
  const want = [...blocks.filter((b) => b.kind === "fig" && !b.photo), ...blocks.filter((b) => b.kind === "eq"), ...blocks.filter((b) => b.kind === "tab"), ...blocks.filter((b) => b.photo)];
  const els = new Map<number, HTMLImageElement>();
  const got: { id: number; d: string }[] = [];
  let tok = 0;
  for (const b of want) {
    if (got.length >= 14) break;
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
    // 글자 없는 큰 그림 (그림으로 박힌 표·양식): 글자를 읽을 수 있게 크게
    const big = b.kind === "fig" && !b.photo && !b.text && (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) > pd.w * pd.h * 0.3;
    const maxSide = b.photo ? ((b.box[2] - b.box[0]) * (b.box[3] - b.box[1]) > pd.w * pd.h * 0.2 ? 420 : 340) : big ? 1000 : b.kind === "fig" ? 640 : b.kind === "eq" ? 760 : 820;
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

type Doc = Awaited<ReturnType<typeof readDoc>>;
type Ask = { input: string; fill?: boolean; imgs?: string[]; spent?: number; cap?: number };
async function ask(body: Ask) {
  let res: Response;
  try {
    res = await fetch("/api/film/pdfm-side", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw { code: "net" };
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw { code: j.code || "net", message: j.error || j.message };
  return j as { text?: string; usage?: { usd?: number }; model?: string; mock?: boolean; truncated?: boolean; skipped?: boolean };
}

/** 쪽 글자 바이트 (어림) */
const pageBytes = (o: Doc, p: number) => bytes(o.info[p].words.map((w) => w[4]).join(" ")) + 200;
/** 표지·단원 첫 쪽 ("Session 10", "제3장", "Chapter 2", 글자 적은 큰 제목): 여기서 새 편을 시작한다 */
/** 표지 쪽 (문서 전체, 앱 규칙): 글자로 알아본 표지("Session 11" 등)와, 글자 층이 거의 없는데(글자를 그림으로 그린 쪽) 작게 그린 모습이 그 표지와 닮은 쪽 */
let covers = new Set<number>();
async function coversOf(o: Doc, cand: number[]): Promise<Set<number>> {
  const known = cand.filter((p) => coverPage(o.info[p].words));
  const out = new Set(known);
  const maybe = cand.filter((p) => o.info[p].words.length <= 3);
  // 문서 첫 쪽이 글자 층 없는 쪽이면 표지로 본다 (강의 자료는 첫 쪽이 표지): 닮은 쪽을 찾는 기준
  const first = Math.min(...Object.keys(o.info).map(Number));
  if (o.info[first] && o.info[first].words.length <= 3 && !known.includes(first)) known.unshift(first), out.add(first);
  if (!known.length || !maybe.length) return out;
  const th = async (p: number) => {
    try {
      const dr = await render(o.doc, p, 240, 0.6);
      return typeof dr === "string" || !dr.gray ? null : thumbOf(dr.gray);
    } catch {
      return null;
    }
  };
  const refs = (await Promise.all(known.slice(0, 6).map(th))).filter((x): x is number[] => !!x);
  for (const p of maybe) {
    const t = await th(p);
    if (t && refs.some((r) => thumbDiff(r, t) < 5)) out.add(p);
  }
  return out;
}
const isCover = (o: Doc, p: number) => {
  if (covers.has(p)) return true;
  const ws = o.info[p].words;
  if (ws.length > 40) return false;
  const t = ws.map((w) => w[4]).join(" ");
  return /\b(session|chapter|lecture|part|week|unit)\s*\d+|제\s*\d+\s*[장강부]|\d+\s*강\b/i.test(t);
};
/** 편 나누기 (AI 호출 전, 비용 0): 이어진 쪽을 글자 바이트·쪽 수 상한까지. 단원 표지에서는 새 편 (앞 편이 3쪽 넘을 때) */
export function planParts(o: Doc, cand: number[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let size = 0;
  for (const p of cand) {
    const b = pageBytes(o, p);
    const cover = isCover(o, p);
    // 단원 표지 앞에 1~2쪽만 남았으면 앞 편에 붙이고 표지에서 새 편
    if (cover && cur.length && cur.length < 3 && out.length && out[out.length - 1].length + cur.length <= SIDE_MAX_PAGES + 2) {
      out[out.length - 1].push(...cur);
      cur = [];
      size = 0;
    }
    if (cur.length && (size + b > SIDE_MAX_BYTES * 0.92 || cur.length >= SIDE_MAX_PAGES || cover)) {
      out.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(p);
    size += b;
  }
  if (cur.length) out.push(cur);
  // 마지막 편이 1~2쪽이면 앞 편에 붙인다 (상한 안일 때)
  if (out.length > 1 && out[out.length - 1].length <= 2 && out[out.length - 2].length + out[out.length - 1].length <= SIDE_MAX_PAGES) out[out.length - 2].push(...out.pop()!);
  return out;
}

/** 한 편 만들기: 쪽 그림 → 블록 → AI 풀이(cap 안) → 앱 대조 → (빈 곳이 있을 때만) 검수 → 저장. 블록 상한에 넘친 뒤 쪽은 left로 돌려준다 */
async function makePart(o: Doc, picked: number[], name: string, cap: number, alive: () => boolean, series?: { sid: string; k: number; n: number }, first = false): Promise<{ id: string; usd: number; left: number[]; title: string } | null> {
  const T0 = Date.now();
  picked = [...picked];
  const left: number[] = [];
  o.picked = picked;
  if (first) setJob({ ...getJob()!, stage: "pick", picked });
  const pages: Pages = await pagesOf(o);
  if (!alive()) return null;
  for (const p of picked) if (covers.has(p) && pages[p]) pages[p].cover = true;
  const dropped: Record<string, string[]> = {};
  let blocks = blocksOf(pages, picked, dropped);
  let input = sideInput(blocks);
  const dropLast = () => {
    const p = picked.pop()!;
    left.unshift(p);
    delete pages[p];
    delete dropped[String(p)];
    blocks = blocks.filter((b) => b.p !== p);
  };
  while ((bytes(input) > SIDE_MAX_BYTES || blocks.length > SIDE_MAX_BLOCKS) && picked.length > 1) {
    dropLast();
    input = sideInput(blocks);
  }
  // 표지 쪽은 AI에 보내지 않는다 (쪽만 한 장 보인다, 비용 0)
  const forAi = () => blocks.filter((b) => !pages[b.p]?.cover);
  let crops = await cropsOf(pages, forAi());
  let j: Awaited<ReturnType<typeof ask>>;
  for (;;) {
    input = sideInput(forAi(), crops.map);
    if (first) setJob({ ...getJob()!, stage: "write", tWrite: Date.now(), chars: input.length });
    try {
      j = await ask({ input, imgs: crops.imgs, cap });
      break;
    } catch (e) {
      if ((e as { code?: string }).code !== "TOO_BIG" || picked.length <= 1) throw e;
      dropLast();
      crops = await cropsOf(pages, forAi());
    }
  }
  if (!alive()) return null;
  const { script, aiItems } = parseSide(String(j.text || ""), blocks, pages);
  sortItems(script, blocks, pages);
  let usd = j.usage?.usd || 0;
  // 빠짐·오류 검수: 앱이 빈 곳(풀이 없는 블록, 숫자 안 맞음, 원문 숫자·원어·표 칸이 풀이에 안 보임)을 찾았을 때만, 그 블록만 보낸다
  const miss1 = missingOf(blocks, script).length;
  const need = fillNeed(blocks, script);
  let fillN = 0;
  let fixN = 0;
  let fillSkipped = !need.size;
  if (need.size) {
    try {
      const want = new Set(need);
      const img = new Map([...crops.map].filter(([id]) => want.has(id)));
      const order = [...img.keys()].sort((a, b) => a - b);
      const map2 = new Map(order.map((id, k) => [id, k + 1]));
      const imgs2 = order.map((id) => crops.imgs[crops.map.get(id)! - 1]);
      const f = await ask({ input: fillInput(blocks, script, map2, want), fill: true, imgs: imgs2, spent: usd, cap });
      usd += f.usage?.usd || 0;
      if (f.skipped) fillSkipped = true;
      const m = mergeFill(script, String(f.text || ""), blocks, pages);
      fillN = m.added;
      fixN = m.fixed;
    } catch {
      /* 검수 호출 실패: 원문 그대로 채움 */
    }
  }
  if (!alive()) return null;
  const raw = fillRaw(script, blocks);
  if (first) setJob({ ...getJob()!, stage: "build" });
  const title = script.title || name.replace(/\.pdf$/i, "");
  script.title = title;
  const sideStats = { usd, ms: Date.now() - T0, model: j.model || "", blocks: blocks.length, filled: raw, aiCards: aiItems, pages: picked, mock: !!j.mock, miss1, fillN, fixN, imgs: crops.imgs.length, fillSkipped };
  const kinds = ["fig", "eq", "tab"].map((k) => blocks.filter((b) => b.kind === k).length);
  setDebug({ note: `원문 나란히${series ? ` ${series.k}/${series.n}편` : ""}: p.${picked.join(", ")} · 블록 ${blocks.length}개 (그림 ${kinds[0]}·사진 ${blocks.filter((b) => b.photo).length} · 식 ${kinds[1]} · 표 ${kinds[2]}, 이미지 ${crops.imgs.length}장 ≈${crops.tok}토큰) · 항목 ${aiItems} · 첫 호출 뒤 풀이 없는 블록 ${miss1} · 검수 ${fillSkipped ? "안 함" : `블록 ${need.size}개, 더함 ${fillN} · 고침 ${fixN}`} · 끝까지 빠져 원문 그대로 ${raw} · $${usd.toFixed(4)} (상한 $${cap.toFixed(3)})${j.truncated ? " · 출력 잘림" : ""}${left.length ? ` · 다음 편으로 ${left.length}쪽` : ""}` });
  const id = await saveVideo({ title, file: name, pages, script: { title, scenes: [] }, side: { blocks, script, rest: [], dropped }, sideStats, ...(series ? { series } : {}) });
  return { id, usd, left, title };
}

/** PDF → 원문 나란히 보기. want: 고른 쪽들(범위). 범위가 한 편에 안 들면 시리즈로 나눠 첫 편을 먼저 보여 주고, 나머지 편은 뒤에서 차례로 만든다.
 *  비용: 문서 전체 예산 = 쪽 수 × PAGE_USD. 편마다 남은 예산을 남은 쪽 비율로 나눠 상한(cap)으로 보낸다 */
export async function makeSideFromPdf(buf: ArrayBuffer, name: string, want?: number[]): Promise<string | null> {
  const my = ++seq;
  const alive = () => my === seq;
  last = { buf: buf.slice(0), name };
  const T0 = Date.now();
  setJob({ stage: "read", file: name, read: [0, 0], picked: [], t0: T0 });
  let o: Doc | null = null;
  try {
    o = await readDoc(buf, name, (i, n) => alive() && setJob({ ...getJob()!, read: [i, n] }), undefined, want && want.length ? want : []);
    if (!alive()) return null;
    const all = Object.keys(o.info)
      .map(Number)
      .sort((a, b) => a - b);
    // 글자 없는 쪽(그림만 있는 쪽)도 넣는다: 도식이면 이미지로 AI가 읽고, 사진뿐이면 쪽만 보여 준다 (빠짐 없음)
    const cand = want && want.length ? want.filter((p) => o!.info[p]) : all;
    if (!cand.some((p) => o!.info[p].words.length > 20)) throw { code: "no_text" };
    covers = await coversOf(o, cand);
    const plan = planParts(o, cand);
    const budget = cand.length * PAGE_USD;
    const sid = plan.length > 1 ? T0.toString(36) + Math.random().toString(36).slice(2, 5) : "";
    const ser: Series | null = sid ? { sid, file: name, parts: plan.map((pages) => ({ pages, state: "wait" as PartState })), budget, usd: 0 } : null;
    if (ser) setSeries(ser);
    const capFor = (k: number) => {
      if (!ser) return Math.min(SIDE_MAX_USD, Math.max(0.012, budget * 1.3));
      const restPages = ser.parts.slice(k).reduce((s2, x) => s2 + x.pages.length, 0) || 1;
      const leftUsd = Math.max(0, ser.budget - ser.usd);
      return Math.min(SIDE_MAX_USD, Math.max(0.006, (leftUsd * ser.parts[k].pages.length * 1.2) / restPages));
    };
    const run = async (k: number, first: boolean) => {
      const part = ser ? ser.parts[k] : { pages: plan[0], state: "wait" as PartState };
      if (ser) (part.state = "make"), setSeries(ser);
      let r: Awaited<ReturnType<typeof makePart>> = null;
      for (let tries = 0; ; tries++) {
        try {
          r = await makePart(o!, part.pages, name, capFor(k), alive, ser ? { sid: ser.sid, k: k + 1, n: ser.parts.length } : undefined, first);
          break;
        } catch (e) {
          if (first || tries >= 1 || !alive()) throw e;
          await new Promise((ok) => setTimeout(ok, 3000));
        }
      }
      if (!r || !ser) return r;
      ser.usd += r.usd;
      part.pages = part.pages.filter((p) => !r!.left.includes(p));
      part.id = r.id;
      part.title = r.title;
      part.state = "done";
      if (!ser.title) ser.title = r.title;
      // 블록 상한으로 넘친 쪽은 다음 편 앞에 (마지막 편이면 새 편)
      if (r.left.length) {
        // 다음 편 앞에 붙인다 (다음 편이 또 넘치면 그다음으로 밀린다). 다음 편이 단원 표지로 시작하면 넘친 쪽만으로 새 편 (단원이 섞이지 않게)
        const nx = ser.parts[k + 1];
        if (nx && !isCover(o!, nx.pages[0])) nx.pages = [...r.left, ...nx.pages];
        else ser.parts.splice(k + 1, 0, { pages: r.left, state: "wait" });
      }
      setSeries(ser);
      return r;
    };
    const r0 = await run(0, true);
    if (!r0 || !alive()) return null;
    setJob({ ...getJob()!, stage: "done", id: r0.id });
    if (ser) {
      // 나머지 편: 뒤에서 차례로 (사용자는 첫 편을 보는 중)
      void (async () => {
        for (let k = 1; k < ser.parts.length && alive(); k++) {
          try {
            await run(k, false);
          } catch (e) {
            console.warn("[pdfm-side] 편 만들기 실패", k + 1, e);
            ser.parts[k].state = "error";
            setSeries(ser);
          }
        }
        setDebug({ note: `시리즈 ${ser.parts.length}편 · ${ser.parts.reduce((s2, x) => s2 + x.pages.length, 0)}쪽 · 합계 $${ser.usd.toFixed(4)} / 예산 $${ser.budget.toFixed(3)}` });
        void o?.doc.destroy();
      })();
    } else void o.doc.destroy();
    return r0.id;
  } catch (e) {
    void o?.doc.destroy();
    if (!alive()) return null;
    const x = (e || {}) as { code?: string; message?: string };
    console.warn("[pdfm-side] 만들기 실패", e);
    const code = x.code || (e instanceof Error ? e.name : "unknown");
    setDebug({ note: `원문 나란히 만들기 실패 (${code}${x.message ? ": " + String(x.message).slice(0, 160) : ""})` });
    setJob({ ...getJob()!, stage: "error", err: ERR[code] || x.message || "만들지 못했어요. 한 번 더 눌러 주세요.", errCode: code });
    return null;
  }
}

/** 시리즈의 멈춘 편 다시 만들기 (같은 탭에서 만든 PDF일 때만): 그 편부터 끝까지 */
export function resumeSeries(sid: string): boolean {
  const ser = getSeries(sid);
  if (!ser || !last || last.name !== ser.file) return false;
  const want = ser.parts.filter((x) => x.state !== "done").flatMap((x) => x.pages);
  if (!want.length) return false;
  void makeSideFromPdf(last.buf.slice(0), last.name, want);
  return true;
}

/** 남은 쪽 이어서 만들기 (같은 탭에서 만든 PDF일 때만) */
export function continueSide(name: string, rest: number[]): boolean {
  if (!last || last.name !== name || !rest.length) return false;
  void makeSideFromPdf(last.buf.slice(0), last.name, rest);
  return true;
}
