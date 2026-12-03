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

/** StudyTok 워드마크 (디자인팀장 12/3 B안: 한 단어, Tok의 o만 색. @ 없앰) */
export const Wordmark = ({ big }: { big?: boolean }) => (
  <b className={"twm" + (big ? " big" : "")} aria-label="StudyTok">
    Study{big ? <br /> : null}T<span>o</span>k
  </b>
);

/** 홈 맨 위 상자 (12/3 사용자 요청): 왼쪽은 '원본 PDF 모션그래픽' 9:16 영상, 오른쪽은 그 예시에 맞춘 한눈 설명.
 *  좌우로 넘기면 영상과 문구가 같이 바뀌고, 점으로 몇 번째인지 보여 준다. */
const HERO: { src: string; name: string; tag: string; head: string; body: string }[] = [
  {
    src: HOST.heroDir + "eoq9-916.mp4",
    name: "공급사슬관리 9강 EOQ",
    tag: "대학 전공 교재",
    head: "막히던 공식이\n한 장면씩 풀려요",
    body: "교재 속 핵심 줄을 집어 올려 왜 그런지부터 보여 줘요.",
  },
  {
    src: HOST.heroDir + "civil-916.mp4",
    name: "민법 제245조 점유취득시효",
    tag: "자격증 · 민법",
    head: "딱딱한 조문이\n세 줄로 남아요",
    body: "AI가 지어낸 말 대신, 내 자료 원문을 그대로 짚어 설명해요.",
  },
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
    <div className="thvid tstag" style={style}>
      <div className="thslides" ref={ref} aria-roledescription="carousel" aria-label="모션그래픽 예시">
        {HERO.map((h, i) => (
          <a key={h.src} className="thslide" href="#m-ex" aria-label={`${h.name} 예시 (${i + 1}/${HERO.length}), 눌러서 예시 숏폼 보기`}>
            <span className="thv">
              <Loop src={h.src} paused={paused || i !== on} />
            </span>
            <span className="tht">
              <em>{h.tag}</em>
              <strong>{h.head}</strong>
              <span>{h.body}</span>
            </span>
          </a>
        ))}
      </div>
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
    <div className={"thome" + (fresh ? " fresh" : "")}>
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
