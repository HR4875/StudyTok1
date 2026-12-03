"use client";
// design-final §8.5 quiz in the player: the feed page shows a small card ("방금 본 내용, 맞혀볼까요?") and, while it is the current page,
// the question rises in a bottom sheet (62%, springSheet, drag to dismiss). Options are 56 px rows.
// Wrong: the row shakes (320 ms), the right row lights up 400 ms later, a rotating line ("아쉬워요. 정답은 ②예요" …) and
// "왜 틀렸을까요?" opens the explanation. Grading and records are the same calls as FeedView's QuizItem.
// 12/3 기획 확정 2: 답을 안 고르고 10초가 지나면 "답 보기" (숫자·시계 없음). 누르면 정답과 해설을 같이 보이고, 틀린 문제와 똑같이 복습 목록에 담는다 (skipQuiz)
import { useEffect, useRef, useState } from "react";
import { markSeen, seenOf, titleOf } from "@/lib/film/store";
import { answerMoreKey, isMoreKey, useMore } from "@/lib/film/more";
import { misCount, recordReview, spacedOn, useStudy } from "@/lib/film/study";
import { COPY, circled, wrongLine, type Rich } from "@/lib/film/copy";
import { blip } from "@/components/film/PlayerAudio";
import { eyo, quizOf, skipQuiz, useReveal, type Tag } from "@/components/film/FeedView";
import { DUR, haptic, shake } from "./motion";
import Sheet from "./Sheet";
import { PdfmHint } from "@/components/film/pdfm/view";

const RichText = ({ r }: { r: Rich }) => (
  <>
    {r.a}
    {r.b ? <b>{r.b}</b> : null}
    {r.c}
  </>
);

/** is this misconception counted more often than the mean over all counted ones? */
function misHigh(id: string | null | undefined): boolean {
  if (!id) return false;
  const all = Object.values(misCount());
  if (!all.length) return false;
  const mean = all.reduce((a, b) => a + b, 0) / all.length;
  return misCount(id) > mean;
}

let turn = 0;

export interface TossQuizProps {
  sid: string;
  k: number;
  tag: Tag;
  streak: number;
  /** is this page the one on screen (the sheet only rises then) */
  active: boolean;
  onAnswer: (ok: boolean) => void;
  onNext: () => void;
}

export default function TossQuiz({ sid, k, tag, streak, active, onAnswer, onNext }: TossQuizProps) {
  useStudy();
  useMore();
  const q = quizOf(sid, k);
  const [pick, setPick] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState(false);
  const [why, setWhy] = useState(false);
  const [line, setLine] = useState<Rich | null>(null);
  const optsRef = useRef<HTMLDivElement>(null);
  // pick -1 = "답 보기"로 넘김
  const canReveal = useReveal(active && pick == null && !!q);

  // rise when the page comes on screen; sink when it leaves
  useEffect(() => {
    if (!active) {
      setOpen(false);
      return;
    }
    const t = window.setTimeout(() => setOpen(true), 180);
    return () => window.clearTimeout(t);
  }, [active]);

  if (!q) return null;
  const done = pick != null;
  const ok = done && pick === q.answer;
  const shown = pick === -1;
  const reveal = () => {
    if (done) return;
    setPick(-1);
    setLit(true);
    setWhy(true);
    skipQuiz(sid, k, tag);
    onAnswer(false);
  };
  const revealBtn = canReveal && !done ? (
    <button type="button" className="btn ghost freveal" style={{ marginTop: 12 }} onClick={reveal}>
      답 보기
    </button>
  ) : null;
  const kick = tag === "review" ? COPY.quizReview : tag === "wrong" ? COPY.quizWrongAgain : tag === "more" ? COPY.quizMore + " · " + titleOf(sid, q.k ?? k) : COPY.quizAsk;

  const choose = (m: number, el: HTMLElement) => {
    if (done) return;
    setPick(m);
    const right = m === q.answer;
    blip(right);
    haptic(right ? "ok" : "no");
    if (right) setLit(true);
    else {
      shake(el);
      setLine(wrongLine(circled(q.answer), { streak, misHigh: misHigh(q.mis?.[m]), turn: turn++ }));
      window.setTimeout(() => setLit(true), DUR.highlightDelay);
    }
    if (isMoreKey(k)) answerMoreKey(sid, k, right);
    else {
      const prev = seenOf(sid, k)?.quiz || [];
      markSeen(sid, k, { quiz: [right, ...prev.slice(1)] });
    }
    recordReview(sid, k, right, tag === "review");
    onAnswer(right);
  };

  return (
    <div className="tquiz">
      <div className="tqcard">
        <p className="t7 tblue">{kick}</p>
        {/* 원본 PDF 모션그래픽 편: 퀴즈를 푸는 동안 위쪽에 힌트 공식 (시트가 올라와도 보인다) */}
        <PdfmHint sid={sid} k={q.k ?? k} />
        {/* the question shows once: in the sheet while it is up, on the card otherwise */}
        <p className="t3" style={open ? { visibility: "hidden" } : undefined} aria-hidden={open || undefined}>
          {q.q}
        </p>
        {done ? (
          <p className={"t6 " + (ok ? "tblue" : shown ? "tsub" : "tred")}>{ok ? COPY.quizRight : shown ? "복습 목록에 담았어요" : COPY.quizNote}</p>
        ) : (
          <p className="t7 tsub">{COPY.quizSkip}</p>
        )}
        <div className="tdock">
          {done ? (
            <button type="button" className="btn primary" onClick={onNext}>
              {COPY.quizNext}
            </button>
          ) : (
            <>
              <button type="button" className="btn primary" onClick={() => setOpen(true)}>
                {COPY.quizOpen}
              </button>
              {open ? null : revealBtn}
            </>
          )}
        </div>
      </div>
      {open && active ? (
        <Sheet label={kick} onClose={() => setOpen(false)} height={done ? "86%" : "62%"}>
          <p className="t7 tblue">{kick}</p>
          <h2 className="t4 tq">{q.q}</h2>
          <div className="topts" ref={optsRef}>
            {q.choices.map((c, m) => {
              const st = !done ? "" : m === q.answer ? (lit ? " right" : "") : m === pick ? " wrong" : " dim";
              return (
                <button key={m} type="button" className={"opt" + st} aria-disabled={done} onClick={(e) => choose(m, e.currentTarget)}>
                  <span className="n" aria-hidden="true">
                    {m + 1}
                  </span>
                  <span className="t">{c}</span>
                  {done && lit && m === q.answer ? <span className="ok">정답</span> : done && m === pick && m !== q.answer ? <span className="mine">내 답</span> : null}
                </button>
              );
            })}
          </div>
          {!done ? revealBtn : null}
          {done && shown ? (
            <div className="tres" role="status">
              <p className="t4">
                정답은 <b>{q.choices[q.answer]}</b>
                {eyo(q.choices[q.answer])}
              </p>
              {q.why ? <p className="t6 twhy">{q.why}</p> : null}
              <p className="t7 tsub">{"복습 목록에 담았어요" + (spacedOn() ? " · " + COPY.quizTomorrow : "")}</p>
              <button type="button" className="btn primary" onClick={onNext}>
                {COPY.quizNext}
              </button>
            </div>
          ) : done ? (
            <div className={"tres" + (ok ? " ok" : " no")} role="status">
              <p className="t4">{ok ? (streak >= 2 ? COPY.quizStreak(streak) : COPY.quizRight) : line ? <RichText r={line} /> : null}</p>
              {!ok ? (
                <>
                  <p className="t7 tsub">{COPY.quizNote + (spacedOn() ? " · " + COPY.quizTomorrow : "")}</p>
                  {q.why ? (
                    <button type="button" className="tchip" aria-expanded={why} onClick={() => setWhy((w) => !w)}>
                      {COPY.quizWhy}
                    </button>
                  ) : null}
                  {why && q.why ? <p className="t6 twhy">{q.why}</p> : null}
                </>
              ) : q.why ? (
                <p className="t6 twhy">{q.why}</p>
              ) : null}
              {ok && tag === "wrong" ? <p className="t7 tsub">{COPY.quizNoteOut}</p> : null}
              <button type="button" className="btn primary" onClick={onNext}>
                {COPY.quizNext}
              </button>
            </div>
          ) : null}
        </Sheet>
      ) : null}
    </div>
  );
}
