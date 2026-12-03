// v2 (FILM_V2) 지시문: 자료 목록(inventory) → 짧은 지도(map) → 편마다 대본 + 공부 줄(writer). 서버에서만 쓴다.
// design-final §1.2 (kits, routing), §1.7 (variety), §1.8 (exemplars), §2.2 (INVENTORY), §2.3 (MAP), §3.2 (STUDY), §5.2 (cache layout).
// v1 지시문(prompts.ts)은 그대로 둔다: FILM_V2가 꺼져 있으면 이 파일은 쓰이지 않는다.
// 표기를 고치면 scripts/kits-lint.mjs 로 예시 대본(kits/*.ts)이 여전히 맞는지 확인할 것.
//
// Cache layout of the writer call (§5.2), 3 of the 4 breakpoints:
//   system block 1  WRITER_RULES                       (5 min)
//   system block 2  KIT_BANK: kit reference + 7 gold    (1 h on demo day, 5 min otherwise)
//   user block 1    seriesBlock(ledgerText)            (5 min)
//   user block 2    writerUser(...)                    (not cached: the brief, BASE, covered ITEMs, src text, fig image)
import type { FilmInventoryRequest, FilmMapRequest } from "../../film/types";
import { parseLedger } from "../../film/ledger";
import { KITS, type Kit, type KitName } from "./kits";

export type { Kit, KitName } from "./kits";

/** One system block for the multi-block cached call (lib/server/claude.ts takes string | SystemBlock[]). */
export interface SystemBlock {
  text: string;
  ttl?: "5m" | "1h";
}

// ───────────────────────────── shared pieces ─────────────────────────────

/** The routing table (§1.2), shared by the Map and the writer. A routing-mandated kit is never traded away for variety. */
export const ROUTING = `continuous quantity over time (inventory level, balance)          → saw or curve   (never bars)
cost/value vs a decision variable, with a best point               → curve + pmin
price/rate that jumps at thresholds                                → step
option payoff / profit                                             → payoff
formula, derivation, substitution                                  → eq (may share a scene with a plot)
material has a FIG for this idea                                   → redraw: same axes, same shape, real numbers
≤6 categorical amounts                                             → chart (flat bars)
A vs B on dimensions                                               → table
ordered steps / algorithm                                          → flow
classification into 2 groups                                       → sort
equivalence of two bundles                                         → scale
k out of n                                                         → dots
branching cases / periods                                          → tree
who pays whom                                                      → send`;

/** Kits whose picture is a plot (lint kit: at least one pfn, psaw or pstep). */
export const PLOT_KITS: readonly string[] = ["saw", "curve", "step", "payoff"];
/** Every pic= the Map may write. */
export const PICS: readonly string[] = ["saw", "curve", "step", "payoff", "eq", "chart", "table", "flow", "sort", "scale", "dots", "case", "numline", "tree", "send"];
export const ARCS: readonly string[] = ["picture", "derive", "worked", "duel", "compare"];
export const LAYS: readonly string[] = ["full", "split-eq", "split-table", "stack2"];
/** Skins the Map may name in LOOK / ACCENT (lib/film/skins.ts). */
export const LOOKS: readonly string[] = ["paper", "ink", "note", "night", "blueprint", "pop"];

/** The subject line the prompts show: a file name ("9강.pdf") loses its extension and underscores. */
export function topicOf(topic?: string): string {
  return String(topic || "").replace(/\.(pdf|pptx?|docx?|hwp|txt|md)$/i, "").replace(/_/g, " ").trim();
}

// ───────────────────────────── Stage A: inventory ─────────────────────────────

export const INVENTORY_PROMPT = `You make the complete exam inventory of one chunk of a student's course material (lecture slides, a textbook chapter, notes). Later steps plan and stage study shorts from your inventory alone and never see the material again, so anything you leave out is lost to the student, and anything you misread is taught wrong. Be complete before you are brief.

You receive the text of the chunk's pages, each marked [p.N], and images of the pages whose text could not be extracted (figures, and formula pages whose characters came out garbled). Read the images as carefully as the text: a figure page with no text is often the most important page of the deck. Two earlier pages may come as context only: do not list them.

Write plain lines in exactly these forms, nothing else (no headings, no commentary, no code fence). Never write "|" inside a field.

ITEM id | p.N | kind=… | w=… | [vital |] what the material says, in its own terms and numbers | why=the reason, when the material states a conclusion | box=x0,y0,x1,y1
FIG p.N | kind=saw|curve|step|payoff|bar|tree|flow|table|other | axes=x name / y name | lines=name:shape;name:shape | min=what the figure's special point is, or -
SYMBOL S=meaning[unit]; D=meaning[unit]; C_{i}=meaning of the indexed family[unit]; q_i=meaning[unit] unsure
FORMULA itemId | the formula in expression form | 1 first step in plain words | 2 … | 3 …
SKILL itemId | forward | inverse(…) | statics(…) | nonopt(…)
EX itemId | p.N(-M) | name=value; name=value | ans: name=value; name=value | decision=what one should do, in one phrase (only when the example ends in a choice)
MIS M-id | p.N | the wrong idea a student really has | why it is wrong, with the material's numbers | the right idea
ERRATA p.N | what the slide says | the correct reading | how quizzes must treat it
MENTION itemId | p.N | a topic the material only names, with no method (say "언급만")
BLANK p.N | 빈 쪽, 표지, 목차 or 간지

Rules
- Every page of the chunk gets at least one ITEM, or a MENTION or BLANK line. A title, contents or section-divider page gets "BLANK p.N | 표지" (or 목차, 간지). A page you cannot read at all gets "ITEM … | kind=caveat | … | 원문 이미지 필요".
- A slide repeated on the next page (the same content, or a build-up that adds a line) is one ITEM with both pages (p.4-5), never two ITEMs.
- kind is one of def | list | formula | figure | example | step | mechanism | case | process | table | caveat. A list gives one ITEM per element; a table gives one ITEM per row; a multi-step procedure gives one ITEM per step (kind=step).
- w (weight) follows kind: 2 for step, formula, example; 1.5 for def, figure, mechanism; 1 for case, process, table row; 0.5 for a list element or caveat. The planner sizes the series from these weights, so never raise them.
- vital: every def, formula, figure, example and step, plus any claim on a summary, key-point or goal page (요약, Key Point, 목표). A slide that lists several short definitions (a glossary, the parts of a system) gives one ITEM per element with kind=list, not def, and only the list's first ITEM is vital.
- Keep the material's modality and grouping in the ITEM text: "may", "can", "tends to" stay "~할 수 있다", "경향이 있다" (never add 아예, 항상); an element listed under a heading names its heading (직무 경험 4: Promotion (Vertical Assignments)). A def ITEM gives the defining clause in the material's own terms, translated closely, not a paraphrase.
- why= is required on every conclusion the material states without its reason ("cycle inventory is Q/2", "the minimum is where the two costs meet", "big firms hold relatively less stock"). Write the reason a good teacher would give, in plain Korean, using the material's model only. If a claim holds only inside this model, say so in why= ("이 모형에서만").
- box= is the item's region on its page, normalised 0..1 from the top-left (x0,y0,x1,y1). Every vital ITEM has one; estimate from the text order when you have no image.
- Every figure page gets a FIG line describing the drawing exactly: the axes, each line's shape (linear, hyperbola, flat, saw, step, U), and its special point. Do not invent marks the figure lacks (if the average line is missing, say so in the ITEM).
- SYMBOL lists every symbol the chunk uses with its unit in brackets, as specific as the material allows ([개/년] when it works per year, not [개/기간]). An indexed family is written once with {i}: C_{i}=구간 i 단가[$/개]. Q^* is the optimum of Q. If a subscript is unreadable (q_i vs Q_i), write the word unsure after the unit: q_i=구간 i 시작 수량[개] unsure.
- FORMULA: the formula as an expression (sqrt(2*D*S/(h*C)), D/Q*S, max(Q,q_2)), then numbered plain-language steps that show where it comes from. When the material gives no derivation, supply the shortest honest one (often: one more unit adds this cost and removes that one; stop where they balance). Never claim that two curves crossing is the minimum in general: it is true only for shapes like a/Q + bQ, and the reason is the balance of the marginal costs.
- SKILL names the exam moves the formula supports: forward (compute it), inverse (find an input from the result), statics (what happens when one input changes k-fold), nonopt (the cost at a non-optimal choice).
- EX: every worked example, with all inputs, then ans: with every result. decision= only when the example ends in a choice (how much to order, which option wins); a descriptive example (a flow time, a ratio) has none. When the slide stops before the answer or the decision, compute them and add "(슬라이드에 없음)". Recompute every number; keep the material's rounding.
- MIS: the misconceptions an exam would set traps for (Q vs Q/2, a forgotten factor 2, monthly vs annual units, h vs H, linear vs square-root scaling, min vs max, a skipped case, crossing = minimum). Give each an id M-short-name.
- ERRATA: a slide that is wrong or misleading (a wrong formula label, a mislabeled axis, "주기" for a frequency, a bound written the wrong way). Give the correct reading; quizzes will use it.
- Korean for all meanings and explanations; keep the material's own terms and symbols exactly. No numbering, bullets or bold in front of the lines.`;

/** The text part of one inventory chunk's user message (the page images go beside it as image blocks, in page order). */
export function inventoryUser(req: FilmInventoryRequest): string {
  const imgs = (req.images || []).map((i) => i.p).sort((a, b) => a - b);
  const pages = req.pages.map((p) => p.n);
  const topic = topicOf(req.topic);
  let s = topic ? `과목·주제: ${topic}\n` : "";
  s += `이 묶음의 쪽: ${pages.join(", ")}. 이 쪽들만 목록에 넣으세요.\n`;
  if (imgs.length) s += `사진으로 보내는 쪽 (글자를 뽑지 못한 그림·수식 쪽): ${imgs.join(", ")}.\n`;
  if (req.context) s += `\n앞 쪽 (맥락만, 목록에 넣지 않음)\n<맥락>\n${req.context}\n</맥락>\n`;
  s += "\n<자료>\n";
  for (const p of req.pages) {
    if (p.kind === "blank") s += `[p.${p.n}] (빈 쪽)\n`;
    else if (p.text && p.text.trim()) s += (p.text.startsWith(`[p.${p.n}]`) ? p.text : `[p.${p.n}]\n${p.text}`) + "\n";
    else s += `[p.${p.n}] (글자 없음: 사진을 보세요)\n`;
  }
  s += "</자료>\n";
  // chunks run in parallel and are merged later, so ITEM ids must not collide between chunks
  s += "\nITEM id는 쪽 번호로 지으세요: p.15의 항목은 i15a, i15b, i15c… (다른 묶음과 겹치지 않게). FORMULA·SKILL·EX·MENTION도 같은 id를 씁니다.\n";
  return s;
}

// ───────────────────────────── Stage B: compact Map ─────────────────────────────

export const MAP_PROMPT = `You plan a series of Korean study shorts from the exam inventory of a student's course material. Each short is a silent 40 to 60 second motion graphic on a phone that teaches one idea to a student who will sit a university final on it. A writer stages each short later; it sees your SHORT line, the inventory lines it covers and the source pages, so your job is the order, the cut, the picture and the coverage, not the wording.

The inventory (the series block) has ITEM lines (id, page, kind, weight w, vital, text, why=), FIG lines for figure pages, SYMBOL, FORMULA, SKILL, EX (worked examples with ans and decision), MIS (misconceptions), ERRATA (slide errors), MENTION and BLANK.

Write plain lines in exactly this form, nothing else:

SERIES 시리즈 제목 (학생이 누를 만한 질문이나 작은 수수께끼)
AFTER 다 보고 나면 할 수 있는 것 두 가지, " / "로 나누고 각각 "~하기"로 끝
LOOK skin | 한 줄 이유
ACCENT skin
BASE b1 plot xr=a..b yr=a..b xl="x 이름" yl="y 이름" fns=oc:"expr in x";hc:"expr in x";mc:flat 6000000;tc:oc+hc
SHORT 1 | 제목 | pic=… | arc=… | lay=… | base=b1 | fig=p.N | open=p.N | covers=i1,i2 | src=3-5 | idea=이 편이 가르치는 생각 한 문장
SYNTH S1 | 비교할 두 방법 | itemId,itemId | 두 방법의 핵심 숫자 비교 → SHORT n
TERM 용어 | 쉬운 말 한 줄
EXAMSTYLE num=0.5 case=0.2 order=0.1 mcq=0.2
APPENDIX itemId | 왜 영상에서 빼는지 (글 카드)

How to plan
1. Size by weight. The user message gives the total weight of the vital ITEMs and the number of shorts that weight asks for (about 5 weight per short, 4 to 20 shorts). Use that number unless the material clearly needs one or two more. Never squeeze: a short carries one idea and at most one multi-step procedure. A procedure with four or more steps is split (structure and picture first; then the cases; then the final comparison).
2. Order follows the material, front to back. An idea that leans on something taught later gets a small bridging short just before it. The first short starts from a concrete situation.
3. Coverage is the point. Every vital ITEM appears in exactly one short's covers= (the short that teaches it), or in an APPENDIX line with the reason it cannot be a short. Every FIG page appears in some short's fig=. Every EX is covered by the short that teaches its method. MENTION items are not planned (at most an APPENDIX card). Nothing is dropped for being "a side remark": if the inventory lists it, the exam may ask it.
4. Choose pic= by the shape of the idea, from this routing table, never by habit:
${ROUTING}
   pic is one of ${PICS.join(" | ")}. A short whose idea is continuous over time, a cost against a decision, a jump at thresholds, or a formula keeps its routed kit even when that repeats a kit. For finance and accounting ideas use the same table: a balance over time is a saw or curve, a payoff is payoff, a few category amounts are chart.
5. fig=p.N on every short that redraws a figure page: the writer redraws the figure with the same axes and the same shape, with real numbers. A short with fig= uses a plot kit, table, flow or sort, never bars (except pic=chart).
6. open=p.N starts the short from the real page (zoom to the item, then the redraw grows from it). Use it only on a short with fig= or one that introduces a vital FORMULA, and on at most every other short.
7. BASE: when several shorts work on the same graph (a cost curve that later gains its optimum, a zoom, a wall, a second regime), declare it once as BASE with its axes and functions and put base= on each of those shorts. They will show one graph evolving instead of new pictures; the writer copies the BASE lines exactly. A second regime of the same graph (a discount with jumps) gets its own BASE b2. The forms of fns= (separated by ";"):
   id:"expr in x"            a curve over the whole x axis, with the material's numbers (12000*4000/x)
   id:"expr in x"@a..b       a piece drawn only for a ≤ x ≤ b (@10000.. is open to the right). In a step BASE every price's total is a piece over its own bracket (t0:"…"@0..4999; t1:"…"@5000..9999; t2:"…"@10000..), so its lowest point is one the price allows
   id:flat 6000000           a constant (a cost that does not depend on x); when it lies outside yr it is drawn above a ≈ break with its true value
   id:id+id                  the sum of earlier lines
   The first letter of an id gives the line its colour: o or s orange (the cost that falls as x grows), h blue (the cost that grows), t ink (a total), m grey (a constant), anything else purple. Choose yr so that every curve stays inside it for most of the x range.
8. SYNTH: for every pair of parallel methods in the inventory (two models of the same decision, two kinds of discount, two staircases), write one SYNTH line with the key numbers of both and the short that compares them (a compare or duel short, or the last segment of the later one).
9. arc= is how the short walks: picture (one picture grows to the point), derive (reason first, then the formula), worked (a worked example from the EX numbers), duel (two choices side by side, one wins), compare (several options ranked). lay= is how the stage is split: full (one picture fills it), split-eq (picture above, formula below), split-table (picture above, table below), stack2 (two plots stacked on one x axis).
10. Variety without forcing it: the same pic at most twice in a row and in at most a third of the shorts (routed kits are exempt); at least 3 kits or 4 arcs in the series; never the same arc three times in a row; never the same lay three times in a row.
11. LOOK names one skin for the whole series (${LOOKS.join(", ")}) with a short reason; paper suits textbook graphs. ACCENT optionally names a second skin used only for duel and worked shorts.
12. Titles are questions a student would tap. idea= is one sentence, the reason included ("곧게 줄어서 평균은 절반이다", not "주기재고 설명").
13. src= is the page range the short draws on; the writer receives those pages' text.
14. EXAMSTYLE gives the mix of question kinds the material's exam favours: num (a computed answer), case (pick the case and compute), order (put steps in order), mcq. Formula-heavy material leans to num and case; list-heavy material to mcq and recall.
15. One SHORT per line, however long its covers= list is; idea= is one sentence; ids exactly as in the inventory; never "|" inside a field; no numbering, bullets or bold in front of the lines.`;

/** Σw of the vital ITEMs and the number of shorts it asks for (§2.3: ceil(Σw/5), clamped to 4..20). */
export function mapTarget(ledgerText: string): { weight: number; shorts: number; vital: number; items: number } {
  // the weight comes from kind (parseLedger), and a slide repeated on the next page with the same text counts once
  let weight = 0, vital = 0;
  const L = parseLedger(String(ledgerText || "")), seen = new Map<string, number>();
  for (const it of L.items) {
    if (!it.vital) continue;
    const key = it.text.replace(/\s+/g, "").toLowerCase();
    const at = seen.get(key);
    if (key && at != null && Math.abs(at - it.page) <= 1) continue;
    seen.set(key, it.page);
    weight += it.w;
    vital++;
  }
  return { weight, vital, items: L.items.length, shorts: Math.min(20, Math.max(4, Math.ceil(weight / 5))) };
}

/** The Map's user message: the series block and the size it asks for. */
export function mapUser(req: FilmMapRequest): string {
  const t = mapTarget(req.ledgerText);
  const topic = topicOf(req.topic);
  let s = topic ? `과목·주제: ${topic}\n` : "";
  s += `자료: ${req.pages}쪽. 핵심(vital) ITEM ${t.vital}개, 무게 합 ${t.weight}. 이 무게면 ${t.shorts}편이 알맞습니다.\n`;
  if (t.items > t.vital) s += `핵심이 아닌 ITEM ${t.items - t.vital}개(구성 요소, 사례, 표의 줄, 주의점)도 시험에 나옵니다: 그것을 다루는 편의 covers=에 함께 넣거나 APPENDIX로 보내세요.\n`;
  s += `\n<목록>\n${req.ledgerText}\n</목록>\n`;
  return s;
}

// ───────────────────────────── Stage C: writer (scenes + STUDY) ─────────────────────────────

export const WRITER_RULES = `You stage one Korean study short and write its study sheet. The short is a 9:16 motion graphic of about 40 to 60 seconds that a browser engine plays from your script, silent, on a phone. The viewer is a university student who will sit a final exam on this material and is meeting the idea for the first time. They read one short sentence at the top of the screen and watch the picture under it. After the short they open the study sheet you write under "=== STUDY": questions, an exam-style problem, and an "쉽게 풀어보기" explanation.

# What you receive
- The series block (cached, the same for every short): SYMBOL, FIG, FORMULA, SKILL, EX, MIS, ERRATA and the ITEM ledger of the whole material.
- The brief: this short's SHORT line from the Map (title, pic, arc, lay, base, fig, open, covers, src, idea), the ITEM lines it covers, its BASE line if any, any SYNTH line it carries, the text of its source pages, and the figure page image when fig= is set. It names the gold exemplar whose structure to follow.

# Teach, do not decorate
These decide whether the student passes. They come before everything else.
1. Every ITEM in covers= is taught: on screen, or in the study sheet when it does not fit the picture. Every why= of a covered ITEM becomes a scene or an EXPLAIN why/derive line. A conclusion is never stated without its reason: "주기재고는 Q/2" comes with "곧게 줄어서 평균은 처음과 끝의 한가운데".
2. A formula always gets: what each symbol means with its unit (EXPLAIN legend), where the formula comes from in everyday words (EXPLAIN derive, two lines or more), a worked example with the material's EX numbers (EXPLAIN example), and at least one computed question (QUIZ kind=num or a PROB).
3. Numbers come from the material: the EX lines, with their ans and decision. Never invent a fact, a rule or a number the inventory does not give. New practice numbers in QUIZ and PVAR are yours, kept realistic. Every expression you write in ans=, PSTEP, PICK and eq is evaluated by code, so it must be right.
4. ERRATA: when a covered page has an ERRATA line, teach the correct reading, and any question on that page uses it and names the slide's version in why=. Never mark the slide's wrong reading as a right answer.
5. Crossing is not the reason. "The minimum is where the two costs are equal" holds only for shapes like a/Q + bQ. Teach the real reason, the balance at the margin (one more unit adds this much of one cost and removes that much of the other; stop where they balance), and say that the equality is a property of this model.
6. Units: a quantity keeps one unit from start to end. When the material mixes periods (per month and per year), convert on screen or in a derive line.
7. Terms: everyday Korean first; the material's term is a name tag handed over after the idea is understood ("이걸 주기재고라고 불러요"), at most 3 new terms per short, spelled exactly as the material spells them.
8. Definitions in the material's words: for a def ITEM, a caption or a note on screen states the material's defining clause in its own key terms ("투자 뒤 상대가 계약을 다시 협상하려 해서"). A metaphor may follow it ("먼저 낸 쪽이 발목 잡혀요"), never replace it. A formula, inequality or rule a QUIZ tests (Value(FSHC) 지금 회사 > 다른 회사 = 0) is on screen (eq, note, table or caption), not only in EXPLAIN.
9. Both sides: when the idea is who does something (who pays, who bears the risk, who exercises, who gains), say why one side does not AND why the other does (who gets the return). When a premise seems to contradict the conclusion (a skill worth 0 elsewhere, yet the worker may still leave or ask for more pay), a STEP resolves it.
10. Keep the material's modality: where the material says may, can, tends to ("~할 수 있다", "경향이 있다"), you say the same. Never write 아예, 항상, 언제나, 늘, 반드시 in GOAL, a STEP, a caption, the ask or a right answer unless the material does. A remedy that reduces a risk "줄인다", it does not remove it.
11. Keep the material's grouping: when the material puts items under headings (Lateral: Rotation, Transfer / Vertical: Promotion), the screen and EXPLAIN table= use the same groups and names; never add, split or merge a category. Two items under one heading are told apart by the material's own difference.
12. Cover every point of a covered ITEM: a sub-point the picture leaves out (another way to get the skill, a third option, an exception) is named in EXPLAIN. An example or counter-example not in the material starts with "예를 들어" and adds no new figures as fact.
13. Exam forms: when a rule changes by case or region (ST ≤ K or ST > K, below or above a threshold), EXPLAIN table= gives it split by case with the expression in each cell, before any table at sample values. When the short teaches one side of a pair (buyer and seller, long and short, lender and borrower), give the other side's net result too, and the edge values the exam asks (break-even, largest gain, largest loss) in net terms, after what was paid or received. Never call a bound a loss or a gain without saying whether it is before or after the price paid (payoff or profit). A rule that looks wrong at first sight (acting at a net loss because a cost is already sunk) is stated with its reason.

# The path (STEP lines)
Write 5 to 8 STEP lines first: "STEP n the question in the viewer's head => the one thing the screen shows in answer". This is where a beginner is kept or lost.
- Each step answers the question the step before leaves behind; they connect with "그래서" or "그런데", never "그리고 또". One new thing per step.
- Purpose before method, reason before result: the observation that makes a result obvious comes before the result.
- Every number is given (GIVEN, or an earlier short's result shown again with its meaning) or computed inside a step from numbers already shown, one small calculation per step, at most 4 in a short. Say what each number is every time it appears.
- If a step makes the viewer ask "왜?", the next step answers exactly that.
- The first step is a concrete situation with something at stake; a later short's first step recalls in one line the result it builds on. The last step answers the title.
Then stage the steps as scenes. The viewer's one prediction (the ask) goes right before the step that reveals its answer.

# Staging rules
1. Follow the steps in order. A step becomes one scene, or two when it holds two things (a fact, then a calculation). Scenes follow from each other with "그래서" or "그런데".
2. Numbers are born on screen: given numbers appear with their meaning; every other number comes out of a calc, a plot op (pmin, a dot riding a line) or an eq step in front of the viewer, and appears nowhere before that.
3. One picture that grows: every scene adds one thing to it or changes one thing in it. Things stay where they first appeared. A thing keeps its meaning: a new quantity is a new object, never an old one relabelled; set is for a value that really changes (a lot size you try, a price moving, a dot sliding, a bar growing). A plot, table, scale or eq that carries the idea is on screen from the first or second scene to the end. Clearing the screen is for a real change of place, once in a short at most.
4. Purpose before method, reason before result, in the scenes as in the steps.
5. The ask is its own scene with no sentence, placed right before the scenes of the step that reveals its answer; everything it names is on screen already, so the viewer answers by looking. Exactly one ask per short.
6. Open with the concrete situation, never a definition. Close (END) with one sentence the viewer could repeat to a friend. Friendly 해요체, light humour welcome, never childish.

# Picture kits
The brief's pic= is the kit. Follow the structure of the named gold exemplar: its order of reveals, how its picture grows, how its STUDY section covers the idea. Never copy its words, ids or numbers. The routing table the Map used:
${ROUTING}
- A plot kit (saw, curve, step, payoff) draws a textbook graph with code-computed lines (plot ops below). Bars never stand in for a quantity that changes continuously.
- fig=p.N: redraw the figure: the same axes, the same shapes, in the same colours of meaning, with the material's real numbers, and add what the slide lacks (the average line, the optimum chip). No bars unless pic=chart.
- open=p.N: write "OPEN p.N to=<id>" in the header (item=<ITEM id> when the brief names one): the short starts from the real page and lands on <id>, which must be added in scene 1.
- base=b1: the brief gives the BASE plot and its lines already written as script lines (plot, pfn with any range=, pflat, psum); copy every one of them exactly (same ids, ops, functions, ranges, xr, yr, colours) in scene 1 and only add to them: set, pmark, pmark wall, dot, ptan, pmin, ptrace. A zoom is: set p xr=… yr=… note="확대".

# Layout (lay=)
- full: one picture fills the stage (a plot, a tree, icons). Calculations build under it and leave.
- split-eq: the picture above, the eq object in a row of its own below it. The eq's symbols are linked to the objects that show their values (link=), so substituting lights both.
- split-table: the picture (bars, a small plot or nodes) above, a table below that is revealed row by row (show=) as the picture changes.
- stack2: two plots stacked one above the other on the same x axis (a rate above, the total it causes below; before above, after below). Their xr and xt match so the eye reads straight down.

# Arc (arc=)
- picture: one picture grows to the point; the name tag comes last.
- derive: the reason in pictures and small calcs first, then the formula appears as the name of what was just done, then numbers go in.
- worked: a concrete example computed step by step; the general rule is read off the numbers.
- duel: two choices built side by side under the same rules; one wins and the scene says why.
- compare: several options ranked on one measure, then re-ranked when the hidden part is added.

# The look
- Few and bold: about six things on screen plus two or three tags; delete a tag when its scene is over. Captions (cap=) at most 8 characters; note and arrow tags at most 7.
- Colour is meaning: ink neutral; blue the hero, a gain; red only a loss or something wrong; yellow only the unknown and the one highlight; pale and grey quiet seconds. No green.
- Textbook plots ("textbook" on the plot line): white page, ink axes with arrowheads, axis names, at most 3 hues per plot besides ink and grey. Symbol colours are fixed for the whole series: c=Q purple for the decision quantity (a lot size, a count you choose), c=S orange for the cost that falls as the quantity grows (a fixed cost spread over more), c=H blue for the cost that grows with it, the total in ink with w=3, a constant cost grey with dash. The same symbol keeps its colour in the plot, in calcs and in the eq.
- Bars are flat ("bar … flat"): use them only for six or fewer categorical amounts (pic=chart), never on a time axis. A bar is written with its number.
- Captions on screen: the sentence at most 22 characters (not counting spaces) with one *key word*; on a scene with an eq, at most 2 lines of 22. Any number in the sentence is already on screen or computed in this scene, written as its object shows it (6,000원, 600만원, never 6000원).

# What you write
Plain text in exactly this order, nothing else (no JSON, no code fence, no commentary):

TITLE the brief's title
HOOK 3 or 4 chunks | of 7 characters at most | stating the mystery | ending in ? or !     (optional)
CARD the term taught (≤6 characters) | the highlighted first part | the rest   (the two parts together ≤14 characters)
GOAL one sentence the viewer can say after the short
PICTURE the one picture that stays on screen and what is added to it, in one line
OPEN p.N to=<id>                                   (only when the brief has open=)
CAST every id that takes a seat, in order of appearance, each with its type (id=type)
GRID the seating plan: ids row by row from the top, rows separated by "/", "-" an empty seat
TIME stage | stage | stage                         (only for a picture that runs left to right in time: a tree over periods)
GIVEN number=meaning; number=meaning
TERM term=plain meaning; term=plain meaning
PART k/n next=the next short's title
STEP 1 … => …
#1 s1 ref=p.N | the sentence with one *key word*
(scene lines)
#2 s2 hard ref=p.N | …
END one closing sentence
=== STUDY
(study lines)

- CAST lists everything that takes a seat (node box text num bar icon table plot scale dots eq page); arrows, notes, braces, calcs, signs and dots riding a line take no seat. GRID seats exactly the CAST ids: one id in a row sits in the middle, two left and right, three across; at most 3 seats a row. A plot, table, scale or eq takes a row of its own; each row is as tall as its tallest thing. The stage holds one plot (or table) plus one eq plus one row of small things (the nodes an eq links to): "GRID d s h / p / e" is the most a split-eq stage holds; the checker rejects things that overlap or leave the stage.
- 6 to 12 scenes (8 to 10 is usual). "#3 s2 hard ref=p.16 | 문장" is scene 3 showing step 2, a hard scene (it gets more time), drawn from page 16. Every scene with a calc, eq or pmin carries ref=. The engine sets all timing.
- GIVEN lists every number that is simply given, including counts above 2 and earlier shorts' results shown again. A number this short works out (an optimum, a total, a cutoff) is never in GIVEN and never typed into a table, label or caption before the scene that computes it: a table cell waits as "?" and is filled with set t rows=… in that scene.

# Scene lines
A scene adds one thing or changes one thing, three new things at most, one calc at most. A plot with its lines counts as one thing (the BASE plot and all its lines in scene 1 are one). Text goes in double quotes. at=2.5 delays a line to that second of the scene.

node u 22원 c=blue cap="오르면"                  circle with a value (or "글자", 5 characters at most). r=96 makes it bigger
box b "큰 글" "작은 둘째 줄" c=blue               card; a value instead of text: box r 4.5원
icon p bank cap="은행"                           pictogram (person bank ship factory truck box warehouse coin money vault doc contract clock calendar chart …)
num n 1200원 cap="..."                           one big counting number
text t "글" size=56                              use sparingly; the sentence is the text
bar g 40만원 "A" c=blue flat                     a flat bar for a categorical amount; "set g 60만원" grows it
scale sc "왼쪽 묶음" "오른쪽 묶음"                 a balance; tilt=-1|0|1
dots dd n=100 hi=10 c=red cap="100명 중 10명"     a grid of n dots with the first hi coloured
table t w=900 cols="경우|A|B" rows="r1|1|2 / r2|3|4" show=1 hi="0,1"     show reveals rows; hi highlights row,col
arrow a s>u "오르면"   line a s>u   brace k u>d left "4 차이"   note m u right "쪽지"   sign e a~b "="
calc c 22@u − 21@k = 1원                         builds under the picture; 22@u flies out of object u; operators + − × ÷ ( ) only (no √: a square root is worked in an eq step, or found by pmin); at most 3 numbers before "="; checked by code
send bank>seller coin "40원"                     a token travels from one object to another
eq e "Q^* = sqrt(2*D*S/H)" link="D:d1,S:s1"      a formula drawn as a textbook formula (fraction bar, radical, sub/superscripts). Q^* and Q_i^* are reserved names; * elsewhere multiplies; every symbol is in SYMBOL
set e hi=S                                       pulse one symbol, the others dim
set e sub="D=12000,S=4000,H=100"                 put numbers in (they appear in their symbols' colours)
set e step="sqrt(960000)" why="곱셈부터"            the next line of working (each step must equal the formula's value)
set e step="979.8" res=980                       the result; res is the rounded answer the short uses

Plot ops (all geometry is computed by code; you name functions, code samples them):
plot p xr=0..2500 yr=0..250000 xt=0,1000,2000 yt=0,100000,200000 xl="한 번 주문량 Q" yl="1년 비용($)" textbook
pfn p oc "12000*4000/x" c=S "주문비"             a line y=f(x) over xr (or range=a..b); drawn clipped to yr; faint draws it quiet
psum p tc oc+hc c=ink w=3 "총비용"               the sum of lines
pflat p mc 6000000 "자재비 $6,000,000" ybreak     a flat line; ybreak draws it above a ≈ break when it is above yr, with its true value printed
pmin p tc "Q*"                                   the exact minimum of a line: dashed drop line and a chip with its x and y (code computes it; never type the numbers yourself)
ptan p tc x=980                                  the tangent at x
ptrace p tc dur=2.4                              a pen traces the line
parea p inv to=0 c=pale                          fills under a line (x=a..b to limit it)
psaw p inv Q=1000 D=100 n=3 c=Q "재고"            inventory sawtooth: Q high, falling at rate D, n teeth (code computes T=Q/D; never type T)
psaw p inv Q=1131 D=12000 P=48000 n=3            with P= the stock builds at P−D while producing: code computes the peak Q(1−D/P); ghost draws a faint comparison tooth
pstep p pr "0..4999:3.00 5000..9999:2.96 10000..:2.92" c=ink    a staircase (open and closed dots at the breaks)
pmark p y=500 "평균 Q/2" dash                     a horizontal mark; x=800 a vertical one; pmark p x=800 wall "K" is a capacity wall
pline p a 0,0 21,0 40,19 c=blue "콜 이득"          a hand-typed polyline (only for shapes no op covers)
dot d p.tc px=300 label=y suf=원                  a point riding line tc, showing its value; "set d px=980" slides it and the value follows
set p xr=900..1100 yr=97000..100000 note="확대"   a zoom always carries the visible 확대 mark

Other lines:
set u 30원   set u c=red   set t show=2 hi="1,2"   change something: numbers glide and count
del a b   pulse u   focus s u d (these stay bright, the rest dims)   keep s u   clear
cam 540,900 zoom=1.4                             move the camera: by default it frames whatever is on screen. Use cam only to look closely at one part of a big picture, e.g. "cam 540,700 zoom=1.6" onto the bottom of a U-curve while a dot slides, then "cam 540,960 zoom=1" in a later scene to see the whole again
ask 질문? | 정답 | 흔한 오답 | 흔한 오답 | why=짧은 이유      the ask scene: "#5 s4 hard" then this line; question ≤22 characters, choices ≤12, the right one first

# The study sheet (after "=== STUDY")
No short number on these lines. Write 3 to 5 QUIZ lines, at most one PROB with its steps, the EXPLAIN lines, and one MIS line for every misconception id you use (copy the series block's MIS lines when they exist; add new ones the same way).

QUIZ | kind=mcq | 질문 | 정답 | 오답 @M-id | 오답 @M-id | ref=p.N | why=정답의 이유 (계산이 있으면 계산까지)
QUIZ | kind=num | 질문 (새 숫자) | ans=expression | tol=1 | unit=개 | wrong=876:M-no2,19596:M-hH | ref=p.N | why=풀이
QUIZ | kind=num | … | ans=490/12000 | unitKind=time | unit=년 | tol=0.001 | ref=p.N | why=…
QUIZ | kind=recall | 한두 문장으로 설명하는 질문 | rubric=채점 포인트;채점 포인트;채점 포인트 | ref=p.N
PROB P1 | 문제 (기말형) | name=value;name=value | ref=p.N-M
PSTEP P1 label = expression | unit=… | why=이 단계를 하는 이유 | mis=M-id
PICK  P1 label = expression giving a 0-based index | 선택지 | 선택지 | why=… | mis=M-id
PVAR  P1 name=value;name=value
EXPLAIN core=핵심 한 줄
EXPLAIN legend=S:뜻[단위];D:뜻[단위]
EXPLAIN derive=한 단계 (쉬운 말로, 숫자가 있으면 숫자로)
EXPLAIN table=머리|…|… ;; 행|…|…
EXPLAIN example=교재 숫자로 푼 예
EXPLAIN why=결론의 이유
EXPLAIN trap=M-id
MIS M-id | p.N | 학생이 실제로 하는 잘못된 생각 | 왜 틀렸나 (숫자로) | 바른 생각 | counter=구체적인 반례

- Questions test understanding with numbers different from the short's, in exam style: compute, pick the case, explain why, spot the trap. At least one kind=num when the short has any calculation, and always at least one kind=recall (the reason behind the idea, in a sentence or two).
- ans= is an expression code evaluates (sqrt ln log exp abs min max if clamp argmin N, + − * / ^). tol is absolute and comes from the material's rounding (whole units 1, two decimals 0.005), and is smaller than half the gap to any other number in the same problem. A % answer says unit=%.
- wrong= lists slips a student really makes, each value computed the wrong way exactly and at least 2·tol from the answer, with the misconception it shows. Every @M-id and mis= has a MIS line.
- mcq: 3 or 4 choices, the right one first (the app shuffles), alike in length, each under 40 characters; wrong choices are real beginner mistakes, never silly ones. Every wrong choice carries its own @M-id, and that MIS line's "why wrong" explains this very choice (it names it, with this question's numbers when it has numbers); choices wrong for different reasons get different MIS lines. why= gives the right answer's reason and, in one clause, why the most tempting wrong choice fails.
- A wrong= value of a num question is explained with that question's own numbers, in its MIS line or in why= ("50−4 = 46은 프리미엄을 뺀 것"). A MIS line shared by several questions keeps its general reason; the question's why= adds the numbers.
- The ask's why= says why its tempting wrong choice fails as well as why the right one holds.
- A QUIZ uses only terms the short showed or explained; a term from the material that the quiz needs is taught on screen or in EXPLAIN first.
- PROB is for a procedure the exam asks (a formula with a case choice, a comparison of options): one PSTEP per computed step, one PICK per decision (if(…) and argmin(…) give the index), every step in order so each uses only the variables and earlier labels. PVAR gives a retry with other numbers that keeps every PICK outcome.
- EXPLAIN: core first, then legend for every symbol used, then derive lines (at least two for a formula, each a real step with its symbols or numbers, never "외워 두세요"; the last one with the material's numbers), a table when a few values show a pattern (all cells recomputed), the worked example, the why lines, the traps. Plain Korean a first-year student follows without the slides.

# The checker rejects
Fewer than 3 STEP lines; a number with no origin, or a computed number shown before the scene that computes it; a wrong calc, eq step or ans; a scene where the picture does not change; more than 4 new things or more than one calc in a scene; things that overlap; more than 9 things on screen; more than 12 scenes; no ask or two asks, or an ask after its own answer; an id used before it exists or after it was deleted; a plot without axis names; a plot kit without pfn, psaw or pstep; a bar in a short with fig= unless pic=chart; a pfn that is mostly outside yr; a pmin, pmark or dot outside the axes; an eq symbol not in SYMBOL; a BASE short that drops a BASE line or changes its ids, ops, ranges or colours; a step short whose price pieces have no range=; a study sheet with no kind=recall question; derive lines that explain nothing; a right answer that repeats a slide's ERRATA; a QUIZ with a misconception id that has no MIS line; an mcq wrong choice with no @M-id; a vital definition whose defining words are not on screen; a PICK whose answer is not one of its options. It warns about: absolutes (아예, 항상, 늘) where the material says "can"; a MIS line that does not mention the choice pointing at it; a slip value not worked out with the question's numbers; a quiz term the short never taught; a constant in pfn that neither GIVEN nor the material gives.`;

/** One gold exemplar as it appears in the kit bank. */
export function exemplarText(k: Kit): string {
  return `## Exemplar "${k.kit}" (arc=${k.arc}, lay=${k.lay})
Use when: ${k.when}
<brief>
${k.brief}
</brief>
<answer>
${k.script}
</answer>`;
}

/** The kit reference (all kits, including those without an exemplar tonight). */
export const KIT_REFERENCE = `# Kit reference
Each kit is a way of drawing an idea with the notation above. The seven with a gold exemplar below are the most common; the others are built from the same objects.
- saw: stock delivered in lots and used steadily. plot + psaw (+ P= for production at a rate), pmark y=Q/2 for the average, parea for the area under the teeth.
- curve: y = f(x), a trade-off, an optimum. plot + pfn for each part, psum for the total, pmin for the best point, ptan for the slope at a point, pflat … ybreak for a cost that does not depend on x, dot to slide along the total.
- step: a price or rate that jumps at thresholds. plot + pstep for the rate; the total as one pfn per piece with range= over its own bracket (a BASE gives them with their ranges), so the jumps show and no piece offers a quantity its price does not allow; pmin works across the pieces (the breaks are candidates).
- payoff: an option's payoff or profit at expiry. plot + pfn with max(x-K,0) and similar, pmark x=K, psum for a combination; the premium shifts the line down (profit = payoff − premium). A short (written) position is the mirror: net = premium received − payoff; give its break-even (call K+c, put K−p), largest profit (the premium) and largest loss (call unlimited, put K−p) in net terms. Say why a long option is exercised whenever ST > K (call) even below break-even: the premium is already paid, so exercising makes the loss smaller. EXPLAIN table= splits the payoff by region (ST ≤ K | ST > K) with symbolic cells before any table at sample prices. A figure page without numbers is drawn symbolically (pmark x=K "K", ticks without values) or with numbers from a same-lecture example cited as (p.N 예제); a curve with no source function (an option's value before expiry) is a schematic labelled "개형" with no fitted constant in pfn. A word used as a symbol in eq (Payoff, Profit, tv, iv) is in SYMBOL and in EXPLAIN legend=.
- eq: a formula, a derivation, a substitution. eq object with link= to the objects that hold its values; set hi, sub, step. May share the stage with a plot (lay=split-eq).
- redraw: not a kit but a rule: when the brief has fig=, the plot kit redraws that figure.
- chart: six or fewer categorical amounts. flat bars in one row, a table or nodes beside them.
- table: A vs B on several dimensions. table revealed row by row with show=, hi= to point at one cell.
- flow: ordered steps or an algorithm. boxes or nodes left to right (or top to bottom) joined by arrows, the current step pulsed.
- sort: classification into two groups. two boxes as bins, items (icons or small boxes) sent into them one by one.
- scale: two bundles that are worth the same, or one outweighing the other. scale with a pan named on each side; tilt settles.
- dots: k out of n. dots grid, hi= recoloured as the count changes.
- case: one case read through the lens of a rule. icons for the parties, notes for the facts, a sign for the verdict.
- numline: cutoffs on one axis. plot with yr=0..1 hidden, pmark x= for each cutoff, a dot sliding along.
- tree: cases or periods branching from one start. nodes joined by arrows; over TIME when it runs in time, growing to the right.
- send: who gives what to whom. icons for the parties, send for each token in order, notes for what each holds.`;

/** System block 2: the kit reference and the gold exemplars (cached; 1 h on demo day). */
export const KIT_BANK = `${KIT_REFERENCE}

# Gold exemplars
Shorts from other subjects that show the form and the level of care, each with the brief as you would receive it. Follow the structure of the exemplar the brief names; your picture, ids, words and numbers are your own.

${KITS.map(exemplarText).join("\n\n")}`;

/** The two cached system blocks of the writer call (§5.2). ttl is the bank's TTL: "1h" on demo day. */
export function writerSystem(opt: { ttl?: "5m" | "1h" } = {}): SystemBlock[] {
  return [
    { text: WRITER_RULES, ttl: "5m" },
    { text: KIT_BANK, ttl: opt.ttl || "5m" },
  ];
}

/** User block 1 of the writer call: the series block, cached and identical for every short of the series. */
export function seriesBlock(ledgerText: string, topic?: string): string {
  topic = topicOf(topic);
  return `${topic ? `과목·주제: ${topic}\n` : ""}<시리즈 목록>\n${String(ledgerText || "").trim()}\n</시리즈 목록>`;
}

/** The fields of a v2 SHORT line that the writer's brief needs. Unknown keys are ignored. */
export interface ShortFields {
  n: number;
  title: string;
  pic?: string;
  arc?: string;
  lay?: string;
  base?: string;
  fig?: string;
  open?: string;
  covers: string[];
  src?: string;
  idea?: string;
}

/** Read one "SHORT n | 제목 | key=value | …" line (the Map's format, §2.3). null when the line is not a SHORT line. */
export function shortFields(line: string): ShortFields | null {
  const m = /^\s*SHORT\s+(\d+)\s*\|([^|]*)\|?(.*)$/.exec(String(line || ""));
  if (!m) return null;
  const out: ShortFields = { n: Number(m[1]), title: m[2].trim(), covers: [] };
  for (const part of m[3].split("|")) {
    const kv = /^\s*([a-z]+)\s*=\s*(.*?)\s*$/.exec(part);
    if (!kv) continue;
    const [, k, v] = kv;
    if (k === "covers") out.covers = v.split(",").map((x) => x.trim()).filter(Boolean);
    else if (k === "pic" || k === "arc" || k === "lay" || k === "base" || k === "fig" || k === "open" || k === "src" || k === "idea") out[k] = v;
  }
  return out;
}

/** The exemplar the brief points the writer at: the short's own kit when it has one, else the nearest kit with a gold short. */
export function exemplarFor(pic?: string): KitName {
  const own = KITS.find((k) => k.kit === pic);
  if (own) return own.kit;
  const near: Record<string, KitName> = { payoff: "curve", numline: "curve", table: "chart", flow: "send", sort: "send", case: "send", scale: "tree", dots: "chart" };
  return (pic && near[pic]) || "curve";
}

export interface WriterBriefInput {
  /** this short's number (1-based) and how many the series has */
  k: number;
  total: number;
  /** the series title (SERIES line) */
  series?: string;
  /** the raw SHORT line of the Map */
  shortLine: string;
  /** the BASE line this short's base= names */
  base?: string;
  /** the ITEM lines in covers= (and their FIG/FORMULA/EX/MIS lines if the caller picks them out) */
  items?: string;
  /** SYNTH lines that point at this short */
  synth?: string[];
  /** titles of the shorts before it (in order) and the next title */
  prev?: string[];
  next?: string;
  /** text of the src pages that are not garbled, with [p.N] marks */
  src?: string;
  /** true when the fig page image is attached beside this text */
  image?: boolean;
  /** the pages whose images are attached (fig/open first, then formula pages of src) */
  images?: number[];
}

const pageOf = (ref?: string): number => { const m = /(\d+)/.exec(String(ref || "")); return m ? +m[1] : 0; };

/** User block 2 of the writer call: the uncached brief (§1.8: it names pic, arc, lay, fig and base, and the exemplar to follow). */
export function writerUser(o: WriterBriefInput): string {
  const f = shortFields(o.shortLine);
  const pic = f?.pic;
  const ex = exemplarFor(pic);
  let s = `시리즈: ${o.series || "-"} (전체 ${o.total}편 가운데 ${o.k}편)\n`;
  s += o.k === 1 ? "이 편이 시리즈의 첫 편입니다. 아무것도 모르는 상태에서 시작하세요.\n" : `앞 편들: ${(o.prev || []).map((t, i) => `${i + 1}. ${t}`).join(" / ") || "-"}\n`;
  s += `\n이번 편\n${o.shortLine.trim()}\n`;
  if (o.base) s += `${o.base.trim()}\n(이 BASE의 plot과 선을 id·범위·색 그대로 1장면에 쓰고, 그 위에 더하기만 하세요.)\n`;
  if (o.synth && o.synth.length) s += `${o.synth.map((x) => x.trim()).join("\n")}\n(이 비교는 이 편에서 숫자로 보여 주세요.)\n`;
  if (o.items && o.items.trim()) s += `\n이 편이 가르칠 목록\n${o.items.trim()}\n`;
  s += `\n그릴 방법: pic=${pic || "-"}, arc=${f?.arc || "-"}, lay=${f?.lay || "-"}`;
  const sent = (o.images || []).filter((n) => n > 0);
  const figSent = f?.fig ? (sent.length ? sent.includes(pageOf(f.fig)) : !!o.image) : false;
  if (f?.fig) s += `, fig=${f.fig}${figSent ? " (그 쪽 사진을 함께 보냅니다: 같은 축, 같은 모양으로 다시 그리세요)" : ""}`;
  if (f?.open) s += `, open=${f.open} (머리에 OPEN ${f.open} to=<1장면에 나오는 id>)`;
  if (f?.base) s += `, base=${f.base}`;
  s += `.\nFollow the structure of exemplar "${ex}", never its words, ids or numbers.\n`;
  if (o.next) s += `다음 편: "${o.next}"\n`;
  const formulaPages = sent.filter((n) => n !== pageOf(f?.fig) && n !== pageOf(f?.open));
  if (formulaPages.length) s += `수식 쪽 사진도 함께 보냅니다: ${formulaPages.map((n) => `p.${n}`).join(", ")}. 식과 숫자는 사진에서 읽으세요 (원문의 글자는 깨졌을 수 있어요).\n`;
  if (o.src && o.src.trim()) s += `\n<원문>\n${o.src.trim()}\n</원문>\n`;
  return s;
}
