"use client";
// design-final §8.5 Finish: check (draws in) → confetti → score with RollingNumber → chips → the 1·3·7 review timeline.
// Shown in place of FeedView's EndCard for a plain series run in the grey-ramp UI. The data are the same as EndCard's.
import { useEffect, useRef, useState } from "react";
import { coverOf, loadShort, nextRangeOf, nextSetOf, seenOf, setNotice, useFilmStore } from "@/lib/film/store";
import { dueReviews, now, reviewSteps, spacedOn, useStudy } from "@/lib/film/study";
import { COPY } from "@/lib/film/copy";
import { continueRange } from "@/components/film/makeDraft";
import { NextSetButton } from "@/components/film/NextSet";
import { nextSeriesAfter, wrongKs } from "@/components/film/FeedView";
import { confetti, haptic, reducedMotion } from "./motion";
import RollingNumber from "./RollingNumber";

const DAY = 86400000;
const dateLabel = (t: number) => {
  const d = new Date(t);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};

export default function TossFinish({ sid, label, ks, active, onTop }: { sid: string; label: string; ks: number[]; active: boolean; onTop: () => void }) {
  useFilmStore();
  useStudy();
  const ref = useRef<HTMLDivElement>(null);
  // stage 0 check, 1 confetti + title, 2 score, 3 chips + timeline
  const [stage, setStage] = useState(0);
  const played = useRef(false);
  useEffect(() => {
    // the sequence plays once, when the page first comes on screen
    if (!active || played.current) return;
    if (reducedMotion()) {
      played.current = true;
      setStage(3);
      return;
    }
    const ts = [
      window.setTimeout(() => {
        setStage(1);
        confetti(ref.current);
        haptic("finish");
      }, 560),
      window.setTimeout(() => setStage(2), 900),
      window.setTimeout(() => {
        played.current = true;
        setStage(3);
      }, 1500),
    ];
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [active]);

  const answered = ks.filter((n) => !!loadShort(sid, n)?.script.quiz?.length).map((n) => seenOf(sid, n)?.quiz?.[0]).filter((v) => v != null);
  const right = answered.filter((v) => v === true).length;
  const wrong = wrongKs(sid).length;
  const due = spacedOn() ? dueReviews().length : 0;
  const c = coverOf(sid);
  const pages = c ? c.end - c.start + 1 : 0;
  const steps = spacedOn() ? reviewSteps() : [];
  const next = nextRangeOf(sid);
  const after = next ? null : nextSeriesAfter(sid);
  const t0 = now();

  return (
    <div className={"tfin" + (stage || active ? " go" : "")} ref={ref}>
      <div className="tfin-mid">
        <svg className="tbigcheck" viewBox="0 0 96 96" aria-hidden="true">
          <circle className="c" cx="48" cy="48" r="40" />
          <path className="t" d="M30 49 l12 12 l24 -26" />
        </svg>
        <h2 className={"t2 tfade" + (stage >= 1 ? " on" : "")}>{COPY.finTitle}</h2>
        <p className={"t6 tsub tfade" + (stage >= 1 ? " on" : "")}>{label ? `${label} · ` : ""}{COPY.finEffort(pages)}</p>
        {answered.length ? (
          <div className={"tscore tfade" + (stage >= 2 ? " on" : "")}>
            <span className="t7 tsub">{COPY.finScore}</span>
            <span className="t1">
              {stage >= 2 ? <RollingNumber value={right} /> : <span>0</span>}
              <span className="tsub">{` / ${answered.length}`}</span>
            </span>
          </div>
        ) : null}
        <div className={"tfchips tfade" + (stage >= 3 ? " on" : "")}>
          {wrong ? (
            <a className="tchip" href={"#x-" + sid}>
              {COPY.finRetry(wrong)}
            </a>
          ) : null}
          {due ? (
            <a className="tchip" href="#r-today">
              {COPY.finDue(due).a}
              <b>{COPY.finDue(due).b}</b>
            </a>
          ) : null}
        </div>
        {steps.length ? (
          <div className={"ttime tfade" + (stage >= 3 ? " on" : "")}>
            <p className="t7 tsub">{COPY.finTimeline}</p>
            <ol>
              {steps.map((d) => (
                <li key={d}>
                  <i aria-hidden="true" />
                  <b>{COPY.finDay(d)}</b>
                  <span>{dateLabel(t0 + d * DAY)}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}
      </div>
      {setNotice(sid) ? <p className="t6 tsub tcenter tsetline">{setNotice(sid)}</p> : null}
      <div className="tdock">
        {nextSetOf(sid) ? (
          <NextSetButton sid={sid} />
        ) : next && next.made ? (
          <a className="btn primary" href={"#s-" + next.made}>
            {COPY.finRangeGo(next.from)}
          </a>
        ) : next ? (
          <button type="button" className="btn primary" onClick={() => continueRange(next)}>
            {COPY.finRange(next.from)}
          </button>
        ) : after ? (
          <a className="btn primary" href={after.href}>
            {COPY.finNext}
          </a>
        ) : (
          <a className="btn primary" href="#make">
            {COPY.finMake}
          </a>
        )}
        <button type="button" className="textbtn" onClick={onTop}>
          {COPY.finAgain}
        </button>
      </div>
    </div>
  );
}
