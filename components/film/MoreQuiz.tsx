"use client";
// 같은 범위 새 문제 단추: 다 풀지 않은 묶음이 있으면 이어 풀고, 없으면 새로 만든 뒤 바로 푼다 (영상은 만들지 않는다).
import { blocking, makeQuiz, useGen } from "@/lib/film/gen";
import { moreScore, moreSet, openSetOf, useMore } from "@/lib/film/more";
import { FILM_LIMITS } from "@/lib/film/types";
import { busyLine, useNow } from "./parts";

export function MoreButton({ sid, cls, label = "같은 범위 새 문제 풀기" }: { sid: string; cls: string; label?: string }) {
  useMore();
  const gen = useGen();
  const busy = gen.busy && gen.busy.kind === "quiz" && gen.busy.sid === sid ? gen.busy : null;
  const now = useNow(!!busy);
  const open = openSetOf(sid);
  if (open >= 0) {
    const left = (moreSet(sid, open)?.qs || []).filter((q) => q.got === undefined).length;
    return (
      <a className={cls} href={`#q-${sid}-${open}`}>
        {`새 문제 이어 풀기 · 남은 ${left}개 →`}
      </a>
    );
  }
  if (busy)
    return (
      <button className={cls} type="button" disabled>
        {busyLine("새 문제 만드는 중", busy.t0, now)}
      </button>
    );
  if (gen.avail !== "ok")
    return (
      <button className={cls} type="button" disabled>
        {label + " · 미공개"}
      </button>
    );
  const go = async () => {
    const h0 = window.location.hash;
    const i = await makeQuiz(sid);
    // 기다리는 동안 다른 곳으로 갔으면 그대로 둔다
    const h = window.location.hash;
    if (i >= 0 && (h === h0 || h === "#s-" + sid || h.startsWith(`#w-${sid}-`) || h.startsWith(`#q-${sid}-`))) window.location.hash = `#q-${sid}-${i}`;
  };
  return (
    <button className={cls} type="button" disabled={blocking(gen)} onClick={() => void go()}>
      {`${label} (${FILM_LIMITS.quizN}문제) →`}
    </button>
  );
}

/** 시리즈 화면의 칸: 무엇을 하는 단추인지, 지금까지 푼 새 문제 */
export function MoreBox({ sid }: { sid: string }) {
  useMore();
  const gen = useGen();
  const sc = moreScore(sid);
  const err = gen.error && gen.error.kind === "quiz" && gen.error.sid === sid ? gen.error : null;
  return (
    <section className="morebox" aria-label="같은 범위 새 문제">
      <b>같은 범위 새 문제</b>
      <p className="fine">
        {"영상은 그대로 두고, 이 시리즈에서 배운 내용으로 문제만 새로 만들어요. 앞서 푼 문제와 겹치지 않게 해요." + (sc.done ? ` 지금까지 ${sc.done}문제 중 ${sc.got}개 맞혔어요.` : "")}
      </p>
      {err ? <p className="fine err">{err.message}</p> : null}
      <MoreButton sid={sid} cls="btn small" />
    </section>
  );
}
