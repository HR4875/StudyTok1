// 원문 나란히 보기 (12/7): 원본 PDF 쪽을 화면 위쪽에 통째로 두고, 아래쪽에 그 쪽 글을 블록마다 따와 쉬운 설명을 붙인다.
// "AI가 원문에서 놓친 데가 있지 않을까" 하는 걱정을 덜려고, 쪽의 글 블록은 코드가 나누고 코드가 하나도 빠짐없이 화면에 올린다.
// AI(Sonnet 한 번)는 블록 번호를 묶어 설명만 쓴다. AI가 빠뜨린 블록은 "원문 그대로" 카드로 들어간다.
// 이 파일은 서버(경로)와 기기(만들기·재생) 양쪽에서 쓴다: pdf.js·DOM을 부르지 않는다.
import type { Pages, PageData, Word } from "./types";

/** 쪽 글 블록 하나: 번호는 자료 전체에서 1부터 (쪽을 넘어도 이어진다) */
export interface SBlock {
  id: number;
  p: number;
  /** 단어 번호 (쪽의 words) */
  ids: number[];
  /** 줄마다 단어 번호 (긴 블록을 화면에서 나눌 때 줄 단위로 칠한다) */
  lines: number[][];
  text: string;
  /** 제목 줄 (본문보다 글자가 1.25배 넘게 큼) */
  head?: boolean;
}
/** 설명 카드: 한 쪽 안의 블록 묶음과 쉬운 설명. say가 비면 "원문 그대로" (AI가 빠뜨렸거나 설명할 게 없는 블록) */
export interface SideCard {
  p: number;
  b: number[];
  say: string;
  /** AI가 다루지 않아 코드가 채운 카드 */
  filled?: boolean;
}
export interface SideScript {
  title: string;
  cards: SideCard[];
}
/** 저장하는 것: 블록(코드가 나눈 것)과 카드 */
export interface SideData {
  blocks: SBlock[];
  script: SideScript;
  /** 고른 범위에서 이번에 못 넣은 쪽 (다음에 이어서 만들기) */
  rest?: number[];
  /** 블록에서 뺀 것: 쪽 번호 줄 (쪽마다 글자) */
  dropped?: Record<string, string[]>;
}

const hOf = (w: Word) => w[3] - w[1];
const med = (a: number[]) => {
  if (!a.length) return 0;
  const b = [...a].sort((x, y) => x - y);
  return b[b.length >> 1];
};

/** 화면 한 줄: 높이가 충분히 겹치고 오른쪽으로 이어지면 같은 줄 */
function linesOf(ws: Word[]): number[][] {
  const out: number[][] = [];
  let cur: number[] = [];
  let top = 0;
  let bot = 0;
  let right = 0;
  ws.forEach((w, i) => {
    const h = hOf(w);
    const ov = Math.min(bot, w[3]) - Math.max(top, w[1]);
    if (cur.length && ov > Math.min(h, bot - top) * 0.4 && w[0] > right - h * 0.5 && w[0] - right < h * 4) {
      cur.push(i);
      top = Math.min(top, w[1]);
      bot = Math.max(bot, w[3]);
    } else {
      if (cur.length) out.push(cur);
      cur = [i];
      top = w[1];
      bot = w[3];
    }
    right = w[2];
  });
  if (cur.length) out.push(cur);
  return out;
}

/** 줄 글자: 단어 사이가 글자 높이의 0.12배보다 넓을 때만 띄운다 */
export function textOf(ws: Word[], ids: number[]): string {
  let t = "";
  ids.forEach((i, k) => {
    if (k) {
      const pv = ws[ids[k - 1]];
      if (ws[i][0] - pv[2] > Math.min(hOf(ws[i]), hOf(pv)) * 0.12 || ws[i][1] > pv[3]) t += " ";
    }
    t += ws[i][4];
  });
  return t.trim();
}

type Line = { ids: number[]; x0: number; x1: number; y0: number; y1: number; h: number; t: string };
const lineOf = (ws: Word[], ids: number[]): Line => {
  const x0 = Math.min(...ids.map((i) => ws[i][0]));
  const x1 = Math.max(...ids.map((i) => ws[i][2]));
  const y0 = Math.min(...ids.map((i) => ws[i][1]));
  const y1 = Math.max(...ids.map((i) => ws[i][3]));
  return { ids, x0, x1, y0, y1, h: med(ids.map((i) => hOf(ws[i]))), t: textOf(ws, ids) };
};

/** 쪽 번호만 있는 줄 ("12", "- 12 -", "12 / 40", "p.12"): 쪽 위·아래 끝 8% 안에서만 뺀다 */
const PAGE_NO = /^[-–—\s]*(p\.?\s*)?\d{1,4}(\s*[/|]\s*\d{1,4})?[-–—\s]*$/i;
/** 한 블록 글자 상한: 넘으면 줄 경계에서 나눈다 (화면 아래 칸 2~3장 분량) */
const BLOCK_MAX = 260;

/** 쪽 하나 → 글 블록 (번호는 start부터). 빼는 것은 쪽 번호 줄뿐이고 dropped에 남긴다 */
export function pageBlocks(pd: PageData, p: number, start: number, dropped?: string[]): SBlock[] {
  const ws = pd.words;
  if (!ws.length) return [];
  const lines = linesOf(ws).map((ids) => lineOf(ws, ids));
  const H = med(lines.map((l) => l.h)) || 10;
  const out: SBlock[] = [];
  let cur: Line[] = [];
  const flush = () => {
    if (!cur.length) return;
    const text = cur.map((l) => l.t).join(" ").replace(/\s+/g, " ").trim();
    if (text) {
      const b: SBlock = { id: 0, p, ids: cur.flatMap((l) => l.ids), lines: cur.map((l) => l.ids), text };
      if (cur.every((l) => l.h > H * 1.25)) b.head = true;
      out.push(b);
    }
    cur = [];
  };
  for (const l of lines) {
    const edge = l.y1 < pd.h * 0.08 || l.y0 > pd.h * 0.92;
    if (edge && PAGE_NO.test(l.t)) {
      dropped?.push(l.t);
      continue;
    }
    const pv = cur[cur.length - 1];
    if (pv) {
      const gap = l.y0 - pv.y1;
      const big = l.h > H * 1.25 !== pv.h > H * 1.25; // 제목 ↔ 본문
      const sizeJump = Math.max(l.h, pv.h) / Math.max(1, Math.min(l.h, pv.h)) > 1.3;
      const back = l.y1 < pv.y0; // 위로 되돌아감 (다음 단·상자)
      const far = gap > Math.max(l.h, pv.h) * 0.9;
      const shift = Math.abs(l.x0 - pv.x0) > H * 6 && Math.abs(l.x1 - pv.x1) > H * 6; // 다른 칸 (표·옆 상자)
      const bullet = /^[■□●○◆◇▶▷•▪◦➢➤✓√※]/.test(l.t) || (/^([①-⑳]|\d{1,2}[.)]\s|[-–]\s)/.test(l.t) && /[.다요음함됨)]$/.test(pv.t));
      const long = cur.reduce((s, x) => s + x.t.length, 0) + l.t.length > BLOCK_MAX;
      if (big || sizeJump || back || far || shift || bullet || long) flush();
    }
    cur.push(l);
  }
  flush();
  out.forEach((b, k) => (b.id = start + k));
  return out;
}

/** 자료 전체 블록 (쪽 차례대로) */
export function blocksOf(pages: Pages, picked: number[], dropped?: Record<string, string[]>): SBlock[] {
  const out: SBlock[] = [];
  for (const p of picked) {
    const pd = pages[p];
    if (!pd) continue;
    const dr: string[] = [];
    out.push(...pageBlocks(pd, p, out.length + 1, dr));
    if (dr.length && dropped) dropped[String(p)] = dr;
  }
  return out;
}

/** AI에 보내는 자료: 쪽마다 블록 번호와 글자. 제목 블록은 # 표시 */
export function sideInput(blocks: SBlock[]): string {
  let p = -1;
  const out: string[] = [];
  for (const b of blocks) {
    if (b.p !== p) {
      p = b.p;
      out.push(`## p${p}`);
    }
    out.push(`[${b.id}]${b.head ? "#" : ""} ${b.text}`);
  }
  return out.join("\n");
}

export const SIDE_PROMPT = `너는 대학 교재를 MZ 대학생 눈높이로 한눈에 정리해 주는 요약 장인이다.
자료는 PDF 쪽의 글을 블록으로 나눈 것이다. 줄 머리 [번호]가 블록 번호, #가 붙은 블록은 제목이다.
화면 위쪽에 원본 쪽이 그대로 보이고, 아래쪽에 블록 원문과 네 요약이 차례로 뜬다.

할 일: 블록을 앞에서부터 차례대로 묶어 카드를 만들고, 카드마다 아주 짧은 요약을 쓴다.
- 모든 블록 번호가 정확히 한 카드에 들어가야 한다. 건너뛰지 마라. 번호는 늘 커지는 차례로.
- 한 카드는 한 쪽 안의 이어진 블록 묶음. 제목·짧은 라벨·번호 블록은 바로 뒤 본문과 묶는다. 한 쪽에 카드는 2~6장 (읽을 장 수를 줄인다).
- say: 최대한 짧게. 기본은 한 줄, 20자 안팎. 많아도 2줄 (줄 사이는 \\n). 읽을 거리를 늘리지 마라.
  · 메모하듯 요약형: 관계는 기호로 "A = B", "A → B", "A ↑ → B ↓", "A vs B".
  · 끝은 명사형: "~함", "~음", "~됨", "~임" (존댓말·"~입니다"·"~해요" 금지).
  · 예: "공정성 의심 = 권위 손상" / "교육장 = 방해 없이 교육받을 수 있음" / "주문 자주 → 배송비 폭탄"
  · 문장형 풀이는 요약만으론 이해가 안 되는 곳(낯선 개념의 뜻, 왜 그런지, 식의 기호)에만, 한 문장으로 짧게.
  · 쉽고 직관적인 말, 가끔 MZ 말투 한 스푼 ("국룰", "찐" 정도, 과하지 않게). 핵심 용어 하나는 **굵게**.
- 정의 블록은 용어의 뜻을 꼭 남긴다 ("기초자산 = 파생상품 값의 기준이 되는 자산"). 식은 기호 뜻을, 표·목록은 무엇끼리 비교하는지.
- 숫자는 자료에 있는 것만. 자료에 없는 사실을 지어내지 마라.
- 쪽 머리말·꼬리말·출처처럼 요약할 게 없는 블록은 say를 ""로 둔다 (원문만 보여 준다).
- title: 자료 전체를 한 줄로 (20자 이내).

출력은 JSON 하나만: {"title":"…","cards":[{"b":[1,2],"say":"A = B\\nC → D"},{"b":[3],"say":"…"}]}`;

/** 출력 토큰 어림 상한: 블록 수에 맞춘다 (카드당 설명 ~70토큰 + 틀) */
export const sideOutMax = (n: number) => Math.min(3000, 300 + n * 35);

/** AI 출력 → 검사한 카드. 모르는 번호·겹친 번호는 버리고, 쪽을 넘는 묶음은 쪽마다 나누고, 빠진 블록은 원문 그대로 카드로 채운다 */
export function parseSide(text: string, blocks: SBlock[]): { script: SideScript; filled: number; aiCards: number } {
  let raw: unknown = null;
  const s = text.indexOf("{");
  const e = text.lastIndexOf("}");
  if (s >= 0 && e > s) {
    try {
      raw = JSON.parse(text.slice(s, e + 1));
    } catch {
      raw = null;
    }
  }
  // 잘린 출력(출력 상한): 끝까지 닫힌 카드만 건진다
  if (!raw) {
    const cards = [...text.matchAll(/\{\s*"b"\s*:\s*\[([\d,\s]*)\]\s*,\s*"say"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}/g)].map((m) => {
      let say = "";
      try {
        say = JSON.parse('"' + m[2] + '"');
      } catch {
        say = m[2];
      }
      return { b: m[1].split(",").map((x) => parseInt(x, 10)).filter((x) => !isNaN(x)), say };
    });
    const t = /"title"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(text);
    raw = { title: t ? t[1] : "", cards };
  }
  const r = (raw && typeof raw === "object" ? raw : {}) as { title?: unknown; cards?: unknown };
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const used = new Set<number>();
  const cards: SideCard[] = [];
  let aiCards = 0;
  for (const c of Array.isArray(r.cards) ? r.cards : []) {
    const o = (c || {}) as { b?: unknown; say?: unknown };
    const ids = (Array.isArray(o.b) ? o.b : [o.b])
      .map((x) => (typeof x === "string" ? parseInt(x, 10) : x))
      .filter((x): x is number => typeof x === "number" && byId.has(x) && !used.has(x))
      .sort((a, b) => a - b);
    if (!ids.length) continue;
    const say = typeof o.say === "string" ? o.say.trim().slice(0, 240) : "";
    // 쪽마다 나눈다 (설명은 첫 쪽 조각에)
    let first = true;
    for (const p of [...new Set(ids.map((i) => byId.get(i)!.p))]) {
      const part = ids.filter((i) => byId.get(i)!.p === p);
      part.forEach((i) => used.add(i));
      cards.push({ p, b: part, say: first ? say : "" });
      first = false;
    }
    aiCards++;
  }
  let filled = 0;
  for (const b of blocks)
    if (!used.has(b.id)) {
      cards.push({ p: b.p, b: [b.id], say: "", filled: true });
      filled++;
    }
  cards.sort((a, b) => a.b[0] - b.b[0]);
  const title = typeof r.title === "string" && r.title.trim() ? r.title.trim().slice(0, 40) : "";
  return { script: { title, cards }, filled, aiCards };
}

// ---------- 화면 아래 칸에 나눠 담기 ----------
/** 아래 칸 한 장: 칠할 줄(단어 번호 목록들), 원문 조각, 설명 조각 */
export interface Panel {
  p: number;
  card: number;
  /** 이 카드의 몇 번째 장 / 장 수 */
  part: number;
  parts: number;
  hl: number[][];
  /** 이 장까지 다 본 블록 번호 (위 쪽에 "본 자리"로 옅게 칠한다) */
  blocks: number[];
  /** 요약할 게 없어 원문을 아래에 따오지 않고 위 쪽에서만 짚는 블록의 줄 (머리말·꼬리말·지은이) */
  quiet: number[][];
  quote: string;
  say: string;
  head: boolean;
  filled: boolean;
}
/** 아래 칸 높이를 글자 수로 어림하는 틀: 원문 한 줄 qPer자, 설명 한 줄 sPer자, 줄 높이(px), 칸 높이(px) */
export interface Fit {
  qPer: number;
  sPer: number;
  qLine: number;
  sLine: number;
  room: number;
}
/** 설명 조각: 요약 줄(\n) 단위, 줄이 없으면 문장 단위 */
const sentences = (t: string) => (t.includes("\n") ? t.split(/\n+/).map((x) => x.trim()).filter(Boolean) : t.match(/[^.!?。]+[.!?。]?["'”’)]?\s*/g)?.map((x) => x.trim()).filter(Boolean) || (t ? [t] : []));

/** 카드 → 아래 칸 장들. 한 장에 안 들어가면 원문을 줄 경계에서, 설명을 문장 경계에서 나눠 여러 장으로 */
export function panelsOf(blocks: SBlock[], script: SideScript, pages: Pages, fit: Fit): Panel[] {
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const out: Panel[] = [];
  const seen: number[] = [];
  // AI가 "요약할 게 없음"(say "")으로 둔 카드는 장을 따로 만들지 않고 같은 쪽 다음 카드(없으면 앞 카드)에 조용히 붙인다:
  // 위 쪽에서는 짚고(초록) 아래에는 따오지 않는다. AI가 아예 빠뜨린 블록(filled)은 원문을 그대로 보인다
  const quietOf = new Map<number, number[]>();
  const cards = script.cards.filter((c, ci) => {
    if (c.say || c.filled) return true;
    const same = (d: SideCard) => d.p === c.p && (d.say || d.filled);
    let to = script.cards.findIndex((d, di) => di > ci && same(d));
    if (to < 0) for (let di = ci - 1; di >= 0; di--) if (same(script.cards[di])) { to = di; break; }
    if (to < 0) return true;
    quietOf.set(to, [...(quietOf.get(to) || []), ...c.b]);
    return false;
  });
  const hQ = (t: string) => (t ? Math.ceil(t.length / fit.qPer) * fit.qLine : 0);
  const hS = (t: string) => (t ? t.split(/\n/).reduce((s, x) => s + Math.max(1, Math.ceil(x.length / fit.sPer)) * fit.sLine, 0) : 0);
  cards.forEach((c) => {
    const ci = script.cards.indexOf(c);
    const ws = pages[c.p]?.words || [];
    const quiet = (quietOf.get(ci) || []).flatMap((id) => byId.get(id)?.lines || []);
    for (const id of quietOf.get(ci) || []) if (!seen.includes(id)) seen.push(id);
    // 원문 줄 (블록 사이는 빈 줄 대신 줄 바꿈)
    const lines: { ids: number[]; t: string; bid: number }[] = [];
    for (const id of c.b) for (const l of byId.get(id)?.lines || []) lines.push({ ids: l, t: textOf(ws, l), bid: id });
    const say = sentences(c.say);
    // 한 장에 다 들어가나
    const qAll = lines.map((l) => l.t).join(" ");
    const head = c.b.every((id) => byId.get(id)?.head);
    const groups: { lines: typeof lines; say: string[] }[] = [];
    if (hQ(qAll) + hS(c.say) <= fit.room) groups.push({ lines, say });
    else {
      // 원문을 줄 단위로 채우되, 설명 몫을 남긴다: 설명 문장은 장 수에 고르게 나눈다
      const sayH = hS(c.say);
      const qRoom = Math.max(fit.qLine * 3, fit.room - Math.min(sayH, fit.room * 0.45));
      let cur: typeof lines = [];
      const flushQ = () => {
        if (cur.length) groups.push({ lines: cur, say: [] });
        cur = [];
      };
      for (const l of lines) {
        if (cur.length && hQ([...cur, l].map((x) => x.t).join(" ")) > qRoom) flushQ();
        cur.push(l);
      }
      flushQ();
      if (!groups.length) groups.push({ lines: [], say: [] });
      // 설명 문장 배분: 장마다 남은 자리에 앞에서부터, 넘치면 설명만 있는 장을 덧붙인다
      let k = 0;
      for (const g of groups) {
        const left = fit.room - hQ(g.lines.map((x) => x.t).join(" "));
        while (k < say.length && hS([...g.say, say[k]].join("\n")) <= left) g.say.push(say[k++]);
      }
      while (k < say.length) {
        const g = { lines: [] as typeof lines, say: [] as string[] };
        while (k < say.length && (g.say.length === 0 || hS([...g.say, say[k]].join("\n")) <= fit.room)) g.say.push(say[k++]);
        groups.push(g);
      }
    }
    groups.forEach((g, gi) => {
      for (const l of g.lines) if (!seen.includes(l.bid)) seen.push(l.bid);
      // 원문이 없는 설명만의 장은 그 카드 전체 자리를 칠해 둔다
      const hl = g.lines.length ? g.lines.map((l) => l.ids) : lines.map((l) => l.ids);
      out.push({
        p: c.p,
        card: ci,
        part: gi + 1,
        parts: groups.length,
        hl,
        quiet: gi === 0 ? quiet : [],
        blocks: [...seen],
        quote: g.lines.map((l) => l.t).join(" ").replace(/\s+/g, " ").trim(),
        say: g.say.join("\n"),
        head,
        filled: !!c.filled,
      });
    });
  });
  return out;
}

/** 쪽 단어 번호들을 감싸는 상자들: 줄마다 하나 (쪽 좌표) */
export function boxesOf(pd: PageData, lines: number[][]): [number, number, number, number][] {
  return lines
    .filter((l) => l.length)
    .map((l) => {
      const ws = l.map((i) => pd.words[i]).filter(Boolean);
      return [Math.min(...ws.map((w) => w[0])), Math.min(...ws.map((w) => w[1])), Math.max(...ws.map((w) => w[2])), Math.max(...ws.map((w) => w[3]))] as [number, number, number, number];
    });
}

/** 장 하나를 읽는 데 드는 초: 설명 1자 0.11초, 원문 1자 0.035초, 최소 3.5초 */
export const panelSec = (pn: Panel) => Math.min(14, Math.max(3.5, 1.6 + pn.say.length * 0.11 + pn.quote.length * 0.035));

/** 자료 글자 바이트 상한 (입력 비용 상한): 이보다 크면 뒤 쪽은 다음에 */
export const SIDE_MAX_BYTES = 26_000;
/** 한 번에 넣는 쪽 상한 */
export const SIDE_MAX_PAGES = 6;
