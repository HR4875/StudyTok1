"use client";
// design-final §8.5 Home: hero "오늘 복습할 문제 N개" (RollingNumber), an 이어보기 row, my series as list rows (stagger in),
// and the floating 4-tab pill bar (rendered by FilmApp). Data comes from the same stores as HomeView.
import { listSeries, madeKs, seenOf, totalOf, useFilmStore } from "@/lib/film/store";
import { dueReviews, progressOf, spacedOn, stepsLabel, useStudy } from "@/lib/film/study";
import { COPY } from "@/lib/film/copy";
import { Icon } from "@/components/film/icons";
import { resumeInfo } from "@/components/film/HomeView";
import Still from "@/components/film/Still";
import RollingNumber from "./RollingNumber";

const stag = (i: number) => ({ "--i": Math.min(i, 7) }) as React.CSSProperties;

export default function TossHome() {
  useFilmStore();
  useStudy();
  const due = spacedOn() ? dueReviews().length : 0;
  const r = resumeInfo();
  const mine = listSeries("mine").slice(0, 5);
  let row = 0;
  return (
    <div className="thome">
      <header className="tnav">
        <b>StudyTok</b>
      </header>
      <section className="thero tstag" style={stag(row++)}>
        <p className="t7">{due ? COPY.homeHeroSub(stepsLabel()) : COPY.homeHeroDone}</p>
        <h1 className="t1">
          {COPY.homeHeroA}
          <br />
          <RollingNumber value={due} suffix="개" className="tblue" />
        </h1>
        {due ? (
          <a className="btn primary tcta" href="#r-today">
            {COPY.homeReview}
          </a>
        ) : null}
      </section>

      {r ? (
        <section className="tgcard tstag" style={stag(row++)}>
          <h2 className="tsec">{COPY.homeResume}</h2>
          <a className="trow" href={r.href}>
            <span className="tth">
              <Still sid={r.sid} k={r.k} />
            </span>
            <span className="tx">
              <b>{r.name}</b>
              <span>{r.n > 1 ? `${r.n}편 중 ${r.k}편 보는 중` : "보던 곳부터"}</span>
              {r.n > 1 ? (
                <span className="tbar" aria-hidden="true">
                  <i style={{ width: Math.round((Math.max(r.done, r.k - 1) / r.n) * 100) + "%" }} />
                </span>
              ) : null}
            </span>
            <span className="tchev" aria-hidden="true">
              <Icon name="chev" />
            </span>
          </a>
        </section>
      ) : null}

      {mine.length ? (
        <section className="tgcard tstag" style={stag(row++)}>
          <h2 className="tsec">{COPY.homeMine}</h2>
          {mine.map((s, i) => {
            const n = totalOf(s);
            const done = madeKs(s).filter((k) => seenOf(s.id, k)?.done).length;
            const p = progressOf(s.id);
            return (
              <a key={s.id} className="trow tstag" style={stag(row + i)} href={"#s-" + s.id}>
                <span className="tx">
                  <b>{s.title || "이름 없는 시리즈"}</b>
                  <span>{p?.done ? `${n}편 다 봤어요` : `${n}편 중 ${done}편 봤어요`}</span>
                </span>
                <span className="tchev" aria-hidden="true">
                  <Icon name="chev" />
                </span>
              </a>
            );
          })}
        </section>
      ) : null}

      <section className="tgcard tstag" style={stag(row + mine.length)}>
        <a className="trow" href="#make">
          <span className="tic blue" aria-hidden="true">
            <Icon name="up" />
          </span>
          <span className="tx">
            <b>{COPY.homeMake}</b>
            <span>{COPY.makeDropHint}</span>
          </span>
          <span className="tchev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
        <a className="trow" href="#ex">
          <span className="tic" aria-hidden="true">
            <Icon name="play" />
          </span>
          <span className="tx">
            <b>{COPY.homeExample}</b>
            <span>PDF 없이 맛보기</span>
          </span>
          <span className="tchev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
      </section>
    </div>
  );
}
