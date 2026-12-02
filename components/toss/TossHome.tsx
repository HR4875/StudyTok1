"use client";
// design-final §8.5 Home: hero "오늘 복습할 문제 N개" (RollingNumber), an 이어보기 row, and the floating 4-tab pill bar (rendered by FilmApp).
// 디자인팀장 12/2 피드백 8: 홈에는 이어보기만 두고, 내 시리즈는 탭으로, 새 자료 만들기는 탭 바 '만들기'로 (같은 것이 두 번 나오지 않게).
// 오른쪽 위 톱니: 화면 색 설정 (기기 설정 따르기 · 라이트모드 · 다크모드). Data comes from the same stores as HomeView.
import { useState } from "react";
import { listSeries, useFilmStore } from "@/lib/film/store";
import { dueReviews, spacedOn, stepsLabel, useStudy } from "@/lib/film/study";
import { COPY } from "@/lib/film/copy";
import { Icon } from "@/components/film/icons";
import { resumeInfo } from "@/components/film/HomeView";
import Still from "@/components/film/Still";
import RollingNumber from "./RollingNumber";
import { listVideos, usePdfm } from "@/lib/pdfm/store";
import Sheet from "./Sheet";
import { getTheme, setTheme, type Theme } from "./theme";

const THEMES: { id: Theme; label: string; sub: string }[] = [
  { id: "system", label: "기기 설정 따르기", sub: "휴대폰이 다크모드면 다크모드로" },
  { id: "light", label: "라이트모드", sub: "항상 밝은 화면" },
  { id: "dark", label: "다크모드", sub: "항상 어두운 화면" },
];

/** 화면 색 설정 시트 */
function ThemeSheet({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState<Theme>(getTheme);
  return (
    <Sheet label="화면 색" onClose={onClose} height="70%">
      <h2 className="t4">화면 색</h2>
      <div className="topts tthemes" role="radiogroup" aria-label="화면 색">
        {THEMES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={t === x.id}
            className={"opt" + (t === x.id ? " right" : "")}
            onClick={() => {
              setTheme(x.id);
              setT(x.id);
            }}
          >
            <span className="t">
              <b>{x.label}</b>
              <span>{x.sub}</span>
            </span>
          </button>
        ))}
      </div>
    </Sheet>
  );
}

/** STUDY T@K 워드마크 (디자인팀장 11/16 C안, 12/2 결정으로 유지) */
export const Wordmark = ({ big }: { big?: boolean }) => (
  <b className={"twm" + (big ? " big" : "")} aria-label="STUDY T@K">
    STUDY{big ? <br /> : " "}T<span>@</span>K
  </b>
);

const stag = (i: number) => ({ "--i": Math.min(i, 7) }) as React.CSSProperties;

export default function TossHome() {
  useFilmStore();
  useStudy();
  usePdfm();
  const vids = listVideos().slice(0, 5);
  const due = spacedOn() ? dueReviews().length : 0;
  const r = resumeInfo();
  const mine = listSeries("mine");
  const [themeOpen, setThemeOpen] = useState(false);
  let row = 0;
  const fresh = !due && !r && !mine.length && !vids.length;
  return (
    <div className="thome">
      <header className="tnav">
        {fresh ? null : <Wordmark />}
        <button type="button" className="tib tset" aria-label="화면 색 설정" onClick={() => setThemeOpen(true)}>
          <Icon name="gear" />
        </button>
      </header>
      {themeOpen ? <ThemeSheet onClose={() => setThemeOpen(false)} /> : null}
      {fresh ? (
        <section className="tbrand tstag" style={stag(row++)}>
          <p className="tq">Our semester&apos;s best study?</p>
          <Wordmark big />
          <p className="tsl">: 자료만 올리면 숏폼 강의 완성</p>
          <p className="tbd">교재 PDF를 올리면 원본 쪽에서 공식을 떼어 와 쉬운 말로 하나씩 풀어 줘요.</p>
          <a className="btn primary tcta" href="#make">
            PDF 올리고 시작하기
          </a>
        </section>
      ) : (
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
      )}

      {vids.length ? (
        <section className="tgcard tstag" style={stag(row++)}>
          <h2 className="tsec">내가 만든 숏폼</h2>
          {vids.map((v) => (
            <a key={v.id} className="trow" href={"#m-" + v.id}>
              <span className="tic blue" aria-hidden="true">
                <Icon name="play" />
              </span>
              <span className="tx">
                <b>{v.title}</b>
                <span>{`${v.file.replace(/\.pdf$/i, "")} · p.${v.pages.join(", ")}` + (v.quiz && v.quiz.total ? ` · 퀴즈 ${v.quiz.right}/${v.quiz.total}` : v.done ? " · 다 봤어요" : "")}</span>
              </span>
              <span className="tchev" aria-hidden="true">
                <Icon name="chev" />
              </span>
            </a>
          ))}
        </section>
      ) : null}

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

      <section className="tgcard tstag" style={stag(row)}>
        <a className="trow" href="#m-ex">
          <span className="tic" aria-hidden="true">
            <Icon name="play" />
          </span>
          <span className="tx">
            <b>9강 EOQ 공식, 60초 맛보기</b>
            <span>PDF 없이 바로 · 원본 쪽에서 공식 풀이</span>
          </span>
          <span className="tchev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
        <a className="trow" href="#ex">
          <span className="tic" aria-hidden="true">
            <Icon name="list" />
          </span>
          <span className="tx">
            <b>{COPY.homeExample}</b>
            <span>예시 시리즈 둘러보기</span>
          </span>
          <span className="tchev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
      </section>
    </div>
  );
}
