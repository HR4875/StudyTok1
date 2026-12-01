"use client";
// "기말형 연습" (v2 시험 기능, design-final §3.4): 여러 단계짜리 문제(PROB) 하나를 두 가지로 푼다.
//   풀이 보기  단계를 하나씩 눌러 열며 값과 "왜"를 본다
//   혼자 풀기  모든 단계가 빈칸: 숫자 단계는 NumPad, 고르기 단계는 56px 보기 줄. 2단계에서는 "이 단계는 왜?"를 두 보기로 묻는다
// 채점은 lib/film/grade.ts gradeSteps (앞 단계에서 쓴 내 값으로 다음 단계를 계산하는 carry-forward). 다시 풀면 다른 숫자(PVAR)로 푼다.
// 틀린 단계에 오개념(mis)이 있으면 MisCard가 왜 틀렸는지 설명한다. MisCard는 EndSheet의 오답 카드도 같이 쓴다.
import { useMemo, useState } from "react";
import type { Mis, Problem } from "@/lib/film/core";
import { eqSvg } from "@/lib/film/eqlayout";
import { bindOf, fmtNum, gradeSteps, solveSteps, variantChangesPicks, type StepInput } from "@/lib/film/grade";
import { misOf } from "@/lib/film/mis9";
import NumPad from "./NumPad";
import { tossAnswer } from "@/components/toss/motion";
import { tossOn } from "@/components/toss/ui";
import { copula } from "@/lib/film/copy";
import "./exam.css";

// ---------- 오답 카드 ----------
/** 고친 생각이 식이면 (한글이 없고 = 가 있으면) 영상과 같은 식 그림으로 보인다 */
const isFormula = (s: string) => /=/.test(s) && !/[가-힣]/.test(s);

export interface MisCardProps {
  /** 고른 답이 보여 주는 오개념 (없으면 풀이만 보인다) */
  mis: Mis | null;
  /** 정답 (글) */
  right?: string;
  /** 정답의 풀이 */
  why?: string;
  /** 원문 자리 (오개념의 ref가 없을 때) */
  srcRef?: string;
  /** 이 오개념에 몇 번째 걸렸는지 */
  count?: number;
  /** 원문 보기: WP6이 SourceSheet에 잇는다 */
  onSource?: (ref: string) => void;
  /** 같은 함정을 노리는 문제가 더 있으면 */
  onMore?: () => void;
  /** 다음으로 가는 단추 */
  next?: { label: string; onClick: () => void };
}

/** 틀린 답 카드: 고른 답의 생각 → 왜 틀렸나(+반례) → 바른 생각(식) → 원문 → 같은 함정 한 문제 더 */
export function MisCard({ mis, right, why, srcRef, count, onSource, onMore, next }: MisCardProps) {
  const ref = mis?.ref || srcRef || "";
  const fixSvg = useMemo(() => (mis && isFormula(mis.fix) ? eqSvg(mis.fix, { size: 30, pad: 4 }) : ""), [mis]);
  const toss = tossOn();
  return (
    <div className="miscard" role="status">
      <div className="mh">
        <span className="mx" aria-hidden="true">
          <svg viewBox="0 0 16 16">
            <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          </svg>
        </span>
        {toss ? (
          // grey-ramp UI (§8.4): 해요체, the answer bold in the line; "괜찮아요" once this trap has caught the student before
          count && count >= 2 ? (
            "괜찮아요, 여기서 많이 틀려요"
          ) : right ? (
            <span>
              아쉬워요. 정답은 <b>{right}</b>
              {copula(right)}
            </span>
          ) : (
            "아쉬워요"
          )
        ) : (
          "아깝다!"
        )}
        {count && count >= 2 ? <span className="mc">{`이 함정 ${count}번째`}</span> : null}
      </div>
      {right && !(toss && !(count && count >= 2)) ? <p className="ma">{`정답: ${right}`}</p> : null}
      {mis ? (
        <>
          <div className="mrow">
            <b>고른 답의 생각</b>
            <p>{mis.text}</p>
          </div>
          <div className="mrow">
            <b>{toss ? "틀린 이유" : "왜 틀렸나"}</b>
            <p>{mis.whyWrong}</p>
            {mis.counter ? <p className="mcounter">{mis.counter}</p> : null}
          </div>
          <div className="mrow fix">
            <b>바르게</b>
            {fixSvg ? <div className="meq" role="img" aria-label={mis.fix} dangerouslySetInnerHTML={{ __html: fixSvg }} /> : <p>{mis.fix}</p>}
          </div>
          {why ? <p className="mwhy">{why}</p> : null}
        </>
      ) : why ? (
        <p className="mwhy">{why}</p>
      ) : null}
      {(ref && onSource) || onMore ? (
        <div className="mact">
          {ref && onSource ? (
            <button type="button" className="msrc" onClick={() => onSource(ref)}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 3h9l4 4v14H6z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="M9 11h7M9 15h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
              {`원문 ${ref}`}
            </button>
          ) : null}
          {onMore ? (
            <button type="button" className="mmore" onClick={onMore}>
              같은 함정 한 문제 더
            </button>
          ) : null}
        </div>
      ) : null}
      {next ? (
        <button type="button" className="btn red" onClick={next.onClick}>
          {next.label}
        </button>
      ) : null}
    </div>
  );
}

// ---------- 기말형 연습 ----------
export interface ProblemResult {
  right: number;
  total: number;
  /** 틀린 단계의 오개념들 */
  mis: string[];
}
export interface ProblemCardProps {
  prob: Problem;
  /** 시작할 숫자 묶음: -1(기본) = 원래 숫자, 0… = PVAR */
  variant?: number;
  mode?: "worked" | "solo";
  /** 스크립트의 MIS 줄 (없으면 9강 은행) */
  mis?: Mis[];
  onSource?: (ref: string) => void;
  /** 혼자 풀기를 끝냈을 때 */
  onDone?: (r: ProblemResult) => void;
  /** 틀린 단계의 오개념을 센다 (study.bumpMis). 새 횟수를 돌려준다 */
  onMis?: (id: string) => number;
}

type Why2 = { options: string[]; answer: number; pick?: number };

/** 2단계의 "이 단계는 왜?": 그 단계의 why와 다른 단계의 why 중 고른다 (둘 다 있을 때만) */
function whyQuestion(p: Problem, seed: number): Why2 | null {
  const s = p.steps[1];
  if (!s || !s.why) return null;
  const other = p.steps.find((x, i) => i !== 1 && x.why && x.why !== s.why);
  if (!other || !other.why) return null;
  const first = seed % 2 === 0;
  return { options: first ? [s.why, other.why] : [other.why, s.why], answer: first ? 0 : 1 };
}

const valText = (v: number | null, unit?: string) => (v == null ? "-" : fmtNum(v) + (unit ? ` ${unit}` : ""));

export default function ProblemCard({ prob, variant: v0 = -1, mode: m0 = "worked", mis, onSource, onDone, onMis }: ProblemCardProps) {
  const [variant, setVariant] = useState(v0);
  const [mode, setMode] = useState<"worked" | "solo">(m0);
  // 풀이 보기에서 열어 둔 단계 수
  const [open, setOpen] = useState(0);
  // 혼자 풀기: 단계마다 낸 답, 지금 단계, 채점 결과를 본 단계
  const [inputs, setInputs] = useState<StepInput[]>([]);
  const [why2, setWhy2] = useState<Why2 | null>(null);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const bind = useMemo(() => bindOf(prob, variant), [prob, variant]);
  const solved = useMemo(() => solveSteps(prob, bind), [prob, bind]);
  const grades = useMemo(() => gradeSteps(inputs, prob, bind), [inputs, prob, bind]);
  const other = variant >= 0 && variantChangesPicks(prob, variant);
  const cur = inputs.length;
  const steps = prob.steps;
  // 2단계 뒤 "이 단계는 왜?"에 답할 때까지 다음 단계를 열지 않는다
  const blocked = cur >= 2 && !!why2 && why2.pick == null;
  const finished = cur >= steps.length && !blocked;
  const label = (i: number) => `${i + 1}단계`;

  const restart = (nextVariant: number, nextMode: "worked" | "solo") => {
    setVariant(nextVariant);
    setMode(nextMode);
    setOpen(0);
    setInputs([]);
    setWhy2(null);
    setCounts({});
  };

  const answer = (i: number, x: StepInput) => {
    if (i !== inputs.length) return;
    const next = [...inputs, x];
    setInputs(next);
    const g = gradeSteps(next, prob, bind)[i];
    // grey-ramp UI only (no-op otherwise): haptics, confirm check, wrong shake
    tossAnswer(g.ok, "step", document.activeElement?.closest(".pcard"));
    if (!g.ok && g.mis && onMis) {
      const n = onMis(g.mis);
      setCounts((c) => ({ ...c, [i]: n }));
    }
    if (i === 1) setWhy2(whyQuestion(prob, variant + 2));
    if (next.length === steps.length && onDone) {
      const all = gradeSteps(next, prob, bind);
      onDone({ right: all.filter((r) => r.ok).length, total: steps.length, mis: all.map((r) => r.mis).filter((x): x is string => !!x) });
    }
  };

  const given = Object.entries(bind);
  return (
    <section className="pcard" aria-label="기말형 연습">
      <div className="phead">
        <span className="label red">기말형 연습</span>
        {other ? <span className="label soft">다른 경우 연습</span> : variant >= 0 ? <span className="label soft">다른 숫자</span> : null}
        {prob.ref ? (
          onSource ? (
            <button type="button" className="pref" onClick={() => onSource(prob.ref || "")}>{`원문 ${prob.ref}`}</button>
          ) : (
            <span className="pref">{prob.ref}</span>
          )
        ) : null}
      </div>
      <p className="ptext">{prob.text}</p>
      {given.length ? (
        <div className="pgiven" aria-label="주어진 값">
          {given.map(([k, v]) => (
            <span key={k}>{`${k} = ${fmtNum(v)}`}</span>
          ))}
        </div>
      ) : null}
      <div className="pmode" role="tablist" aria-label="푸는 방법">
        <button type="button" role="tab" aria-selected={mode === "worked"} onClick={() => mode !== "worked" && restart(variant, "worked")}>
          풀이 보기
        </button>
        <button type="button" role="tab" aria-selected={mode === "solo"} onClick={() => mode !== "solo" && restart(variant, "solo")}>
          혼자 풀기
        </button>
      </div>

      {mode === "worked" ? (
        <ol className="psteps">
          {steps.slice(0, open).map((s, i) => (
            <li key={i} className="pstep done">
              <div className="sl">
                <span className="sn">{label(i)}</span>
                <b>{s.label}</b>
              </div>
              <div className="sv">{s.kind === "pick" ? s.options[solved[i] ?? -1] ?? "-" : valText(solved[i], s.unit)}</div>
              {s.why ? <p className="sw">{s.why}</p> : null}
            </li>
          ))}
          {open < steps.length ? (
            <li>
              <button type="button" className="btn ghost" onClick={() => setOpen(open + 1)}>
                {open ? `${label(open)} 보기` : "1단계부터 보기"}
              </button>
            </li>
          ) : (
            <li>
              <button type="button" className="btn primary" onClick={() => restart(prob.variants.length ? 0 : -1, "solo")}>
                {prob.variants.length ? "다른 숫자로 혼자 풀기 →" : "혼자 풀어 보기 →"}
              </button>
            </li>
          )}
        </ol>
      ) : (
        <ol className="psteps">
          {steps.slice(0, Math.min(steps.length, blocked ? cur : cur + 1)).map((s, i) => {
            const done = i < cur;
            const g = done ? grades[i] : null;
            const pick = s.kind === "pick" && done ? Number(inputs[i]) : -1;
            const rightText = g ? (s.kind === "pick" ? s.options[g.want ?? -1] ?? "-" : valText(g.want, s.unit)) : "";
            return (
              <li key={`${variant}-${i}`} className={"pstep" + (g ? (g.ok ? " ok" : " no") : "")}>
                <div className="sl">
                  <span className="sn">{label(i)}</span>
                  <b>{s.label}</b>
                  {s.kind === "num" && s.unit ? <span className="su">{s.unit}</span> : null}
                </div>
                {s.kind === "pick" ? (
                  <div className="opts">
                    {s.options.map((o, m) => {
                      const st = g ? (m === g.want ? " right" + (m === pick ? " picked" : "") : m === pick ? " wrong" : " dim") : "";
                      return (
                        <button key={m} type="button" className={"opt" + st} aria-disabled={done} onClick={() => !done && answer(i, m)}>
                          <span className="n" aria-hidden="true">
                            {m + 1}
                          </span>
                          <span className="t">{o}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : done ? (
                  <div className={"sv" + (g && !g.ok ? " bad" : "")}>{`내 답 ${valText(g?.got ?? null, s.unit)}`}</div>
                ) : (
                  <NumPad key={`${variant}-${i}`} unit={s.unit} label={s.label} onSubmit={(t) => answer(i, t)} />
                )}
                {g && g.ok ? (
                  <p className="sw ok">
                    <b>맞아요!</b>
                    {(g.carried ? "앞에서 낸 값으로 계산하면 맞아요. " : "") + (s.why || "")}
                  </p>
                ) : null}
                {g && !g.ok ? (
                  <MisCard
                    mis={misOf(g.mis, mis)}
                    right={rightText + (g.carried ? " (앞에서 낸 값으로 계산)" : "")}
                    why={s.why}
                    srcRef={prob.ref}
                    count={counts[i]}
                    onSource={onSource}
                  />
                ) : null}
                {i === 1 && done && why2 ? (
                  <div className="pwhy">
                    <b>이 단계는 왜?</b>
                    <div className="opts">
                      {why2.options.map((o, m) => {
                        const st = why2.pick != null ? (m === why2.answer ? " right" + (m === why2.pick ? " picked" : "") : m === why2.pick ? " wrong" : " dim") : "";
                        return (
                          <button key={m} type="button" className={"opt" + st} aria-disabled={why2.pick != null} onClick={() => why2.pick == null && setWhy2({ ...why2, pick: m })}>
                            <span className="n" aria-hidden="true">
                              {m + 1}
                            </span>
                            <span className="t">{o}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
          {finished ? (
            <li className="pdone">
              <b>{`${steps.length}단계 중 ${grades.filter((r) => r.ok).length}단계 맞혔어요`}</b>
              {prob.variants.length ? (
                <button type="button" className="btn primary" onClick={() => restart((variant + 1) % prob.variants.length, "solo")}>
                  다른 숫자로 다시 풀기
                </button>
              ) : (
                <button type="button" className="btn ghost" onClick={() => restart(-1, "solo")}>
                  처음부터 다시 풀기
                </button>
              )}
            </li>
          ) : null}
        </ol>
      )}
    </section>
  );
}
