// 모션 쇼츠 제작: 생각은 한 번, 연출은 싸게.
//   1) 계획 (단원에 한 번, 생각 켬): 한 단원을 여러 편으로 나누고 편마다 가장 쉬운 길과 단계를 정한다.
//   2) 대본 (편마다, 생각 끔): 계획한 단계를 장면 표기로 옮긴다. 지시문은 캐시된다.
//   3) 자동 점검: 엔진이 대본을 코드로 검사한다 (모델을 부르지 않는다).
//   4) 수리는 한 번만: 한 장면 안에서 끝나는 오류면 그 장면만, 아니면 전체를 다시 쓴다. 나아졌을 때만 받아들인다.
// 모델은 Sonnet 5.5로 고정한다 (이 가격과 속도에 맞춰 지시문을 다듬었고, 더 작은 모델은 설명의 질이 떨어졌다).
import {
  briefOf,
  checkCoverage,
  checkScript,
  checkSeries,
  cleanPatch,
  cleanPlan,
  cleanRaw,
  isLocal,
  parsePlan,
  patchUser,
  planToText,
  rewriteUser,
  usablePlan,
  withLedger,
  type Checked,
  type SeriesPlan,
} from "../../film/plan";
import { applyPatch, toText } from "../../film/script";
import { FILM_LIMITS, type FilmPlanRequest, type FilmPlanResult, type FilmQuizResult, type FilmShortResult } from "../../film/types";
import type { StreamEvent, Usage } from "../../schema";
import { AiError, callText, sumUsage } from "../claude";
import { PLANNER_PROMPT, QUIZ_PROMPT, WRITER_PROMPT } from "./prompts";
import { quizLines } from "../../film/script";
// v2 (FILM_V2): 아래 runInventory / runMap / runShortV2 가 쓴다
import { checkInventory, linesFor, parseLedger } from "../../film/ledger";
import { lowerBase, splitStudy } from "../../film/script";
import type { FilmInventoryRequest, FilmInventoryResult, FilmMapRequest, FilmMapResult, FilmShort2Result } from "../../film/types";
import { findModel } from "../../models";
import { INVENTORY_PROMPT, MAP_PROMPT, inventoryUser, mapUser, seriesBlock, writerSystem, writerUser } from "./prompts2";
import type { Short2Parsed } from "./request";

export const FILM_MODEL = "claude-sonnet-5-5";

type Send = (ev: StreamEvent<unknown>) => void;
const secsSince = (t0: number) => Math.round((Date.now() - t0) / 100) / 10;

/** 계획이 흘러나오는 동안 지금까지 정해진 편 제목 */
export const titlesIn = (text: string): string[] => (text.match(/^SHORT\s+\d+\s*\|\s*[^|\n]+/gm) || []).map((l) => l.replace(/^SHORT\s+\d+\s*\|\s*/, "").trim());

export async function runPlan(req: FilmPlanRequest, send: Send, signal: AbortSignal): Promise<{ data: FilmPlanResult; usage: Usage }> {
  const t0 = Date.now();
  let user = req.topic ? `주제: ${req.topic}\n` : "";
  user += req.source ? `\n학생이 올린 자료입니다.\n<자료>\n${req.source}\n</자료>\n` : "\n자료는 없습니다. 이 주제를 처음 배우는 대학생을 위해 계획하세요.\n";
  if (req.images?.length)
    user += `\n학생이 사진 ${req.images.length}장(교재나 필기 사진, 그림)도 올렸습니다. 위에 붙은 순서대로 사진1, 사진2…입니다. 사진 속 글과 그림, 표, 식을 자료로 읽어 계획하고, src에는 쪽 번호 대신 "사진1", "사진2-3"처럼 사진 번호를 적으세요.\n`;
  user += `\n이번에는 자료의 앞부분부터 차례로 최대 ${req.max}편까지만 계획하세요. 한 편의 밀도는 그대로 한 편에 한 가지 생각이고, ${req.max}편에 다 담지 못한 뒤쪽 내용은 계획하지 않습니다.\n`;

  send({ type: "status", message: "자료를 읽고 교재 순서대로 개념을 나누는 중" });
  let shown = 0;
  const r = await callText({
    model: FILM_MODEL,
    effort: "medium",
    system: PLANNER_PROMPT,
    user,
    images: req.images,
    think: true,
    maxTokens: 40000,
    deadlineMs: 270_000,
    signal,
    onText: (text) => {
      const titles = titlesIn(text);
      if (titles.length === shown) return;
      shown = titles.length;
      send({ type: "found", terms: titles });
    },
  });

  const all = parsePlan(cleanPlan(r.text));
  const plan = usablePlan(all);
  plan.shorts = plan.shorts.slice(0, req.max);
  if (!plan.series || !plan.shorts.length) throw new AiError("계획을 끝까지 받지 못했어요. 자료를 조금 줄이거나 다시 눌러 주세요", "BAD_OUTPUT", 502, r.usage);
  return {
    data: { planText: planToText(plan), shorts: plan.shorts.length, cut: r.truncated || plan.shorts.length < Math.min(all.shorts.length, req.max), secs: secsSince(t0), model: r.model },
    usage: r.usage,
  };
}

export async function runShort(plan: SeriesPlan, k: number, send: Send, signal: AbortSignal): Promise<{ data: FilmShortResult; usage: Usage }> {
  const t0 = Date.now();
  const brief = briefOf(plan, k);
  const MIN = FILM_LIMITS.minScenes;
  const errors = (c: Checked) => c.errs.length;

  /** 대본이 흘러나오는 동안 몇 번째 장면을 쓰는지 알린다 */
  const counter = () => {
    let shown = 0;
    return (text: string) => {
      const n = (text.match(/^#\d+/gm) || []).length;
      if (n === shown) return;
      shown = n;
      send({ type: "status", message: `장면 ${n}개째 쓰는 중` });
    };
  };
  const write = (user: string, maxTokens: number, onText?: (text: string) => void) =>
    callText({ model: FILM_MODEL, effort: "medium", system: WRITER_PROMPT, user, think: false, maxTokens, deadlineMs: 110_000, signal, onText });

  send({ type: "status", message: "계획한 순서대로 대본을 쓰기 시작하는 중" });
  const r1 = await write(brief.user, 8000, counter());
  const raw1 = cleanRaw(r1.text);
  let best = checkScript(raw1, brief);
  let usage = r1.usage;
  let calls = 1;
  let fix: FilmShortResult["fix"] = "";
  let model = r1.model;

  try {
    if (best.scenes >= MIN && isLocal(best.errs)) {
      send({ type: "status", message: "자동 점검에서 걸린 장면만 고치는 중" });
      const r2 = await write(patchUser(brief.user, best.script, best.errs, raw1), 4000);
      usage = sumUsage(usage, r2.usage);
      calls = 2;
      const merged = applyPatch(best.script, cleanPatch(r2.text));
      const c2 = checkScript(toText(merged.script), brief);
      const bad2 = errors(c2) + merged.issues.filter((i) => i.level === "error").length;
      if (merged.changed.length && c2.scenes >= MIN && bad2 < errors(best)) {
        best = c2;
        fix = "patch";
        model = r2.model;
      }
    } else if (errors(best) || best.scenes < MIN) {
      send({ type: "status", message: "자동 점검에서 걸린 곳을 고쳐 다시 쓰는 중" });
      const r2 = await write(rewriteUser(brief.user, raw1, best.errs), 8000, counter());
      usage = sumUsage(usage, r2.usage);
      calls = 2;
      const c2 = checkScript(cleanRaw(r2.text), brief);
      if (c2.scenes >= MIN && (best.scenes < MIN || errors(c2) <= errors(best))) {
        best = c2;
        fix = "rewrite";
        model = r2.model;
      }
    }
  } catch (e) {
    // 수리가 실패해도 볼 수 있는 첫 대본이 있으면 그것을 돌려준다. 취소는 그대로 올린다.
    if (!(e instanceof AiError) || e.code === "CANCELLED" || best.scenes < MIN) throw e;
  }

  if (best.scenes < 2) throw new AiError("받은 대본을 읽지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502, usage);
  return {
    data: { raw: best.raw, scenes: best.scenes, dur: Math.round(best.dur * 10) / 10, errs: errors(best), calls, fix, secs: secsSince(t0), model },
    usage,
  };
}

/** 같은 범위 새 문제: 계획의 고른 편으로 확인 문제를 더 낸다 (영상 없이, 생각 없이 한 번). 이미 낸 문제는 겹치지 않게 함께 보낸다. */
export async function runQuiz(plan: SeriesPlan, have: string[], ks: number[], n: number, send: Send, signal: AbortSignal): Promise<{ data: FilmQuizResult; usage: Usage }> {
  const t0 = Date.now();
  const user =
    `# The series plan\n${planToText(plan)}\n\n` +
    `# The questions the student has already seen\n${have.length ? have.map((q) => "- " + q).join("\n") : "(없음)"}\n\n` +
    `# The questions to write\n${n}개. 문제를 낼 편: ${ks.join(", ")}편 (계획의 SHORT 번호). 이 편들만 다루세요.\n`;
  send({ type: "status", message: "같은 범위에서 새 문제를 고르는 중" });
  let shown = 0;
  const r = await callText({
    model: FILM_MODEL,
    effort: "medium",
    system: QUIZ_PROMPT,
    user,
    think: false,
    maxTokens: 3000,
    deadlineMs: 90_000,
    signal,
    onText: (text) => {
      const c = (text.match(/^QUIZ\b/gm) || []).length;
      if (c === shown) return;
      shown = c;
      send({ type: "status", message: `새 문제 ${c}개째 쓰는 중` });
    },
  });
  const got = quizLines(r.text).filter((q) => ks.includes(q.k));
  if (!got.length) throw new AiError("새 문제를 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502, r.usage);
  const lines = r.text.split("\n").filter((l) => /^QUIZ\b/.test(l.trim())).map((l) => l.trim()).join("\n");
  return { data: { lines, n: got.length, secs: secsSince(t0), model: r.model }, usage: r.usage };
}

// ───────────── v2 (FILM_V2): 자료 목록 → 짧은 지도 → 편마다 대본+공부 (design-final §2.2, §2.3, §5.2) ─────────────
// v1 함수(runPlan, runShort, runQuiz)와 지시문(prompts.ts)은 그대로 둔다. 아래는 새 라우트(/inventory, /map, /short2)만 쓴다.

/** v2가 부르는 모델: env FILM_MODEL이 아는 Sonnet이면 그것, 아니면 Sonnet 5.5. Opus나 Haiku로는 절대 바뀌지 않는다. */
export function filmModel(): string {
  const env = (process.env.FILM_MODEL || "").trim();
  return env && /^claude-sonnet-/.test(env) && findModel(env) ? env : FILM_MODEL;
}

/** 한 편의 수리를 건너뛰는 첫 호출 비용 (USD). 첫 답이 이보다 비싸면 그대로 돌려준다 (§5.3 한 편 ≈ $0.044) */
export const SHORT_REPAIR_USD_CAP = 0.08;
/** 미리 만드는 편 하나의 예상 비용 (USD): 서버의 비용 상한 점검에 쓴다 (§5.3 marginal ≈ $0.046) */
export const SHORT_EST_USD = 0.046;
/** 자료 1쪽에 쓸 수 있는 돈 (USD): ₩1,000 / 30쪽 기준 (§5.3 hard guard) */
export const USD_PER_PAGE = 0.024;

/** 모델 답의 코드 울타리를 걷어 낸다 */
const unfence = (text: string): string =>
  String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !/^\s*```/.test(l))
    .join("\n");

const LEDGER_WORDS = /^(ITEM|FIG|SYMBOL|FORMULA|SKILL|EX|MIS|ERRATA|MENTION|BLANK)\b/;
/** 목록 답에서 목록 줄만 남긴다 */
const ledgerOnly = (text: string): string =>
  unfence(text)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => LEDGER_WORDS.test(l))
    .join("\n");

/** Stage A (§2.2): 약 10쪽 한 묶음의 목록. 생각 끔. 빠진 쪽·FIG·box가 있으면 그 묶음만 한 번 다시 돌린다. */
export async function runInventory(req: FilmInventoryRequest, send: Send, signal: AbortSignal): Promise<{ data: FilmInventoryResult; usage: Usage }> {
  const t0 = Date.now();
  const model = filmModel();
  const pages = req.pages.map((p) => p.n);
  const only = req.pages.filter((p) => p.kind !== "blank").map((p) => p.n);
  const opt = {
    pages: Math.max(...pages),
    only,
    figures: req.pages.filter((p) => p.kind === "figure").map((p) => p.n),
    blank: req.pages.filter((p) => p.kind === "blank").map((p) => p.n),
  };
  const user = inventoryUser(req);
  const range = pages.length > 1 ? `${pages[0]}–${pages[pages.length - 1]}쪽` : `${pages[0]}쪽`;
  const ask = (text: string, tag: string) => {
    let shown = 0;
    return callText({
      model,
      effort: "medium",
      system: [{ text: INVENTORY_PROMPT }],
      user: text,
      images: req.images,
      think: false,
      maxTokens: 12000,
      deadlineMs: 200_000,
      signal,
      tag,
      onText: (t) => {
        const n = (t.match(/^ITEM\s/gm) || []).length;
        if (n === shown) return;
        shown = n;
        send({ type: "status", message: `${range}에서 개념 ${n}개째 찾는 중` });
      },
    });
  };

  send({ type: "status", message: `${range}을 읽고 빠짐없이 목록을 만드는 중` });
  const r1 = await ask(user, `inventory p${pages[0]}-${pages[pages.length - 1]}`);
  let text = ledgerOnly(r1.text);
  let check = checkInventory(parseLedger(text), opt);
  let usage = r1.usage;
  let cut = r1.truncated;
  let lastModel = r1.model;
  const bad = (c: ReturnType<typeof checkInventory>) => c.issues.filter((i) => i.level === "error").length;

  if (!check.ok) {
    send({ type: "status", message: `${range}에서 빠진 쪽을 다시 읽는 중` });
    const miss = check.issues.filter((i) => i.level === "error").map((i) => `- ${i.msg}`).join("\n");
    try {
      const r2 = await ask(`${user}\n지난번 목록에서 빠진 것이 있었습니다. 이 묶음 전체를 다시 쓰되 아래를 꼭 채우세요.\n${miss}\n`, `inventory-retry p${pages[0]}-${pages[pages.length - 1]}`);
      usage = sumUsage(usage, r2.usage);
      const text2 = ledgerOnly(r2.text);
      const c2 = checkInventory(parseLedger(text2), opt);
      if (bad(c2) < bad(check)) {
        text = text2;
        check = c2;
        cut = r2.truncated;
        lastModel = r2.model;
      }
    } catch (e) {
      // 다시 읽기가 실패해도 첫 목록이 있으면 그것을 돌려준다. 취소는 그대로 올린다.
      if (!(e instanceof AiError) || e.code === "CANCELLED" || !text) throw e;
    }
  }
  if (!/^(ITEM|BLANK|MENTION)\s/m.test(text)) throw new AiError("이 쪽들의 목록을 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502, usage);
  return { data: { ledgerText: text + "\n", pages, cut, secs: secsSince(t0), model: lastModel }, usage };
}

const PLAN_WORDS = /^(SERIES|AFTER|LOOK|ACCENT|BASE|SHORT|SYNTH|TERM|EXAMSTYLE|APPENDIX)\b/;
/** 지도는 20편까지 (§2.3: 4–20) */
const MAP_MAX = 20;

/** Stage B (§2.3): 시리즈 블록 → 짧은 지도. 생각은 effort low로 켠다 (MAP_THINK=0이면 끈다).
 *  흘러나오는 동안 다 쓴 계획 줄을 delta로 보낸다 (이어 붙이면 지금까지의 계획: 편 1·2를 먼저 시작할 수 있다). */
export async function runMap(req: FilmMapRequest, send: Send, signal: AbortSignal): Promise<{ data: FilmMapResult; usage: Usage }> {
  const t0 = Date.now();
  const think = process.env.MAP_THINK !== "0";
  const model = filmModel();
  send({ type: "status", message: "목록을 보고 편을 나누는 중" });
  let shown = 0;
  let sent = 0;
  const ask = (user: string, tag: string, stream: boolean, deadlineMs = 240_000) =>
    callText({
      model,
      effort: "low",
      system: [{ text: MAP_PROMPT }],
      user,
      think,
      maxTokens: 24000,
      deadlineMs,
      signal,
      tag,
      onText: stream
        ? (text) => {
            const closed = unfence(text).split("\n").slice(0, -1);
            if (closed.length > sent) {
              const fresh = closed.slice(sent).map((l) => l.trim()).filter((l) => PLAN_WORDS.test(l));
              sent = closed.length;
              if (fresh.length) send({ type: "delta", text: fresh.join("\n") + "\n" });
            }
            const titles = titlesIn(text);
            if (titles.length === shown) return;
            shown = titles.length;
            send({ type: "found", terms: titles });
          }
        : undefined,
    });
  const user = mapUser(req);
  const r = await ask(user, `map think=${think ? "low" : "off"}`, true);
  let usage = r.usage;
  let best = mapCheck(r.text, req.ledgerText);
  let truncated = r.truncated;
  let lastModel = r.model;
  if (!best.plan.series || !best.plan.shorts.length) throw new AiError("편 나누기를 끝까지 받지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502, usage);

  // 점검 C1(+빠진 ITEM), C3, C8, R3 (§2.4: 오류 → 한 번 고친다). 고친 지도가 더 나을 때만 받는다
  // 라우트는 300초까지라, 고칠 시간이 남았을 때만 (남은 시간 안에서) 고친다
  const left = 285_000 - (Date.now() - t0);
  if (best.errs.length && left < 60_000) console.warn("[film]", JSON.stringify({ tag: "map", warn: "coverage, no time to repair", errs: best.errs }));
  else if (best.errs.length) {
    send({ type: "status", message: "지도에서 빠진 개념을 채우는 중" });
    try {
      const fix = `${user}\n지난번 지도입니다.\n<지난 지도>\n${planToText(best.plan)}</지난 지도>\n\n이 지도에서 아래가 걸렸습니다. 지도 전체를 다시 쓰되 이미 있는 편의 번호·제목·순서는 되도록 그대로 두고, 아래를 고치세요.\n${best.errs.map((e) => `- ${e}`).join("\n")}\n`;
      const r2 = await ask(fix, "map-repair", false, left - 5_000);
      usage = sumUsage(usage, r2.usage);
      const c2 = mapCheck(r2.text, req.ledgerText);
      if (c2.plan.series && c2.plan.shorts.length && c2.errs.length < best.errs.length) {
        best = c2;
        truncated = r2.truncated;
        lastModel = r2.model;
      }
    } catch (e) {
      if (!(e instanceof AiError) || e.code === "CANCELLED") throw e;
    }
    if (best.errs.length) console.warn("[film]", JSON.stringify({ tag: "map", warn: "coverage", errs: best.errs }));
  }
  const plan = best.plan;
  return {
    data: { planText: planToText(plan), shorts: plan.shorts.length, cut: truncated || best.over > 0, secs: secsSince(t0), model: lastModel },
    usage,
  };
}

/** 지도 답을 읽어 쓸 수 있는 계획으로 만들고, 고칠 것(사람이 읽는 줄)을 모은다 */
function mapCheck(text: string, ledgerText: string): { plan: SeriesPlan; errs: string[]; over: number } {
  const all = parsePlan(cleanPlan(text));
  const plan = usablePlan(all);
  const over = Math.max(0, plan.shorts.length - MAP_MAX);
  plan.shorts = plan.shorts.slice(0, MAP_MAX);
  if (plan.synth) plan.synth = plan.synth.map((y) => (y.short > MAP_MAX ? { ...y, short: 0 } : y));
  const errs: string[] = [];
  if (!plan.series || !plan.shorts.length) return { plan, errs, over };
  if (over) errs.push(`편이 ${MAP_MAX + over}편입니다. ${MAP_MAX}편까지만 받습니다: 편을 합치지 말고, 덜 중요한 ITEM을 APPENDIX로 보내 ${MAP_MAX}편 안에 맞추세요.`);
  const withL = withLedger(plan, ledgerText);
  const cov = checkCoverage(withL);
  for (const i of cov.issues) if (i.level === "error" && i.code !== "C2") errs.push(i.msg);
  for (const i of checkSeries(withL)) if (i.level === "error") errs.push(i.msg);
  // 핵심이 아닌 ITEM도 95% 이상 (§6.2): 넘게 빠졌으면 고칠 것에 넣는다
  const minor = cov.uncovered.filter((x) => !x.vital);
  if (cov.stats.items && cov.stats.items - cov.uncovered.length < 0.95 * cov.stats.items && minor.length)
    errs.push(`핵심이 아닌 ITEM ${minor.length}개가 어느 편에도, APPENDIX에도 없습니다: ${minor.slice(0, 40).map((x) => x.id).join(", ")}. 가까운 편의 covers=에 넣거나 APPENDIX로 보내세요.`);
  return { plan, errs, over };
}

/** 계획 표기에서 k편의 SHORT 줄 그대로 (없으면 계획에서 다시 쓴다) */
function shortLineOf(planText: string, plan: SeriesPlan, k: number): string {
  const line = planText.split("\n").find((l) => new RegExp(`^\\s*SHORT\\s+${k}\\s*\\|`).test(l));
  if (line) return line.trim();
  const one: SeriesPlan = { ...plan, shorts: [plan.shorts[k - 1]] };
  return (planToText(one).split("\n").find((l) => /^SHORT\s/.test(l)) || `SHORT ${k} | ${plan.shorts[k - 1].title}`).trim();
}

/** Stage C (§5.2): 한 편의 장면과 "=== STUDY" 공부 줄을 한 번에. 생각 끔.
 *  캐시: 지시문 두 덩어리(규칙, 예시 묶음) + 사용자 첫 덩어리(시리즈 블록). 그 뒤 캐시하지 않는 브리프·원문·그림 쪽 사진.
 *  자동 점검에 걸리면 runShort처럼 한 번만 고친다 (걸린 장면만 또는 전체). 첫 답이 SHORT_REPAIR_USD_CAP보다 비싸면 고치지 않는다. */
export async function runShortV2(req: Short2Parsed, send: Send, signal: AbortSignal): Promise<{ data: FilmShort2Result; usage: Usage }> {
  const t0 = Date.now();
  const { plan, k } = req;
  const L = plan.ledger;
  if (!L) throw new AiError("자료 목록이 없어요. 처음부터 다시 만들어 주세요", "BAD_REQUEST", 400);
  const s = plan.shorts[k - 1];
  const brief = briefOf(plan, k, req.src);
  const MIN = FILM_LIMITS.minScenes;
  const errors = (c: Checked) => c.errs.length;
  const baseRaw = s.base ? (plan.bases || []).find((b) => b.id === s.base)?.raw : undefined;
  const user = writerUser({
    k,
    total: plan.shorts.length,
    series: plan.series,
    shortLine: shortLineOf(req.planText, plan, k),
    base: baseRaw ? [baseRaw, ...lowerBase(baseRaw)].join("\n") : undefined,
    items: linesFor(L, s.covers || []).join("\n"),
    synth: (plan.synth || []).filter((y) => y.short === k).map((y) => y.raw),
    prev: plan.shorts.slice(0, k - 1).map((x) => x.title),
    next: plan.shorts[k]?.title,
    src: req.src,
    image: req.images.length > 0,
    images: req.images.map((im) => im.p),
  });
  const system = writerSystem({ ttl: process.env.FILM_CACHE_TTL === "1h" ? "1h" : "5m" });
  const cached = { text: seriesBlock(req.ledgerText) };
  const model = filmModel();

  const counter = () => {
    let shown = 0;
    let study = false;
    return (text: string) => {
      if (!study && /^[ \t]*===\s*STUDY\b/m.test(text)) {
        study = true;
        send({ type: "status", message: "장면을 다 쓰고 공부 문제를 쓰는 중" });
        return;
      }
      const n = (text.match(/^#\d+/gm) || []).length;
      if (study || n === shown) return;
      shown = n;
      send({ type: "status", message: `장면 ${n}개째 쓰는 중` });
    };
  };
  const write = (text: string, maxTokens: number, tag: string, onText?: (t: string) => void) =>
    callText({ model, effort: "medium", system, cached, user: text, images: req.images, think: false, maxTokens, deadlineMs: 150_000, signal, tag, onText });

  send({ type: "status", message: "계획한 그림으로 대본을 쓰기 시작하는 중" });
  const r1 = await write(user, 12000, `short2 k=${k}`, counter());
  if (k > 1 && r1.usage.cacheRead === 0) console.warn("[film]", JSON.stringify({ tag: `short2 k=${k}`, warn: "cache_read_input_tokens=0: 캐시가 맞지 않았어요" }));
  const raw1 = cleanRaw(r1.text);
  let best = checkScript(raw1, brief);
  let usage = r1.usage;
  let calls = 1;
  let fix: FilmShortResult["fix"] = "";
  let lastModel = r1.model;
  // 캐시를 처음 쓰는 몫(1–3편이 캐시가 데워지기 전에 함께 시작한다)은 이 편의 비용이 아니다: 그 몫을 빼고 견준다
  const mInfo = findModel(r1.model) || findModel(model);
  const warmUsd = mInfo ? (r1.usage.cacheWrite * mInfo.cacheWritePerM) / 1_000_000 : 0;
  const canFix = Math.max(0, r1.usage.usd - warmUsd) <= SHORT_REPAIR_USD_CAP;

  try {
    if (canFix && best.scenes >= MIN && isLocal(best.errs)) {
      send({ type: "status", message: "자동 점검에서 걸린 장면만 고치는 중" });
      const r2 = await write(patchUser(user, best.script, best.errs, raw1), 4000, `short2-patch k=${k}`);
      usage = sumUsage(usage, r2.usage);
      calls = 2;
      const merged = applyPatch(best.script, cleanPatch(r2.text));
      const c2 = checkScript(toText(merged.script), brief);
      const bad2 = errors(c2) + merged.issues.filter((i) => i.level === "error").length;
      if (merged.changed.length && c2.scenes >= MIN && bad2 < errors(best)) {
        best = c2;
        fix = "patch";
        lastModel = r2.model;
      }
    } else if (canFix && (errors(best) || best.scenes < MIN)) {
      send({ type: "status", message: "자동 점검에서 걸린 곳을 고쳐 다시 쓰는 중" });
      const r2 = await write(rewriteUser(user, raw1, best.errs), 12000, `short2-rewrite k=${k}`, counter());
      usage = sumUsage(usage, r2.usage);
      calls = 2;
      const c2 = checkScript(cleanRaw(r2.text), brief);
      if (c2.scenes >= MIN && (best.scenes < MIN || errors(c2) <= errors(best))) {
        best = c2;
        fix = "rewrite";
        lastModel = r2.model;
      }
    }
  } catch (e) {
    if (!(e instanceof AiError) || e.code === "CANCELLED" || best.scenes < MIN) throw e;
  }

  if (best.scenes < 2) throw new AiError("받은 대본을 읽지 못했어요. 다시 눌러 주세요", "BAD_OUTPUT", 502, usage);
  const parts = splitStudy(best.raw);
  return {
    data: {
      raw: parts.scenes.trimEnd() + "\n",
      study: parts.study.trim() ? parts.study.trim() + "\n" : "",
      scenes: best.scenes,
      dur: Math.round(best.dur * 10) / 10,
      errs: errors(best),
      calls,
      fix,
      secs: secsSince(t0),
      model: lastModel,
    },
    usage,
  };
}
