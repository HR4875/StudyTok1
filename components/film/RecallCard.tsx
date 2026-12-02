"use client";
// 서술형 떠올리기 (v2 시험 기능, design-final §3.4): 먼저 내 말로 써 보고(또는 떠올리기만 하고), 채점 기준(rubric) 2~4개를
// 하나씩 체크한 뒤 스스로 채점한다: 다 맞음 / 일부 / 못함. AI를 부르지 않는다. 결과는 recordReview의 correct / partial / wrong.
// HRM 같은 서술형 기말(공정성 네 가지, 평가 오류)도 이 카드로 연습한다.
import { useId, useState } from "react";
import type { Quiz } from "@/lib/film/core";
import { SELF_GRADES, suggestGrade, type SelfGrade } from "@/lib/film/grade";
import "./exam.css";

export interface RecallCardProps {
  quiz: Pick<Quiz, "q" | "rubric" | "why">;
  /** 스스로 채점하면 */
  onGrade: (g: SelfGrade) => void;
  /** 채점을 마쳤으면 (다시 보기): 고른 채점 */
  graded?: SelfGrade;
}

export default function RecallCard({ quiz, onGrade, graded }: RecallCardProps) {
  const rubric = quiz.rubric || [];
  const id = useId();
  const [text, setText] = useState("");
  const [shown, setShown] = useState(!!graded);
  const [ticks, setTicks] = useState<boolean[]>(() => rubric.map(() => false));
  const [grade, setGrade] = useState<SelfGrade | undefined>(graded);
  const ticked = ticks.filter(Boolean).length;
  const hint = suggestGrade(ticked, rubric.length);

  return (
    <div className="rcard">
      {!shown ? (
        <>
          <label className="sr" htmlFor={id}>
            내 답
          </label>
          <textarea
            id={id}
            className="rtext"
            rows={4}
            maxLength={600}
            placeholder="생각나는 대로 한두 문장 써 보세요. 머릿속으로만 떠올려도 괜찮아요."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="button" className="btn primary" onClick={() => setShown(true)}>
            채점 기준 보기
          </button>
        </>
      ) : (
        <>
          {text.trim() ? (
            <div className="rmine">
              <b>내 답</b>
              <p>{text}</p>
            </div>
          ) : null}
          <div className="rrub" role="group" aria-label="채점 기준: 내 답에 들어 있는 것을 체크하세요">
            <b>내 답에 들어 있는 것을 체크하세요</b>
            {rubric.map((r, i) => (
              <label key={i} className={"rrow" + (ticks[i] ? " on" : "")}>
                <input
                  type="checkbox"
                  checked={ticks[i]}
                  disabled={!!grade}
                  onChange={() => setTicks((t) => t.map((x, j) => (j === i ? !x : x)))}
                />
                <span>{r}</span>
              </label>
            ))}
          </div>
          {quiz.why ? <p className="rwhy">{quiz.why}</p> : null}
          <div className="rgrade" role="radiogroup" aria-label="스스로 채점">
            {SELF_GRADES.map(({ g, label }) => (
              <button
                key={g}
                type="button"
                role="radio"
                aria-checked={grade === g}
                className={(grade === g ? "on " : "") + (!grade && hint === g ? "hint " : "") + g}
                disabled={!!grade}
                onClick={() => {
                  setGrade(g);
                  onGrade(g);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {!grade ? <p className="rnote">{`체크한 기준 ${ticked}/${rubric.length}개`}</p> : null}
        </>
      )}
    </div>
  );
}
