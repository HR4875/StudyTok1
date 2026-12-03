"use client";
// 시리즈 한 개: 트랙 라벨, 제목, 편 목록. 있는 편은 바로 보고, 없는 편은 그 자리에서 만든다.
import MockBan from "./MockBan";
import { Fragment, useEffect, useMemo, useState } from "react";
import { blocking, initGen, makeShort, stopGen, useGen, type GenState } from "@/lib/film/gen";
import { HOST } from "@/lib/film/host";
import type { LedgerItem } from "@/lib/film/ledger";
import { checkCoverage, type Coverage } from "@/lib/film/plan";
import { FILM_LIMITS } from "@/lib/film/types";
import { coverOf, coversOfFile, nextRangeOf, nextSetOf, setOf, loadShort, madeKs, pagesOf, removeSeries, seenOf, sourceInfoOf, titleOf, totalOf, useFilmStore, getSeries, type Series } from "@/lib/film/store";
import { SourceCrop } from "./ExplainSheet";
import { secs } from "./format";
import { continueRange } from "./makeDraft";
import { SetNotice } from "./NextSet";
import { MoreBox } from "./MoreQuiz";
import { Icon } from "./icons";
import { Back, Check, busyLine, useNow } from "./parts";
import SourceSheet from "./SourceSheet";
import { tossOn } from "@/components/toss/ui";

function ShortRow({ s, k, first, gen, now }: { s: Series; k: number; first: boolean; gen: GenState; now: number }) {
  const sid = s.id;
  const sh = loadShort(sid, k);
  const sn = seenOf(sid, k);
  const title = titleOf(sid, k);
  const pg = pagesOf(sid, k);
  // 세트로 나눈 시리즈는 세트 안 순번 ("2/6편")
  const st = setOf(sid, k);
  const num = st ? String(st.i) : String(k);
  const head = (
    <>
      <span className="t">
        {title}
      </span>
    </>
  );
  if (sh && sh.scenes) {
    const quiz = (sh.script.quiz || []).length;
    const got = sn?.quiz ? sn.quiz.filter(Boolean).length : 0;
    let meta = (st ? `${st.i}/${st.n}편 · ` : "") + secs(sh.dur) + (sn?.done ? (sn.quiz && sn.quiz.length ? ` · 문제 ${got}/${quiz} 맞힘` : " · 다 봤어요") : quiz ? ` · 문제 ${quiz}` : "") + (pg ? ` · ${pg}` : "");
    if (sh.entry.from === "mine") meta += " · 내가 만든 편";
    return (
      <a className={"row" + (sn?.done ? " done" : "")} href={`#w-${sid}-${k}`}>
        <span className="num">{sn?.done ? <Icon name="check" /> : num}</span>
        <span>
          {head}
          <span className="m">{meta}</span>
        </span>
        <span className="go" aria-hidden="true">
          <Icon name="chev" />
        </span>
      </a>
    );
  }
  const busy = gen.busy && gen.busy.kind === "short" && gen.busy.sid === sid && gen.busy.k === k ? gen.busy : null;
  const err = gen.error && gen.error.kind === "short" && gen.error.sid === sid && gen.error.k === k ? gen.error : null;
  let m;
  if (busy)
    m = (
      <span className="busy">
        <span className="spin" />
        <span>{(busy.ahead ? "미리 만드는 중 · " : "") + busyLine(busy.message, busy.t0, now)}</span>
      </span>
    );
  else m = err ? err.message : sh ? "이 기기에 남은 대본을 읽지 못했어요. 다시 만들 수 있어요." : "아직 만들지 않은 편";
  let action;
  if (busy)
    action = (
      <button className="btn ghost small" type="button" onClick={stopGen}>
        그만
      </button>
    );
  else if (gen.avail === "ok")
    action = (
      <button className={"btn small " + (first ? "primary" : "ghost")} type="button" disabled={blocking(gen)} onClick={() => void makeShort(sid, k)}>
        {sh ? "다시 만들기" : "만들기"}
      </button>
    );
  else action = <span className="chip">미공개</span>;
  return (
    <div className={"row locked" + (busy ? " making" : "")}>
      <span className="num">{num}</span>
      <span>
        {head}
        <span className="m">{m}</span>
      </span>
      {action}
    </div>
  );
}

/** PDF에서 만든 시리즈: 파일의 몇 쪽 중 어디를 다뤘는지, 남은 쪽은 이어서 만들기 (끝까지 보지 않아도 여기서 바로) */
function CoverBox({ id }: { id: string }) {
  const c = coverOf(id);
  if (!c) return null;
  const segs = coversOfFile(id);
  const next = nextRangeOf(id);
  const done = new Set<number>();
  segs.forEach((x) => {
    for (let n = x.start; n <= x.end; n++) done.add(n);
  });
  const pct = (n: number) => (n / c.last) * 100 + "%";
  const nextPart = next && next.made ? coverOf(next.made)?.part : 0;
  // 세트로 나눈 시리즈: 남은 세트를 알리고 바로 만들 수 있게 (말없이 자르지 않는다)
  if (nextSetOf(id)) {
    const x = nextSetOf(id)!;
    return (
      <section className="pcover" aria-label="다룬 쪽">
        <div className="ch">
          <b>{`${x.set - 1}세트까지 · p.${c.start}–${c.end}`}</b>
          <span>{`${c.last}쪽 중 ${c.end - c.start + 1}쪽 다뤘어요`}</span>
        </div>
        <div className="cbar" role="img" aria-label={`${c.last}쪽 중 ${c.end - c.start + 1}쪽`}>
          <i className="me" style={{ left: pct(c.start - 1), width: pct(c.end - c.start + 1) }} />
        </div>
        <SetNotice sid={id} className="inbox" />
      </section>
    );
  }
  return (
    <section className="pcover" aria-label="다룬 쪽">
      <div className="ch">
        <b>{`${c.part}부 · p.${c.start}–${c.end}`}</b>
        <span>{`${c.last}쪽 중 ${done.size}쪽 다뤘어요`}</span>
      </div>
      <div className="cbar" role="img" aria-label={`${c.last}쪽 중 ${done.size}쪽`}>
        {segs.map((x) => (
          <i key={x.sid} className={x.sid === id ? "me" : ""} style={{ left: pct(x.start - 1), width: pct(x.end - x.start + 1) }} />
        ))}
      </div>
      {next ? (
        next.made ? (
          <a className="btn ghost small" href={"#s-" + next.made}>
            {`${nextPart || c.part + 1}부 보기 · ${next.from}쪽~ →`}
          </a>
        ) : (
          <>
            <p className="fine">{`${next.from}–${c.last}쪽은 아직 다루지 않았어요. 한 시리즈는 ${FILM_LIMITS.planDefault}편까지라 남은 쪽은 이어서 만들어요.`}</p>
            <button className="btn small" type="button" onClick={() => continueRange(next)}>
              {`${next.from}쪽부터 이어서 만들기 →`}
            </button>
          </>
        )
      ) : (
        <p className="fine">파일의 마지막 쪽까지 다뤘어요.</p>
      )}
    </section>
  );
}

// ---------- v2: 자료를 빠짐없이 다뤘는지 (design-final §2.4) ----------

const KIND_NAME: Record<string, string> = {
  def: "정의",
  list: "목록",
  formula: "공식",
  figure: "그림",
  example: "예제",
  step: "풀이 단계",
  mechanism: "원리",
  case: "사례",
  process: "과정",
  table: "표",
  caveat: "주의",
};

/** v2 시리즈의 점검 결과 (1단계 목록이 있는 시리즈만. v1 시리즈는 null) */
function useCoverage(s: Series): Coverage | null {
  const plan = s.plan;
  const info = sourceInfoOf(s.id);
  const key = info ? `${info.pages}|${info.figures.join(",")}|${info.blank.join(",")}` : "";
  const made = s.shorts;
  return useMemo(() => {
    if (!plan || !plan.ledger || !key) return null;
    const i = sourceInfoOf(s.id);
    if (!i) return null;
    // 만든 편이 있으면 C4–C7(이유, 예제 숫자, 기술, 기호)도 본다
    const shorts: Record<number, string> = {};
    for (const [k, e] of Object.entries(made)) if (e && e.raw) shorts[Number(k)] = e.raw;
    const cov = checkCoverage(plan, plan.ledger, { pages: i.pages || undefined, figures: i.figures, blank: i.blank, ...(Object.keys(shorts).length ? { shorts } : {}) });
    return cov;
  }, [plan, key, s.id, made]);
}

/** ITEM 한 개: 종류·쪽·내용, 원문 조각, 원문 보기 */
function ItemCard({ sid, it, tag, onSource }: { sid: string; it: LedgerItem; tag: string; onSource: (it: LedgerItem) => void }) {
  return (
    <li className="covitem">
      <div className="ch">
        <span className="ctag">{tag}</span>
        <span className="ck">{`${KIND_NAME[it.kind] || it.kind} · p.${it.pages.length > 1 ? `${it.pages[0]}-${it.pages[it.pages.length - 1]}` : it.page}`}</span>
      </div>
      <p className="ct">{it.text}</p>
      {it.why ? <p className="cw">{`왜? ${it.why}`}</p> : null}
      <SourceCrop sid={sid} page={it.page} item={it.box ? it.id : undefined} />
      <button type="button" className="linkbtn" onClick={() => onSource(it)}>
        {`원문 p.${it.page} 보기`}
      </button>
    </li>
  );
}

/** 시리즈 머리의 한 줄: "자료 47쪽 중 46쪽 반영 · 핵심 49개 중 49개 · 빈 페이지 1". 누르면 빠진 것과 부록으로 뺀 것 */
function CoverageHead({ sid, cov, done }: { sid: string; cov: Coverage; done: boolean }) {
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<LedgerItem | null>(null);
  const st = cov.stats;
  const rest = [...cov.uncovered.map((it) => ({ it, tag: "빠짐" })), ...cov.appendix.map((it) => ({ it, tag: "글 카드" }))];
  // 만든 편의 점검 C4–C7 (이유, 예제 숫자, 계산 문제, 기호): 펼치면 보인다
  const checks = cov.issues.filter((x) => /^C[4-7]$/.test(x.code));
  const openable = rest.length > 0 || checks.length > 0;
  // 다 만든 뒤에도 어느 편에도 없는 ITEM은 "빠진 개념" 카드로 보여 준다 (AI를 다시 부르지 않는다)
  const missing = done ? cov.uncovered : [];
  return (
    <>
      <section className="covhead" aria-label="자료를 얼마나 다뤘는지">
        <button type="button" className="covline" aria-expanded={open} disabled={!openable} onClick={() => setOpen((o) => !o)}>
          <span>
            자료 <b>{`${st.pages}쪽`}</b> 중 <b>{`${st.pagesUsed}쪽`}</b> 반영 · 핵심 <b>{`${st.vital}개`}</b> 중 <b>{`${st.vitalCovered}개`}</b>
            {st.items > st.vital ? ` · 전체 ${st.items}개 중 ${st.itemsCovered}개` : ""}
            {st.blank ? ` · 빈 페이지 ${st.blank}` : ""}
          </span>
          {openable ? <Icon name="down" /> : null}
        </button>
        {open && rest.length ? (
          <ul className="covlist">
            {rest.slice(0, 40).map(({ it, tag }) => (
              <ItemCard key={it.id} sid={sid} it={it} tag={tag} onSource={setSrc} />
            ))}
          </ul>
        ) : null}
        {open && checks.length ? (
          <div className="covchecks">
            {checks.slice(0, 12).map((x, i) => (
              <p key={i} className="fine">{x.msg}</p>
            ))}
          </div>
        ) : null}
      </section>
      {missing.length ? (
        <section className="covmiss" aria-label="빠진 개념">
          <h2>{`빠진 개념 ${missing.length}개`}</h2>
          <p className="fine">영상에 들어가지 못한 내용이에요. 원문과 같이 읽어 보세요.</p>
          <ul className="covlist">
            {missing.slice(0, 40).map((it) => (
              <ItemCard key={it.id} sid={sid} it={it} tag="빠진 개념" onSource={setSrc} />
            ))}
          </ul>
        </section>
      ) : null}
      {src ? <SourceSheet sid={sid} page={src.page} item={src.box ? src.id : undefined} find={src.box ? undefined : src.text} onClose={() => setSrc(null)} /> : null}
    </>
  );
}

/** 내가 만든 시리즈 지우기: 한 번 더 묻고 지운다 */
function DeleteSeries({ id }: { id: string }) {
  const [asking, setAsking] = useState(false);
  const remove = () => {
    // 홈으로 옮긴 다음에 지워야 지워진 시리즈 화면이 잠깐도 비어 보이지 않는다
    window.addEventListener("hashchange", () => removeSeries(id), { once: true });
    window.location.hash = "#home";
  };
  return (
    <div className="del">
      {asking ? (
        <>
          <span className="fine">이 시리즈와 만든 편을 지울까요?</span>
          <button className="btn ghost small" type="button" onClick={remove}>
            지우기
          </button>
          <button className="btn ghost small" type="button" onClick={() => setAsking(false)}>
            {/* the grey-ramp UI never says 취소 (§8.4) */}
            {tossOn() ? "닫기" : "취소"}
          </button>
        </>
      ) : (
        <button className="linkbtn" type="button" onClick={() => setAsking(true)}>
          이 시리즈 지우기
        </button>
      )}
    </div>
  );
}

/** 시리즈 제목 끝의 괄호(개념 이름)는 제목 아래 회색 줄로 내린다: "…정해질까? (이항모형)" → 제목 "…정해질까?", 꼬리 "이항모형" */
//   "…될까? 감가상각 세 가지 방법" → 제목 "…될까?", 꼬리 "감가상각 세 가지 방법"
//   "주가가 22 아니면 18뿐일 때, 옵션 값은 어떻게 정해질까?" → 앞의 조건은 빼고 질문만 (시안 11/29)
function splitTitle(t: string): { title: string; tag: string } {
  let title = t.trim();
  let tag = "";
  const paren = /^(.*\S)\s*\(([^()]{1,20})\)$/.exec(title);
  if (paren) [title, tag] = [paren[1], paren[2]];
  const rest = /^(.+\?)\s+(\S.{0,24})$/.exec(title);
  if (rest && !tag) [title, tag] = [rest[1], rest[2]];
  const lead = /^.+?,\s+(.+\?)$/.exec(title);
  if (lead) title = lead[1];
  return { title, tag };
}

/** 훅을 늘 같은 순서로 부르려고 시리즈가 없을 때 넘기는 빈 시리즈 */
const EMPTY_SERIES: Series = { id: "", kind: "ex", kicker: "", title: "", plan: null, planText: "", planShare: 0, cut: false, shorts: {} };

function noteOf(gen: GenState, id: string): string {
  // 한 번에 하나만 만든다: 다른 곳에서 만드는 중이면 단추가 꺼져 있는 까닭을 알린다
  if (gen.busy && blocking(gen) && (gen.busy.kind === "plan" || gen.busy.sid !== id)) return "지금 다른 것을 만드는 중이에요. 한 번에 하나씩 만들어서, 끝나면 여기서도 만들 수 있어요.";
  // 미리 만들던 편은 사람이 누른 만들기에 자리를 내준다: 누르기 전에 그렇게 된다는 것을 알린다
  if (gen.busy && gen.busy.ahead) return "보시는 동안 다음 편을 미리 만드는 중이에요. 다른 편의 만들기를 누르면 미리 만들던 편은 멈추고, 그 편은 나중에 다시 만들 수 있어요.";
  if (gen.avail === "ok")
    return HOST.seriesReady;
  if (gen.avail === "wait") return "새 편을 만들 수 있는지 확인하는 중이에요.";
  if (gen.avail === "down") return HOST.seriesDown;
  return HOST.seriesNone;
}

/** 이 시리즈의 편을 만드는 동안 목록 위에 뜨는 칸: 확정안 로딩 화면과 같은 말 (단계, 편 이름 칩, 준비된 편부터 보기) */
function Making({ s, k, message, t0, have }: { s: Series; k: number; message: string; t0: number; have: number[] }) {
  const now = useNow(true);
  const n = totalOf(s);
  const gone = Math.max(0, (now - t0) / 1000);
  // 한 편은 보통 15초 안팎: 그 시간에 맞춰 차고, 끝까지 차지는 않는다
  const progress = Math.min(0.92, gone / 20);
  const first = have.find((x) => !seenOf(s.id, x)?.done) ?? have[0];
  return (
    <section className="mk" aria-label={`${k}편 만드는 중`}>
      <h2>{`${k}편 만드는 중 ${have.length}/${n}`}</h2>
      <div className="pbar" aria-hidden="true">
        <i style={{ width: Math.round(progress * 100) + "%" }} />
      </div>
      <p className="tip">{busyLine(message, t0, now)}</p>
      <div className="checks">
        <Check state="done" label="자료 읽기" />
        <Check state="done" label="개념 찾고 그림 고르기" detail={`${n}개`} />
        <Check state="doing" label="쇼츠 만들기" detail={`${have.length} / ${n}`} />
        <div className="tchips">
          {Array.from({ length: n }, (_, i) => i + 1).map((x) => (
            <span key={x} className={have.includes(x) ? "ok" : x === k ? "now" : ""}>
              {(have.includes(x) ? "✓ " : "") + titleOf(s.id, x)}
            </span>
          ))}
        </div>
      </div>
      {first ? (
        <a className="btn onblue" href={`#w-${s.id}-${first}`}>
          {`준비된 ${have.length}편부터 보기 →`}
        </a>
      ) : (
        <button className="btn onblue" type="button" disabled>
          1편이 준비되면 바로 볼 수 있어요
        </button>
      )}
    </section>
  );
}

export default function SeriesView({ id }: { id: string }) {
  useFilmStore();
  const gen = useGen();
  const mine = !!gen.busy && gen.busy.kind === "short" && gen.busy.sid === id ? gen.busy : null;
  const now = useNow(!!mine);
  const [open, setOpen] = useState(false);
  const cov = useCoverage(getSeries(id) ?? EMPTY_SERIES);
  // 서버 확인이 앞에서 실패했으면 이 화면에 들어올 때 다시 묻는다
  useEffect(() => {
    initGen();
  }, []);
  const s = getSeries(id);
  if (!s || !s.plan || s.kind === "ex") return null;
  const n = totalOf(s);
  const have = madeKs(s);
  const ks = Array.from({ length: n }, (_, i) => i + 1);
  const next = ks.find((k) => !have.includes(k));
  const done = have.filter((k) => seenOf(id, k)?.done).length;
  // 안 만든 편은 다음 한 편만 두고 접는다 (만드는 중이거나 실패한 편은 늘 보인다)
  const live = (k: number) => have.includes(k) || k === next || (gen.busy?.kind === "short" && gen.busy.sid === id && gen.busy.k === k) || (gen.error?.kind === "short" && gen.error.sid === id && gen.error.k === k);
  const hide = open ? [] : ks.filter((k) => !live(k));
  const folded = hide.length > 1 ? hide : [];
  const shown = ks.filter((k) => !folded.includes(k));
  // 이어 보기: 아직 다 보지 않은 첫 편 (모두 봤으면 첫 편)
  const cont = have.find((k) => !seenOf(id, k)?.done) ?? have[0];
  const head = splitTitle(s.title || "이름 없는 시리즈");
  // 만든 편의 길이를 더해 대략 몇 분짜리인지 (만들지 않은 편은 셈하지 않는다)
  // 다 만들지 않았으면 만든 편의 평균 길이로 어림한다
  const made = have.reduce((a, k) => a + (loadShort(id, k)?.dur || 0), 0);
  const mins = have.length ? Math.max(1, Math.round(((made / have.length) * n) / 60)) : 0;
  return (
    <>
      <header className="top">
        <Back href="#home">
          <span className="sr">홈</span>
        </Back>
      </header>
      <div className="shead sh2">
        <p className="kick">{s.kicker.replace(/에서$/, "")}</p>
        <h1>{head.title}</h1>
        <p className="sub">{(head.tag ? head.tag + " · " : "") + `${n}편` + (mins ? ` · 약 ${mins}분` : "")}</p>
      </div>
      <div className="seen">
        <div className="bar" aria-hidden="true">
          <i style={{ width: (n ? Math.round((done / n) * 100) : 0) + "%" }} />
        </div>
        <b>{`${done}편 봤어요`}</b>
      </div>
      {gen.mock ? <MockBan /> : null}
      {cov ? <CoverageHead sid={id} cov={cov} done={have.length >= n} /> : null}
      <CoverBox id={id} />
      {s.plan.after ? (
        <div className="after">
          <b>다 보면 할 수 있어요</b>
          {s.plan.after.includes(" / ") ? (
            <ul>
              {s.plan.after.split(" / ").map((x) => (
                <li key={x}>{x.trim()}</li>
              ))}
            </ul>
          ) : (
            s.plan.after
          )}
        </div>
      ) : null}
      {/* 미리 만드는 편은 목록의 그 줄에서만 알린다: 누르지 않은 것 때문에 화면이 밀려 내려가지 않게 */}
      {mine && !mine.ahead ? <Making s={s} k={mine.k} message={mine.message} t0={mine.t0} have={have} /> : null}
      <div className="list">
        {shown.map((k) => {
          const st = setOf(id, k);
          return (
            <Fragment key={k}>
              {st && st.sets > 1 && st.i === 1 ? <p className="sethead">{`${st.set}세트`}</p> : null}
              <ShortRow s={s} k={k} first={k === next} gen={gen} now={now} />
            </Fragment>
          );
        })}
        {folded.length ? (
          <button className="fold" type="button" aria-expanded="false" onClick={() => setOpen(true)}>
            {`${folded.length}편 더 만들 수 있어요`}
            <Icon name="down" />
          </button>
        ) : null}
      </div>
      {coverOf(id) ? null : <SetNotice sid={id} />}
      {have.length ? <MoreBox sid={id} /> : null}
      {have.length < n && noteOf(gen, id) ? <p className="note">{noteOf(gen, id)}</p> : null}
      {s.kind === "mine" ? (
        <>
          {s.cut && !setOf(id, 1) ? <p className="fine ex">자료나 계획이 길어서 다 담지 못한 부분은 뺐어요.</p> : null}
          <DeleteSeries key={id} id={id} />
        </>
      ) : null}
      {cont ? (
        <div className="dock">
          <a className="btn primary" href={`#w-${id}-${cont}`}>
            {done && done < have.length ? "이어 보기" : done ? "처음부터 다시 보기" : `${cont}편부터 보기`}
          </a>
        </div>
      ) : null}
    </>
  );
}
