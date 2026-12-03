"use client";
// 한 편이 끝난 뒤 올라오는 끝 화면 (확정안): 개념 카드(그림 칸, 이름, 한 줄 정리, 용어), 퀴즈 두 개와 해설 시트, 완주 칸.
// v2 (FILM_V2, design-final §3.4): 대본에 시험용 STUDY가 있으면 퀴즈 칸이 ExamQuiz가 된다. 객관식·숫자(NumPad)·서술형(RecallCard)을
// 모두 풀고, 틀린 문제는 2문제 뒤에 다시 나오며(같은 자리 다시 풀기), 틀린 답은 오개념 카드가 왜 틀렸는지 설명한다. 그 아래 기말형 연습.
// v2가 꺼져 있거나 v1 대본이면 예전 그대로다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Quiz, Script } from "@/lib/film";
import type { Problem } from "@/lib/film/core";
import { filmV2 } from "@/lib/film/flags";
import { fmtNum, gradeNum, type SelfGrade, type TimeUnit } from "@/lib/film/grade";
import { misOf } from "@/lib/film/mis9";
import { bumpMis, relearn } from "@/lib/film/study";
import NumPad from "./NumPad";
import { tossAnswer } from "@/components/toss/motion";
import { tossOn } from "@/components/toss/ui";
/** grey-ramp UI (§8.4) keeps to 해요체: the short exclamations get polite forms there; the default UI is unchanged */
const say = (base: string, toss: string): string => (tossOn() ? toss : base);
import ProblemCard, { MisCard } from "./ProblemCard";
import RecallCard from "./RecallCard";
import { blocking, makeShort, initGen, useGen } from "@/lib/film/gen";
import { entryOf, epLabel, getSeries, nextSetOf, markSeen, seenOf, titleOf, totalOf, useFilmStore, type Series, type ShortEntry } from "@/lib/film/store";
import { burstFrom } from "./fx";
import { NextSetButton } from "./NextSet";
import Still from "./Still";
import { usd } from "./format";
import { blip } from "./PlayerAudio";
import { useNow } from "./parts";

const reduced = () => {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
};

/** 이 편을 누가 어떻게 썼고 AI 비용이 얼마였는지 */
export function costLine(e: ShortEntry, s: Series | null): string {
  const t = costLineBase(e, s);
  // grey-ramp UI (§8.4): 해요체 throughout
  return tossOn() ? t.replace(/였습니다/g, "였어요").replace(/않았습니다/g, "않았어요").replace(/왔습니다/g, "왔어요") : t;
}
function costLineBase(e: ShortEntry, s: Series | null): string {
  const share = s ? s.planShare : 0;
  if (e.from === "ex") return e.note || "사람이 직접 쓴 본보기 대본이에요. AI 비용은 들지 않았습니다.";
  if (e.from === "built") {
    const c = e.cost;
    const fix = c.fix === "rewrite" ? " (자동 점검 뒤 한 번 다시 쓴 것)" : c.fix === "patch" ? " (자동 점검에 걸린 장면 하나만 고친 것)" : "";
    if (e.edited) return `Sonnet 5.5가 쓴 대본을 사람이 연출만 다듬은 편이에요. AI 비용은 대본 ${usd(c.write)}에 시리즈 계획 몫 ${usd(share)}를 더해 ${usd(c.write + share)}였습니다.`;
    return `Sonnet 5.5가 ${c.secs}초 만에 쓴 대본 그대로예요${fix}. AI 비용은 대본 ${usd(c.write)}에 시리즈 계획 몫 ${usd(share)}를 더해 ${usd(c.write + share)}였습니다.`;
  }
  const m = e.made;
  if (m.model === "mock") return "예시 모드에서 만든 편이에요. AI를 부르지 않고 준비된 대본을 가져왔습니다.";
  const fix = m.fix === "rewrite" ? ", 자동 점검 뒤 한 번 다시 씀" : m.fix === "patch" ? ", 자동 점검 뒤 걸린 장면만 고침" : "";
  // 정해 둔 모델이 아닌 다른 모델이 답했으면 그 이름을 그대로 알린다
  const other = m.model && !/sonnet-5-5/.test(m.model) ? m.model.replace(/^claude-/, "") : "";
  return (
    (other ? `${m.secs}초 만에 쓴 편이에요 (${other}, 호출 ${m.calls}번${fix}). ` : `Sonnet 5.5가 ${m.secs}초 만에 쓴 편이에요 (호출 ${m.calls}번${fix}). `) +
    (m.errs > 0 ? `자동 점검에서 ${m.errs}곳이 남아 있어요.` : "자동 점검을 통과했어요.") +
    (m.usd > 0 ? ` AI 비용은 대본 ${usd(m.usd)}에 시리즈 계획 몫 ${usd(share)}를 더해 ${usd(m.usd + share)}였습니다.` : "")
  );
}

export interface EndSheetProps {
  sid: string;
  k: number;
  script: Script;
  entry: ShortEntry;
  onReplay: () => void;
  /** v2: 오답 카드와 기말형 연습의 "원문 p.N"을 누르면 (WP6이 SourceSheet에 잇는다) */
  onSource?: (ref: string) => void;
}

/** 한 줄 정리에서 형광펜을 칠 핵심어: 용어 가운데 문장에 들어 있는 첫 것, 없으면 편 제목 */
function keyWordOf(text: string, words: string[]): [string, string, string] | null {
  for (const w of words) {
    const t = (w || "").trim();
    if (t.length < 2) continue;
    const i = text.indexOf(t);
    if (i >= 0) return [text.slice(0, i), t, text.slice(i + t.length)];
  }
  return null;
}

/** 개념 그림 칸: 영상의 한 장면을 블루 테두리 스티커 칸에 담는다 (칸만 기울이고 그림은 똑바로) */
function ConceptPicture({ sid, k }: { sid: string; k: number }) {
  const ref = useRef<HTMLDivElement>(null);
  // 9:16 장면을 정사각 칸에 꽉 채운다 (가운데를 잘라 보인다)
  useEffect(() => {
    ref.current?.querySelector("svg")?.setAttribute("preserveAspectRatio", "xMidYMid slice");
  }, []);
  return (
    <div className="cpic" aria-hidden="true">
      <div className="in" ref={ref}>
        <Still sid={sid} k={k} />
      </div>
    </div>
  );
}

const Mark = ({ ok }: { ok: boolean }) => (
  <svg viewBox="0 0 16 16" aria-hidden="true">
    {ok ? (
      <path d="M3 8.5 L6.5 12 L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    ) : (
      <path d="M4 4 L12 12 M12 4 L4 12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    )}
  </svg>
);

export default function EndSheet({ sid, k, script, entry, onReplay, onSource }: EndSheetProps) {
  useFilmStore();
  const gen = useGen();
  useEffect(() => {
    initGen();
  }, []);
  // 끝 화면은 영상이 끝난 뒤 브라우저에서만 그려지므로 처음부터 스위치를 읽어도 된다
  const [v2] = useState(filmV2);
  const exam = v2 && hasExam(script);
  const examList = exam ? examQuizzes(script) : [];
  const [examFirst, setExamFirst] = useState<(boolean | null)[]>([]);
  // v2가 꺼져 있으면 객관식만 (숫자·서술형 문제는 보기가 없다). v1 대본은 모두 객관식이라 예전과 같다
  const quiz = exam ? [] : (script.quiz ?? []).filter((q) => !q.kind || q.kind === "mcq").slice(0, 2);
  const terms = (script.plan?.terms ?? []).slice(0, 3);
  // 고른 보기. 두 번 눌러도 한 번만 센다
  const [picks, setPicks] = useState<number[]>([]);
  const picksRef = useRef<number[]>([]);
  // 해설 시트가 떠 있는 문제 (없으면 -1). 시트를 내리면 풀이는 선택지 아래 칸에 남는다
  const [open, setOpen] = useState(-1);
  const sheetRef = useRef<HTMLDivElement>(null);
  const finRef = useRef<HTMLHeadingElement>(null);
  // 끝 화면이 올라오면 초점을 여기로 옮긴다: 아래에 가려진 재생 단추에 남아 있으면 키보드와 화면 낭독기가 길을 잃는다
  useEffect(() => {
    sheetRef.current?.focus({ preventScroll: true });
  }, []);
  const shown = Math.min(quiz.length, picks.length + 1);

  // 완주 칸에 도착하면 제목에서 파티클이 한 번 터진다 (정답·완료 순간 = 팡 파티클)
  useEffect(() => {
    const el = finRef.current;
    const root = sheetRef.current;
    if (!el || !root || typeof IntersectionObserver === "undefined") return;
    let fired = false;
    const io = new IntersectionObserver(
      (es) => {
        if (fired || !es.some((x) => x.isIntersecting)) return;
        fired = true;
        burstFrom(el, undefined, 24);
        io.disconnect();
      },
      { root, threshold: 0.9 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const answer = (i: number, j: number, at?: { x: number; y: number }, el?: Element) => {
    const cur = picksRef.current;
    if (cur.length !== i) return;
    const next = [...cur, j];
    picksRef.current = next;
    setPicks(next);
    const score = next.map((p, m) => p === quiz[m].answer);
    blip(score[i]);
    markSeen(sid, k, { quiz: score });
    if (score[i] && el) burstFrom(el, at);
    setOpen(i);
  };

  /** 시트의 단추: 시트를 내리고 다음 문제(마지막이면 완주 칸)로 간다 */
  const goOn = (i: number) => {
    setOpen(-1);
    const root = sheetRef.current;
    const target = i + 1 < quiz.length ? root?.querySelectorAll<HTMLElement>(".qb")[i + 1] : finRef.current?.parentElement;
    if (!target) return;
    const smooth = !reduced();
    window.requestAnimationFrame(() => {
      try {
        target.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "start" });
      } catch {
        /* 스크롤은 없어도 된다 */
      }
      (target.querySelector<HTMLElement>(".opt") ?? finRef.current ?? target).focus({ preventScroll: true });
    });
  };

  const s = getSeries(sid);
  const n = s ? totalOf(s) : 0;
  const more = !!s && s.kind !== "ex" && k < n;
  const ready = more && !!entryOf(sid, k + 1);
  // 보는 동안 미리 만들기 시작한 다음 편이 아직 끝나지 않았는지
  const making = more && !ready && gen.busy && gen.busy.kind === "short" && gen.busy.sid === sid && gen.busy.k === k + 1 ? gen.busy : null;
  const isMaking = !!making;
  const now = useNow(isMaking);
  // 이 화면이 떠 있는 동안 다음 편을 만들고 있었는지: 다 됐거나 만들지 못한 것을 화면 낭독기에 알리고, 만들지 못했으면 단추가 "다시 만들기"가 된다
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (isMaking) setWaited(true);
  }, [isMaking]);
  const nextSay = !more || !waited ? "" : ready ? `다음 ${k + 1}편이 준비됐어요.` : making ? `다음 ${k + 1}편을 만드는 중이에요.` : `다음 ${k + 1}편을 미리 만들지 못했어요. 단추를 누르면 다시 만들어요.`;
  let next: ReactNode;
  if (!s || s.kind === "ex")
    next = (
      <a className="btn primary" href="#home">
        홈으로
      </a>
    );
  else if (ready)
    next = (
      <a className="btn primary" href={`#w-${sid}-${k + 1}`}>
        {`다음 편 보기 →`}
      </a>
    );
  else if (making)
    // 다 되면 이 자리가 "다음 편 보기"로 바뀐다. 멈춘 것처럼 보이지 않게 지난 시간을 같이 적는다
    next = (
      <button type="button" className="btn primary" disabled>
        {`다음 ${k + 1}편 만드는 중… ${Math.max(0, Math.round((now - making.t0) / 1000))}초`}
      </button>
    );
  else if (more && gen.avail === "ok" && !blocking(gen))
    next = (
      <button
        type="button"
        className="btn primary"
        onClick={() => {
          location.hash = "#s-" + sid;
          void makeShort(sid, k + 1);
        }}
      >
        {waited ? `다음 ${k + 1}편 다시 만들기 →` : `다음 ${k + 1}편 만들기 →`}
      </button>
    );
  else if (!more && nextSetOf(sid)) next = <NextSetButton sid={sid} />;
  else
    next = (
      <a className="btn primary" href={"#s-" + sid}>
        시리즈 목록으로
      </a>
    );

  // 콤보: 영상 속 질문부터 이어서 맞힌 수 (두 번째 연속 정답부터 COMBO ×2)
  const askOk = seenOf(sid, k)?.ask;
  const results = exam ? examFirst.filter((x): x is boolean => x != null) : picks.map((p, m) => p === quiz[m].answer);
  const quizN = exam ? examList.length : quiz.length;
  const streakAt: number[] = [];
  let run = askOk === true ? 1 : 0;
  for (const r of results) {
    run = r ? run + 1 : 0;
    streakAt.push(run);
  }
  const best = Math.max(askOk === true ? 1 : 0, ...streakAt);
  const right = results.filter(Boolean).length;
  const wrong = exam ? examList.map((q, m) => ({ q, m })).filter(({ m }) => examFirst[m] === false) : quiz.map((q, m) => ({ q, m })).filter(({ m }) => picks[m] != null && !results[m]);

  const name = script.title || titleOf(sid, k);
  const take = script.takeaway || script.plan?.goal || "";
  const hl = keyWordOf(take, [...terms.map((t) => t.t), name]);
  const cost = costLine(entry, s);
  return (
    <div className={"sheet" + (open >= 0 ? " xopen" : "")} ref={sheetRef} tabIndex={-1} role="region" aria-label="한 줄 정리와 확인 문제">
      {/* 개념 카드: 그림 칸 → 개념 이름 → 정의 한 줄 → 용어 */}
      <ConceptPicture sid={sid} k={k} />
      <h2 className={"cname" + (name.length > 14 ? " s" : name.length > 9 ? " m" : "")}>{name}</h2>
      {take ? (
        <p className={"csum" + (take.length > 60 ? " long" : "")}>
          <span className="sr">한 줄 정리: </span>
          {hl ? (
            <>
              {hl[0]}
              <mark>{hl[1]}</mark>
              {hl[2]}
            </>
          ) : (
            take
          )}
        </p>
      ) : null}
      {terms.length > 0 && (
        <div className="terms">
          {terms.map((t, i) => (
            <div key={i}>
              <b>{t.t}</b>
              {t.plain}
            </div>
          ))}
        </div>
      )}
      {exam && examList.length > 0 ? (
        <ExamQuiz
          list={examList}
          script={script}
          onSource={onSource}
          onFirst={(first) => {
            setExamFirst(first);
            // 처음 푼 결과만, 앞에서부터 이어서 푼 데까지 기록한다 (오답노트·복습이 읽는 자리)
            const upto = first.findIndex((x) => x == null);
            markSeen(sid, k, { quiz: (upto < 0 ? first : first.slice(0, upto)).map((x) => x === true) });
          }}
          onFinish={() => {
            const target = finRef.current?.parentElement;
            window.requestAnimationFrame(() => {
              try {
                target?.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
              } catch {
                /* 스크롤은 없어도 된다 */
              }
              finRef.current?.focus({ preventScroll: true });
            });
          }}
        />
      ) : null}
      {exam && script.probs && script.probs.length > 0 ? (
        <div className="qz">
          <ProblemCard prob={script.probs[0]} mis={script.mis} onSource={onSource} onMis={bumpMis} />
        </div>
      ) : null}
      {quiz.length > 0 && (
        <div className="qz">
          {quiz.slice(0, shown).map((q, i) => {
            const pick = picks[i];
            const done = pick != null;
            const ok = done && pick === q.answer;
            const streak = streakAt[i] ?? 0;
            return (
              <div className="qb" key={i}>
                <div className="qhead">
                  <span className="label ink">{`QUIZ #${i + 1}`}</span>
                  <span className="sr">{` (${quiz.length}문제 중)`}</span>
                  {ok && streak >= 2 ? <span className="combo">{`COMBO ×${streak}`}</span> : null}
                </div>
                <div className={"q" + (q.q.length > 34 ? " long" : "")}>{q.q}</div>
                <div className="opts">
                  {q.choices.map((c, m) => {
                    const st = done ? (m === q.answer ? " right" + (m === pick ? " picked" : "") : m === pick ? " wrong" : " dim") : "";
                    return (
                      <button
                        key={m}
                        type="button"
                        className={"opt" + st}
                        // 답한 뒤에도 초점이 사라지지 않게 disabled 대신 aria-disabled를 쓴다 (answer가 두 번째 누름을 무시한다)
                        aria-disabled={done}
                        onClick={(e) => answer(i, m, { x: e.clientX, y: e.clientY }, e.currentTarget)}
                      >
                        <span className="n" aria-hidden="true">
                          {m + 1}
                        </span>
                        <span className="t">
                          {c}
                          {done && m === q.answer ? (
                            <span className="tick" aria-hidden="true">
                              ✓
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {/* 풀이: 화면 낭독기가 바로 읽게 늘 있는 자리. 시트가 떠 있는 동안은 눈에는 시트로만 보인다 */}
                <div className={"why" + (open === i ? " sr" : "")} role="status">
                  {done ? (
                    <>
                      <b className={ok ? "ok" : "no"}>{ok ? say("정답!", "정답이에요") : say("아깝다!", "아쉬워요")}</b>
                      {(ok ? "" : `정답은 ${q.choices[q.answer]}. `) + (q.why || "")}
                    </>
                  ) : (
                    ""
                  )}
                </div>
                {open === i && done ? (
                  <div className={"xsheet" + (ok ? "" : " no")}>
                    <div className="xt" aria-hidden="true">
                      <span className="xi">
                        <Mark ok={ok} />
                      </span>
                      {ok ? say("정답이에요!", "정답이에요") : say("아깝다!", "아쉬워요")}
                    </div>
                    {!ok ? (
                      <p className="xa" aria-hidden="true">
                        {`정답: ${q.choices[q.answer]}`}
                      </p>
                    ) : null}
                    {q.why ? (
                      <p className="xw" aria-hidden="true">
                        {q.why}
                      </p>
                    ) : null}
                    {!ok ? (
                      <p className="xs" aria-hidden="true">
                        아래 오답노트에 담았어요
                      </p>
                    ) : null}
                    <button type="button" className={"btn " + (ok ? "primary" : "red")} onClick={() => goOn(i)}>
                      {ok ? (i + 1 < quiz.length ? "다음 문제 →" : "결과 보기 →") : "알겠어요, 다음 →"}
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
      {/* 완주 */}
      <div className="fin">
        <span className="label">FINISH</span>
        <h2 ref={finRef} tabIndex={-1}>
          완주했어요!
        </h2>
        <p className="sub">{s && s.kind !== "ex" ? (s.title || "") + " · " + (epLabel(sid, k) || k + "편") : "맛보기"}</p>
        <div className="stats">
          <div>
            <b>{askOk === true ? "맞힘" : askOk === false ? say("아깝다", "아쉬워요") : "-"}</b>
            <span>영상 속 질문</span>
          </div>
          <div className="hi">
            <b>{quizN ? `${right}/${quizN}` : "-"}</b>
            <span>퀴즈 정답</span>
          </div>
          <div>
            <b>{best >= 2 ? `×${best}` : "-"}</b>
            <span>최고 콤보</span>
          </div>
        </div>
        {wrong.length ? (
          <div className="wnote">
            <div className="wh">
              {`오답노트 ${wrong.length}개`}
              <span>다시 보면 또 풀 수 있어요</span>
            </div>
            {wrong.map(({ q, m }) => (
              <div className="wr" key={m}>
                <span>{q.q}</span>
                <span>{`QUIZ #${m + 1}`}</span>
              </div>
            ))}
          </div>
        ) : null}
        <div className="cta">
          {next}
          <button type="button" className="btn ghost" onClick={onReplay}>
            처음부터 다시 보기
          </button>
        </div>
        {/* 다음 편 단추가 바뀌는 것을 화면 낭독기에 알린다 (눈에는 단추의 글이 바뀌는 것으로 보인다) */}
        <p className="sr" role="status">
          {nextSay}
        </p>
        {cost && <p className="cost">{cost}</p>}
      </div>
    </div>
  );
}

// ---------- v2 시험 퀴즈 (design-final §3.4) ----------
/** 대본에 시험용 STUDY가 있는지: 숫자·서술형 문제, 오개념이 달린 보기, 시험형 문제, 기말형 연습 */
export function hasExam(script: Script): boolean {
  return !!(script.probs && script.probs.length) || (script.quiz ?? []).some((q) => (q.kind && q.kind !== "mcq") || !!q.exam || (q.mis ?? []).some(Boolean));
}
/** 이 화면에서 풀 수 있는 문제들 (최대 5개): 객관식은 보기 2개 이상, 숫자는 ans, 서술형은 채점 기준이 있어야 한다 */
function examQuizzes(script: Script): Quiz[] {
  return (script.quiz ?? [])
    .filter((q) => (q.kind === "num" ? !!q.ans : q.kind === "recall" ? !!(q.rubric && q.rubric.length) : q.choices.length >= 2))
    .slice(0, 5);
}
/** 이 문제가 노리는 오개념들 */
const trapsOf = (q: Quiz): string[] => [...(q.mis ?? []), ...(q.wrong ?? []).map((w) => w.mis)].filter((x): x is string => !!x);
/** 같은 함정을 노리는 다른 문제: 이 화면의 다른 퀴즈, 없으면 그 오개념이 걸린 기말형 연습 (다른 숫자로) */
function sameTrap(list: Quiz[], i: number, mis: string, probs: Problem[] | undefined): { j: number } | { p: Problem } | null {
  const j = list.findIndex((q, m) => m !== i && trapsOf(q).includes(mis));
  if (j >= 0) return { j };
  const p = (probs ?? []).find((x) => x.steps.some((s) => s.mis === mis));
  return p ? { p } : null;
}

/** 한 번 푼 기록. tries: 이 문제를 몇 번째 푸는지 */
interface Attempt {
  i: number;
  tries: number;
  done?: boolean;
  ok?: boolean;
  /** 객관식: 고른 보기 */
  pick?: number;
  /** 숫자: 입력한 글과 고른 단위 */
  text?: string;
  unit?: TimeUnit;
  self?: SelfGrade;
  mis?: string;
  /** 이 오개념에 몇 번째 걸렸는지 */
  count?: number;
  /** 숫자 답의 정답 값 */
  want?: number;
}
const MAX_TRIES = 3;

function ExamQuiz({ list, script, onSource, onFirst, onFinish }: { list: Quiz[]; script: Script; onSource?: (ref: string) => void; onFirst: (first: (boolean | null)[]) => void; onFinish: () => void }) {
  const [queue, setQueue] = useState<number[]>(() => list.map((_, i) => i));
  const [atts, setAtts] = useState<Attempt[]>(() => [{ i: 0, tries: 1 }]);
  const [first, setFirst] = useState<(boolean | null)[]>(() => list.map(() => null));
  const [drill, setDrill] = useState<{ at: number; p: Problem } | null>(null);
  const lastRef = useRef<HTMLDivElement>(null);
  const seenN = useRef(1);

  // 새 문제가 붙으면 그 자리로 스크롤하고 초점을 옮긴다
  useEffect(() => {
    if (atts.length <= seenN.current) return;
    seenN.current = atts.length;
    const el = lastRef.current;
    if (!el) return;
    window.requestAnimationFrame(() => {
      try {
        el.scrollIntoView({ behavior: reduced() ? "auto" : "smooth", block: "start" });
      } catch {
        /* 스크롤은 없어도 된다 */
      }
      el.querySelector<HTMLElement>(".opt, .npad button, textarea")?.focus({ preventScroll: true });
    });
  }, [atts.length]);

  const finish = (a: Attempt, at?: Element | null) => {
    const ok = !!a.ok;
    blip(ok);
    // grey-ramp UI only (no-op otherwise): haptics, the confirm check for a right number, the wrong shake
    const kind = list[a.i].kind;
    tossAnswer(ok, kind === "num" ? "num" : kind === "recall" ? "recall" : "mcq", at ?? lastRef.current);
    if (ok && at) burstFrom(at, undefined, 18);
    let count: number | undefined;
    if (!ok && a.mis) count = bumpMis(a.mis);
    setAtts((xs) => xs.map((x, n) => (n === xs.length - 1 ? { ...a, done: true, count } : x)));
    if (first[a.i] == null) {
      const f = first.map((x, n) => (n === a.i ? ok : x));
      setFirst(f);
      onFirst(f);
    }
  };

  /** 다음 문제: 틀렸으면 2문제 뒤에 다시 (세 번째까지), 맞혔으면 빠진다 */
  const goOn = (cur: Attempt, front?: number) => {
    setDrill(null);
    const pass = cur.self ? cur.self !== "wrong" : !!cur.ok;
    let q = relearn(queue, pass || cur.tries >= MAX_TRIES);
    if (front != null) q = [front, ...q.filter((x) => x !== front)];
    setQueue(q);
    if (!q.length) return onFinish();
    const i = q[0];
    setAtts((xs) => [...xs, { i, tries: xs.filter((x) => x.i === i).length + 1 }]);
  };

  const left = queue.length;
  return (
    <div className="qz">
      {atts.map((a, n) => {
        const q = list[a.i];
        const active = n === atts.length - 1;
        const kind = q.kind === "num" ? "num" : q.kind === "recall" ? "recall" : "mcq";
        const last = active && a.done;
        const rightText = kind === "num" ? fmtNum(a.want) + (q.unit ? ` ${q.unit}` : "") : kind === "mcq" ? q.choices[q.answer] : "";
        const trap = !a.ok && a.mis ? sameTrap(list, a.i, a.mis, script.probs) : null;
        const nextLabel = left <= 1 && (a.ok || a.self === "correct" || a.self === "partial" || a.tries >= MAX_TRIES) ? "결과 보기 →" : "다음 문제 →";
        return (
          <div className="qb" key={n} ref={active ? lastRef : undefined}>
            <div className="qhead">
              <span className="label ink">{`QUIZ #${a.i + 1}`}</span>
              {a.tries > 1 ? <span className="label soft">다시 풀기</span> : null}
              {q.exam ? <span className="label red">시험형</span> : null}
              <span className="sr">{` (${list.length}문제 중)`}</span>
            </div>
            <div className={"q" + (q.q.length > 34 ? " long" : "")}>{q.q}</div>
            {kind === "mcq" ? (
              <div className="opts">
                {q.choices.map((c, m) => {
                  const st = a.done ? (m === q.answer ? " right" + (m === a.pick ? " picked" : "") : m === a.pick ? " wrong" : " dim") : "";
                  return (
                    <button
                      key={m}
                      type="button"
                      className={"opt" + st}
                      aria-disabled={!!a.done || !active}
                      onClick={(e) => {
                        if (a.done || !active) return;
                        finish({ ...a, pick: m, ok: m === q.answer, mis: m === q.answer ? undefined : q.mis?.[m] || undefined }, e.currentTarget);
                      }}
                    >
                      <span className="n" aria-hidden="true">
                        {m + 1}
                      </span>
                      <span className="t">
                        {c}
                        {a.done && m === q.answer ? (
                          <span className="tick" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : kind === "num" ? (
              a.done ? (
                <div className={"numgot" + (a.ok ? " ok" : " no")}>{`내 답 ${a.text ?? ""}${a.unit ? ` ${a.unit}` : q.unit && q.unitKind !== "time" ? ` ${q.unit}` : ""}`}</div>
              ) : active ? (
                <NumPad
                  key={n}
                  unit={q.unit}
                  unitKind={q.unitKind}
                  label={q.q}
                  onSubmit={(text, unit) => {
                    const g = gradeNum(text, q, { unit });
                    finish({ ...a, text, unit, ok: g.ok, mis: g.mis, want: g.want }, lastRef.current);
                  }}
                />
              ) : null
            ) : a.done || active ? (
              <RecallCard
                key={n}
                quiz={q}
                graded={a.self}
                onGrade={(g) => finish({ ...a, self: g, ok: g === "correct" }, g === "correct" ? lastRef.current : null)}
              />
            ) : null}
            {a.done && (a.ok || kind === "recall") ? (
              <div className="why" role="status">
                <b className={a.ok ? "ok" : "no"}>{a.ok ? say("정답!", "정답이에요") : a.self === "partial" ? "절반은 왔어요" : say("다음엔 꼭!", "다음엔 맞힐 수 있어요")}</b>
                {kind === "recall" ? "" : q.why || ""}
              </div>
            ) : null}
            {a.done && !a.ok && kind !== "recall" ? (
              <MisCard
                mis={misOf(a.mis, script.mis)}
                right={rightText}
                why={q.why}
                srcRef={q.ref}
                count={a.count}
                onSource={onSource}
                onMore={
                  last && trap
                    ? () => {
                        if ("j" in trap) goOn(a, trap.j);
                        else setDrill({ at: n, p: trap.p });
                      }
                    : undefined
                }
                next={last ? { label: a.tries < MAX_TRIES ? "알겠어요, 다음 →" : nextLabel, onClick: () => goOn(a) } : undefined}
              />
            ) : null}
            {drill && drill.at === n ? (
              <ProblemCard prob={drill.p} variant={drill.p.variants.length ? 0 : -1} mode="solo" mis={script.mis} onSource={onSource} onMis={bumpMis} />
            ) : null}
            {last && (a.ok || kind === "recall") ? (
              <button type="button" className="btn primary" onClick={() => goOn(a)}>
                {nextLabel}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
