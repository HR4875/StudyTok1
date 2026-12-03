// 시리즈 목록(ledger): 1단계(inventory) 모델이 자료를 쪽마다 읽고 쓴 줄들. design-final §2.2.
//
// ITEM / FIG / SYMBOL / FORMULA / SKILL / EX / MIS / ERRATA / MENTION / BLANK 줄을 읽는다.
// 계획 표기(planText)와 섞지 않고 따로 보관한다 (ledgerText). 계획의 점검(plan.ts checkCoverage)과 대본 점검(core.ts V2Ctx)이 이걸 쓴다.
//
// ITEM i12 | p.15 | kind=formula | w=2 | vital | TC = CD + (D/Q)S + (Q/2)hC | why=… | box=0.10,0.30,0.90,0.55
// FIG p.16 | kind=curve | axes=Lot Size / Cost | lines=holding:linear;ordering:hyperbola | min=argmin(TC)
// SYMBOL D=연간 수요[개/년]; S=1회 주문비[$/회]; H=hC[$/개·년]; C_{i}=구간 i 단가[$/개]
// FORMULA i19 | Q^*=sqrt(2*D*S/(h*C)) | 1 … | 2 …
// SKILL i19 | forward | inverse(S from Q*)
// EX i21 | p.18-19 | D=12000; S=4000 | ans: Q*=980; 비용=97980 | decision=980개씩 주문
// MIS M-half | p.4 | 틀린 생각 | 왜 틀렸나 | 바른 생각
// ERRATA p.27 | 슬라이드 표기 | 올바른 읽기 | 메모
// MENTION i13 | p.10 | 단기 할인·판촉: 언급만
// BLANK p.26

import type { V2Ctx } from "./core";

export const ITEM_KINDS = ["def", "list", "formula", "figure", "example", "step", "mechanism", "case", "process", "table", "caveat"] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** 0..1 로 정규화한 쪽 안의 상자: x0, y0, x1, y1 */
export type Box = [number, number, number, number];

export interface LedgerItem {
  id: string;
  /** 첫 쪽 */
  page: number;
  /** 이 ITEM이 걸친 쪽들 (p.18-19 → [18, 19]) */
  pages: number[];
  kind: string;
  /** 무게: formula/step/example 2, def/figure/mechanism 1.5, case/process/table 1, list/caveat 0.5 */
  w: number;
  vital: boolean;
  text: string;
  why?: string;
  box?: Box;
  /** 모델이 아래첨자 등을 확신하지 못했다 */
  unsure?: boolean;
  raw: string;
}

export interface LedgerFig {
  page: number;
  kind: string;
  /** axes=, lines=, min= 같은 나머지 칸 */
  fields: Record<string, string>;
  raw: string;
}

export interface LedgerSymbol {
  /** "D", "C_{i}" */
  sym: string;
  name: string;
  unit?: string;
  /** C_{i} 처럼 번호로 늘어나는 이름 */
  family: boolean;
  /** 모델이 아래첨자 등을 확신하지 못했다 ("…[단위] unsure") */
  unsure?: boolean;
}

export interface LedgerFormula {
  item: string;
  /** "Q^*=sqrt(2*D*S/(h*C))" 그대로 */
  expr: string;
  /** = 왼쪽과 오른쪽 (없으면 빈 글) */
  lhs: string;
  rhs: string;
  /** 1 … | 2 … : 유도 단계 */
  steps: string[];
  raw: string;
}

export interface LedgerSkill {
  item: string;
  skills: string[];
  raw: string;
}

export interface LedgerEx {
  item: string;
  pages: number[];
  /** "D=12000; S=4000" → { D: "12000", S: "4000" } */
  given: Record<string, string>;
  /** "ans: Q*=980; 순환재고=490" → { "Q*": "980", 순환재고: "490" } */
  ans: Record<string, string>;
  decision: string;
  raw: string;
}

export interface LedgerMis {
  id: string;
  page?: number;
  wrong: string;
  whyWrong: string;
  fix: string;
  raw: string;
}

export interface LedgerErrata {
  page: number;
  slide: string;
  fix: string;
  note: string;
  raw: string;
}

export interface LedgerMention {
  item: string;
  page: number;
  text: string;
  raw: string;
}

export interface LedgerNote {
  line: number;
  msg: string;
}

export interface Ledger {
  items: LedgerItem[];
  figs: LedgerFig[];
  symbols: LedgerSymbol[];
  formulas: LedgerFormula[];
  skills: LedgerSkill[];
  exs: LedgerEx[];
  mis: LedgerMis[];
  errata: LedgerErrata[];
  mentions: LedgerMention[];
  blanks: number[];
  /** 읽다가 건너뛴 줄 (형식이 틀렸다) */
  notes: LedgerNote[];
}

export const emptyLedger = (): Ledger => ({ items: [], figs: [], symbols: [], formulas: [], skills: [], exs: [], mis: [], errata: [], mentions: [], blanks: [], notes: [] });

const LEDGER_WORDS = new Set(["ITEM", "FIG", "SYMBOL", "FORMULA", "SKILL", "EX", "MIS", "ERRATA", "MENTION", "BLANK"]);

/** kind마다 정해진 무게 (§2.2). 모델이 다르게 써도 이 값을 쓴다: 편 수가 이 무게로 정해진다 */
export const KIND_W: Record<string, number> = { step: 2, formula: 2, example: 2, def: 1.5, figure: 1.5, mechanism: 1.5, case: 1, process: 1, table: 1, list: 0.5, caveat: 0.5 };

/**
 * 모델이 줄에 붙이는 군더더기를 걷는다 (계획·목록 줄에 쓴다): 전각 "｜" "＝" "：", 줄 앞의 글머리표(- * • ·)와 번호(1. 2) ①),
 * 굵게(**ITEM**)와 백틱, 낱말 뒤의 쌍점("ITEM: i1"). 뜻은 바꾸지 않는다.
 */
export function tidyLine(raw: string): string {
  let s = String(raw || "").replace(/[｜￨]/g, "|").replace(/＝/g, "=").replace(/\u00a0/g, " ").trim();
  s = s.replace(/^(?:[-*•·>]\s+|\d{1,3}[.)]\s+|[\u2460-\u2473]\s*)+(?=[*_`]*[A-Z#])/, "");
  s = s.replace(/^[*_`]{1,3}([A-Z][A-Z0-9]*)[*_`]{1,3}/, "$1");
  s = s.replace(/^`+|`+$/g, "");
  s = s.replace(/^([A-Z][A-Z0-9]+)\s*[:：]\s*/, "$1 ");
  return s.trim();
}

/** "p.18-19", "p.4", "p.30, 31" → [18, 19] / [4] / [30, 31]. 쪽 표시가 아니면 빈 배열. */
export function pagesOfRef(ref: string): number[] {
  const m = /^\s*(?:p\.?|pp\.?)\s*(\d+(?:\s*[-~–]\s*\d+)?(?:\s*,\s*\d+(?:\s*[-~–]\s*\d+)?)*)\s*$/i.exec(String(ref || ""));
  if (!m) return [];
  const out: number[] = [];
  for (const part of m[1].split(",")) {
    const r = /^\s*(\d+)(?:\s*[-~–]\s*(\d+))?\s*$/.exec(part);
    if (!r) continue;
    const a = +r[1], b = r[2] ? +r[2] : a;
    for (let k = Math.min(a, b); k <= Math.max(a, b) && k <= Math.min(a, b) + 500; k++) if (!out.includes(k)) out.push(k);
  }
  return out;
}

const fieldsOf = (rest: string) => rest.split("|").map((x) => x.trim());

function boxOf(v: string): Box | undefined {
  const n = v.split(",").map((x) => parseFloat(x));
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return undefined;
  const [x0, y0, x1, y1] = n.map((x) => Math.min(1, Math.max(0, x)));
  if (x1 <= x0 || y1 <= y0) return undefined;
  return [x0, y0, x1, y1];
}

/** "D=12000; S=4000" → { D: "12000", S: "4000" } */
function pairsOf(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const g of s.split(/\s*;\s*/)) {
    const k = g.indexOf("=");
    if (k <= 0) continue;
    out[g.slice(0, k).trim()] = g.slice(k + 1).trim();
  }
  return out;
}

function parseItem(rest: string, raw: string): LedgerItem | null {
  const f = fieldsOf(rest);
  const id = f[0];
  if (!/^[A-Za-z][\w-]*$/.test(id || "")) return null;
  const it: LedgerItem = { id, page: 0, pages: [], kind: "", w: 1, vital: false, text: "", raw };
  const text: string[] = [];
  for (const p of f.slice(1)) {
    const kv = /^(kind|w|why|box)\s*=\s*(.*)$/i.exec(p);
    const pg = pagesOfRef(p);
    if (pg.length && !it.pages.length) it.pages = pg;
    else if (/^vital$/i.test(p)) it.vital = true;
    else if (/^unsure$/i.test(p)) it.unsure = true;
    else if (kv) {
      const k = kv[1].toLowerCase(), v = kv[2].trim();
      if (k === "kind") it.kind = v.toLowerCase();
      else if (k === "w") it.w = Number.isFinite(parseFloat(v)) ? parseFloat(v) : 1;
      else if (k === "why") it.why = v;
      else if (k === "box") it.box = boxOf(v);
    } else if (p) text.push(p);
  }
  it.page = it.pages[0] || 0;
  it.text = text.join(" | ");
  // 무게는 kind가 정한다 (모델이 w=를 빠뜨리거나 다르게 써도)
  if (KIND_W[it.kind] != null) it.w = KIND_W[it.kind];
  return it;
}

/** "D=연간 수요[개/년]; C_{i}=구간 i 단가[$/개]" */
function parseSymbols(rest: string): LedgerSymbol[] {
  const out: LedgerSymbol[] = [];
  for (const g of rest.split(/\s*;\s*/)) {
    const k = g.indexOf("=");
    if (k <= 0) continue;
    const sym = g.slice(0, k).trim();
    // "unsure"는 뜻 뒤에도, 단위 뒤에도, 괄호 안에도 올 수 있다: 떼어 내고 표시만 남긴다
    let unsure = false;
    const body = g.slice(k + 1).replace(/［/g, "[").replace(/］/g, "]").replace(/\s*[(（]?\s*\bunsure\b\s*[)）]?/gi, () => { unsure = true; return " "; }).trim();
    const u = /^(.*?)\s*\[([^\]]*)\]\s*$/.exec(body);
    out.push({ sym, name: u ? u[1].trim() : body, ...(u ? { unit: u[2].trim() } : {}), family: /\{[a-z]\}/.test(sym), ...(unsure ? { unsure: true } : {}) });
  }
  return out;
}

/** 1단계 모델의 답(줄 표기)을 읽는다. 모르는 줄은 건너뛰고, 형식이 틀린 줄은 notes에 남긴다. */
export function parseLedger(text: string): Ledger {
  const L = emptyLedger();
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  lines.forEach((raw0, i) => {
    const raw = tidyLine(raw0);
    const sp = raw.indexOf(" ");
    const word = (sp < 0 ? raw : raw.slice(0, sp)).toUpperCase();
    if (!LEDGER_WORDS.has(word)) return;
    const rest = sp < 0 ? "" : raw.slice(sp + 1).trim();
    const bad = (msg: string) => L.notes.push({ line: i + 1, msg: `${word}: ${msg}` });
    const f = fieldsOf(rest);
    if (word === "ITEM") {
      const it = parseItem(rest, raw);
      if (!it) return bad("id가 없습니다");
      if (!it.page) bad(`${it.id}에 쪽(p.N)이 없습니다`);
      L.items.push(it);
    } else if (word === "FIG") {
      const pg = pagesOfRef(f[0]);
      if (!pg.length) return bad("쪽(p.N)이 없습니다");
      const fields: Record<string, string> = {};
      let kind = "";
      for (const p of f.slice(1)) {
        const kv = /^([a-z]+)\s*=\s*(.*)$/i.exec(p);
        if (!kv) continue;
        if (kv[1].toLowerCase() === "kind") kind = kv[2].trim();
        else fields[kv[1].toLowerCase()] = kv[2].trim();
      }
      for (const n of pg) L.figs.push({ page: n, kind, fields, raw });
    } else if (word === "SYMBOL") {
      for (const s of parseSymbols(rest)) {
        const k = L.symbols.findIndex((x) => x.sym === s.sym);
        if (k < 0) L.symbols.push(s);
      }
    } else if (word === "FORMULA") {
      const expr = f[1] || "";
      if (!f[0] || !expr) return bad("FORMULA id | 식 형식이 아닙니다");
      const eq = expr.indexOf("=");
      L.formulas.push({ item: f[0], expr, lhs: eq < 0 ? "" : expr.slice(0, eq).trim(), rhs: eq < 0 ? expr : expr.slice(eq + 1).trim(), steps: f.slice(2).map((s) => s.replace(/^\d+\s+/, "")).filter(Boolean), raw });
    } else if (word === "SKILL") {
      if (!f[0]) return bad("id가 없습니다");
      L.skills.push({ item: f[0], skills: f.slice(1).filter(Boolean), raw });
    } else if (word === "EX") {
      if (!f[0]) return bad("id가 없습니다");
      const ex: LedgerEx = { item: f[0], pages: [], given: {}, ans: {}, decision: "", raw };
      for (const p of f.slice(1)) {
        const pg = pagesOfRef(p);
        if (pg.length && !ex.pages.length) ex.pages = pg;
        else if (/^ans\s*:/i.test(p)) ex.ans = pairsOf(p.replace(/^ans\s*:/i, ""));
        else if (/^decision\s*=/i.test(p)) ex.decision = p.replace(/^decision\s*=/i, "").trim();
        else if (p.includes("=") && !Object.keys(ex.given).length) ex.given = pairsOf(p);
      }
      if (!Object.keys(ex.ans).length) bad(`${ex.item}에 ans:가 없습니다`);
      L.exs.push(ex);
    } else if (word === "MIS") {
      const body = f.slice(1);
      let page: number | undefined;
      if (body.length && pagesOfRef(body[0]).length) page = pagesOfRef(body.shift() as string)[0];
      if (!f[0] || body.length < 3) return bad("MIS id | p.N | 틀린 생각 | 왜 틀렸나 | 바른 생각 형식이 아닙니다");
      L.mis.push({ id: f[0], ...(page ? { page } : {}), wrong: body[0], whyWrong: body[1], fix: body[2], raw });
    } else if (word === "ERRATA") {
      const pg = pagesOfRef(f[0]);
      if (!pg.length) return bad("쪽(p.N)이 없습니다");
      for (const n of pg) L.errata.push({ page: n, slide: f[1] || "", fix: f[2] || "", note: f.slice(3).join(" | "), raw });
    } else if (word === "MENTION") {
      const pg = pagesOfRef(f[1] || "");
      if (!pg.length) return bad("쪽(p.N)이 없습니다");
      for (const n of pg) L.mentions.push({ item: f[0], page: n, text: f.slice(2).join(" | "), raw });
    } else if (word === "BLANK") {
      // "BLANK p.1", "BLANK p.1 | 표지", "BLANK p.1 (표지)"
      for (const n of pagesOfRef(f[0].replace(/\s*[(（].*$/, "").replace(/\s+[^\d,~–\-\s].*$/, ""))) if (!L.blanks.includes(n)) L.blanks.push(n);
    }
  });
  return L;
}

/** 줄 표기로 되돌린다 (원래 줄 그대로). 시리즈 블록의 순서: SYMBOL, FIG, FORMULA, SKILL, EX, MIS, ERRATA, ITEM, MENTION, BLANK. */
export function ledgerToText(L: Ledger): string {
  const out: string[] = [];
  if (L.symbols.length) out.push("SYMBOL " + L.symbols.map((s) => `${s.sym}=${s.name}${s.unit != null ? `[${s.unit}]` : ""}${s.unsure ? " unsure" : ""}`).join("; "));
  const once = (rows: { raw: string }[]) => { const seen = new Set<string>(); for (const r of rows) if (!seen.has(r.raw)) { seen.add(r.raw); out.push(r.raw); } };
  once(L.figs);
  once(L.formulas);
  once(L.skills);
  once(L.exs);
  once(L.mis);
  once(L.errata);
  once(L.items);
  once(L.mentions);
  if (L.blanks.length) out.push(...L.blanks.slice().sort((a, b) => a - b).map((n) => `BLANK p.${n}`));
  return out.join("\n") + (out.length ? "\n" : "");
}

/** SYMBOL 뜻이 얼마나 구체적인가: 단위 없음 0, "기간"·"단위 시간" 같은 막연한 단위나 unsure 1, 그 밖 2 */
const unitScore = (s: LedgerSymbol) => (!s.unit ? 0 : s.unsure || /기간|단위\s*시간|시간\s*당|period|time/i.test(s.unit) ? 1 : 2);

/** 여러 묶음(chunk)의 답을 하나의 시리즈 블록으로 합친다. 같은 id의 ITEM은 앞의 것을, SYMBOL은 처음 나온 뜻을 쓰되 뒤 묶음이 더 구체적인 단위를 주면 그것을 쓴다 ([개/기간] → [개/년]). */
export function mergeLedgers(texts: string[]): Ledger {
  const all = emptyLedger();
  const ids = new Set<string>();
  for (const t of texts) {
    // 다른 묶음이 이미 쓴 id를 또 쓰면 (i15a 규칙을 어겼다) 이 묶음의 것을 새 id로 바꾼다: 개념이 사라지거나 다른 ITEM의 FORMULA/EX와 섞이지 않게
    const L = parseLedger(renameTaken(t, ids));
    for (const it of L.items) if (!ids.has(it.id)) { ids.add(it.id); all.items.push(it); }
    for (const s of L.symbols) {
      const k = all.symbols.findIndex((x) => x.sym === s.sym);
      if (k < 0) all.symbols.push(s);
      else if (unitScore(s) > unitScore(all.symbols[k])) all.symbols[k] = s;
    }
    all.figs.push(...L.figs.filter((g) => !all.figs.some((x) => x.page === g.page)));
    all.formulas.push(...L.formulas);
    all.skills.push(...L.skills);
    all.exs.push(...L.exs);
    all.mis.push(...L.mis.filter((m) => !all.mis.some((x) => x.id === m.id)));
    all.errata.push(...L.errata);
    all.mentions.push(...L.mentions);
    for (const b of L.blanks) if (!all.blanks.includes(b)) all.blanks.push(b);
    all.notes.push(...L.notes);
  }
  all.items.sort((a, b) => a.page - b.page);
  return all;
}

const escRe = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 한 묶음의 글에서 이미 쓰인 ITEM id를 새 id로 바꾼다 (ITEM과 같은 id의 FORMULA/SKILL/EX/MENTION 줄 모두) */
function renameTaken(text: string, taken: Set<string>): string {
  const mine = parseLedger(text).items;
  const ren = new Map<string, string>();
  const used = new Set([...taken, ...mine.map((x) => x.id)]);
  for (const it of mine) {
    if (!taken.has(it.id) || ren.has(it.id)) continue;
    let k = 2;
    let id = `${it.id}p${it.page || k}`;
    while (used.has(id)) id = `${it.id}p${it.page || 0}_${k++}`;
    used.add(id);
    ren.set(it.id, id);
  }
  if (!ren.size) return text;
  return text
    .split("\n")
    .map((line) => {
      const m = /^(\s*(?:ITEM|FORMULA|SKILL|EX|MENTION)\s+)([A-Za-z][\w-]*)(?=\s*(?:\||$))/i.exec(line);
      const to = m && ren.get(m[2]);
      return to ? m![1] + to + line.slice(m![0].length) : line;
    })
    .join("\n");
}

/** 시리즈 블록 글: 1단계가 끝나면 한 번 만들고, 2단계(계획)와 3단계(대본)가 같은 글을 캐시해서 쓴다. */
export const seriesBlockText = (texts: string[]): string => ledgerToText(mergeLedgers(texts));

/**
 * 시리즈 블록을 limit 글자 안에 맞춘다. 글자 수로 자르면 뒤쪽 ITEM과 줄 반쪽이 말없이 사라지므로, 줄 단위로 덜 중요한 것부터 뺀다:
 * MENTION → MIS → 핵심이 아닌 ITEM의 SKILL/EX → 핵심이 아닌 ITEM (뒤쪽부터) → 핵심 ITEM (뒤쪽부터). 뺀 ITEM의 쪽은 dropped로 알린다.
 */
export function fitSeriesBlock(texts: string[], limit: number): { text: string; dropped: number[]; trimmed: boolean } {
  const L = mergeLedgers(texts);
  let text = ledgerToText(L);
  if (text.length <= limit) return { text, dropped: [], trimmed: false };
  const dropped = new Set<number>();
  const fits = () => (text = ledgerToText(L)).length <= limit;
  const dropItem = (it: LedgerItem) => {
    L.items = L.items.filter((x) => x !== it);
    L.formulas = L.formulas.filter((x) => x.item !== it.id);
    L.skills = L.skills.filter((x) => x.item !== it.id);
    L.exs = L.exs.filter((x) => x.item !== it.id);
    for (const n of it.pages) dropped.add(n);
  };
  const steps: (() => void)[] = [
    () => (L.mentions = []),
    () => (L.mis = []),
    () => {
      const minor = new Set(L.items.filter((x) => !x.vital).map((x) => x.id));
      L.skills = L.skills.filter((x) => !minor.has(x.item));
      L.exs = L.exs.filter((x) => !minor.has(x.item));
    },
  ];
  for (const step of steps) {
    step();
    if (fits()) return { text, dropped: [], trimmed: true };
  }
  // 줄 길이로 어림해 한 번에 여럿을 빼고, 맞을 때까지 하나씩 더 뺀다
  let est = text.length;
  for (const vital of [false, true]) {
    for (;;) {
      const tail = L.items.filter((x) => x.vital === vital).pop();
      if (!tail) break;
      dropItem(tail);
      est -= tail.raw.length + 1;
      if (est > limit + 4000) continue;
      if (fits()) return { text, dropped: [...dropped].sort((a, b) => a - b), trimmed: true };
      est = text.length;
    }
  }
  // 그래도 넘치면 (기호·그림 줄만으로 넘친다) 줄 단위로 자른다
  const out: string[] = [];
  let n = 0;
  for (const line of ledgerToText(L).split("\n")) {
    if (n + line.length + 1 > limit) break;
    out.push(line);
    n += line.length + 1;
  }
  return { text: out.join("\n") + "\n", dropped: [...dropped].sort((a, b) => a - b), trimmed: true };
}

// ---------- 1단계 점검 ----------

export interface InvIssue {
  level: "error" | "warn";
  /** page: 아무 줄도 없는 쪽, fig: FIG 줄이 없는 그림 쪽, box: 상자가 없는 핵심 ITEM, ex: ans/decision이 없는 EX, line: 형식이 틀린 줄 */
  code: "page" | "fig" | "box" | "ex" | "line" | "why";
  msg: string;
  page?: number;
  item?: string;
}

export interface InvCheck {
  ok: boolean;
  issues: InvIssue[];
  /** 다시 돌려야 할 쪽 (그 쪽이 든 묶음만 한 번 더) */
  rerun: number[];
}

export interface InvPages {
  /** 자료의 쪽 수 (1..pages) */
  pages: number;
  /** pageKinds가 그림 쪽이라고 본 쪽 */
  figures?: number[];
  /** pageKinds가 빈 쪽이라고 본 쪽 */
  blank?: number[];
  /** 이 묶음만 점검할 때: 이 묶음의 쪽 */
  only?: number[];
}

/**
 * 1단계(inventory) 점검 (§2.2): 빈 쪽이 아니면 ITEM이나 BLANK/MENTION이 하나 이상, 그림 쪽마다 FIG 줄, 핵심 ITEM마다 box.
 * 걸린 쪽은 rerun에 모인다. 그 쪽이 든 묶음만 한 번 다시 돌린다.
 */
export function checkInventory(L: Ledger, opt: InvPages): InvCheck {
  const issues: InvIssue[] = [];
  const rerun = new Set<number>();
  const want = opt.only && opt.only.length ? opt.only : Array.from({ length: Math.max(0, opt.pages) }, (_, i) => i + 1);
  const blank = new Set([...(opt.blank || []), ...L.blanks]);
  const seen = new Set<number>();
  for (const it of L.items) for (const n of it.pages) seen.add(n);
  for (const m of L.mentions) seen.add(m.page);
  for (const n of want) {
    if (blank.has(n) || seen.has(n)) continue;
    issues.push({ level: "error", code: "page", page: n, msg: `p.${n}에 ITEM이 없습니다 (빈 쪽이면 BLANK p.${n}, 언급뿐이면 MENTION).` });
    rerun.add(n);
  }
  const figs = new Set(L.figs.map((g) => g.page));
  for (const n of opt.figures || []) {
    if (!want.includes(n) || figs.has(n)) continue;
    issues.push({ level: "error", code: "fig", page: n, msg: `그림 쪽 p.${n}에 FIG 줄이 없습니다.` });
    rerun.add(n);
  }
  for (const it of L.items) {
    if (!want.includes(it.page)) continue;
    if (it.vital && !it.box) {
      issues.push({ level: "error", code: "box", page: it.page, item: it.id, msg: `핵심 ITEM ${it.id} (p.${it.page})에 box=가 없습니다.` });
      rerun.add(it.page);
    }
  }
  // 결론을 말하는 핵심 ITEM(작동 원리·주의점)에는 이유(why=)가 있어야 한다: 대본 모델은 이유를 여기서만 받는다
  for (const it of L.items) {
    if (!want.includes(it.page) || !it.vital || it.why || (it.kind !== "mechanism" && it.kind !== "caveat")) continue;
    issues.push({ level: "warn", code: "why", page: it.page, item: it.id, msg: `핵심 ITEM ${it.id} (p.${it.page}, kind=${it.kind})에 why=가 없습니다.` });
  }
  // decision=은 고르는 예제에만 있다 (설명하는 예제에는 없어도 된다)
  for (const ex of L.exs) {
    if (Object.keys(ex.ans).length) continue;
    const n = ex.pages[0] || 0;
    if (n && !want.includes(n)) continue;
    issues.push({ level: "warn", code: "ex", page: n || undefined, item: ex.item, msg: `EX ${ex.item}에 ans:가 없습니다.` });
  }
  for (const note of L.notes) issues.push({ level: "warn", code: "line", msg: `${note.line}번째 줄 ${note.msg}` });
  return { ok: !issues.some((i) => i.level === "error"), issues, rerun: [...rerun].sort((a, b) => a - b) };
}

// ---------- 다른 곳이 쓰는 조회 ----------

export const itemOf = (L: Ledger, id: string): LedgerItem | undefined => L.items.find((x) => x.id === id);

/** SYMBOL 이름 목록 (C_{i} 같은 이름은 그대로) */
export const symbolNames = (L: Ledger): string[] => L.symbols.map((s) => s.sym);

/** "hC" → "h*C", "2DS" → "2*D*S": 글자 하나짜리 기호를 붙여 쓴 곱 */
const implicitMul = (s: string) => s.replace(/\s+/g, "").replace(/(?<=[A-Za-z0-9)])(?=[A-Za-z(])/g, "*");

/** SYMBOL 가운데 다른 기호로 정의된 것 (H=hC → { H: "h*C" }). 뜻이 한글이면 정의가 아니다. */
export function symbolDefs(L: Ledger): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of L.symbols) {
    if (s.family || !/^[A-Za-z0-9_*·()+\-/^ ]+$/.test(s.name) || !/[A-Za-z]/.test(s.name)) continue;
    const names = new Set(L.symbols.map((x) => x.sym));
    const body = /^[A-Za-z]+$/.test(s.name) && s.name.length <= 4 && [...s.name].every((c) => names.has(c)) ? implicitMul(s.name) : s.name.replace(/·/g, "*");
    if (body !== s.sym) out[s.sym] = body;
  }
  return out;
}

/** FORMULA의 오른쪽 식을 왼쪽 기호로 (Q^* → "sqrt(2*D*S/(h*C))"). 같은 기호에 공식이 둘이면 뺀다. */
export function formulaMap(L: Ledger): Record<string, string> {
  const out: Record<string, string> = {};
  const twice = new Set<string>();
  for (const f of L.formulas) {
    if (!f.lhs) continue;
    if (f.lhs in out && out[f.lhs] !== f.rhs) twice.add(f.lhs);
    else out[f.lhs] = f.rhs;
  }
  // 같은 기호에 다른 공식이 둘 (전 단위 Q_i와 한계 단위 Q_i): 어느 것과 맞춰 볼지 모르니 빼 둔다
  for (const k of twice) delete out[k];
  return out;
}

/** 대본 점검(core.ts lint의 v2 문맥)에 넘길 것: 이 편의 pic, fig와 시리즈의 기호, 공식, 오개념 id */
export function v2Context(L: Ledger | null | undefined, short?: { pic?: string; fig?: string; covers?: string[] }): V2Ctx {
  const out: V2Ctx = {};
  if (short && short.pic) out.pic = short.pic;
  if (short && short.fig) out.fig = short.fig;
  if (!L) return out;
  if (short) {
    out.study = true;
    const ids = new Set(short.covers || []);
    const teach = L.formulas.filter((f) => ids.has(f.item)).map((f) => ({ item: f.item, lhs: f.lhs, syms: formulaSyms(f.rhs, L) }));
    if (teach.length) out.teach = teach;
    const pages = new Set(L.items.filter((x) => ids.has(x.id)).flatMap((x) => x.pages));
    const errata = L.errata.filter((x) => pages.has(x.page) && x.slide && x.fix).map((x) => ({ slide: x.slide, fix: x.fix }));
    if (errata.length) out.errata = errata;
    const items = L.items.filter((x) => ids.has(x.id)).map((x) => ({ id: x.id, kind: x.kind, vital: !!x.vital, text: x.text }));
    if (items.length) out.items = items;
    // numbers the material gives for this short (its ITEM, FORMULA, EX lines): a plot function may use them without GIVEN
    const nums = [...new Set((linesFor(L, short.covers || []).join("\n").match(/\d[\d,]*(?:\.\d+)?/g) || []).map((x) => parseFloat(x.replace(/,/g, ""))).filter((x) => isFinite(x)))];
    if (nums.length) out.nums = nums;
  }
  if (L.symbols.length) out.symbols = symbolNames(L);
  if (L.formulas.length) out.formulas = formulaMap(L);
  const defs = symbolDefs(L);
  if (Object.keys(defs).length) out.defs = defs;
  if (L.mis.length) out.mis = L.mis.map((m) => m.id);
  return out;
}

/** 공식 오른쪽에 쓰인 기호 가운데 SYMBOL에 있는 것 (EXPLAIN legend가 풀어야 할 것) */
function formulaSyms(rhs: string, L: Ledger): string[] {
  const names = L.symbols.filter((s) => !s.family).map((s) => s.sym).sort((a, b) => b.length - a.length);
  const out: string[] = [];
  for (const sy of names) {
    const re = new RegExp(`(?<![A-Za-z0-9_])${sy.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_])`);
    if (re.test(rhs)) out.push(sy);
  }
  return out;
}

/** 이 ITEM들과 함께 대본 모델에게 보여 줄 줄: ITEM 줄과, 같은 id의 FORMULA/SKILL/EX 줄, 같은 쪽의 FIG/ERRATA 줄 */
export function linesFor(L: Ledger, ids: string[]): string[] {
  const want = new Set(ids);
  const items = L.items.filter((x) => want.has(x.id));
  const pages = new Set(items.flatMap((x) => x.pages));
  const out: string[] = [];
  const push = (raw: string) => { if (!out.includes(raw)) out.push(raw); };
  for (const it of items) push(it.raw);
  for (const g of L.figs) if (pages.has(g.page)) push(g.raw);
  for (const f of L.formulas) if (want.has(f.item)) push(f.raw);
  for (const s of L.skills) if (want.has(s.item)) push(s.raw);
  for (const e of L.exs) if (want.has(e.item)) push(e.raw);
  for (const e of L.errata) if (pages.has(e.page)) push(e.raw);
  return out;
}
