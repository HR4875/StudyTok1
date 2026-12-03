"use client";
// design-final §8.5 Home: hero "오늘 복습할 문제 N개" (RollingNumber), an 이어보기 row, and the floating 4-tab pill bar (rendered by FilmApp).
// 내 시리즈 목록은 탭에서 본다 (디자인팀장 12/2 피드백 8). 아래 세 줄(새 자료로 만들기, 9강 맛보기, 예시)은 PR #19 홈 그대로 (12/3 사용자 결정).
// 오른쪽 위 톱니: 화면 색 설정 (ThemeSetting, 기기 설정 따르기 · 라이트모드 · 다크모드). Data comes from the same stores as HomeView.
import { listSeries, useFilmStore } from "@/lib/film/store";
import { dueReviews, spacedOn, stepsLabel, useStudy } from "@/lib/film/study";
import { COPY } from "@/lib/film/copy";
import { Icon } from "@/components/film/icons";
import { resumeInfo } from "@/components/film/HomeView";
import Still from "@/components/film/Still";
import RollingNumber from "./RollingNumber";
import ThemeSetting from "./ThemeSetting";
import { listVideos, usePdfm } from "@/lib/pdfm/store";
import { HOST } from "@/lib/film/host";
import { Loop } from "@/components/film/BrowseView";
import { useEffect, useRef, useState } from "react";

/** STUDY T@K 워드마크 (디자인팀장 11/16 C안, 12/2 결정으로 유지) */
export const Wordmark = ({ big }: { big?: boolean }) => (
  <b className={"twm" + (big ? " big" : "")} aria-label="STUDY T@K">
    STUDY{big ? <br /> : " "}T<span>@</span>K
  </b>
);

/** 홈 큰 모션그래픽: 좌우로 넘기는 예시 영상들, 오른쪽 아래 점으로 몇 번째인지 (12/3 사용자 요청) */
const HERO: { src: string; name: string }[] = [
  { src: HOST.heroVideo, name: "포지셔닝 맵" },
  { src: HOST.designVideos + "a.mp4", name: "빛나는 입체" },
  { src: HOST.designVideos + "b.mp4", name: "잉크와 종이" },
  { src: HOST.designVideos + "c.mp4", name: "3D 콘솔" },
  { src: HOST.designVideos + "d.mp4", name: "점과 칸" },
  { src: HOST.designVideos + "e.mp4", name: "아이소메트릭" },
];

function HeroCarousel({ paused, style }: { paused: boolean; style: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = () => setOn(Math.max(0, Math.min(HERO.length - 1, Math.round(el.scrollLeft / Math.max(1, el.clientWidth)))));
    el.addEventListener("scroll", f, { passive: true });
    return () => el.removeEventListener("scroll", f);
  }, []);
  const go = (i: number) => ref.current?.scrollTo({ left: i * ref.current.clientWidth, behavior: "smooth" });
  return (
    <div className="hvid thvid tstag" style={style}>
      <div className="thslides" ref={ref} aria-roledescription="carousel" aria-label="모션그래픽 예시">
        {HERO.map((h, i) => (
          <a key={h.src} className="thslide" href="#m-ex" aria-label={`${h.name} 예시 (${i + 1}/${HERO.length}), 눌러서 예시 숏폼 보기`}>
            <Loop src={h.src} paused={paused || i !== on} />
          </a>
        ))}
      </div>
      <span className="hplay" aria-hidden="true">
        <Icon name="play" />
      </span>
      <div className="thdots" role="tablist" aria-label="예시 고르기">
        {HERO.map((h, i) => (
          <button key={h.src} type="button" role="tab" aria-selected={i === on} aria-label={h.name} className={i === on ? "on" : ""} onClick={() => go(i)} />
        ))}
      </div>
    </div>
  );
}

const stag = (i: number) => ({ "--i": Math.min(i, 7) }) as React.CSSProperties;

export default function TossHome({ paused = false }: { paused?: boolean }) {
  useFilmStore();
  useStudy();
  usePdfm();
  const vids = listVideos().slice(0, 5);
  const due = spacedOn() ? dueReviews().length : 0;
  const r = resumeInfo();
  const mine = listSeries("mine");
  let row = 0;
  const fresh = !due && !r && !mine.length && !vids.length;
  return (
    <div className="thome">
      <header className="tnav">
        {fresh ? null : <Wordmark />}
        <ThemeSetting />
      </header>
      {fresh ? (
        <>
          {/* 처음 온 사람에게 '비전'부터: 큰 모션그래픽(포지셔닝 맵), 바로 아래에서 즉시 만들기 (12/3 사용자 결정) */}
          <HeroCarousel paused={paused} style={stag(row++)} />
          <section className="tbrand tlite tstag" style={stag(row++)}>
            <Wordmark />
            <p className="tsl">자료만 올리면 숏폼 강의 완성</p>
            <a className="btn primary tcta" href="#make">
              PDF 올리고 바로 만들기
            </a>
          </section>
        </>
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
