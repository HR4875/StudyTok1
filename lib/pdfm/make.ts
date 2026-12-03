"use client";
// 원본 PDF 모션그래픽 만들기 흐름: 기기에서 PDF 읽기 → 공식 쪽 자동 고르기 → 쪽 그림 → Sonnet 대본 한 번 → 장면 조립 검사 → 저장 → 재생.
import { findModel } from "../models";
import { createPlayer } from "./player";
import { inputOf, pagesOf, readDoc } from "./read";
import { getJob, saveVideo, setDebug, setJob } from "./store";
import { SEC_GOAL, SYSTEM_PROMPT, secOf } from "./prompt";
import { MAX_USD, estTok, firstPlan, covOf, doneOf, listed, secMap, type BuildFlags, type CovBy, type MakeStats, type Pages, type PdfmScript, type Scene } from "./types";

const KRW_PER_USD = 1430;
export const krw = (usd: number) => Math.round(usd * KRW_PER_USD);

let seq = 0;
export function cancelMake() {
  seq++;
  setJob(null);
}

type Fail = { type: string; reason: string; i?: number };
/** 못 다룬 ★ 하나: 쪽·개념 번호·종류·이름, 길이 컷으로 빠졌나 */
export type Miss = { p: string; id: string; kind: string; label: string; cut: boolean };
export interface Dry {
  T: number;
  log: string[];
  ms: number;
  dropped: number;
  /** 코드 검사에서 빠진 장면 (player가 fails를 주면 그것(i = 원래 장면 번호), 없으면 로그 "x 장면을 뺐어요: …"에서) */
  fails: Fail[];
  /** 빠진 table·steps·quiz 수 (75초 상한·explain 2개 상한으로 자른 것은 빼고) */
  lost: { ts: number; quiz: number };
  /** ★ 필수 개념: 전체 수와 못 다룬 것 ("p2 [c8] 총수입"), 같은 것의 자세한 꼴 */
  star: { all: number; miss: string[]; items: Miss[] };
  /** 정확도 검사 경고 (player check()의 "검사:" 줄 중 조건어·인과어·원문에 없는 말·계수·숫자) */
  warn: string[];
  /** 살아남은 장면 수 */
  built: number;
  /** 살아남은 퀴즈 수 */
  quiz: number;
  /** 훅의 답 자리를 어느 본문 장면도 들어 올리지 않음 (player check "훅의 답 자리" 경고) */
  hookMiss: boolean;
  /** 체크리스트로는 다뤘지만(intro·머리글 칠하기) 길이 컷이 설명 장면을 뺀 ★ */
  cutDone: Miss[];
  /** ★가 있는데 하나도 못 다룬 절 ("4.3 ★3") */
  emptySec: string[];
  /** 6라운드 ①: 다듬기·압축·컷 전 첫 조립 길이 (player flags.T0, 없으면 로그의 첫 "다듬기/압축/길이/템포 압축: N초") */
  T0: number;
  /** 6라운드: player build()의 구조화 경고 (types BuildFlags, 없으면 null: 예전 엔진) */
  flags: Flags | null;
}
/** player build() flags (types.ts BuildFlags). 예전 엔진은 칸이 빠질 수 있어 Partial로 읽는다 */
type Flags = Partial<BuildFlags>;
type Built = { T: number; flags?: Flags; log: string[]; dropped?: number; fails?: Fail[]; scenes?: { type: string; pages?: number[] }[]; coverage?: Record<string, number[]>; coverageBy?: Record<string, CovBy>; cut?: { type?: string; reason?: string; stars?: string[] }[]; capped?: boolean };
/** 정확도 경고로 치는 검사 줄 (5라운드 ③: 말한 단계 수와 화면 단계 수가 다른 것도) */
const ACC = /조건|한정|인과|원문에 없는|계수|~율|식의 숫자|이름만|화면 단계는/;
/** 장면 틀로 한 번 조립해 본다: 영상 길이, 코드 검사에서 뺀 장면, ★ 필수 개념을 다뤘는지 (끝 화면 체크리스트와 같은 doneOf·coverageBy) */
export function dryBuild(pages: Pages, script: PdfmScript): Dry {
  const box = document.createElement("div");
  const pin = document.createElement("div");
  const lay = document.createElement("div");
  const dim = document.createElement("div");
  box.append(pin, lay, dim);
  const t = performance.now();
  const p = createPlayer({ pin, lay, dim });
  const r = p.build(pages, script) as Built;
  // 길이(75초 상한)·explain 2개 상한으로 자른 장면("길이:")은 빠진 장면 수에서 뺀다 (잃은 ★는 star.items의 cut으로 따로 센다)
  const cuts = r.log.filter((x) => x.startsWith("길이:"));
  const fails: Fail[] = Array.isArray(r.fails)
    ? r.fails.map((f) => ({ type: String(f?.type || "?"), reason: String(f?.reason || ""), ...(Number.isInteger(f?.i) && (f.i as number) >= 0 ? { i: f.i } : {}) }))
    : r.log.flatMap((x) => {
        const m = /^(\S+) 장면을 뺐어요: (.*)$/.exec(x);
        return m ? [{ type: m[1], reason: m[2] }] : [];
      });
  const n = (ss: { type: string }[] | undefined, re: RegExp) => (ss || []).filter((s) => re.test(s?.type)).length;
  const sc = script?.scenes || [];
  const lost = r.scenes
    ? { ts: Math.max(0, n(sc, /^(table|steps)$/) - n(r.scenes, /^(table|steps)$/) - cuts.filter((x) => / (table|steps) 장면/.test(x)).length), quiz: Math.max(0, n(sc, /^quiz$/) - n(r.scenes, /^quiz$/) - cuts.filter((x) => / quiz 장면/.test(x)).length) }
    : { ts: fails.filter((f) => /^(table|steps)$/.test(f.type)).length, quiz: fails.filter((f) => f.type === "quiz").length };
  // ★: 끝 화면 체크리스트와 같은 기준(doneOf)으로 센다. 길이 컷이 잃은 ★는 cut 표시
  const cv = covOf(r.coverage, r.coverageBy);
  const cutStars = new Set((r.cut || []).flatMap((c) => c.stars || []));
  let all = 0;
  const items: Miss[] = [];
  for (const [pg, d] of Object.entries(pages))
    for (const c of d.concepts || [])
      if (c.star && listed(c)) {
        all++;
        if (!doneOf(c, cv[pg] || { all: new Set<number>() })) items.push({ p: pg, id: c.id, kind: c.kind, label: c.label, cut: cutStars.has(`p${pg} ${c.label.slice(0, 20)}`) });
      }
  const warn = r.log.filter((x) => x.startsWith("검사:") && ACC.test(x)).map((x) => x.slice(3).trim());
  // 절마다 ★ 수와 다룬 수 (길이 컷으로 잃은 ★도 못 다룬 것으로)
  const cutDone: Miss[] = [];
  const sec = secMap(pages);
  const by = new Map<string, [number, number]>();
  for (const [pg, d] of Object.entries(pages))
    for (const c of d.concepts || [])
      if (c.star && listed(c) && c.ids.length) {
        const k = sec(pg, c.ids[0]);
        const v = by.get(k) || [0, 0];
        v[0]++;
        const dn = doneOf(c, cv[pg] || { all: new Set<number>() }),
          ct = cutStars.has(`p${pg} ${c.label.slice(0, 20)}`);
        if (dn && !ct) v[1]++;
        if (dn && ct) cutDone.push({ p: pg, id: c.id, kind: c.kind, label: c.label, cut: true });
        by.set(k, v);
      }
  const emptySec = [...by].filter(([k, v]) => k !== "0" && v[0] > 0 && v[1] === 0).map(([k, v]) => `${/^p/.test(k) ? k : k + "절"} ★${v[0]}`);
  const flags = r.flags && typeof r.flags === "object" ? r.flags : null;
  return {
    T0: t0Of(r),
    flags,
    T: r.T,
    log: r.log,
    dropped: Math.max(0, (r.dropped ?? 0) - cuts.length),
    ms: performance.now() - t,
    fails,
    lost,
    star: { all, miss: items.map((m) => `p${m.p} [${m.id}] ${m.label.slice(0, 20)}${m.cut ? " (길이 컷)" : ""}`), items },
    warn,
    built: r.scenes ? r.scenes.length : Math.max(0, sc.length - (r.dropped ?? 0)),
    quiz: r.scenes ? n(r.scenes, /^quiz$/) : n(sc, /^quiz$/) - lost.quiz,
    hookMiss: r.log.some((x) => /^검사: 훅의 답 자리.*(짚지 않았|칠하기만)/.test(x)),
    cutDone,
    emptySec,
  };
}

/** 첫 조립 길이: flags.T0, 없으면 엔진이 길이를 줄이기 시작한 첫 로그 줄의 초, 그것도 없으면 최종 T */
function t0Of(r: Built): number {
  if (typeof r.flags?.T0 === "number" && isFinite(r.flags.T0)) return r.flags.T0;
  for (const x of r.log || []) {
    const m = /^(압축|다듬기|길이|템포 압축): ([\d.]+)초/.exec(x);
    if (m) return +m[2];
  }
  return r.T;
}
/** 6라운드 ①: 첫 조립이 이보다 길면 AI가 뜻을 보고 직접 줄이게 패치로 돌려보낸다 (엔진 다듬기·컷은 뜻을 모른다) */
const LONG_T0 = 78;
/** 6라운드 ⑤: 최종 길이가 이보다 짧은데 못 다룬 ★가 있으면 남는 초로 다루게 한다 */
const SHORT_T = 65;
/** 6라운드 ⑨: 훅의 답을 이 비율보다 늦게 들어 올리면 늦은 회수 */
const HOOK_LATE = 0.6;

/** 장면이 이만큼 빠지면 다시 받는다 */
const RETRY_DROPS = 3;
/** 패치 재요청 출력 상한·하한 (대체·추가 장면 1~3개) */
const PATCH_OUT = 700;
/** 대체 장면 하나(한글 JSON)가 300~500토큰이라 이보다 적게 남으면 다시 받지 않는다 (잘린 패치는 버려지고 돈만 든다) */
const PATCH_MIN = 500;
/** 패치 재요청 비용 어림: 첫 호출이 캐시한 부분(시스템, 자료를 캐시했으면 자료도)은 캐시 읽기, 캐시 안 한 입력과 고칠 거리 글(한 글자 = 1토큰, 한글 최악)은 입력가, 10% 여유.
 *  캐시가 제대로 잡혔는지 본다: 자료를 캐시했으면 입력의 90% 이상, 아니면 시스템만이라도 캐시에 있어야 한다. 아니면 캐시 부분을 쓰기값(1.25배)으로 친다(사실상 다시 안 받음).
 *  출력 상한 = (남은 예산 − 입력 어림) ÷ 출력 단가, PATCH_OUT까지. PATCH_MIN보다 적게 남으면 0 (다시 받지 않음) */
function patchBudget(model: string, u: Usage, patchChars: number, matCached: boolean): { outMax: number; est: number; hit: boolean } {
  const m = findModel(model) ?? findModel("claude-sonnet-5-5");
  if (!m) return { outMax: 0, est: 0, hit: false };
  const cached = (u.cacheRead || 0) + (u.cacheWrite || 0);
  const hit = matCached ? cached >= 0.9 * (cached + (u.input || 0)) : cached > 0;
  const inUsd = (((cached * (hit ? m.cacheReadPerM : m.cacheWritePerM) + ((u.input || 0) + patchChars) * m.inputPerM) / 1e6) * 1.1);
  const left = MAX_USD - (u.usd || 0) - inUsd - 0.0005;
  const outMax = Math.min(PATCH_OUT, Math.floor((left * 1e6) / m.outputPerM));
  return outMax >= PATCH_MIN ? { outMax, est: inUsd + (outMax * m.outputPerM) / 1e6, hit } : { outMax: 0, est: inUsd + (PATCH_MIN * m.outputPerM) / 1e6, hit };
}

/** 글자 비교 꼴 */
const sq = (t: string) => t.replace(/[\s·()]/g, "");
/** 꼭 다시 받을 ★: 예제·그림, 또는 영상 제목·쪽 제목·학습목표 글에 나오는 것 */
function hotOf(pages: Pages, title: string): string {
  const out = [title];
  for (const d of Object.values(pages))
    for (const c of d.concepts || []) {
      if (c.kind === "heading") out.push(c.label);
      if (c.kind === "goal") out.push(c.ids.map((i) => d.words[i]?.[4] || "").join(""));
    }
  return sq(out.join("|"));
}
const keyStar = (m: Miss, hot: string) => m.kind === "example" || m.kind === "figure" || (sq(m.label).length >= 2 && hot.includes(sq(m.label)));

/** 다시 받을 까닭 (없으면 빈 목록): 장면 3개 이상 빠짐 · table/steps·퀴즈 빠짐 · ★ 못 다룸(예제·그림·제목·목표에 걸린 것 1개, 그 밖 2개) · 정확도 경고(단계 수 불일치 포함)
 *  5라운드 ③: 훅의 답 미회수 · 퀴즈 0개 · ★ 커버 50% 미만 · ★가 있는 절을 하나도 못 다룸 (패치 비용은 patchBudget이 $0.05 안으로 막는다) */
function problemsOf(r: Dry, hot: string): string[] {
  const out: string[] = [];
  const f = r.flags;
  // 6라운드 ①: 첫 조립이 78초를 넘으면 엔진이 뜻을 모른 채 다듬고 잘랐다 → AI가 직접 항목을 줄인다
  if (r.T0 > LONG_T0) out.push(`첫 조립이 ${r.T0.toFixed(1)}초라 길어요 (상한 75초, 목표 ${SEC_GOAL}초)`);
  // 6라운드 ⑨: 훅의 답을 아무 장면도 안 짚었거나 칠하기만, 또는 영상 60% 뒤에야 들어 올림
  if (r.hookMiss || f?.hook === "none" || f?.hook === "hlOnly") out.push("훅의 답 자리(intro.answer)를 본문 장면이 들어 올리지 않았어요");
  else if (f?.hook === "late" && f.hookT != null && r.T > 0 && f.hookT > r.T * HOOK_LATE) out.push(`훅의 답을 ${f.hookT.toFixed(0)}초(${Math.round((f.hookT / r.T) * 100)}%)에야 들어 올려요`);
  // 6라운드 ⑤: ★식·★그림 자체를 다루지 않음 (flags가 없으면 체크리스트 못 다룸의 식·그림으로)
  const eq = f?.starEqNotLifted ?? r.star.items.filter((m) => m.kind === "equation").map((m) => `p${m.p} ${m.label.slice(0, 20)}`);
  const fg = f?.starFigNotLifted ?? r.star.items.filter((m) => m.kind === "figure").map((m) => `p${m.p} ${m.label.slice(0, 20)}`);
  if (eq.length) out.push(`★식 ${eq.length}개를 vars·derive·explain이 들어 올리지 않았어요`);
  if (fg.length) out.push(`★그림 ${fg.length}개를 steps·tradeoff가 짚지 않았어요`);
  // 6라운드 ⑤: 짧은데 못 다룬 ★가 남음 (u06: 59.6초에 ★ 9개 못 다룸)
  const su = f ? f.shortUncovered : r.T < SHORT_T && r.star.items.length ? { T: r.T, free: 75 - r.T, stars: r.star.items.map((m) => `p${m.p} ${m.label.slice(0, 20)}`) } : null;
  if (su && su.stars.length && r.T0 <= LONG_T0) out.push(`영상이 ${su.T.toFixed(1)}초라 ${Math.max(0, Math.floor(su.free))}초가 남는데 못 다룬 ★가 ${su.stars.length}개예요`);
  // 6라운드 ⑦: 같은 화면 꼴 3연속 (경고만 하던 것)
  if (f?.sameShape3?.length) out.push(`같은 화면 꼴 3장면 연속 ${f.sameShape3.length}곳`);
  // 6라운드 ⑧: 퀴즈가 남은 장면이 가르치지 않은 것을 물음 (컷·다듬기 뒤)
  if (f?.quizUntaught?.length) out.push(`퀴즈 ${f.quizUntaught.length}개가 영상에서 가르치지 않은 낱말을 물어요`);
  if (!r.quiz) out.push("퀴즈가 하나도 남지 않았어요 (hint.ids는 앞 장면 ids 안에서)");
  if (r.star.all && (r.star.all - r.star.items.length) * 2 < r.star.all) out.push(`★ 커버가 ${r.star.all - r.star.items.length}/${r.star.all}로 절반이 안 돼요`);
  if (r.emptySec.length) out.push(`★가 있는 절을 하나도 못 다뤘어요: ${r.emptySec.slice(0, 3).join(", ")}`);
  if (r.dropped >= RETRY_DROPS) out.push(`장면 ${r.dropped}개가 장면 틀에 맞지 않아 빠졌어요`);
  if (r.lost.ts) out.push(`table·steps 장면 ${r.lost.ts}개가 빠졌어요`);
  if (r.lost.quiz) out.push(`퀴즈 ${r.lost.quiz}개가 빠졌어요 (hint.ids는 앞 장면에서 짚은 자리여야 해요)`);
  // 75초 상한으로 잘린 ★(cut)는 끝 화면 체크리스트에 남으니 다시 받을 까닭이 아니다. 핵심 ★만 센다 (패치가 장면을 더 짧게 쓰게 한다).
  // 체크리스트로는 다뤘어도(intro·머리글 칠하기) 길이 컷이 그 ★의 설명 장면을 뺐으면 핵심일 때 센다
  const key = r.star.items.filter((m) => keyStar(m, hot));
  const cutKey = r.cutDone.filter((m) => keyStar(m, hot));
  if (cutKey.length) out.push(`길이 컷이 핵심 ★ ${cutKey.length}개의 설명 장면을 뺐어요 (${cutKey.slice(0, 2).map((m) => m.label.slice(0, 16)).join(", ")})`);
  const miss = r.star.items.filter((m) => !m.cut || keyStar(m, hot));
  if (key.length || miss.length >= 2) out.push(`★ 필수 ${r.star.all}개 중 ${r.star.items.length}개를 못 다뤘어요${key.length ? ` (핵심 ${key.length}개)` : ""}`);
  if (r.warn.length) out.push(`정확도 경고 ${r.warn.length}개`);
  return out;
}

/** 검사·회귀용: 대본 한 편을 조립해 패치 사유와 패치 글을 본다 (AI 호출 없음) */
export function reviewOf(pages: Pages, script: PdfmScript): { dry: Dry; probs: string[]; note: string } {
  const dry = dryBuild(pages, script);
  const probs = problemsOf(dry, hotOf(pages, script.title || ""));
  return { dry, probs, note: probs.length ? patchNote(script, dry, probs) : "" };
}

/** 번호 목록 첫 수 ("12-16" → 12) */
const firstId = (v: unknown): number => {
  const a = Array.isArray(v) ? v : v != null ? [v] : [];
  for (const x of a) {
    const k = parseInt(String(x), 10);
    if (Number.isFinite(k)) return k;
  }
  return NaN;
};
/** 장면의 쪽·첫 번호 (자리 순서로 끼워 넣을 때). intro는 맨 앞 */
function posOf(s: Scene): [number, number] {
  if (s.type === "intro") return [-Infinity, -Infinity];
  const p = Number(s.p ?? s.from?.p ?? s.hint?.p);
  const sub = [s.ids, s.focus, s.root, s.lines?.[0]?.ids, s.parts?.[0]?.ids, s.steps?.[0]?.ids, s.nodes?.[0]?.ids, s.items?.[0]?.symIds, s.from?.ids];
  const k = sub.map(firstId).find((x) => Number.isFinite(x));
  return [Number.isFinite(p) ? p : Infinity, k ?? Infinity];
}
const before = (a: [number, number], b: [number, number]) => a[0] < b[0] || (a[0] === b[0] && a[1] <= b[1]);
/** 장면의 항목 목록 이름 (trim이 줄이는 것) */
const ITEMS: Record<string, string> = { explain: "parts", table: "steps", steps: "steps", rewrite: "lines", tree: "nodes", vars: "items", derive: "lines" };
const itemsOf = (s: Scene): unknown[] | null => (ITEMS[s?.type] && Array.isArray(s[ITEMS[s.type]]) ? (s[ITEMS[s.type]] as unknown[]) : null);
/** 장면 한 줄 요약 (패치 요청에 앞 대본 대신): 번호 type p 첫 번호, 항목 수·어림 초, 말 앞부분 */
function sceneLine(s: Scene, i: number): string {
  const [p, k] = posOf(s);
  const txt = String(s.hook || s.say || s.q || "").replace(/\s+/g, " ").slice(0, 36);
  const it = itemsOf(s);
  return `${i} ${s.type}${Number.isFinite(p) ? " p" + p : ""}${Number.isFinite(k) ? " @" + k : ""}${it ? ` [${it.length}항목]` : ""} ≈${secOf(s).toFixed(0)}초 ${txt}`;
}
/** 6라운드 ①: 길이 초과 패치 글 — 줄일 장면(항목 3개 이상, 어림 초가 긴 것부터, 엔진이 다듬거나 뺀 장면 먼저)과 줄일 항목 수 (항목 하나 ≈ 3초) */
function longNote(script: PdfmScript, r: Dry): string[] {
  const need = Math.max(1, Math.ceil((r.T0 - (SEC_GOAL + 6)) / 3));
  const hit = new Set<string>();
  for (const x of r.log) {
    const m = /^(?:다듬기|길이)[^:]*: .*?([a-z]+) 장면/.exec(x);
    if (m) hit.add(m[1]);
  }
  const cand = (script.scenes || [])
    .map((s, i) => ({ s, i, n: itemsOf(s)?.length || 0, sec: secOf(s) }))
    .filter((x) => x.n >= 3)
    .sort((a, b) => Number(hit.has(b.s.type)) - Number(hit.has(a.s.type)) || b.sec - a.sec);
  const pick: typeof cand = [];
  let room = 0;
  for (const x of cand) {
    if (room >= need || pick.length >= 3) break;
    pick.push(x);
    room += x.n - 2;
  }
  const names = pick.map((x) => `장면 ${x.i} ${x.s.type}(${x.n}항목 ≈${x.sec.toFixed(0)}초)`).join(", ");
  return [`- 길이: 첫 조립 ${r.T0.toFixed(1)}초 → ${SEC_GOAL}초 안팎으로. 항목 ${need}개쯤을 뜻을 보고 뺀다${names ? ` (후보: ${names})` : ""}. 퀴즈·훅의 답·다른 장면 say가 기대는 항목과 대비 쌍은 남긴다. trim으로 남길 항목 순번만 적으면 된다`];
}
/** 패치 요청 글: 앞 대본 요약 + 고칠 것 (빠진 장면·못 다룬 ★·정확도 경고) + 답 형식 */
function patchNote(script: PdfmScript, r: Dry, probs: string[]): string {
  const fl = r.fails.slice(0, 4).map((f) => `- ${f.i != null ? `장면 ${f.i} ` : ""}${f.type} 빠짐: ${f.reason.slice(0, 70)}`);
  const st = [...r.star.items, ...r.cutDone].slice(0, 6).map((m) => `- 못 다룬 ★ p${m.p} [${m.id}] ${m.label.slice(0, 24)}${m.cut ? " (길이 때문에 잘림: 더 짧게)" : ""}`);
  const wn = r.warn.slice(0, 4).map((w) => `- ${w.slice(0, 90)}`);
  const an = (script.scenes || []).find((s) => s?.type === "intro")?.answer;
  if (r.hookMiss && an) wn.push(`- 훅의 답 자리 p${an.p} ${JSON.stringify(an.ids).slice(0, 30)}를 앞쪽 본문 장면 ids·parts에 넣어 들어 올리기`);
  for (const x of r.emptySec.slice(0, 2)) wn.push(`- ${x}: 이 절에 본문 장면 하나 (짧게)`);
  // 6라운드: 새 패치 사유마다 무엇을 고칠지 한 줄씩
  const f = r.flags;
  if (r.T0 > LONG_T0) wn.push(...longNote(script, r));
  if (f?.hook === "late" && an) wn.push(`- 훅의 답 자리 p${an.p} ${JSON.stringify(an.ids).slice(0, 30)}를 영상 앞쪽(60% 안) 장면에서 들어 올리기`);
  for (const x of (f?.starEqNotLifted || []).slice(0, 2)) wn.push(`- ★식 ${x}: 같은 쪽 vars나 explain이 식 번호 절반 이상을 ids·parts로 들어 올리기 (예제 explain보다 먼저)`);
  for (const x of (f?.starFigNotLifted || []).slice(0, 1)) wn.push(`- ★그림 ${x}: steps 장면으로 그림 영역을 짚기`);
  if (f?.shortUncovered && r.T0 <= LONG_T0) wn.push(`- 영상이 ${f.shortUncovered.T.toFixed(1)}초라 약 ${Math.max(0, Math.floor(f.shortUncovered.free))}초가 남아요: 그 안에서 ${f.shortUncovered.stars.slice(0, 2).join(", ")}를 다루는 장면 add`);
  for (const x of (f?.sameShape3 || []).slice(0, 1)) wn.push(`- 장면 ${x.i.join("·")}(${x.types.join("·")})가 같은 화면 꼴 3연속: 가운데 장면을 다른 type으로 replace`);
  for (const x of (f?.quizUntaught || []).slice(0, 2)) wn.push(`- 퀴즈 장면 ${x.i} "${x.q.slice(0, 24)}": ${x.miss.slice(0, 3).join("·")}를 영상이 가르치지 않았어요. 앞 장면이 가르친 개념으로 replace (확인 학습·생각해 봅시다 물음 우선)`);
  return [
    "# 고치기 (패치)",
    `앞 대본 "${String(script.title || "").slice(0, 20)}" (줄 앞 수 = 장면 번호):`,
    ...(script.scenes || []).map(sceneLine),
    "고칠 것: " + probs.join(" · "),
    ...fl,
    ...st,
    ...wn,
    `고칠 장면만 JSON 하나로: {"replace":[{"i":장면 번호,"scene":{…}}],"add":[{…}],"drop":[번호],"trim":[{"i":장면 번호,"keep":[남길 항목 순번(0부터)]}]}. 빠진 장면·경고 난 장면은 replace(같은 번호), 못 다룬 ★는 add(★ 하나에 장면 하나, 단계·줄 3개 이하로 짧게), 길면 trim으로 항목을 덜고(2개 이상 남김) 그래도 길면 덜 중요한 장면을 drop. 합계는 지시문 초 예산으로 ${SEC_GOAL}초 이하(코드가 75초에서 자른다). explain은 한 편에 2개까지. 바꾸거나 더할 장면은 모두 3개 이하, 장면 형식은 지시문 그대로. 코드 펜스 없이.`,
  ].join("\n");
}
type Patch = { replace?: { i?: unknown; scene?: Scene }[]; add?: Scene[]; drop?: unknown[]; trim?: { i?: unknown; keep?: unknown[] }[] };
/** 패치를 앞 대본에 합친다: replace는 같은 번호에, trim은 그 장면의 항목 중 keep 순번만 남기고(2개 이상일 때만), drop은 빼고(intro는 못 뺌), add는 쪽·번호 순서 자리(퀴즈는 맨 뒤)에 끼운다 */
export function mergePatch(script: PdfmScript, pt: Patch): { script: PdfmScript; n: number } {
  // 패치 대신 대본 전체(scenes)가 오면 받지 않는다 (지시를 안 따른 답: 끼워 넣을 자리가 없다)
  if (!pt || typeof pt !== "object" || Array.isArray((pt as { scenes?: unknown }).scenes)) return { script, n: 0 };
  const ok = (s: unknown): s is Scene => !!s && typeof s === "object" && typeof (s as Scene).type === "string";
  const list = (script.scenes || []).slice();
  let n = 0;
  for (const x of Array.isArray(pt.replace) ? pt.replace : []) {
    const i = Number(x?.i);
    if (Number.isInteger(i) && i >= 0 && i < list.length && ok(x?.scene)) {
      list[i] = x.scene;
      n++;
    }
  }
  // 6라운드 ①: AI가 뜻을 보고 고른 항목만 남긴다 (출력 몇 토큰으로 길이를 줄인다)
  for (const x of Array.isArray(pt.trim) ? pt.trim : []) {
    const i = Number(x?.i);
    const s = Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null;
    const it = s ? itemsOf(s) : null;
    if (!s || !it || !Array.isArray(x?.keep)) continue;
    const keep = [...new Set(x.keep.map(Number).filter((k) => Number.isInteger(k) && k >= 0 && k < it.length))].sort((a, b) => a - b);
    if (keep.length < Math.min(2, it.length) || keep.length >= it.length) continue;
    list[i] = { ...s, [ITEMS[s.type]]: keep.map((k) => it[k]) };
    n++;
  }
  const drop = new Set((Array.isArray(pt.drop) ? pt.drop : []).map(Number).filter((i) => Number.isInteger(i) && list[i] && list[i].type !== "intro"));
  const out = list.filter((_, i) => !drop.has(i));
  n += drop.size;
  for (const s of (Array.isArray(pt.add) ? pt.add : []).filter(ok).slice(0, 3)) {
    n++;
    if (s.type === "quiz") {
      out.push(s);
      continue;
    }
    const k = posOf(s);
    let at = 0;
    out.forEach((o, j) => {
      if (o.type !== "quiz" && before(posOf(o), k)) at = j + 1;
    });
    out.splice(at, 0, s);
  }
  return { script: { ...script, scenes: out }, n };
}
/** 두 대본 중 나은 것: 다룬 ★ 수, 그다음 살아남은 장면 수, 정확도 경고가 적은 쪽 */
const scoreOf = (r: Dry) => (r.star.all - r.star.items.length) * 1000 + (r.built - r.fails.length) * 10 - r.warn.length;

type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; usd: number };
type Bad = { code: string; message?: string; raw?: string; stop?: string; usage?: Usage };
/** 대본 API 한 번: Sonnet 대본(JSON)과 사용량. patch를 주면 같은 자료(캐시)에 고칠 거리만 보내 패치 JSON을 받는다 (scenes 검사 없음).
 *  JSON이 깨지면 원문과 stop_reason을 실어 던진다 (디버그 창) */
type Plan = { cache: boolean; maxTokens: number; estUsd: number; over: boolean };
type PatchReq = { note: string; maxTokens: number; spent: number; cache: boolean };
async function askScript(input: string, pr?: PatchReq, signal?: AbortSignal): Promise<{ script: PdfmScript; usage: Usage; model: string; mock: boolean; stop: string; plan: Plan | null }> {
  let res: Response;
  try {
    res = await fetch("/api/film/pdfm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ input, ...(pr ? { patch: pr.note, maxTokens: pr.maxTokens, spent: pr.spent, cache: pr.cache } : {}) }), signal });
  } catch {
    throw { code: signal?.aborted ? "CANCELLED" : "net" };
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw { code: j.code || "http_" + res.status, message: j.message };
  const raw = String(j.text || "");
  const stop = String(j.stop_reason || (j.truncated ? "max_tokens" : "?"));
  const patch = !!pr;
  const u = j.usage || {};
  const usage: Usage = { input: u.input || 0, output: u.output || 0, cacheRead: u.cacheRead || 0, cacheWrite: u.cacheWrite || 0, usd: u.usd || 0 };
  // 잘린 패치는 읽지 않는다 (반쪽 장면을 끼우면 더 나빠진다). 쓴 돈은 기록에 넣도록 usage를 싣는다
  if (patch && stop === "max_tokens") throw { code: "patch_truncated", message: "패치가 출력 상한에서 잘렸어요", raw, stop, usage } as Bad;
  const a = raw.indexOf("{");
  const b = raw.lastIndexOf("}");
  if (a < 0 || b < a) throw { code: "bad_output", message: "대본 JSON을 찾지 못했어요", raw, stop } as Bad;
  let script: PdfmScript;
  try {
    script = JSON.parse(raw.slice(a, b + 1));
  } catch (e) {
    throw { code: "bad_output", message: "대본 JSON이 깨졌어요: " + (e as Error).message, raw, stop, usage } as Bad;
  }
  if (!script || (!patch && !Array.isArray(script.scenes))) throw { code: "bad_output", message: "대본에 scenes가 없어요", raw, stop } as Bad;
  return {
    script,
    usage,
    model: j.model || "?",
    mock: !!j.mock,
    stop,
    plan: j.plan && typeof j.plan === "object" ? (j.plan as Plan) : null,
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

/** 쪽 자료 → 대본 한 편 (첫 호출 + 필요하면 패치 한 번, 합계 $0.05 안). 한 편 숏폼(makeFromPdf)과 시리즈 편(lib/film/gen.ts)이 같이 쓴다.
 *  alive()가 false가 되면 null. 실패는 Bad({code,…})로 던진다 */
/** 첫 호출이 $0.05 안에 드는 자료 (서버 route와 같은 식, 지시문 캐시가 식은 최악으로 본다).
 *  넘치면 개념 지도를 빼고, 그래도 넘치면 뒤 쪽부터 하나씩 뺀다. 한 쪽으로도 넘치면 null (TOO_BIG) */
const SYS_TOK = estTok(SYSTEM_PROMPT);
export function fitInput(pages: Pages, picked: number[]): { input: string; picked: number[]; note: string } | null {
  const pr = findModel("claude-sonnet-5-5");
  const ok = (x: string) => !pr || (x.length <= 60_000 && firstPlan(estTok("# 자료\n" + x), SYS_TOK, pr, false).ok);
  for (let n = picked.length; n >= 1; n--) {
    const pp = picked.slice(0, n);
    for (const cm of [true, false]) {
      const input = inputOf(pages, pp, cm);
      if (ok(input)) return { input, picked: pp, note: n < picked.length || !cm ? `자료가 예산보다 커서 ${!cm ? "개념 지도를 빼고 " : ""}${n < picked.length ? `p${picked.slice(n).join(",")}를 뺐어요` : "보냈어요"}` : "" };
    }
  }
  return null;
}
export type Written = { picked: number[]; script: PdfmScript; r: Dry; rawDbg: string; mock: boolean; usd: number; model: string; stats: Omit<MakeStats, "file" | "pages" | "pickNote" | "firstScreenS"> };
export async function writeScript(pages: Pages, picked: number[], o: { alive: () => boolean; stage?: (s: "write" | "build") => void; signal?: AbortSignal }): Promise<Written | null> {
  const alive = o.alive;
  const fit = fitInput(pages, picked);
  if (!fit) throw { code: "TOO_BIG" } as Bad;
  const input = fit.input;
  if (fit.picked.length < picked.length) {
    // 뺀 쪽은 영상에서도 뺀다 (체크리스트가 안 보낸 쪽의 ★를 못 다룸으로 세지 않게)
    pages = Object.fromEntries(fit.picked.map((n) => [n, pages[n]]));
    picked = fit.picked;
  }
  const t1 = performance.now();
  const call = await askScript(input, undefined, o.signal);
  if (!alive()) return null;
  let tScript = (performance.now() - t1) / 1000;
  o.stage?.("build");
  let script = call.script;
  let r = dryBuild(pages, script);
  const u = { ...call.usage };
  let retryNote = "";
  let rawDbg = "";
  let retry: MakeStats["retry"] = null;
  // 문제(장면 빠짐 · ★ 못 다룸 · 정확도 경고)가 있으면 패치로 딱 한 번 다시 받는다: 자료는 캐시 읽기, 고칠 장면만 받아(출력 ≤700) 원래 대본에 끼워 다시 조립.
  // 비용: 첫 호출의 실제 사용량 + 캐시 읽기 단가로 어림해 합계 $0.05 아래일 때만 (patchBudget). 다룬 ★·살아남은 장면이 나은 쪽을 쓴다
  const hot = hotOf(pages, script.title || "");
  const probs = problemsOf(r, hot);
  const note = probs.length ? patchNote(script, r, probs) : "";
  const matCached = !!call.plan?.cache;
  const bud = probs.length && !call.mock ? patchBudget(call.model, call.usage, note.length, matCached) : { outMax: 0, est: 0, hit: false };
  if (probs.length && !call.mock && bud.outMax) {
    const t2 = performance.now();
    try {
      o.stage?.("write");
      const c2 = await askScript(input, { note, maxTokens: bud.outMax, spent: call.usage.usd || 0, cache: matCached }, o.signal);
      if (!alive()) return null;
      tScript += (performance.now() - t2) / 1000;
      for (const k of ["input", "output", "cacheRead", "cacheWrite", "usd"] as const) u[k] = (u[k] || 0) + (c2.usage[k] || 0);
      retry = { estUsd: bud.est, usd: c2.usage.usd || 0, outMax: bud.outMax };
      o.stage?.("build");
      const mg = mergePatch(script, c2.script as unknown as Patch);
      const r2 = mg.n ? dryBuild(pages, mg.script) : null;
      const better = !!r2 && r2.T >= 8 && scoreOf(r2) > scoreOf(r);
      const desc = (x: Dry) => `장면 ${x.built}개(${x.fails.length}개 빠짐)·★ ${x.star.all - x.star.items.length}/${x.star.all}·경고 ${x.warn.length}`;
      // 7라운드: 패치가 캐시를 못 읽었으면(캐시 쓰기로 다시 셈) 비용 어림이 빗나간다. $0.05를 넘었으면 경보를 남긴다
      const pre = (call.usage.cacheRead || 0) + (call.usage.cacheWrite || 0);
      const miss = pre > 0 && (c2.usage.cacheRead || 0) < 0.9 * pre;
      const alarm = (miss ? ` · 경보: 패치 캐시 읽기 빗나감(${c2.usage.cacheRead || 0}/${pre}토큰)` : "") + ((u.usd || 0) > MAX_USD ? ` · 경보: 예산 $${MAX_USD} 초과` : "");
      if (alarm) console.warn("[pdfm] patch budget alarm" + alarm);
      retryNote = `패치 재요청 1번${alarm} (${probs.join(" · ")}): 처음 ${desc(r)} → 패치 ${mg.n}곳 ${r2 ? desc(r2) : "(바꿀 장면 없음)"} (${better ? "패치 대본" : "처음 대본"} 사용) · 어림 $${bud.est.toFixed(4)} · 실제 $${retry.usd.toFixed(4)} (캐시 읽기 ${c2.usage.cacheRead}) · 합계 $${u.usd.toFixed(4)}`;
      if (better && r2) {
        script = mg.script;
        r = { ...r2, ms: r.ms + r2.ms };
      } else if (r2) r = { ...r, ms: r.ms + r2.ms };
    } catch (e) {
      if (!alive()) return null;
      // 다시 받기가 실패해도 처음 대본으로 이어 간다
      const eu = (e as Bad)?.usage;
      if (eu) for (const k of ["input", "output", "cacheRead", "cacheWrite", "usd"] as const) u[k] = (u[k] || 0) + (eu[k] || 0);
      retryNote = `패치 재요청 실패 (${(e as Bad)?.code || "?"}) · 처음 대본 사용${eu ? ` · 패치 $${(eu.usd || 0).toFixed(4)} · 합계 $${u.usd.toFixed(4)}` : ""}`;
      rawDbg = rawNote((e || {}) as Bad);
    }
  } else if (probs.length)
    retryNote = call.mock ? "재요청 안 함 (가짜 AI)" : `재요청 안 함 (${probs.join(" · ")}): 첫 대본 $${call.usage.usd.toFixed(4)} + 패치 어림 $${bud.est.toFixed(4)} → $${MAX_USD} 넘음${matCached ? (bud.hit ? "" : " (자료 캐시가 안 잡혀 쓰기값으로 셈)") : " (자료가 커서 캐시하지 않음)"}`;
  const starNote = r.star.all ? `★ 필수 ${r.star.all - r.star.miss.length}/${r.star.all} 다룸${r.star.miss.length ? " · 못 다룸: " + r.star.miss.join(", ") : ""}` : "";
  const stats: Written["stats"] = {
    scriptS: tScript,
    buildMs: r.ms,
    inTok: (u.input || 0) + (u.cacheRead || 0) + (u.cacheWrite || 0),
    outTok: u.output || 0,
    cacheRead: u.cacheRead || 0,
    cacheWrite: u.cacheWrite || 0,
    retry,
    usd: u.usd || 0,
    model: call.model || "?",
    videoS: r.T,
    log: [...(fit.note ? [fit.note] : []), ...(call.plan ? [`첫 호출: 자료 캐시 ${call.plan.cache ? "함" : "안 함(커서)"} · 출력 상한 ${call.plan.maxTokens} · 최악 어림 $${Number(call.plan.estUsd).toFixed(4)}${call.plan.over ? " (입력만으로 예산에 가까움)" : ""} · 실제 $${call.usage.usd.toFixed(4)}`] : []), ...(retryNote ? [retryNote] : []), ...(starNote ? [starNote] : []), ...r.log],
    mock: call.mock,
  };
  return { picked, script, r, rawDbg, mock: call.mock, usd: u.usd || 0, model: call.model || "?", stats };
}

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
    const w = await writeScript(pages, o.picked, { alive, stage: (x) => setJob({ ...getJob()!, stage: x }) });
    if (!w) return null;
    const { script, r, rawDbg } = w;
    // 예산 때문에 뒤 쪽을 뺐으면 보낸 쪽만 남긴다
    if (w.picked.length < o.picked.length) for (const n of Object.keys(pages)) if (!w.picked.includes(+n)) delete pages[+n];
    const stats: MakeStats = { file: name, pages: w.picked, pickNote: o.pickNote, firstScreenS: tFirst, ...w.stats };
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
