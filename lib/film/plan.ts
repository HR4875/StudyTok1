// 시리즈 계획과 한 편의 브리프. 서버(대본 생성)와 브라우저(내장 시리즈 재생)가 같이 쓴다.
//
// 제작 순서: 기획 모델이 한 단원을 여러 편으로 나누고, 편마다 가장 쉬운 길과 시청자가 걸어갈 단계를 정한다 (계획).
// 대본 모델은 그 단계를 그림으로 옮기기만 한다 (대본). 그다음 엔진이 대본을 자동 점검하고(lint), 걸린 것이 있으면 한 번만 고친다.
//
// v2 (FILM_V2, design-final §2.3): 계획은 짧은 지도(Map)다. SHORT 줄에 pic/arc/lay/base/fig/open/covers/src가 붙고 STEP/ASK는 없다.
// LOOK / ACCENT / BASE / SYNTH / TERM / EXAMSTYLE / APPENDIX 줄이 더해지고, 1단계 목록(ledger)은 따로 붙인다 (withLedger).
// v1 계획(이런 줄이 없는 계획)은 예전과 똑같이 읽고 쓴다.
import { lint, prep, PLOT_KITS } from "./core";
import type { Issue, PlanStep, Script, V2Ctx } from "./core";
import { linesFor, parseLedger, tidyLine, v2Context, type Box, type Ledger, type LedgerItem } from "./ledger";
import { lintBase, lowerBase, parseBase, parseScript, splitStudy, toText } from "./script";

export interface PlanShort {
  n: number;
  /** 편 제목 (시청자가 품을 질문) */
  title: string;
  /** 교재 용어 그대로의 개념 이름 (목록과 재생 화면에 제목 대신 보인다). 예: "원가계층" */
  concept: string;
  /** 이 편이 가르칠 생각 하나 */
  idea: string;
  /** 그림과 길: 어떤 그림 하나를 키워 가며 설명할지 */
  route: string;
  needs: string;
  /** 이 편이 끝나면 확정되는 것 (뒤 편이 설명 없이 쓸 수 있다) */
  gives: string;
  /** 자료의 쪽 범위. 예: "3-5" */
  src: string;
  steps: { q: string; idea: string }[];
  /** 영상 속 질문 한 줄 */
  ask: string;
  // ----- v2 (Map의 SHORT 줄에만 있다. v1 계획에는 이 칸이 아예 없다) -----
  /** 그림 묶음(kit): saw curve step payoff eq chart tree send table flow sort … */
  pic?: string;
  /** 걸어가는 방식: picture | derive | worked | duel | compare */
  arc?: string;
  /** 화면 나누기: full | split-eq | split-table | stack2 */
  lay?: string;
  /** 이어 쓰는 시리즈 그림 (BASE id) */
  base?: string;
  /** 다시 그리는 그림 쪽. 예: "p.16" */
  fig?: string;
  /** 원문 쪽에서 시작하는 편. 예: "p.16" */
  open?: string;
  /** 이 편이 가르치는 ITEM id들 */
  covers?: string[];
}

export interface PlanBase {
  id: string;
  /** BASE 줄 그대로 (script.ts lowerBase가 읽는다) */
  raw: string;
}

export interface PlanSynth {
  id: string;
  /** "전 단위 vs 한계 할인" */
  title: string;
  /** 비교하는 두 방법의 ITEM id들 */
  items: string[];
  /** 핵심 숫자 비교 */
  text: string;
  /** 이 비교를 맡은 편 (→ SHORT n). 없으면 0 */
  short: number;
  raw: string;
}

export interface PlanAppendix {
  items: string[];
  why: string;
}

export interface SeriesPlan {
  series: string;
  /** 시리즈를 다 보면 할 수 있게 되는 것 */
  after: string;
  /** 시리즈 내내 쓰는 예시 하나 */
  example: string;
  /** 시리즈의 숫자. "100=지금 주가; 120=오른 주가" */
  given: string;
  shorts: PlanShort[];
  // ----- v2 (v1 계획에는 이 칸이 아예 없다) -----
  /** 시리즈 하나의 스킨과 이유 */
  look?: { skin: string; why: string };
  /** duel/worked 편에만 쓰는 둘째 스킨 */
  accent?: string;
  bases?: PlanBase[];
  synth?: PlanSynth[];
  terms?: { term: string; gloss: string }[];
  /** 시험 문제 종류의 비율. { num: 0.5, case: 0.2, … } */
  examStyle?: Record<string, number>;
  /** 영상으로 만들지 않고 글 카드로 두는 ITEM */
  appendix?: PlanAppendix[];
  /** 1단계 목록 (planText와 따로 온다: withLedger로 붙인다) */
  ledger?: Ledger;
}

const PLAN_KEYS = new Set(["concept", "idea", "route", "needs", "gives", "src"]);

const V2_KEYS = new Set(["pic", "arc", "lay", "base", "fig", "open", "covers"]);
type V2Key = "pic" | "arc" | "lay" | "base" | "fig" | "open";

/** v2 계획의 머리 줄들 (v2 표시가 하나라도 있을 때만 계획에 붙인다) */
interface V2Head {
  look?: { skin: string; why: string };
  accent?: string;
  bases: PlanBase[];
  synth: PlanSynth[];
  terms: { term: string; gloss: string }[];
  examStyle?: Record<string, number>;
  appendix: PlanAppendix[];
  /** LOOK/ACCENT/BASE/SYNTH/EXAMSTYLE/APPENDIX 줄이나 SHORT의 v2 칸을 보았다 */
  seen: boolean;
}

const idsOf = (s: string) => s.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);

/** v2 머리 줄 하나를 읽는다. 읽었으면 true. */
function readV2Line(word: string, rest: string, line: string, h: V2Head): boolean {
  if (word === "LOOK" || word === "ACCENT" || /^(LOOK|ACCENT)=/.test(word)) {
    // "LOOK paper | 이유", "LOOK=paper because 이유", "ACCENT chalk"
    const m = /^(LOOK|ACCENT)\s*=?\s*([A-Za-z][\w-]*)\s*(?:\||because\b)?\s*(.*)$/i.exec(line);
    if (!m) return false;
    if (m[1].toUpperCase() === "LOOK") h.look = { skin: m[2].toLowerCase(), why: m[3].trim() };
    else h.accent = m[2].toLowerCase();
    h.seen = true;
    return true;
  }
  if (word === "BASE") {
    const m = /^([A-Za-z_]\w*)\b/.exec(rest);
    if (!m) return false;
    h.bases = h.bases.filter((b) => b.id !== m[1]).concat({ id: m[1], raw: line });
    h.seen = true;
    return true;
  }
  if (word === "SYNTH") {
    const parts = rest.split("|").map((x) => x.trim());
    const id = parts[0] || `S${h.synth.length + 1}`;
    const tail = parts.slice(3).join(" | ");
    const to = /(?:→|->|=>)\s*SHORT\s*(\d+)/i.exec(rest);
    h.synth.push({ id, title: parts[1] || "", items: idsOf(parts[2] || ""), text: tail.replace(/\s*(?:→|->|=>)\s*SHORT\s*\d+.*$/i, "").trim(), short: to ? +to[1] : 0, raw: line });
    h.seen = true;
    return true;
  }
  if (word === "TERM") {
    // "TERM 주기재고 | 뜻" 또는 "TERM 주기재고=뜻; 다른 용어=뜻"
    if (rest.includes("|")) {
      const k = rest.indexOf("|");
      h.terms.push({ term: rest.slice(0, k).trim(), gloss: rest.slice(k + 1).trim() });
    } else
      for (const g of rest.split(/\s*;\s*/)) {
        const k = g.indexOf("=");
        if (k > 0) h.terms.push({ term: g.slice(0, k).trim(), gloss: g.slice(k + 1).trim() });
      }
    return true;
  }
  if (word === "EXAMSTYLE") {
    const st: Record<string, number> = {};
    for (const m of rest.matchAll(/([a-z]+)\s*=\s*(\d*\.?\d+)/gi)) st[m[1].toLowerCase()] = parseFloat(m[2]);
    h.examStyle = st;
    h.seen = true;
    return true;
  }
  if (word === "APPENDIX") {
    const k = rest.indexOf("|");
    h.appendix.push({ items: idsOf(k < 0 ? rest : rest.slice(0, k)), why: k < 0 ? "" : rest.slice(k + 1).trim() });
    h.seen = true;
    return true;
  }
  return false;
}

/** 기획 모델의 답(줄 표기)을 읽는다. 모르는 줄은 건너뛴다. ledgerText를 주면 1단계 목록도 붙인다 (v2). */
export function parsePlan(text: string, ledgerText?: string): SeriesPlan {
  const plan: SeriesPlan = { series: "", after: "", example: "", given: "", shorts: [] };
  const h: V2Head = { bases: [], synth: [], terms: [], appendix: [], seen: false };
  for (const raw of String(text || "").replace(/\r/g, "").split("\n")) {
    const line = tidyLine(raw);
    const sp = line.indexOf(" ");
    const word = (sp < 0 ? line : line.slice(0, sp)).toUpperCase();
    const rest = sp < 0 ? "" : line.slice(sp + 1).trim();
    const last = plan.shorts[plan.shorts.length - 1];
    if (word === "SERIES") plan.series = rest;
    else if (word === "AFTER") plan.after = rest;
    else if (word === "EXAMPLE") plan.example = rest;
    else if (word === "GIVEN") plan.given = rest;
    else if (word === "SHORT") {
      const parts = rest.split("|").map((x) => x.trim());
      const s: PlanShort = { n: parseInt(parts[0], 10) || plan.shorts.length + 1, title: parts[1] || "", concept: "", idea: "", route: "", needs: "", gives: "", src: "", steps: [], ask: "" };
      for (const p of parts.slice(2)) {
        const m = /^(concept|idea|route|needs|gives|src)\s*=\s*(.*)$/i.exec(p);
        const key = m ? m[1].toLowerCase() : "";
        if (m && PLAN_KEYS.has(key)) s[key as "concept" | "idea" | "route" | "needs" | "gives" | "src"] = m[2].trim();
        const v = /^(pic|arc|lay|base|fig|open|covers)\s*=\s*(.*)$/i.exec(p);
        const vk = v ? v[1].toLowerCase() : "";
        if (!v || !V2_KEYS.has(vk) || !v[2].trim()) continue;
        h.seen = true;
        if (vk === "covers") s.covers = idsOf(v[2]);
        else s[vk as V2Key] = vk === "pic" || vk === "arc" || vk === "lay" ? v[2].trim().toLowerCase() : v[2].trim();
      }
      plan.shorts.push(s);
    } else if (word === "STEP" && last) {
      const parts = rest.replace(/^\d+\s+/, "").split(/\s*=>\s*/);
      last.steps.push({ q: (parts[0] || "").trim(), idea: (parts[1] || "").trim() });
    } else if (word === "ASK" && last) last.ask = rest;
    else readV2Line(word, rest, line, h);
  }
  if (h.seen) {
    if (h.look) plan.look = h.look;
    if (h.accent) plan.accent = h.accent;
    if (h.bases.length) plan.bases = h.bases;
    if (h.synth.length) plan.synth = h.synth;
    if (h.terms.length) plan.terms = h.terms;
    if (h.examStyle) plan.examStyle = h.examStyle;
    if (h.appendix.length) plan.appendix = h.appendix;
  }
  if (ledgerText != null && String(ledgerText).trim()) plan.ledger = parseLedger(ledgerText);
  return plan;
}

/** 1단계 목록을 계획에 붙인다 (planText와 ledgerText는 따로 오고 따로 보관한다). */
export function withLedger(plan: SeriesPlan, ledger: Ledger | string | null | undefined): SeriesPlan {
  if (!ledger) return plan;
  const L = typeof ledger === "string" ? (ledger.trim() ? parseLedger(ledger) : null) : ledger;
  return L ? { ...plan, ledger: L } : plan;
}

/** v2 계획인가 (Map이 쓴 계획: SHORT에 pic/covers 같은 칸이 있거나 LOOK/BASE/SYNTH/… 줄이 있다) */
export const isV2Plan = (plan: SeriesPlan): boolean =>
  !!(plan.look || plan.accent || plan.bases || plan.synth || plan.examStyle || plan.appendix || plan.shorts.some(isV2Short));

const isV2Short = (s: PlanShort): boolean => !!(s.pic || s.arc || s.lay || s.base || s.fig || s.open || s.covers);

/** "p.16" → 16 */
export const pageNo = (ref: string | undefined): number => {
  const m = /(\d+)/.exec(String(ref || ""));
  return m ? +m[1] : 0;
};

/** 대본을 쓸 수 있을 만큼 채워진 편인가 */
export const isCompleteShort = (s: PlanShort): boolean => !!s.title && (s.steps.length >= 3 || (!!s.pic && !!s.covers && s.covers.length > 0));

/** 덜 채워진 편을 빼고 번호를 다시 매긴 계획 (모델이 중간에 끊긴 경우 대비) */
export function usablePlan(plan: SeriesPlan): SeriesPlan {
  const keep = plan.shorts.filter(isCompleteShort);
  const renum = new Map(keep.map((s, i) => [s.n, i + 1]));
  const shorts = keep.map((s, i) => ({ ...s, n: i + 1 }));
  if (!plan.synth) return { ...plan, shorts };
  // SYNTH의 "→ SHORT n"도 같이 옮긴다. 맡은 편이 빠졌으면 0 (C8이 잡는다)
  const synth = plan.synth.map((y) => {
    const to = y.short ? renum.get(y.short) ?? 0 : 0;
    if (to === y.short) return y;
    const raw = to ? y.raw.replace(/((?:→|->|=>)\s*SHORT\s*)\d+/i, `$1${to}`) : y.raw.replace(/\s*(?:→|->|=>)\s*SHORT\s*\d+/i, "");
    return { ...y, short: to, raw };
  });
  return { ...plan, shorts, synth };
}

/** 계획을 다시 줄 표기로 쓴다 (parsePlan과 짝). 서버가 계획을 정리해서 돌려줄 때 쓴다. */
export function planToText(plan: SeriesPlan): string {
  const out = [`SERIES ${plan.series}`, `AFTER ${plan.after}`, `EXAMPLE ${plan.example}`];
  if (plan.given) out.push(`GIVEN ${plan.given}`);
  if (isV2Plan(plan)) return v2PlanText(plan, out);
  for (const s of plan.shorts) {
    const head = [`SHORT ${s.n}`, s.title];
    if (s.concept) head.push(`concept=${s.concept}`);
    head.push(`idea=${s.idea}`, `route=${s.route}`);
    if (s.needs) head.push(`needs=${s.needs}`);
    head.push(`gives=${s.gives}`);
    if (s.src) head.push(`src=${s.src}`);
    out.push("", head.join(" | "));
    s.steps.forEach((x, i) => out.push(`STEP ${i + 1} ${x.q} => ${x.idea}`));
    if (s.ask) out.push(`ASK ${s.ask}`);
  }
  return out.join("\n") + "\n";
}

/** v2 계획을 줄 표기로 (parsePlan과 짝). out에는 SERIES/AFTER/EXAMPLE/GIVEN이 이미 있다. */
function v2PlanText(plan: SeriesPlan, out: string[]): string {
  if (plan.look) out.push(`LOOK ${plan.look.skin}${plan.look.why ? ` | ${plan.look.why}` : ""}`);
  if (plan.accent) out.push(`ACCENT ${plan.accent}`);
  for (const b of plan.bases || []) out.push(b.raw);
  for (const s of plan.shorts) {
    const head = [`SHORT ${s.n}`, s.title];
    if (s.concept) head.push(`concept=${s.concept}`);
    for (const k of ["pic", "arc", "lay", "base", "fig", "open"] as const) if (s[k]) head.push(`${k}=${s[k]}`);
    if (s.covers && s.covers.length) head.push(`covers=${s.covers.join(",")}`);
    if (s.src) head.push(`src=${s.src}`);
    if (s.idea) head.push(`idea=${s.idea}`);
    if (s.route) head.push(`route=${s.route}`);
    if (s.needs) head.push(`needs=${s.needs}`);
    if (s.gives) head.push(`gives=${s.gives}`);
    out.push(head.join(" | "));
    s.steps.forEach((x, i) => out.push(`STEP ${i + 1} ${x.q} => ${x.idea}`));
    if (s.ask) out.push(`ASK ${s.ask}`);
  }
  for (const y of plan.synth || []) out.push(y.raw);
  for (const t of plan.terms || []) out.push(`TERM ${t.term} | ${t.gloss}`);
  if (plan.examStyle) out.push(`EXAMSTYLE ${Object.entries(plan.examStyle).map(([k, v]) => `${k}=${v}`).join(" ")}`);
  for (const a of plan.appendix || []) out.push(`APPENDIX ${a.items.join(",")}${a.why ? ` | ${a.why}` : ""}`);
  return out.join("\n") + "\n";
}

export interface Brief {
  /** 대본 모델에게 주는 글 */
  user: string;
  steps: PlanStep[];
  /** v2: 대본 점검(lint)이 쓰는 문맥 (pic, fig, 기호, 공식, 오개념 id). v1 브리프에는 없다 */
  v2?: V2Ctx;
  /** v2: 이 편이 이어 쓰는 BASE 줄 (lint "base"가 쓴다) */
  base?: string;
}

/** 계획의 k편(1부터)을 쓰는 대본 모델에게 줄 브리프. source는 그 편에 해당하는 자료 발췌(없어도 된다). */
export function briefOf(plan: SeriesPlan, k: number, source = ""): Brief {
  if (plan.ledger) return briefV2(plan, plan.ledger, k, source);
  const s = plan.shorts[k - 1];
  const n = plan.shorts.length;
  const before = plan.shorts.slice(0, k - 1);
  const next = plan.shorts[k];
  const known = before.map((b) => `- ${b.n}편 "${b.title}": ${b.gives || b.idea}`).join("\n");
  let u = `시리즈: ${plan.series} (전체 ${n}편 가운데 ${k}편)\n시리즈 내내 쓰는 예시: ${plan.example}\n${plan.given ? `시리즈의 숫자: ${plan.given}\n` : ""}`;
  u += before.length ? `시청자가 앞 편에서 이미 배운 것:\n${known}\n` : "이 편이 시리즈의 첫 편입니다. 아무것도 모르는 상태에서 시작하세요.\n";
  u += `\n이번 편: "${s.title}"\n가르칠 생각: ${s.idea}\n그림과 길: ${s.route}\n이 편이 끝나면 확정될 것: ${s.gives}\n`;
  if (s.steps.length) u += `걸어갈 단계:\n${s.steps.map((x, i) => `STEP ${i + 1} ${x.q} => ${x.idea}`).join("\n")}\n`;
  if (s.ask) u += `ASK ${s.ask}\n`;
  u += next ? `다음 편: "${next.title}"\n` : "이 편이 마지막 편입니다.\n";
  if (source) u += `\n아래는 학생이 올린 자료에서 이 편에 해당하는 부분입니다. 사실, 용어, 공식을 확인할 때만 쓰고, 설명 순서는 위 단계를 따르세요.\n<자료>\n${source}\n</자료>\n`;
  return { user: u, steps: s.steps };
}

/** v2 브리프 (§1.3a, §2.3): SHORT 칸, 이어 쓰는 BASE(풀어 쓴 줄), 이 편이 가르칠 ITEM과 그 FORMULA/EX/FIG/ERRATA 줄, 이 편이 맡은 SYNTH, 원문. */
function briefV2(plan: SeriesPlan, L: Ledger, k: number, source: string): Brief {
  const s = plan.shorts[k - 1];
  const n = plan.shorts.length;
  const before = plan.shorts.slice(0, k - 1);
  const next = plan.shorts[k];
  const baseLine = s.base ? (plan.bases || []).find((b) => b.id === s.base)?.raw : undefined;
  let u = `시리즈: ${plan.series} (전체 ${n}편 가운데 ${k}편)\n`;
  if (plan.given) u += `시리즈의 숫자: ${plan.given}\n`;
  if (baseLine) {
    const lowered = lowerBase(baseLine);
    u += `\n시리즈 그림 ${s.base} (앞뒤 편과 같은 그림입니다). 1장면에 아래 줄을 id·범위·색 그대로 쓰고, 그 위에 set, pmark, pmark wall, dot, ptan, pmin만 더하세요. 확대는 set ${s.base} xr=… yr=… note="확대".\n${lowered.join("\n")}\n`;
  }
  u += before.length ? `시청자가 앞 편에서 이미 배운 것:\n${before.map((b) => `- ${b.n}편 "${b.title}": ${b.gives || b.idea}`).join("\n")}\n` : "이 편이 시리즈의 첫 편입니다. 아무것도 모르는 상태에서 시작하세요.\n";
  u += `\n이번 편: "${s.title}"\n가르칠 생각: ${s.idea}\n`;
  const how = (["pic", "arc", "lay", "fig", "open", "base"] as const).filter((x) => s[x]).map((x) => `${x}=${s[x]}`);
  if (how.length) u += `그릴 방법: ${how.join(", ")}\n`;
  if (s.route) u += `그림과 길: ${s.route}\n`;
  if (s.gives) u += `이 편이 끝나면 확정될 것: ${s.gives}\n`;
  if (s.steps.length) u += `걸어갈 단계:\n${s.steps.map((x, i) => `STEP ${i + 1} ${x.q} => ${x.idea}`).join("\n")}\n`;
  if (s.ask) u += `ASK ${s.ask}\n`;
  const lines = linesFor(L, s.covers || []);
  if (lines.length) u += `\n이 편이 가르칠 목록 (빠짐없이 다루세요):\n${lines.join("\n")}\n`;
  const syn = (plan.synth || []).filter((y) => y.short === s.n);
  if (syn.length) u += `\n이 편이 맡은 비교 (숫자로 나란히 보여 주세요):\n${syn.map((y) => y.raw).join("\n")}\n`;
  u += next ? `다음 편: "${next.title}"\n` : "이 편이 마지막 편입니다.\n";
  if (source) u += `\n아래는 학생이 올린 자료에서 이 편에 해당하는 부분입니다. 사실, 용어, 공식을 확인할 때만 쓰세요.\n<자료>\n${source}\n</자료>\n`;
  const out: Brief = { user: u, steps: s.steps, v2: v2Context(L, s) };
  if (baseLine) out.base = baseLine;
  return out;
}

export interface GivenNumber {
  v: number;
  is: string;
}

/** 한 편이 계산 없이 보여도 되는 숫자: 시리즈의 숫자와 앞 편에서 확정된 값. 브리프 글에서 읽는다. */
export function seriesGiven(briefText: string): GivenNumber[] {
  const out: GivenNumber[] = [];
  const had = new Set<number>();
  const txt = String(briefText || "");
  const push = (v: number, is: string) => {
    if (had.has(v)) return;
    had.add(v);
    out.push({ v, is });
  };
  const m = /^시리즈의 숫자:\s*(.*)$/m.exec(txt);
  if (m) {
    for (const g of m[1].split(/\s*;\s*/)) {
      const eq = g.indexOf("=");
      const v = (eq < 0 ? g : g.slice(0, eq)).trim();
      if (/^-?\d+(\.\d+)?%?$/.test(v)) push(parseFloat(v), eq < 0 ? "" : g.slice(eq + 1).trim());
      if (/^\d+(\.\d+)?%$/.test(v)) push(parseFloat(v) / 100, "백분율 " + v); // 10% is also the 0.1 a calc multiplies by
    }
  }
  const a = txt.indexOf("시청자가 앞 편에서 이미 배운 것:");
  const b = txt.indexOf("\n이번 편:");
  if (a >= 0 && b > a) {
    for (const line of txt.slice(a, b).split("\n")) {
      const q = /^- \d+편 "[^"]*":\s*(.*)$/.exec(line.trim());
      // "40,000이면 10,000" and "−1,000": the comma groups digits and the minus belongs to the number
      if (q) for (const v of q[1].replace(/(\d),(?=\d{3})/g, "$1").match(/[−-]?\d+(?:\.\d+)?/g) || []) { const x = parseFloat(v.replace("−", "-")); push(x, "앞 편에서 나온 값"); push(Math.abs(x), "앞 편에서 나온 값"); }
    }
  }
  return out;
}

/** 읽은 대본에 제작 과정이 아는 것을 더한다: 계획한 단계(대본이 다시 적지 않았을 때)와 시리즈의 숫자. */
export function withBrief(sc: Script, steps: PlanStep[], given: GivenNumber[]): Script {
  if (steps.length && !(sc.plan && sc.plan.steps && sc.plan.steps.length)) sc.plan = { ...sc.plan, steps };
  if (given.length) {
    const mine = (sc.plan && sc.plan.given) || [];
    const have = new Set(mine.map((g) => String(g.v)));
    const more = given.filter((g) => !have.has(String(g.v)));
    if (more.length) sc.plan = { ...sc.plan, given: [...mine, ...more] };
  }
  return sc;
}

const dropFences = (text: string) =>
  String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .join("\n");

/** 대본 답의 군더더기: 전각 "｜", 머리 낱말(TITLE, STEP, QUIZ…)이나 "#3" 장면 머리 앞의 글머리표·번호·굵게. 장면 안의 줄은 건드리지 않는다 */
const tidyScript = (text: string) =>
  text
    .split("\n")
    .map((l) => {
      const t = l.replace(/[｜￨]/g, "|");
      return /^\s*(?:[-*•>]\s+|\d{1,3}[.)]\s+|[*_`]{1,3}(?=[A-Z#]))+[*_`]*(?:[A-Z]{2,}|#\d)/.test(t) ? tidyLine(t) : t;
    })
    .join("\n");

/** 모델의 답 → 대본 표기만 (코드 울타리와 TITLE 앞의 말은 버린다) */
export function cleanRaw(text: string): string {
  let t = tidyScript(dropFences(text));
  const i = t.search(/^TITLE\s/m);
  if (i > 0) t = t.slice(i);
  return t.trim() + "\n";
}

/** 고친 장면만 담긴 답 → 표기만 (첫 "#숫자" 줄 앞의 말은 버린다) */
export function cleanPatch(text: string): string {
  let t = tidyScript(dropFences(text));
  const i = t.search(/^#\d/m);
  if (i > 0) t = t.slice(i);
  return t.trim() + "\n";
}

/** 기획 모델의 답 → 계획 표기만 */
export function cleanPlan(text: string): string {
  let t = dropFences(text).split("\n").map((l) => (/^\s*$/.test(l) ? l : tidyLine(l))).join("\n");
  const i = t.search(/^SERIES\s/m);
  if (i > 0) t = t.slice(i);
  return t.trim() + "\n";
}

export interface Checked {
  raw: string;
  script: Script;
  issues: Issue[];
  errs: Issue[];
  scenes: number;
  /** 재생 길이(초) */
  dur: number;
}

const finish = (raw: string, script: Script, syntax: Issue[], brief: Brief | null = null): Checked => {
  let issues = syntax.slice();
  let dur = 0;
  try {
    if (script.beats.length) {
      issues = issues.concat(brief && brief.v2 ? lint(script, { v2: brief.v2 }) : lint(script));
      if (brief && brief.base) issues = issues.concat(lintBase(script, brief.base));
      dur = prep(script).dur;
    }
  } catch (e) {
    issues.push({ level: "error", beat: 0, code: "parse", msg: "The script could not be checked: " + (e instanceof Error ? e.message : String(e)) });
  }
  return { raw, script, issues, errs: issues.filter((i) => i.level === "error"), scenes: script.beats.length, dur };
};

/** 대본 표기를 읽고 엔진의 자동 점검을 돌린다. 읽지 못해도 던지지 않고 오류 목록으로 돌려준다. */
export function checkScript(raw: string, brief: Brief | null): Checked {
  try {
    const p = parseScript(raw);
    const script = withBrief(p.script, brief ? brief.steps : [], brief ? seriesGiven(brief.user) : []);
    return finish(raw, script, p.issues, brief);
  } catch (e) {
    const issue: Issue = { level: "error", beat: 0, code: "parse", msg: "The script could not be read: " + (e instanceof Error ? e.message : String(e)) };
    return { raw, script: { beats: [] }, issues: [issue], errs: [issue], scenes: 0, dur: 0 };
  }
}

// ---------- 한 번의 수리 ----------

/** 한 장면 안에서 끝나는 오류 (꼬리표 둘 자리가 없다, 글이 물체에 비해 길다): 그 장면만 다시 쓴다. 나머지는 전체를 다시 쓴다. */
export const LOCAL_ERRS = new Set(["cover", "fit"]);
export const isLocal = (errs: Issue[]): boolean => errs.length > 0 && errs.every((i) => LOCAL_ERRS.has(i.code));

export const errList = (errs: Issue[]): string => errs.map((i) => `- ${i.beat ? "장면 " + i.beat + ": " : ""}${i.msg}`).join("\n") || "- 없음";

/** 걸린 장면만 다시 쓰게 하는 요청 */
/** 고칠 때 보여 주는 대본. 모델이 쓴 글의 장면 번호가 1부터 차례대로면 그 글 그대로 보여 준다: 자기가 쓴 표기로 고치게 되고,
 *  엔진이 정한 자리(숫자,숫자)나 계획의 STEP 줄이 대본에 섞여 들어가지 않는다. 번호가 어긋나면 엔진이 다시 적은 글을 쓴다. */
const ownText = (script: Script, raw: string): string => {
  const own = String(raw || "").trim();
  if (!own) return toText(script);
  const labels = parseScript(own).labels, n = (script.beats || []).length;
  return labels.length === n && labels.every((l, i) => l === String(i + 1)) ? own : toText(script);
};
export const patchUser = (user: string, script: Script, errs: Issue[], raw = ""): string =>
  `${user}\n아래는 이 브리프로 쓴 대본입니다 (장면 번호는 1부터 순서대로).\n<대본>\n${ownText(script, raw)}\n</대본>\n\n자동 점검 오류 (모두 고쳐야 함):\n${errList(errs)}\n\n오류가 난 장면만 같은 표기로 다시 쓰세요. 전체를 다시 쓰지 않고, 설명이나 머리말 없이 표기 줄만 씁니다.\n- "#5 ..." 처럼 같은 번호로 쓰면 그 장면 전체가 새 내용으로 바뀝니다. 그 장면의 줄을 빠짐없이 다시 쓰고, 오류와 상관없는 줄은 그대로 둡니다.\n- 다른 장면이 쓰는 id는 그대로 남겨 두세요. 꼬리표나 화살표 이름을 없앴다면, 뒤 장면에서 그 id를 쓰는지 확인하고 쓰는 장면도 함께 다시 쓰세요.\n- 머리말 줄(TITLE, HOOK, CARD, GOAL, PICTURE, CAST, GRID, TIME, GIVEN, TERM, PART)과 END, QUIZ는 다시 쓰지 않습니다. 장면 줄에 자리(숫자,숫자)를 적지 않습니다.\n- 화면 맨 위 문장과 가르치는 내용은 바꾸지 않습니다. 자리가 없거나 글이 길어서 생긴 오류이니, 같은 말을 자리가 있는 방법으로 옮기기만 하세요.`;

/** 대본 전체를 다시 쓰게 하는 요청. lost는 처음 보는 학생이 막힌 곳(검수 단계를 켰을 때만 채워진다). */
export const rewriteUser = (user: string, raw1: string, errs: Issue[], lost = "- 없음"): string =>
  `${user}\n아래는 이 브리프로 처음 쓴 대본입니다.\n<대본>\n${raw1.trim()}\n</대본>\n\n자동 점검 오류 (모두 고쳐야 함):\n${errs.length ? errList(errs) : "- 대본이 끝까지 쓰이지 않았습니다. 장면을 6개 이상 10개 이하로 끝까지 쓰세요."}\n\n이 영상을 처음 본 학생이 막힌 곳 (화면에 보인 것만으로는 이해하지 못한 곳):\n${lost}\n\n같은 표기로 대본 전체를 처음부터 끝까지 다시 쓰세요. 설명이나 머리말 없이 표기만 씁니다. 잘된 장면은 그대로 두고, 막힌 곳은 문장만 바꾸지 말고 그 이유가 그림으로 보이게 고치세요: 숫자가 어디서 왔는지 보이게 하고(그 숫자를 가진 물체에서 날아오게), 한 장면에 생각이 둘이면 둘로 나누고, 물체 하나가 뜻을 바꾸지 않게 하세요. 장면은 10개 이하, 한 장면에 계산은 하나입니다.`;

// ---------- 학생이 올린 자료 ----------

export interface SourcePage {
  n: number;
  text: string;
}

/** 쪽 구분이 없는 글을 700자 안팎의 덩어리로 나눈다 (문단 끝에서 자른다). */
export function blocksOf(text: string): SourcePage[] {
  const out: string[] = [];
  let buf = "";
  for (const para of String(text || "").replace(/\r/g, "").split(/\n\s*\n/)) {
    if (buf && buf.length + para.length > 700) {
      out.push(buf.trim());
      buf = "";
    }
    buf += para + "\n\n";
  }
  if (buf.trim()) out.push(buf.trim());
  return out.map((t, i) => ({ n: i + 1, text: t }));
}

/** 쪽마다 [p.N] 표시를 붙인 글. 기획 모델이 편마다 src=쪽 범위를 적을 수 있게 한다. */
export const withMarks = (pages: SourcePage[]): string => pages.map((p) => `[p.${p.n}]\n${p.text}`).join("\n\n");

/** "3-5, 8" 같은 쪽 범위 → 쪽 번호 집합 */
export function pagesIn(src: string): Set<number> {
  const want = new Set<number>();
  for (const part of String(src || "").split(/[,\s]+/)) {
    const m = /^(\d+)(?:\s*[-~]\s*(\d+))?$/.exec(part.trim());
    if (!m) continue;
    // 거꾸로 적은 범위("45-12")도 같은 쪽으로 읽는다
    const a = Math.min(+m[1], +(m[2] || m[1]));
    const b = Math.min(Math.max(+m[1], +(m[2] || m[1])), a + 2000);
    for (let k = a; k <= b; k++) want.add(k);
  }
  return want;
}

/**
 * 기획 모델에 보낼 쪽 고르기: range("12-45, 50")가 있으면 그 쪽만, 그다음 앞에서부터 cap 글자에 들어가는 만큼.
 * text는 [p.N] 표시를 붙인 글, all은 범위 안에서 글자가 있는 쪽 수 (used가 이보다 적으면 다 담지 못한 것).
 */
export function pickPages(pages: SourcePage[], range: string, cap: number): { used: SourcePage[]; text: string; all: number } {
  const want = pagesIn(range);
  const sel = (want.size ? pages.filter((p) => want.has(p.n)) : pages).filter((p) => p.text);
  const used: SourcePage[] = [];
  let size = 0;
  for (const p of sel) {
    if (used.length && size + p.text.length > cap) break;
    used.push(p);
    size += p.text.length + 8;
  }
  return { used, text: withMarks(used).slice(0, cap), all: sel.length };
}

/** 한 편의 src가 가리키는 쪽만 골라 [p.N] 표시와 함께 돌려준다 (cap 글자까지). */
export function pickSource(pages: SourcePage[], src: string, cap = 7000): string {
  const want = pagesIn(src);
  return withMarks(pages.filter((p) => want.has(p.n))).slice(0, cap);
}

/** [p.N] 표시가 붙은 글을 다시 쪽으로 나눈다 (withMarks와 짝). */
export function pagesOfMarked(marked: string): SourcePage[] {
  const out: SourcePage[] = [];
  const re = /^\[p\.(\d+)\]\s*$/gm;
  let m: RegExpExecArray | null;
  let last: { n: number; at: number } | null = null;
  const text = String(marked || "");
  while ((m = re.exec(text))) {
    if (last) out.push({ n: last.n, text: text.slice(last.at, m.index).trim() });
    last = { n: +m[1], at: m.index + m[0].length };
  }
  if (last) out.push({ n: last.n, text: text.slice(last.at).trim() });
  return out.filter((p) => p.text);
}

// ---------- v2: 시리즈 점검 (design-final §1.7 R1–R5, §2.4 C1–C8) ----------

export interface PlanIssue {
  level: "error" | "warn";
  /** R1…R5, C1…C8, base, pic, covers */
  code: string;
  msg: string;
  /** 걸린 편 번호 (1부터) */
  short?: number;
  items?: string[];
  pages?: number[];
}

export const ARCS = ["picture", "derive", "worked", "duel", "compare"];
export const LAYS = ["full", "split-eq", "split-table", "stack2"];
export const PICS = ["saw", "curve", "step", "payoff", "eq", "chart", "tree", "send", "table", "flow", "sort", "scale", "dots", "case", "numline", "redraw"];
/** 길잡이 표가 정해 주는 그림 (연속량 → saw/curve/step, 공식 → eq): 같은 그림이 이어져도 R1에서 빠진다 */
const ROUTED = new Set([...PLOT_KITS, "eq"]);
/** 그림 쪽을 다시 그리는 편이 쓸 수 있는 그림 (R3) */
const FIG_OK = new Set([...PLOT_KITS, "table", "flow", "sort"]);

/**
 * 시리즈의 다양성 점검 (§1.7). R3 말고는 모두 경고이고, 아직 시작하지 않은 편을 한 번 고치는 데만 쓴다. 막지 않는다.
 * v1 계획(pic/arc/lay가 없는 계획)에는 아무것도 하지 않는다.
 */
export function checkSeries(plan: SeriesPlan): PlanIssue[] {
  const out: PlanIssue[] = [];
  if (!isV2Plan(plan)) return out;
  const sh = plan.shorts;
  const N = sh.length;
  const warn = (code: string, msg: string, short?: number) => out.push({ level: "warn", code, msg, ...(short ? { short } : {}) });
  const exempt = (s: PlanShort) => !!s.fig || ROUTED.has(s.pic || "");
  // R1: 같은 pic 3번 연속 금지, 한 pic은 ⌈N/3⌉편까지 (그림 쪽과 길잡이가 정한 그림은 빠진다)
  let run = 0;
  sh.forEach((s, i) => {
    run = i > 0 && s.pic && s.pic === sh[i - 1].pic && !exempt(s) && !exempt(sh[i - 1]) ? run + 1 : 1;
    if (run === 3) warn("R1", `${sh[i - 2].n}–${s.n}편이 모두 pic=${s.pic}입니다. 가운데 편의 그림을 바꿔 보세요.`, s.n);
  });
  const cap = Math.ceil(N / 3);
  const count = new Map<string, number[]>();
  for (const s of sh) if (s.pic && !exempt(s)) count.set(s.pic, [...(count.get(s.pic) || []), s.n]);
  count.forEach((ns, pic) => { if (ns.length > cap) warn("R1", `pic=${pic}이 ${ns.length}편(${ns.join(", ")})에 쓰였습니다. 전체 ${N}편이면 ${cap}편까지입니다.`); });
  // R2: 그림 3종 이상 또는 걸음 4종 이상
  const kits = new Set(sh.map((s) => s.pic).filter(Boolean));
  const arcs = new Set(sh.map((s) => s.arc).filter(Boolean));
  if (N >= 3 && kits.size < 3 && arcs.size < 4) warn("R2", `그림이 ${kits.size}종, 걸음(arc)이 ${arcs.size}종뿐입니다. 그림 3종 이상이나 걸음 4종 이상이 되게 하세요.`);
  // R3 (오류): 그림 쪽을 다시 그리는 편은 그래프 묶음, table, flow, sort만
  for (const s of sh) if (s.fig && !FIG_OK.has(s.pic || "")) out.push({ level: "error", code: "R3", short: s.n, pages: [pageNo(s.fig)], msg: `${s.n}편은 ${s.fig}의 그림을 다시 그리는데 pic=${s.pic || "(없음)"}입니다. saw, curve, step, payoff, table, flow, sort 가운데 하나로 하세요.` });
  // R4: arc가 있고, 같은 arc는 2편 연속까지
  run = 0;
  sh.forEach((s, i) => {
    if (!s.arc || !ARCS.includes(s.arc)) warn("R4", `${s.n}편의 arc가 ${s.arc ? `"${s.arc}"로 목록에 없습니다` : "없습니다"} (${ARCS.join(" | ")}).`, s.n);
    run = i > 0 && s.arc && s.arc === sh[i - 1].arc ? run + 1 : 1;
    if (run === 3) warn("R4", `${sh[i - 2].n}–${s.n}편이 모두 arc=${s.arc}입니다. 2편 연속까지만 같게 하세요.`, s.n);
  });
  // R5: lay가 있고, 같은 lay는 2편 연속까지
  run = 0;
  sh.forEach((s, i) => {
    if (!s.lay || !LAYS.includes(s.lay)) warn("R5", `${s.n}편의 lay가 ${s.lay ? `"${s.lay}"로 목록에 없습니다` : "없습니다"} (${LAYS.join(" | ")}).`, s.n);
    run = i > 0 && s.lay && s.lay === sh[i - 1].lay ? run + 1 : 1;
    if (run === 3) warn("R5", `${sh[i - 2].n}–${s.n}편이 모두 lay=${s.lay}입니다. 화면 나누기를 바꿔 보세요.`, s.n);
  });
  // 그 밖: 모르는 pic, 없는 BASE
  const bases = new Set((plan.bases || []).map((b) => b.id));
  for (const s of sh) {
    if (s.pic && !PICS.includes(s.pic)) warn("pic", `${s.n}편의 pic=${s.pic}은 그림 목록에 없습니다.`, s.n);
    if (s.base && !bases.has(s.base)) out.push({ level: "error", code: "base", short: s.n, msg: `${s.n}편의 base=${s.base}에 해당하는 BASE 줄이 없습니다.` });
  }
  // BASE: 읽을 수 있어야 하고 (xr=, yr=, fns=), 구간마다 값이 다른 그림(pic=step)의 총비용은 구간(@a..b)을 가져야 한다.
  // 구간이 없으면 곡선이 x축 전체에 그려져 pmin이 살 수 없는 Q(그 값을 받지 못하는 양)에 바닥을 찍는다
  for (const b of plan.bases || []) {
    const fig = parseBase(b.raw);
    const users = sh.filter((s) => s.base === b.id);
    if (!fig || !fig.fns.length) { out.push({ level: "error", code: "base", ...(users[0] ? { short: users[0].n } : {}), msg: `BASE ${b.id}를 읽지 못했습니다: BASE ${b.id} plot xr=a..b yr=a..b xl="…" yl="…" fns=id:"식";id:"식" 꼴로 쓰세요.` }); continue; }
    const step = users.some((s) => s.pic === "step");
    const free = fig.fns.filter((f) => !f.sum && !f.flat && !f.range);
    if (step && free.length >= 2) out.push({ level: "error", code: "base", short: users.find((s) => s.pic === "step")!.n, msg: `BASE ${b.id}는 pic=step 편이 쓰는데 ${free.map((f) => f.id).join(", ")}에 구간이 없습니다. 값마다 살 수 있는 양만 그리게 id:"식"@0..4999 처럼 구간을 붙이세요.` });
  }
  return out;
}

export interface CoverageOpts {
  /** 자료의 쪽 수. 없으면 목록에 나온 가장 큰 쪽 */
  pages?: number;
  /** pageKinds가 그림 쪽이라고 본 쪽 (목록의 FIG 쪽과 합친다) */
  figures?: number[];
  /** pageKinds가 빈 쪽이라고 본 쪽 (목록의 BLANK와 합친다) */
  blank?: number[];
  /** C2s: 쪽마다 pdf.js 글 조각의 상자 (0..1) */
  textBoxes?: Record<number, Box[]>;
  /** 반드시 SYNTH로 비교해야 하는 짝 (ITEM id 둘씩). 예: 고정 자료(fixture)의 기대값 */
  synthPairs?: string[][];
  /** 만든 대본 (편 번호 → 대본 모델의 답 전체, "=== STUDY" 아래 포함). 있으면 C4–C7도 본다 */
  shorts?: Record<number, string>;
}

export interface CoverageStats {
  pages: number;
  /** ITEM이 어느 편에 들어갔거나 어느 편의 src에 든 쪽 (빈 쪽 제외) */
  pagesUsed: number;
  blank: number;
  vital: number;
  /** covers=에 든 핵심 ITEM */
  vitalCovered: number;
  /** APPENDIX에 든 핵심 ITEM */
  vitalAppendix: number;
  items: number;
  itemsCovered: number;
}

export interface Coverage {
  ok: boolean;
  issues: PlanIssue[];
  stats: CoverageStats;
  /** 어느 편에도 없는 ITEM (빠진 개념 카드로 만든다) */
  uncovered: LedgerItem[];
  /** APPENDIX로 뺀 ITEM */
  appendix: LedgerItem[];
  /** ITEM id → 그 ITEM을 가르치는 편 번호 */
  coveredBy: Record<string, number>;
  /** 돌리지 못한 점검 (대본이나 쪽 정보가 없어서) */
  skipped: string[];
}

const NUM_RE = /[−-]?\d[\d,]*(?:\.\d+)?/g;
const numsIn = (s: string): number[] => (String(s || "").match(NUM_RE) || []).map((x) => parseFloat(x.replace(/,/g, "").replace("−", "-"))).filter((x) => Number.isFinite(x));
const decimals = (s: string) => { const m = /\.(\d+)/.exec(s); return m ? m[1].length : 0; };
/** 글 안의 낱말 (2글자 이상). 조사가 붙어도 걸리게 앞 2글자 이상을 비교한다 */
const words = (s: string): string[] => (String(s || "").toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
const area = (b: Box) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
/** 수식 속 이름이지 기호가 아닌 것 */
const EQ_FUNCS = new Set(["sqrt", "ln", "log", "exp", "abs", "min", "max", "if", "clamp", "argmin", "N", "sum", "x"]);

/**
 * 계획이 자료를 빠짐없이 덮는지 (§2.4). 계획이 끝나면 C1–C3, C8을, 대본까지 있으면(opt.shorts) C4–C7도 본다.
 * 1단계 목록이 없는 계획(v1)은 점검하지 않는다.
 */
export function checkCoverage(plan: SeriesPlan, ledger?: Ledger | null, opt: CoverageOpts = {}): Coverage {
  const L = ledger || plan.ledger;
  const issues: PlanIssue[] = [];
  const skipped: string[] = [];
  const coveredBy: Record<string, number> = {};
  const empty: Coverage = { ok: true, issues, stats: { pages: 0, pagesUsed: 0, blank: 0, vital: 0, vitalCovered: 0, vitalAppendix: 0, items: 0, itemsCovered: 0 }, uncovered: [], appendix: [], coveredBy, skipped: ["목록(ledger)이 없는 계획"] };
  if (!L) return empty;
  const err = (code: string, msg: string, extra: Partial<PlanIssue> = {}) => issues.push({ level: "error", code, msg, ...extra });
  const warn = (code: string, msg: string, extra: Partial<PlanIssue> = {}) => issues.push({ level: "warn", code, msg, ...extra });
  const ids = new Set(L.items.map((x) => x.id));
  for (const s of plan.shorts) for (const c of s.covers || []) {
    if (!(c in coveredBy)) coveredBy[c] = s.n;
    if (!ids.has(c)) warn("covers", `${s.n}편의 covers=${c}는 목록에 없는 ITEM입니다.`, { short: s.n, items: [c] });
  }
  const app = new Set((plan.appendix || []).flatMap((a) => a.items));
  // C1: 핵심 ITEM은 어느 편의 covers=나 APPENDIX에
  const lost = L.items.filter((x) => x.vital && !(x.id in coveredBy) && !app.has(x.id));
  if (lost.length) err("C1", `핵심 ITEM ${lost.length}개가 어느 편에도 없습니다: ${lost.map((x) => `${x.id}(p.${x.page})`).join(", ")}`, { items: lost.map((x) => x.id), pages: [...new Set(lost.map((x) => x.page))] });
  // C2: 빈 쪽이 아니면 ITEM이 하나 이상
  const maxPage = Math.max(0, ...L.items.flatMap((x) => x.pages), ...L.blanks, ...L.mentions.map((m) => m.page), ...L.figs.map((g) => g.page));
  const pages = opt.pages || maxPage;
  const blank = new Set([...(opt.blank || []), ...L.blanks]);
  const hasItem = new Set([...L.items.flatMap((x) => x.pages), ...L.mentions.map((m) => m.page)]);
  const noItem: number[] = [];
  for (let n = 1; n <= pages; n++) if (!blank.has(n) && !hasItem.has(n)) noItem.push(n);
  if (noItem.length) err("C2", `ITEM이 없는 쪽: ${noItem.map((n) => `p.${n}`).join(", ")} (그 쪽의 묶음을 다시 돌리세요)`, { pages: noItem });
  // C2s: 덮은 쪽의 ITEM 상자가 그 쪽 글의 30% 이상과 겹치는가 (목록은 모델이 스스로 쓴 것이라 원문에 붙여 본다)
  const usedPages = new Set<number>();
  for (const it of L.items) if (it.id in coveredBy) it.pages.forEach((n) => usedPages.add(n));
  for (const s of plan.shorts) pagesIn(s.src).forEach((n) => usedPages.add(n));
  if (opt.textBoxes) {
    for (const n of [...usedPages].sort((a, b) => a - b)) {
      const tb = opt.textBoxes[n];
      if (!tb || !tb.length) continue;
      const total = tb.reduce((a, b) => a + area(b), 0);
      const boxes = L.items.filter((x) => x.page === n && x.box).map((x) => x.box as Box);
      const best = boxes.reduce((m, b) => Math.max(m, tb.reduce((a, t) => a + overlap(b, t), 0)), 0);
      if (total > 0 && best / total < 0.3) warn("C2s", `p.${n}: ITEM 상자가 그 쪽 글과 ${Math.round((100 * best) / total)}%만 겹칩니다 (목록이 원문과 맞는지 확인).`, { pages: [n] });
    }
  } else skipped.push("C2s (쪽 글 상자 없음)");
  // C3: 그림 쪽은 어느 편의 fig=에
  const figPages = [...new Set([...L.figs.map((g) => g.page), ...(opt.figures || [])])].sort((a, b) => a - b);
  const drawn = new Set(plan.shorts.map((s) => pageNo(s.fig)).filter(Boolean));
  const undrawn = figPages.filter((n) => !drawn.has(n));
  if (undrawn.length) err("C3", `다시 그린 편이 없는 그림 쪽: ${undrawn.map((n) => `p.${n}`).join(", ")}`, { pages: undrawn });
  // C8: SYNTH마다 맡은 편이 있고, 꼭 비교해야 하는 짝은 SYNTH에
  const nums = new Set(plan.shorts.map((s) => s.n));
  for (const y of plan.synth || []) {
    if (!y.short || !nums.has(y.short)) err("C8", `SYNTH ${y.id} "${y.title}"를 맡은 편이 없습니다${y.short ? ` (SHORT ${y.short}이 계획에 없음)` : " (→ SHORT n이 없음)"}.`, { items: y.items });
    const unknown = y.items.filter((i) => !ids.has(i));
    if (unknown.length) warn("C8", `SYNTH ${y.id}의 ${unknown.join(", ")}는 목록에 없는 ITEM입니다.`, { items: unknown });
  }
  for (const pair of opt.synthPairs || []) {
    const hit = (plan.synth || []).some((y) => pair.every((i) => y.items.includes(i)) && y.short && nums.has(y.short));
    if (!hit) err("C8", `비교해야 하는 짝 ${pair.join(" vs ")}를 맡은 SYNTH가 없습니다.`, { items: pair });
  }
  // C4–C7: 만든 대본이 있을 때만
  if (opt.shorts) coverScripts(plan, L, opt.shorts, coveredBy, issues);
  else skipped.push("C4–C7 (대본 없음)");

  const uncovered = L.items.filter((x) => !(x.id in coveredBy) && !app.has(x.id));
  const vital = L.items.filter((x) => x.vital);
  const stats: CoverageStats = {
    pages,
    pagesUsed: [...usedPages].filter((n) => n >= 1 && n <= pages && !blank.has(n)).length,
    blank: [...blank].filter((n) => n >= 1 && n <= pages).length,
    vital: vital.length,
    vitalCovered: vital.filter((x) => x.id in coveredBy).length,
    vitalAppendix: vital.filter((x) => !(x.id in coveredBy) && app.has(x.id)).length,
    items: L.items.length,
    itemsCovered: L.items.filter((x) => x.id in coveredBy).length,
  };
  return { ok: !issues.some((i) => i.level === "error"), issues, stats, uncovered, appendix: L.items.filter((x) => app.has(x.id) && !(x.id in coveredBy)), coveredBy, skipped };
}

/** C4 이유, C5 숫자, C6 기술, C7 기호: 만든 대본에서 본다 */
function coverScripts(plan: SeriesPlan, L: Ledger, shorts: Record<number, string>, coveredBy: Record<string, number>, issues: PlanIssue[]): void {
  const warn = (code: string, msg: string, extra: Partial<PlanIssue> = {}) => issues.push({ level: "warn", code, msg, ...extra });
  const textOf = (n: number) => String(shorts[n] || "");
  const explainOf = (n: number) => splitStudy(textOf(n)).study.split("\n").filter((l) => /^\s*EXPLAIN\s+(why|derive|core)\s*=/i.test(l)).join("\n");
  // C4: why=가 있는 ITEM은 맡은 편의 EXPLAIN why/derive가 그 이유의 낱말 절반 이상을 담는다
  for (const it of L.items) {
    const n = coveredBy[it.id];
    if (!it.why || !n || !(n in shorts)) continue;
    const want = [...new Set(words(it.why))];
    const ex = explainOf(n).toLowerCase();
    const got = want.filter((w) => ex.includes(w.length > 2 ? w.slice(0, Math.max(2, w.length - 1)) : w));
    if (want.length && got.length / want.length < 0.5) warn("C4", `${n}편: ${it.id}의 이유("${it.why}")가 EXPLAIN why/derive에 ${Math.round((100 * got.length) / want.length)}%만 들어 있습니다.`, { short: n, items: [it.id] });
  }
  // C5: 예제(EX)의 답 숫자가 맡은 편의 화면이나 EXPLAIN에
  for (const ex of L.exs) {
    const n = coveredBy[ex.item];
    if (!n || !(n in shorts)) continue;
    const have = numsIn(textOf(n));
    const missing: string[] = [];
    for (const [label, v] of Object.entries(ex.ans)) {
      const m = /[−-]?\d[\d,]*(?:\.\d+)?/.exec(v);
      if (!m) continue;
      const x = parseFloat(m[0].replace(/,/g, "").replace("−", "-"));
      if (Math.abs(x) < 100 && !label) continue;
      const tol = Math.max(0.5 * Math.pow(10, -decimals(m[0])), Math.abs(x) * 1e-9);
      if (!have.some((h) => Math.abs(h - x) <= tol)) missing.push(`${label}=${m[0]}`);
    }
    if (missing.length) warn("C5", `${n}편: 예제 ${ex.item}의 ${missing.join(", ")}가 대본에 없습니다${/\bpmin\b/.test(textOf(n)) ? " (pmin이 계산한 값이면 괜찮습니다)" : ""}.`, { short: n, items: [ex.item] });
  }
  // C6: SKILL이 있는 ITEM의 편에는 PROB나 계산형(num) 문제가
  for (const sk of L.skills) {
    const n = coveredBy[sk.item];
    if (!n || !(n in shorts)) continue;
    const st = splitStudy(textOf(n)).study;
    if (!/^\s*PROB\s/m.test(st) && !/^\s*QUIZ\s*\|\s*kind\s*=\s*num\b/im.test(st)) warn("C6", `${n}편: ${sk.item}의 기술(${sk.skills.join(", ")})을 연습할 PROB나 계산 문제(kind=num)가 없습니다.`, { short: n, items: [sk.item] });
  }
  // C7: eq 식의 기호는 SYMBOL에 (lint "sym"과 같은 규칙. 오류)
  const syms = new Set(L.symbols.filter((s) => !s.family).map((s) => s.sym));
  const fams = L.symbols.filter((s) => s.family).map((s) => new RegExp("^" + s.sym.replace(/\{[a-z]\}/, "\\w+").replace(/[\^*]/g, "\\$&") + "$"));
  const known = (t: string) => syms.has(t) || syms.has(t.replace(/\^\*$/, "")) || fams.some((re) => re.test(t)) || fams.some((re) => re.test(t.replace(/\^\*$/, "")));
  for (const s of plan.shorts) {
    if (!(s.n in shorts)) continue;
    const bad = new Set<string>();
    for (const line of splitStudy(textOf(s.n)).scenes.split("\n")) {
      const m = /^\s*eq\s+\S+\s+"([^"]*)"/.exec(line);
      if (!m) continue;
      for (const t of m[1].match(/[A-Za-z][A-Za-z0-9]*(?:_\{?\w+\}?)?(?:\^\*)?/g) || []) if (!EQ_FUNCS.has(t) && !known(t)) bad.add(t);
    }
    if (bad.size) issues.push({ level: "error", code: "C7", short: s.n, msg: `${s.n}편: eq의 기호 ${[...bad].join(", ")}가 SYMBOL에 없습니다.` });
  }
}

/** 시리즈 머리에 보이는 한 줄: "자료 47쪽 중 46쪽 반영 · 핵심 49개 중 49개 · 빈 페이지 1" */
export const coverageLine = (c: Coverage): string =>
  `자료 ${c.stats.pages}쪽 중 ${c.stats.pagesUsed}쪽 반영 · 핵심 ${c.stats.vital}개 중 ${c.stats.vitalCovered + c.stats.vitalAppendix}개${c.stats.blank ? ` · 빈 페이지 ${c.stats.blank}` : ""}`;
