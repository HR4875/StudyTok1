"use client";
// 보는 화면 (기존 앱의 피드 그대로): 한 화면에 한 편씩, 위로 넘기면 다음 편. 편이 끝나면 저절로 넘어가고,
// 넘기다 보면 그 편의 퀴즈가 한 장 올라온다 (답하면 해설 시트, "다음 →"으로 다음 편). 넘김은 카드 더미 움직임(11/23 확정).
// 지금 화면에 있는 편 하나만 재생 엔진을 띄우고, 나머지는 멈춘 그림으로 둔다.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { H, W, type Script } from "@/lib/film";
import { HOST } from "@/lib/film/host";
import { getPrefs, getSeries, listSeries, loadShort, madeKs, markSeen, nextRangeOf, pagesOf, seenOf, titleOf, totalOf, useFilmStore } from "@/lib/film/store";
import { dueReviews, finishProgress, introSeen, progressOf, recordReview, reviewSteps, saveProgress, seeIntro, spacedOn, stepsLabel, useStudy } from "@/lib/film/study";
import { continueRange } from "./makeDraft";
import { answerMoreKey, isMoreKey, moreKey, moreQ, moreSet, moreWrongKs, useMore } from "@/lib/film/more";
import type { Quiz } from "@/lib/film";
import { MoreButton } from "./MoreQuiz";
import { burstFrom } from "./fx";
import { Icon } from "./icons";
import { blip } from "./PlayerAudio";
import { Ahead, Settings } from "./Player";
import { EMPTY_VIEW, createPlayer, spanOf, type PlayerApi, type PlayerView } from "./PlayerEngine";
import ReportSheet, { isReported, MoreMenu } from "./ReportSheet";
import Still from "./Still";

/** 퀴즈 장의 꼬리표: review는 간격 복습으로 다시 나온 것, wrong은 틀린 문제 다시 풀기 */
type Tag = "" | "review" | "wrong" | "more";
type Item = { kind: "short"; k: number; key: string } | { kind: "quiz"; sid: string; k: number; key: string; tag: Tag } | { kind: "end"; key: string };
/** drill: 퀴즈만 모은 짧은 피드. wrong은 이 시리즈에서 틀린 문제, review는 오늘 복습할 문제(모든 시리즈) */
export type Drill = "" | "wrong" | "review" | "more";
/** 이 시리즈에서 확인 문제를 틀린 채로 남은 편 */
export const wrongKs = (sid: string): number[] => {
  const s = getSeries(sid);
  return s ? [...madeKs(s).filter((n) => seenOf(sid, n)?.quiz?.[0] === false && !!loadShort(sid, n)?.script.quiz?.length), ...moreWrongKs(sid)] : [];
};
/** 문제 장에 낼 문제: 편의 확인 문제, 또는 같은 범위 새 문제(번호 100 이상) */
const quizOf = (sid: string, k: number): (Quiz & { k?: number }) | null => (isMoreKey(k) ? moreQ(sid, k) : loadShort(sid, k)?.script.quiz?.[0] ?? null);

const pct = (v: number) => (v * 100).toFixed(3) + "%";
const reduced = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};
const closeHref = (sid: string) => (sid !== "ex" ? "#s-" + sid : "#home");

/**
 * 영상 위의 손짓 (유튜브처럼): 길게 누르면 누르는 동안 멈추고 떼면 이어서 튼다.
 * 왼쪽을 두 번 탭하면 바로 5초 전으로, 이어서 더 탭하면 탭마다 5초씩 더 돌아간다 (왼쪽에 "5초" 물결이 뜬다).
 * 탭은 손을 떼는 순간 받는다 (click을 기다리지 않는다). 왼쪽 한 번 탭(앞 장면)만 두 번 탭인지 보려고 잠깐 기다린다.
 */
function useStageGestures(apiRef: { current: PlayerApi | null }, boxRef: { current: HTMLDivElement | null }, onSkip: (secs: number) => void) {
  const st = useRef({ timer: 0, held: false, lastLeft: 0, streakUntil: 0, streak: 0, single: 0 });
  useEffect(
    () => () => {
      clearTimeout(st.current.timer);
      clearTimeout(st.current.single);
    },
    [],
  );
  const isLeft = (x: number) => {
    const r = boxRef.current?.getBoundingClientRect();
    return !!r && (x - r.left) / r.width < 0.36;
  };
  const onAsk = (e: { target: EventTarget }) => !!(e.target as HTMLElement).closest(".askbtn");
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (onAsk(e) || e.button > 0) return;
      const s = st.current;
      s.held = false;
      clearTimeout(s.timer);
      s.timer = window.setTimeout(() => {
        s.held = true;
        clearTimeout(s.single);
        apiRef.current?.pressHold(true);
      }, 380);
    },
    onPointerUp: (e: React.PointerEvent) => {
      if (onAsk(e) || e.button > 0) return;
      const s = st.current;
      clearTimeout(s.timer);
      if (s.held) {
        s.held = false;
        apiRef.current?.pressHold(false);
        return;
      }
      const { clientX: x, clientY: y } = e;
      const now = Date.now();
      if (isLeft(x)) {
        // 두 번째 탭이거나 되감기를 이어 가는 중이면 바로 5초 전으로
        if (now < s.streakUntil || now - s.lastLeft < 320) {
          clearTimeout(s.single);
          s.streak = now < s.streakUntil ? s.streak + 5 : 5;
          s.streakUntil = now + 650;
          s.lastLeft = 0;
          apiRef.current?.skip(-5, true);
          onSkip(s.streak);
          return;
        }
        s.lastLeft = now;
        s.single = window.setTimeout(() => apiRef.current?.onStage(x, y), 260);
        return;
      }
      apiRef.current?.onStage(x, y);
    },
    onPointerCancel: () => {
      const s = st.current;
      clearTimeout(s.timer);
      if (s.held) apiRef.current?.pressHold(false);
      s.held = false;
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  };
}

/** 지금 화면에 있는 편: 재생 엔진을 띄워 바로 틀고, 끝나면 onEnded */
function LiveShort({ sid, k, script, apiRef, onView, onEnded, swipe }: { sid: string; k: number; script: Script; swipe: boolean; apiRef: { current: PlayerApi | null }; onView: (v: PlayerView) => void; onEnded: () => void }) {
  const [view, setView] = useState<PlayerView>(EMPTY_VIEW);
  const svgRef = useRef<SVGSVGElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const segsRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const started = useRef(false);
  const endedRef = useRef(onEnded);
  endedRef.current = onEnded;
  const viewRef = useRef(onView);
  viewRef.current = onView;
  useEffect(() => {
    const svg = svgRef.current, wrap = wrapRef.current, box = boxRef.current, segs = segsRef.current, time = timeRef.current;
    if (!svg || !wrap || !box || !segs || !time) return;
    started.current = false;
    let was = false;
    const p = createPlayer({
      sid,
      k,
      script,
      els: { svg, wrap, box, segs, time },
      onView: (v) => {
        setView(v);
        viewRef.current(v);
        // 실리면 바로 튼다 (피드에서는 표지를 누를 필요가 없다)
        if (v.info && !started.current) {
          started.current = true;
          p.play();
        }
        if (v.ended && !was) endedRef.current();
        was = v.ended;
      },
      onClose: () => {
        location.hash = closeHref(sid);
      },
    });
    apiRef.current = p;
    return () => {
      p.destroy();
      if (apiRef.current === p) apiRef.current = null;
    };
  }, [sid, k, script, apiRef]);
  useLayoutEffect(() => {
    apiRef.current?.refreshFills();
  }, [view.info, apiRef]);
  const ask = view.ask;
  // '넘기면 다음'은 처음 5초만 보이고 사라진다 (아래쪽 그림이나 보기를 가리지 않게)
  const [hint, setHint] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setHint(false), 5000);
    return () => clearTimeout(t);
  }, []);
  const [rew, setRew] = useState({ n: 0, secs: 0 });
  const gestures = useStageGestures(apiRef, boxRef, (secs) => setRew((r) => ({ n: r.n + 1, secs })));
  return (
    <div className="fstage">
      <div className="fbox" ref={wrapRef}>
      <div className="stagebox" ref={boxRef} {...gestures}>
        <svg className="st" aria-hidden="true" ref={svgRef} />
        {swipe && hint && !ask ? (
          <p className="fswipe" aria-hidden="true">
            <span className="bob">↑</span> 넘기면 다음
          </p>
        ) : null}
        {rew.n ? (
          <div key={rew.n} className="rewind" aria-hidden="true">
            <span>
              <i>◀◀</i>
              {`${rew.secs}초`}
            </span>
          </div>
        ) : null}
        <div key={view.flash ? view.flash.n : 0} className={view.flash ? "flash on" : "flash"}>
          {view.flash && <Icon name={view.flash.name} />}
        </div>
        {ask && (
          <div className="askbtns" role="group" aria-label="답을 골라 주세요">
            {ask.choices.map((c, i) => {
              const r = ask.rects[i];
              if (!r) return null;
              return (
                <button
                  key={i}
                  type="button"
                  className="askbtn"
                  style={{ left: pct(r.x / W), top: pct(r.y / H), width: pct(r.w / W), height: pct(r.h / H) }}
                  onClick={(e) => {
                    e.stopPropagation();
                    apiRef.current?.answer(ask.n, i);
                  }}
                >
                  <span className="sr">{`${i + 1}번: ${c}`}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      </div>
      {/* 재생바: 누르거나 끌면 그 자리로 돌아가 다시 본다 (장면마다 한 칸, 질문이 있는 장면은 노랑) */}
      <div className="fprog">
        <div className="fsegs" ref={segsRef} onPointerDown={(e) => apiRef.current?.scrubStart(e.nativeEvent)} role="slider" aria-label="재생 위치" tabIndex={0}>
          {view.info
            ? view.info.beats.map((_, i) => {
                const [s0, s1] = spanOf(view.info!, i);
                const ask = view.info!.asks.some((a) => a.beat === i);
                return (
                  <div key={i} className={ask ? "seg ask" : "seg"} style={{ flex: `${Math.max(0.4, s1 - s0).toFixed(2)} 1 0` }}>
                    <i />
                  </div>
                );
              })
            : null}
        </div>
        <span className="ftime" ref={timeRef} />
      </div>
    </div>
  );
}

/** 넘기다 만나는 퀴즈 한 장 (기존 앱의 퀴즈 카드): 고르면 해설 시트가 올라오고, 시트의 단추로 다음 편 */
function QuizItem({ sid, k, tag, streak, onAnswer, onNext }: { sid: string; k: number; tag: Tag; streak: number; onAnswer: (ok: boolean) => void; onNext: () => void }) {
  useStudy();
  useMore();
  // 복습 첫 안내는 처음 본 그 장에만 계속 보인다
  const [intro] = useState(() => tag === "review" && !introSeen());
  useEffect(() => {
    if (intro) seeIntro();
  }, [intro]);
  // 새 문제(번호 100 이상)는 편의 대본이 아니라 따로 만든 묶음에서 읽는다
  const q = quizOf(sid, k);
  const [pick, setPick] = useState<number | null>(null);
  if (!q) return null;
  const done = pick != null;
  const ok = done && pick === q.answer;
  return (
    <div className="fquiz">
      <p className="qkick">
        {tag === "review" ? "복습 문제" : tag === "wrong" ? "다시 풀기" : tag === "more" ? "새 문제 · " + titleOf(sid, q.k ?? k) : "확인 문제"}
      </p>
      {intro ? <p className="rintro">{`${stepsLabel()} 간격 복습이에요 · 설정에서 끌 수 있어요`}</p> : null}
      <div className={"q" + (q.q.length > 40 ? " long" : "")}>{q.q}</div>
      <div className="opts">
        {q.choices.map((c, m) => {
          const st = done ? (m === q.answer ? " right" + (m === pick ? " picked" : "") : m === pick ? " wrong" : " dim") : "";
          return (
            <button
              key={m}
              type="button"
              className={"opt" + st}
              aria-disabled={done}
              onClick={(e) => {
                if (done) return;
                setPick(m);
                const right = m === q.answer;
                blip(right);
                if (right) burstFrom(e.currentTarget, { x: e.clientX, y: e.clientY });
                if (isMoreKey(k)) answerMoreKey(sid, k, right);
                else {
                  const prev = seenOf(sid, k)?.quiz || [];
                  markSeen(sid, k, { quiz: [right, ...prev.slice(1)] });
                }
                recordReview(sid, k, right, tag === "review");
                onAnswer(right);
              }}
            >
              <span className="n" aria-hidden="true">
                {m + 1}
              </span>
              <span className="t">{c}</span>
              {done && m === q.answer ? <span className="ok">정답</span> : done && m === pick ? <span className="mine">내 답</span> : null}
            </button>
          );
        })}
      </div>
      {done ? (
        <div className={"xsheet fx" + (ok ? "" : " no")} role="status">
          <div className="xt">
            {ok ? (
              <span>맞았어요!</span>
            ) : (
              <>
                <span className="xx" aria-hidden="true">
                  ✕
                </span>
                <span>
                  아까워요. 정답은 <em>{q.choices[q.answer]}</em>이에요
                </span>
              </>
            )}
            {ok && streak >= 2 ? <span className="combo">{`${streak}문제 연속`}</span> : null}
          </div>
          {q.why ? <p className="xw">{q.why}</p> : null}
          {!ok ? <p className="xs">{"오답노트에 담았어요" + (spacedOn() ? " · 내일 다시 나와요" : "")}</p> : tag === "wrong" ? <p className="xs">오답노트에서 뺐어요</p> : null}
          <button type="button" className="btn primary" onClick={onNext}>
            다음
          </button>
        </div>
      ) : (
        <p className="fhint">정답을 골라 보세요 · 넘기면 건너뛰어요</p>
      )}
    </div>
  );
}

/** 아직 끝까지 보지 않은 다른 내 시리즈: 보던 편이 있으면 그 편부터, 아니면 만든 첫 편부터 */
function nextSeriesAfter(sid: string): { href: string } | null {
  for (const s of listSeries("mine")) {
    if (s.id === sid) continue;
    const p = progressOf(s.id);
    if (p && p.done) continue;
    const ks = madeKs(s);
    if (!ks.length) continue;
    const k = p && ks.includes(p.k) ? p.k : ks[0];
    return { href: `#w-${s.id}-${k}` };
  }
  return null;
}

/** 끝 화면의 체크 동그라미 */
const DoneMark = () => (
  <span className="fdone" aria-hidden="true">
    <Icon name="check" />
  </span>
);

/** 끝 화면 (완주 화면): 체크 하나, 결과 숫자, 큰 버튼 하나. 틀린 문제 다시 풀기와 처음부터 다시 보기는 글자 버튼 */
function EndCard({ sid, drill, set, label, more, total, ks, quizN, onTop }: { sid: string; drill: Drill; set: number; label: string; more: boolean; total: number; ks: number[]; quizN: number; onTop: () => void }) {
  useFilmStore();
  useStudy();
  useMore();
  const wrong = drill === "review" ? 0 : wrongKs(sid).length;
  const next = drill || more ? null : nextRangeOf(sid);
  // 완주 뒤 "다음": 같은 자료의 다음 범위가 없으면, 아직 다 보지 않은 내 시리즈 하나 (없으면 새 자료 올리기)
  const after = drill || more || next ? null : nextSeriesAfter(sid);
  if (drill === "more") {
    const qs = moreSet(sid, set)?.qs || [];
    const got = qs.filter((q) => q.got).length;
    const done = qs.filter((q) => q.got !== undefined).length;
    return (
      <div className="fend">
        <DoneMark />
        <h2>{done >= qs.length ? "다 풀었어요" : `${qs.length - done}문제가 남았어요`}</h2>
        <p className="sub">{label}</p>
        <div className="fres">
          <div>
            <span>맞힌 문제</span>
            <b>{`${got} / ${qs.length}`}</b>
          </div>
          {done - got ? (
            <div>
              <span>틀린 문제</span>
              <b className="r">{`${done - got}개 · 오답노트에 있어요`}</b>
            </div>
          ) : null}
        </div>
        <div className="cta">
          <MoreButton sid={sid} cls="btn primary" label="새 문제 더 만들기" />
          {wrong ? (
            <a className="textbtn" href={"#x-" + sid}>
              {`틀린 ${wrong}문제만 다시 풀기`}
            </a>
          ) : null}
          <a className="textbtn" href={closeHref(sid)}>
            시리즈로 돌아가기
          </a>
        </div>
      </div>
    );
  }
  const spaced = spacedOn();
  if (drill) {
    const left = drill === "wrong" ? wrong : dueReviews().length;
    return (
      <div className="fend">
        <DoneMark />
        <h2>{quizN ? "다 풀었어요" : drill === "review" ? "오늘 복습할 문제가 없어요" : "틀린 문제가 없어요"}</h2>
        <p className="sub">{label + (quizN ? ` · ${quizN}문제` : "")}</p>
        {spaced && quizN ? (
          <div className="fres">
            <div>
              <span>맞힌 문제</span>
              <b>{reviewSteps().length > 1 ? `${reviewSteps().slice(1).map((d) => `${d}일`).join("·")} 뒤 한 번 더` : "내일 한 번 더"}</b>
            </div>
            <div>
              <span>틀린 문제</span>
              <b className="r">내일 다시 나와요</b>
            </div>
          </div>
        ) : null}
        <div className="cta">
          <a className="btn primary" href={drill === "review" ? "#home" : closeHref(sid)}>
            {drill === "review" ? "홈으로" : "시리즈로"}
          </a>
          {left && quizN ? (
            <button type="button" className="textbtn" onClick={() => window.dispatchEvent(new Event("film:again"))}>
              {`남은 ${left}문제 다시 풀기`}
            </button>
          ) : null}
        </div>
      </div>
    );
  }
  // 이 시리즈의 확인 문제 결과 (처음 푼 답 기준)
  const answered = ks.filter((n) => !!loadShort(sid, n)?.script.quiz?.length).map((n) => seenOf(sid, n)?.quiz?.[0]).filter((v) => v != null);
  const right = answered.filter((v) => v === true).length;
  const have = ks.length;
  return (
    <div className="fend">
      <DoneMark />
      <h2>{more ? `${have}편까지 다 봤어요` : "다 봤어요"}</h2>
      <p className="sub">{label + (sid !== "ex" && total > 1 ? ` · ${total}편 중 ${have}편` : "")}</p>
      {answered.length ? (
        <div className="fres">
          <div>
            <span>맞힌 문제</span>
            <b>{`${right} / ${answered.length}`}</b>
          </div>
          {wrong ? (
            <div>
              <span>틀린 문제</span>
              <b className="r">{`${wrong}개` + (spaced ? " · 내일 다시 나와요" : " · 오답노트에 있어요")}</b>
            </div>
          ) : null}
          {spaced && right ? (
            <div>
              <span>맞힌 문제 복습</span>
              <b>{reviewSteps().length > 1 ? `${reviewSteps()[1]}일 뒤` : "내일"}</b>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="cta">
        {more ? (
          <a className="btn primary" href={"#s-" + sid}>
            {`${have + 1}편 만들기`}
          </a>
        ) : next && next.made ? (
          <a className="btn primary" href={"#s-" + next.made}>
            {`다음 범위 보기 · ${next.from}쪽~ →`}
          </a>
        ) : next ? (
          <button type="button" className="btn primary" onClick={() => continueRange(next)}>
            {`다음 범위 이어서 만들기 · ${next.from}쪽부터`}
          </button>
        ) : after ? (
          <a className="btn primary" href={after.href}>
            다음 시리즈 보기 →
          </a>
        ) : (
          <a className="btn primary" href="#make">
            새 자료 올리기 →
          </a>
        )}
        {wrong ? (
          <a className="textbtn" href={"#x-" + sid}>
            {`틀린 ${wrong}문제만 다시 풀기`}
          </a>
        ) : null}
        {sid !== "ex" && have ? <MoreButton sid={sid} cls="textbtn" /> : null}
        <button type="button" className="textbtn" onClick={onTop}>
          처음부터 다시 보기
        </button>
      </div>
    </div>
  );
}

export default function FeedView({ sid, k, drill = "" }: { sid: string; k: number; drill?: Drill }) {
  useFilmStore();
  // 새 문제(more)는 k가 묶음 번호다. 연 순간의 문제 수로 장을 고정한다
  const [moreN] = useState(() => (drill === "more" ? moreSet(sid, k)?.qs.length || 0 : 0));
  useStudy();
  const s = getSeries(sid);
  const ks = useMemo(() => (s ? madeKs(s) : []), [s]);
  // 다시 풀 문제와 복습할 문제는 연 순간의 것으로 고정한다 (풀면서 목록이 줄어도 장이 사라지지 않게)
  const [drillList] = useState<{ sid: string; k: number }[]>(() =>
    drill === "wrong" ? wrongKs(sid).map((n) => ({ sid, k: n })) : drill === "review" ? dueReviews().filter((r) => !!quizOf(r.sid, r.k)) : [],
  );
  const [reviews] = useState(() => (drill ? [] : dueReviews(sid).filter((r) => !!quizOf(sid, r.k))));
  const items = useMemo<Item[]>(() => {
    const out: Item[] = [];
    if (drill === "more") {
      const qs = moreSet(sid, k)?.qs || [];
      for (let m = 0; m < moreN; m++) if (qs[m]) out.push({ kind: "quiz", sid, k: moreKey(k, m), key: `m${k}-${m}`, tag: "more" });
      out.push({ kind: "end", key: "end" });
      return out;
    }
    if (drill) {
      drillList.forEach((x) => out.push({ kind: "quiz", sid: x.sid, k: x.k, key: `d${x.sid}-${x.k}`, tag: drill }));
      out.push({ kind: "end", key: "end" });
      return out;
    }
    for (const n of ks) {
      const sh = loadShort(sid, n);
      if (!sh || !sh.scenes) continue;
      out.push({ kind: "short", k: n, key: "s" + n });
      if (sh.script.quiz && sh.script.quiz.length) out.push({ kind: "quiz", sid, k: n, key: "q" + n, tag: "" });
      // 오늘 복습할 문제는 처음 연 편 바로 뒤에 '복습' 꼬리표를 달고 나온다
      if (n === k) reviews.forEach((r) => out.push({ kind: "quiz", sid, k: r.k, key: "r" + r.k, tag: "review" }));
    }
    out.push({ kind: "end", key: "end" });
    return out;
  }, [sid, ks, k, drill, drillList, reviews, moreN]);
  const startAt = drill ? 0 : Math.max(0, items.findIndex((it) => it.kind === "short" && it.k === k));
  const [index, setIndex] = useState(startAt);
  const scroller = useRef<HTMLDivElement>(null);
  const api = useRef<PlayerApi | null>(null);
  const [view, setView] = useState<PlayerView>(EMPTY_VIEW);
  const [sets, setSets] = useState(false);
  // "내용이 이상해요" 신고 시트를 연 편 (12/1)
  const [report, setReport] = useState(0);
  const [menu, setMenu] = useState(false);
  const [streak, setStreak] = useState(0);
  const prefs = getPrefs();
  const cur = items[Math.min(index, items.length - 1)];
  const curK = cur && cur.kind !== "end" && !isMoreKey(cur.k) ? cur.k : ks[ks.length - 1] || k;
  const total = s ? totalOf(s) : 0;

  // 처음 열 때 고른 편으로 바로 간다
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = startAt * el.clientHeight;
  }, [startAt]);
  // 열려 있는 동안 뒤 화면이 스크롤되지 않게
  useEffect(() => {
    const de = document.documentElement;
    const prev = de.style.overflow;
    de.style.overflow = "hidden";
    return () => {
      de.style.overflow = prev;
    };
  }, []);

  const scrollTo = useCallback(
    (i: number) => {
      const el = scroller.current;
      if (!el) return;
      const to = Math.max(0, Math.min(items.length - 1, i));
      el.scrollTo({ top: to * el.clientHeight, behavior: reduced() ? "auto" : "smooth" });
    },
    [items.length],
  );

  /* 카드 더미 넘김 (기존 앱, 11/23 확정): 지금 장은 왼쪽 위로 날아가고 다음 장은 뒤에서 앞으로 커진다 */
  const layers = useRef<(HTMLDivElement | null)[]>([]);
  const raf = useRef(0);
  const applyStack = useCallback(() => {
    raf.current = 0;
    const el = scroller.current;
    if (!el) return;
    const pos = el.scrollTop / Math.max(1, el.clientHeight);
    const top = Math.floor(pos);
    const red = reduced();
    layers.current.forEach((node, i) => {
      if (!node) return;
      if (red || (i !== top && i !== top + 1)) {
        if (node.style.transform) node.style.transform = "";
        return;
      }
      const p = pos - i;
      if (p >= 0) {
        if (p < 0.001) {
          node.style.transform = "";
          return;
        }
        const e = p * p * (0.6 + 0.4 * p);
        node.style.transform = `translateY(${(p * 100).toFixed(2)}%) translate(${(-30 * e).toFixed(2)}%, ${(-110 * e).toFixed(2)}%) rotate(${(-14 * e).toFixed(2)}deg)`;
      } else {
        const kk = 1 + p;
        const g = 1 - Math.pow(1 - kk, 3) + 0.05 * Math.sin(Math.PI * kk) * kk;
        node.style.transform = `translateY(${(p * 100).toFixed(2)}%) translateY(${(6 * (1 - g)).toFixed(2)}%) scale(${(0.86 + 0.14 * g).toFixed(4)})`;
      }
    });
  }, []);
  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    if (!raf.current) raf.current = requestAnimationFrame(applyStack);
    const i = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
    if (i !== index) setIndex(i);
  };
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // 아래·위 글쇠로도 넘긴다 (영상의 글쇠는 엔진이 받는다)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (sets || menu || report) return;
      if (["ArrowDown", "PageDown", "j"].includes(e.key)) {
        e.preventDefault();
        scrollTo(index + 1);
      } else if (["ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault();
        scrollTo(index - 1);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [index, scrollTo, sets, menu, report]);

  // 주소는 지금 보는 편을 따라간다 (뒤로 가기 기록은 남기지 않는다)
  useEffect(() => {
    if (cur && cur.kind === "short") {
      const h = `#w-${sid}-${cur.k}`;
      if (location.hash !== h) history.replaceState(null, "", h);
      // 이어보기: 보던 편을 남긴다. 다시 열면 홈 맨 위 카드에서 이 편부터 시작한다
      if (sid !== "ex") saveProgress(sid, cur.k);
    }
    if (cur && cur.kind === "end" && !drill && sid !== "ex" && !(s && ks.length < totalOf(s))) finishProgress(sid);
  }, [cur, sid, drill, s, ks]);

  const scenes = view.info ? view.info.beats.length : 0;
  const due = cur?.kind === "short" && view.started && !view.ended && scenes > 0 && view.beat + 1 >= Math.ceil(scenes * HOST.prefetchAt);
  const more = !!s && s.kind !== "ex" && ks.length < total;
  const label = drill === "review" ? "오늘 복습" : drill === "wrong" ? "틀린 문제 다시 풀기" : drill === "more" ? "같은 범위 새 문제" : s ? (s.kind === "ex" ? "맛보기" : s.title || "") : "";
  const close = drill === "review" ? "#home" : closeHref(sid);
  const quizN = items.filter((it) => it.kind === "quiz").length;
  const quizAt = items.slice(0, index + 1).filter((it) => it.kind === "quiz").length;
  // 제목 아래 작은 줄: 몇 편째(또는 몇 문제째)와 쪽
  const count = cur?.kind === "end" ? "" : drill ? `${Math.min(quizAt, quizN)} / ${quizN}` : total && s?.kind !== "ex" ? `${curK} / ${total}편` : "";
  const pg = cur?.kind === "short" ? pagesOf(sid, cur.k) : "";
  const sline = [count, pg].filter(Boolean).join(" · ");

  return (
    <div className="watch feed" role="dialog" aria-modal="true" aria-label={label}>
      <div className="wcol">
        <div className="fscroll" ref={scroller} onScroll={onScroll} inert={sets || menu || !!report}>
          {items.map((it, i) => (
            <section key={it.key} className="fitem" style={{ zIndex: items.length - i }} aria-label={it.kind === "short" ? titleOf(sid, it.k) : it.kind === "quiz" ? "퀴즈" : "끝"}>
              <div
                className="flayer"
                ref={(n) => {
                  layers.current[i] = n;
                }}
              >
                {it.kind === "short" ? (
                  i === index ? (
                    <LiveShort sid={sid} k={it.k} script={loadShort(sid, it.k)!.script} apiRef={api} onView={setView} swipe={i === startAt} onEnded={() => setTimeout(() => scrollTo(i + 1), 700)} />
                  ) : (
                    <div className="fstage">
                      <div className="fbox">
                        <div className="stagebox still">{Math.abs(i - index) <= 2 ? <Still sid={sid} k={it.k} /> : null}</div>
                      </div>
                      <div className="fprog"><div className="fsegs" /></div>
                    </div>
                  )
                ) : it.kind === "quiz" ? (
                  <QuizItem
                    sid={it.sid}
                    k={it.k}
                    tag={it.tag}
                    streak={streak}
                    onAnswer={(ok) => setStreak((n) => (ok ? n + 1 : 0))}
                    onNext={() => scrollTo(i + 1)}
                  />
                ) : (
                  <EndCard sid={sid} drill={drill} label={label} more={more} total={total} set={k} ks={ks} quizN={quizN} onTop={() => scrollTo(0)} />
                )}
              </div>
            </section>
          ))}
        </div>
        {/* 위쪽 줄: 뒤로 · 제목(아래 작은 줄에 몇 편째·쪽) · 소리 · ⋯ */}
        <div className="fbar" inert={sets || menu || !!report}>
          <a className="ib" href={close} aria-label="닫기">
            <Icon name="back" />
          </a>
          <span className="fttl">
            <b>
              {/* 신고한 편 표시는 제목 앞에 둔다 (제목이 길어 잘려도 보이게) */}
              {cur?.kind === "short" && isReported(sid, cur.k) ? <small className="rflag">확인 필요</small> : null}
              {cur?.kind === "short" ? titleOf(sid, cur.k) : cur?.kind === "quiz" ? titleOf(cur.sid, cur.k) : ""}
            </b>
            {sline ? <small className="fpg">{sline}</small> : null}
          </span>
          {cur?.kind === "short" ? (
            <>
              <button type="button" className="ib" aria-label={prefs.sound ? "소리 끄기" : "소리 켜기"} onClick={() => api.current?.toggleSound()}>
                <Icon name={prefs.sound ? "sound" : "mute"} />
              </button>
              <button type="button" className="ib" aria-label="더 보기" aria-haspopup="dialog" onClick={() => setMenu(true)}>
                <Icon name="more" />
              </button>
            </>
          ) : null}
        </div>
        {cur?.kind === "short" ? <Ahead sid={sid} k={cur.k} due={due} /> : null}
        {sets && <Settings api={api} sid={sid} k={curK} onClose={() => setSets(false)} />}
        {menu && cur?.kind === "short" ? (
          <MoreMenu
            onClose={() => setMenu(false)}
            onSettings={() => {
              setMenu(false);
              setSets(true);
            }}
            onReport={() => {
              setMenu(false);
              setReport(cur.k);
            }}
          />
        ) : null}
        {report ? <ReportSheet sid={sid} k={report} onClose={() => setReport(0)} /> : null}
      </div>
    </div>
  );
}
