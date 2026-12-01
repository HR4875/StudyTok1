"use client";
// 홈 (11/29, 토스 원칙 벤치마킹 A+C안): 큰 버튼은 하나, 테두리 없이 흰 칸만.
//   처음 들어온 사람: 예시 영상이 화면 절반 → "자료 올리기"
//   한 편이라도 열어 본 사람: 이어서 보기 · 오늘 복습(있을 때만) · 다른 예시 한 줄 → "새 자료 올리기"
import { getSeries, entryOf, madeKs, seenOf, titleOf, totalOf, useFilmStore } from "@/lib/film/store";
import { clockDays, dueReviews, hasWatched, lastProgress, lastSeries, setClockDays, spacedOn, stepsLabel, useStudy, waitingReviews } from "@/lib/film/study";
import { HOST } from "@/lib/film/host";
import { Loop } from "./BrowseView";
import { Icon } from "./icons";
import { Logo, Tabs } from "./parts";
import Still from "./Still";

function Top() {
  return (
    <header className="top htop">
      <Logo />
      <a className="toplink" href="#price">
        요금제
      </a>
    </header>
  );
}

/** 처음 들어온 사람: 결과물(예시 영상)을 먼저 보여 준다 */
function FirstHome({ paused }: { paused: boolean }) {
  return (
    <div className="home first">
      <Top />
      <a className="hvid" href="#ex" aria-label="예시 영상 더 보기">
        <Loop src={HOST.heroVideo} paused={paused} />
        <span className="hplay" aria-hidden="true">
          <Icon name="play" />
        </span>
      </a>
      <h1 className="htitle">
        PDF 한 권이
        <br />
        이런 <em>60초 영상</em>이 돼요
      </h1>
      <div className="home-cta">
        <p className="fine center">PDF · 워드 · 사진(PNG, JPG) 모두 올릴 수 있어요</p>
        <a className="btn primary" href="#make">
          자료 올리기
        </a>
        <a className="textbtn" href="#ex">
          예시 시리즈 더 보기
        </a>
      </div>
      <Tabs on="home" />
    </div>
  );
}

/** 이어서 보기: 가장 최근에 보다 만 편부터. 다 본 시리즈만 있으면 그 시리즈를 다시 보기로 */
function Resume() {
  const p = lastProgress((sid, k) => !!entryOf(sid, k));
  const last = p ? { sid: p.sid, done: false } : lastSeries((sid) => !!getSeries(sid));
  if (!last) return null;
  const s = getSeries(last.sid);
  if (!s) return null;
  const n = totalOf(s);
  const have = madeKs(s);
  const done = have.filter((k) => seenOf(s.id, k)?.done).length;
  const k = p ? p.k : (have[0] ?? 1);
  const href = p ? `#w-${p.sid}-${p.k}` : s.kind === "ex" ? `#w-${s.id}-${k}` : "#s-" + s.id;
  const name = s.kind === "ex" ? titleOf(s.id, k) : s.title || titleOf(s.id, k);
  const subject = s.kicker.replace(/^내 자료 · /, "").split(" · ")[0];
  return (
    <>
      <h2 className="hsec">{p ? "이어서 보기" : "다시 보기"}</h2>
      <a className="hcard cont" href={href}>
        <span className="th">{have.length ? <Still sid={s.id} k={p ? p.k : k} /> : null}</span>
        <span className="x">
          {subject ? <small>{subject}</small> : null}
          <b>{name}</b>
          {n > 1 ? (
            <span className="pb" aria-hidden="true">
              <i style={{ width: Math.round((done / n) * 100) + "%" }} />
            </span>
          ) : null}
          <span className="m">{p ? (n > 1 ? `${n}편 중 ${done}편 봤어요 · 다음 ${p.k}편` : "보던 곳부터") : "다 봤어요 · 처음부터 다시 보기"}</span>
        </span>
        <span className="chev" aria-hidden="true">
          <Icon name="chev" />
        </span>
      </a>
    </>
  );
}

/** 오늘 복습: 고른 간격(기본 1·3·7일)으로 돌아온 문제. 있을 때만 보인다. 기다리는 것만 있으면 시연용으로 하루 뒤로 보낼 수 있다 */
function Review() {
  if (!spacedOn()) return null;
  const due = dueReviews().length;
  const wait = waitingReviews();
  if (!due && !wait) return null;
  return (
    <>
      <h2 className="hsec">오늘 복습</h2>
      <div className="hcard rev">
        <span className="x">
          <b>{due ? `틀렸던 문제 ${due}개` : `복습 기다리는 문제 ${wait}개`}</b>
          <span className="m">{(due ? `${stepsLabel()} 간격으로 다시 풀어요` : "오늘은 풀 문제가 없어요") + (clockDays() ? ` · 가상 날짜 +${clockDays()}일` : "")}</span>
        </span>
        {due ? (
          <a className="softbtn" href="#r-today">
            풀기
          </a>
        ) : (
          <button type="button" className="softbtn" onClick={() => setClockDays(clockDays() + 1)}>
            하루 뒤로 (시연)
          </button>
        )}
      </div>
    </>
  );
}

/** 다시 들어온 사람: 할 일을 먼저 보여 준다 */
function BackHome({ paused }: { paused: boolean }) {
  return (
    <div className="home again">
      <Top />
      <h1 className="htitle">
        오늘도
        <br />
        <em>10분</em>만 봐요
      </h1>
      <Resume />
      <Review />
      <a className="hcard mini" href="#ex">
        <span className="th">
          <Loop id="a" paused={paused} />
        </span>
        <span className="x">
          <b>다른 예시 둘러보기</b>
          <span className="m">영상 디자인 여섯 가지와 바로 볼 수 있는 시리즈</span>
        </span>
        <span className="chev" aria-hidden="true">
          <Icon name="chev" />
        </span>
      </a>
      <div className="home-cta">
        <p className="fine center">PDF · 워드 · 사진(PNG, JPG) 모두 올릴 수 있어요</p>
        <a className="btn primary" href="#make">
          새 자료 올리기
        </a>
      </div>
      <Tabs on="home" />
    </div>
  );
}

export default function HomeView({ paused }: { paused: boolean }) {
  useFilmStore();
  useStudy();
  return hasWatched() ? <BackHome paused={paused} /> : <FirstHome paused={paused} />;
}
