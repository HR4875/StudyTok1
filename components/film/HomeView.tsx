"use client";
// 홈 (11/29 토스 원칙 A+C안, 12/1 듀오링고·토스 참고 "지금 할 일 하나만 크게"): 큰 버튼은 하나, 나머지는 아래 작은 링크.
//   처음 들어온 사람: 예시 영상이 화면 절반 → "자료 올리기"
//   한 편이라도 열어 본 사람: 오늘 복습 → 이어보기 → 새 자료 올리기 중 지금 할 일 하나 → 그 주 버튼
import type { ReactNode } from "react";
import { epLabel, getSeries, entryOf, madeKs, seenOf, titleOf, totalOf, useFilmStore } from "@/lib/film/store";
import { isDemo, demoDaysLabel } from "@/lib/demo";
import { clockDays, dueReviews, hasWatched, lastProgress, setClockDays, spacedOn, stepsLabel, useStudy, waitingReviews } from "@/lib/film/study";
import { HOST } from "@/lib/film/host";
import { Loop } from "./BrowseView";
import { Icon } from "./icons";
import { Logo, Tabs } from "./parts";
import Still from "./Still";

function Top() {
  return (
    <header className="top htop">
      <Logo />
    </header>
  );
}

/** 맨 아래 작은 링크 줄 (12/1 기획: 듀오링고·토스처럼 큰 버튼은 지금 할 일 하나, 나머지는 작게) */
function Links({ items }: { items: { label: string; href?: string; onClick?: () => void }[] }) {
  return (
    <nav className="hlinks" aria-label="다른 할 일">
      {items.map((it) =>
        it.href ? (
          <a key={it.label} className="textbtn" href={it.href}>
            {it.label}
          </a>
        ) : (
          <button key={it.label} type="button" className="textbtn" onClick={it.onClick}>
            {it.label}
          </button>
        ),
      )}
    </nav>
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
        이런 <em>1분 내외 영상</em>이 돼요
      </h1>
      <div className="home-cta">
        <p className="fine center">PDF · 워드 · 사진(PNG, JPG) 모두 올릴 수 있어요</p>
        <a className="btn primary" href="#make">
          자료 올리기
        </a>
        <Links
          items={[
            { label: "PDF 없이 먼저 보기", href: "#ex" },
            { label: "요금제", href: "#price" },
          ]}
        />
      </div>
      <Tabs on="home" />
    </div>
  );
}

/** 이어볼 편: 가장 최근에 보다 만 편 (다 본 시리즈는 넣지 않는다) */
export function resumeInfo() {
  const p = lastProgress((sid, k) => !!entryOf(sid, k));
  if (!p) return null;
  const s = getSeries(p.sid);
  if (!s) return null;
  const n = totalOf(s);
  const done = madeKs(s).filter((k) => seenOf(s.id, k)?.done).length;
  const name = s.kind === "ex" ? titleOf(s.id, p.k) : s.title || titleOf(s.id, p.k);
  const subject = s.kicker.replace(/^내 자료 · /, "").split(" · ")[0];
  const href = `#w-${p.sid}-${p.k}`;
  const action = n > 1 ? `${p.k}편부터 이어보기` : "이어보기";
  // "2/6편 보는 중" (세트가 여럿이면 "2/6편 · 2세트")
  const ep = s.kind === "ex" ? "" : epLabel(s.id, p.k);
  return { sid: s.id, k: p.k, n, done, name, subject, href, action, ep };
}

/**
 * 다시 들어온 사람 (12/1 기획: "홈은 지금 할 것 하나만 크게").
 * 오늘 복습 → 보던 편 이어보기 → 새 자료 올리기 순으로 하나만 큰 카드와 주 버튼으로 보이고, 나머지는 아래 작은 링크로.
 */
function BackHome() {
  const due = spacedOn() ? dueReviews().length : 0;
  const wait = spacedOn() ? waitingReviews() : 0;
  const r = resumeInfo();
  const days = clockDays();
  const demo = isDemo();
  const links: { label: string; href?: string; onClick?: () => void }[] = [];

  let card: ReactNode = null;
  let main: { label: string; href: string };
  if (due) {
    card = (
      <>
        <h2 className="hsec">지금 할 일</h2>
        <a className="hcard big rev" href="#r-today">
          <span className="x">
            <small>오늘 복습</small>
            <b>{`복습할 문제 ${due}개`}</b>
            <span className="m">{`${stepsLabel()} 간격으로 다시 풀어요`}</span>
            {demo && days ? <span className="m">{demoDaysLabel(days)}</span> : null}
          </span>
          <span className="chev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
      </>
    );
    main = { label: `오늘 복습 ${due}개 풀기`, href: "#r-today" };
    if (r) links.push({ label: r.action, href: r.href });
  } else if (r) {
    card = (
      <>
        <h2 className="hsec">지금 할 일</h2>
        <a className="hcard big cont" href={r.href}>
          <span className="th">
            <Still sid={r.sid} k={r.k} />
          </span>
          <span className="x">
            {r.subject ? <small>{r.subject}</small> : null}
            <b>{r.name}</b>
            {r.n > 1 ? (
              <span className="pb" aria-hidden="true">
                <i style={{ width: Math.round((Math.max(r.done, r.k - 1) / r.n) * 100) + "%" }} />
              </span>
            ) : null}
            <span className="m">{r.n > 1 && r.ep ? `${r.ep} 보는 중` : "보던 곳부터"}</span>
          </span>
          <span className="chev" aria-hidden="true">
            <Icon name="chev" />
          </span>
        </a>
      </>
    );
    main = { label: r.action, href: r.href };
  } else {
    main = { label: "새 자료 올리기", href: "#make" };
  }
  // 복습 대기만 있으면 시연용으로 하루 뒤로 보낼 수 있다 (작은 링크)
  if (demo && !due && wait) links.push({ label: `시연: 하루 뒤로 이동 (복습 대기 ${wait}개)`, onClick: () => setClockDays(clockDays() + 1) });
  if (main.href !== "#make") links.push({ label: "새 자료 올리기", href: "#make" });
  links.push({ label: "PDF 없이 예시 보기", href: "#ex" });
  links.push({ label: "요금제", href: "#price" });

  return (
    <div className="home again">
      <Top />
      <h1 className="htitle">
        오늘도
        <br />
        <em>10분</em>만 봐요
      </h1>
      {card}
      <div className="home-cta">
        {main.href === "#make" ? <p className="fine center">PDF · 워드 · 사진(PNG, JPG) 모두 올릴 수 있어요</p> : null}
        <a className="btn primary" href={main.href}>
          {main.label}
        </a>
        <Links items={links} />
      </div>
      <Tabs on="home" />
    </div>
  );
}

export default function HomeView({ paused }: { paused: boolean }) {
  useFilmStore();
  useStudy();
  return hasWatched() ? <BackHome /> : <FirstHome paused={paused} />;
}
