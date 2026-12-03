"use client";
// 내 자료로 만들기: 주제, 파일, 붙여 넣은 글로 시리즈를 계획하고 1편까지 만든다. 모양은 확정안의 쪽 고르기 화면.
import { COPY } from "@/lib/film/copy";
import { useEffect, useMemo, useState, type DragEvent, type FormEvent, type ReactNode } from "react";
import { createStage } from "./pdfm/stage";
import { loadPdfmPages } from "./pdfm/player";
import { pdfmShortOf } from "./pdfm/view";
import { episodePages, isV2Short } from "@/lib/film/pdfm2";
import { dryBuild } from "@/lib/pdfm/make";
import type { PdfmScript as Script2 } from "@/lib/pdfm/types";
import { recommendDesign } from "@/lib/film/design";
import { SKINS, SKIN_LIST } from "@/lib/film/skins";
import { blocking, dismissV2, exportRun, initGen, makePlan, makeSeriesPdfm, makeSeriesV2, resumeV2, retryGen, stopGen, stopV2, useGen, USD_PER_PAGE, type V2Run } from "@/lib/film/gen";
import { filmPdfm, filmV2 } from "@/lib/film/flags";
import { onShortReady, useProgress, type Progress } from "@/lib/film/progress";
import { HOST } from "@/lib/film/host";
import { pagesIn, pickPages } from "@/lib/film/plan";
import { dropsOf, filteredOf, filterLine, getSeries, madeKs, nextPartOf, pdfmOf, useFilmStore, type Filtered } from "@/lib/film/store";
import { FILM_LIMITS } from "@/lib/film/types";
import { Icon } from "./icons";
import { FILE_ACCEPT, getDraft, resetDraft, setDraft, sourceOf, takeFiles, useDraft, type MakeDraft } from "./makeDraft";
import { CardStack, Check, busyLine, useNow } from "./parts";
import { GameShell } from "./games/GameShell";
import { SET_PAGES } from "@/lib/film/sets";

type Way = "" | "pdf" | "topic" | "paste";
const WAYS: { id: Exclude<Way, "">; icon: "up" | "text" | "note"; name: string; hint: string; ask: string }[] = [
  { id: "pdf", icon: "up", name: "PDF나 강의자료 올리기", hint: "PDF · 워드 · 사진(PNG, JPG)", ask: "자료를 올려 주세요" },
  { id: "topic", icon: "text", name: "주제만 적기", hint: "한 줄이면 돼요", ask: "어떤 주제로 만들까요?" },
  { id: "paste", icon: "note", name: "필기 붙여 넣기", hint: "노트 내용을 그대로 넣어요", ask: "내용을 붙여 넣어 주세요" },
];
const wayOf = (d: MakeDraft): Way => (d.pages || d.file || d.resume ? "pdf" : d.paste.trim() ? "paste" : d.topic.trim() ? "topic" : "");

const FILE_HINT = "PDF, 워드(.docx), 사진(PNG, JPG) 모두 올릴 수 있어요. 사진은 여러 장(최대 6장)을 한 번에 골라도 돼요.";

/** 읽을 쪽을 잘못 적었으면 그 까닭 (괜찮으면 ""). 말없이 다른 쪽을 읽거나 엉뚱한 안내가 나오지 않게 한다. */
function rangeProblem(d: MakeDraft): string {
  const r = d.range.trim();
  if (!r || !d.pages) return "";
  const last = d.pages.length ? d.pages[d.pages.length - 1].n : 0;
  const want = pagesIn(r);
  if (!want.size) return '읽을 쪽은 "12-45"처럼 숫자로 적어 주세요.';
  if (!d.pages.some((p) => want.has(p.n) && p.text)) return `그 쪽에는 읽을 글자가 없어요. 1쪽부터 ${last}쪽 사이에서 적어 주세요.`;
  return "";
}

/** v2 (FILM_V2): PDF를 쪽 분류까지 마쳤으면 목록 → 지도 → 편 길로 만든다 */
const v2Ready = (d: MakeDraft, v2: boolean): boolean => v2 && !!d.kinds && !!d.kinds.length && !!d.doc && !!d.pages;

export async function submit(v2: boolean) {
  const d = getDraft();
  const bad = rangeProblem(d);
  if (bad) {
    setDraft({ err: bad });
    return;
  }
  const topic = d.topic.trim();
  const source = sourceOf(d);
  const images = d.images;
  if (!topic && !source && !images.length) {
    setDraft({ err: "주제를 적거나 자료를 올려 주세요." });
    return;
  }
  setDraft({ err: "" });
  if (v2Ready(d, v2 || filmPdfm()) && d.pages && d.kinds && d.doc) {
    // 만드는 동안 이 화면에 진행과 게임이 보인다. 1편이 준비되면 "보기"가 뜬다 (화면을 옮기지 않는다)
    const src = { topic, label: d.file, skin: d.skin, doc: d.doc, kinds: d.kinds, pages: d.pages, range: d.range, file: d.file };
    // 원본 PDF 모션그래픽 (1202_C): 공식 쪽을 코드가 고르고, 편마다 대본 JSON 한 번
    if (filmPdfm()) await makeSeriesPdfm(src);
    else await makeSeriesV2(src);
    return;
  }
  const used = d.pages ? pickPages(d.pages, d.range, FILM_LIMITS.sourceChars).used : [];
  const from = d.pages && used.length && d.pages.length ? { file: d.file, start: used[0].n, to: used[used.length - 1].n, last: d.pages[d.pages.length - 1].n } : undefined;
  const id = await makePlan(topic, source, d.pages || images.length ? d.file : "", d.skin, from, images);
  // 기다리는 동안 다른 화면으로 갔으면 그 화면을 그대로 둔다
  if (id && window.location.hash === "#make") window.location.hash = "#s-" + id;
}

/** 계획하는 동안: 확정안의 로딩 화면 (오션 블루 바탕, 기울어진 스티커 카드 더미, 진행을 세는 큰 제목, 단계 목록, 정해진 편 이름) */
function Planning({ message, titles, t0, file }: { message: string; titles: string[]; t0: number; file: string }) {
  const now = useNow(true);
  const plan = FILM_LIMITS.planDefault;
  const secsGone = Math.max(0, (now - t0) / 1000);
  // 계획에는 정해진 진행률이 없다: 편 이름이 하나씩 정해질 때마다 나아가고, 그 전에는 시간에 따라 조금씩 (끝까지 차지는 않는다)
  const progress = Math.min(0.9, titles.length ? 0.25 + (0.6 * titles.length) / plan : Math.min(0.22, secsGone / 150));
  return (
    <div className="load">
      <div className="xtop">
        <button type="button" className="xbtn" aria-label="그만두기" onClick={stopGen}>
          <Icon name="close" />
        </button>
        <span className="fname">{file || "새 시리즈"}</span>
      </div>
      <div className="mid">
        <CardStack label={titles.length ? titles[titles.length - 1] : "개념 찾는 중"} />
        <h2 role="status">{titles.length ? `시리즈 계획 중 ${titles.length}편째` : "자료를 읽고 있어요"}</h2>
        <div className="pbar" aria-hidden="true">
          <i style={{ width: Math.round(progress * 100) + "%" }} />
        </div>
        <p className="tip">{busyLine(message, t0, now)}</p>
      </div>
      <div className="checks">
        <Check state="done" label="자료 읽기" />
        <Check state="doing" label="개념 찾고 그림 고르기" detail={titles.length ? `${titles.length}개` : `${Math.round(secsGone)}초`} />
        <Check state="todo" label="쇼츠 만들기" detail={`0 / ${titles.length || plan}`} />
        {titles.length ? (
          <div className="tchips">
            {titles.map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="foot2">
        <button className="btn onblue" type="button" disabled>
          1편이 준비되면 바로 볼 수 있어요
        </button>
        {HOST.planQuiet ? <p className="fine">{HOST.planQuiet}</p> : null}
      </div>
    </div>
  );
}

const KRW_PER_USD = 1430;
const V2_STEPS: { stage: Progress["stage"]; label: string }[] = [
  { stage: "read", label: "자료 읽기" },
  { stage: "inventory", label: "쪽마다 개념 목록 만들기" },
  { stage: "map", label: "편 나누고 그림 고르기" },
  { stage: "short1", label: "1편 만들기" },
  { stage: "rest", label: "나머지 편 만들기" },
];
const stepIndex = (p: Progress): number => {
  if (p.stage === "done") return V2_STEPS.length;
  const i = V2_STEPS.findIndex((s) => s.stage === p.stage);
  return i >= 0 ? i : p.readyShorts ? 4 : 3;
};

/** 한 편이 준비될 때마다 잠깐 뜨는 알림 ("1편 준비됐어요 · 보기"). 게임을 멈추지 않는다 */
function ReadyToast({ sid }: { sid: string }) {
  const [k, setK] = useState(0);
  useEffect(() => {
    let timer = 0;
    const off = onShortReady((s, n) => {
      if (s !== sid) return;
      setK((cur) => (cur && cur < n ? cur : n));
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setK(0), 6000);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [sid]);
  if (!k || !sid) return null;
  return (
    <a className="btn onblue" role="status" href={`#w-${sid}-${k}`} style={{ position: "fixed", left: 16, right: 16, top: 64, zIndex: 40, textAlign: "center", maxWidth: 528, margin: "0 auto" }}>
      {`${k}편 준비됐어요 · 보기`}
    </a>
  );
}

// ---------- 원문 확인 한 줄 (12/3 기획 확정 5): 시리즈 만들기 완료 화면에만, 만든 편 모두를 모아서 ----------
/** 편마다 조립해 본 결과 (sid:k:대본 길이) */
const checked = new Map<string, Filtered[] | null>();
/** 한 편을 화면 밖에서 조립해 보고, 원문에서 확인이 안 돼 빠진 장면(길이 컷 제외)을 센다. 쪽 그림을 못 구하면 null */
async function checkEpisode(doc: string, win: number[], script: { scenes?: unknown[] }, v2 = false): Promise<Filtered[] | null> {
  // 새 엔진 편: 만들 때와 같은 조립 검사(dryBuild)의 fails (i = 대본 장면 번호, 길이 컷은 없다)
  if (v2) {
    const pp = await episodePages(doc, win, false);
    if (!pp) return null;
    const r = dryBuild(pp, script as Script2);
    const sc = script.scenes || [];
    return r.fails.map((f) => filteredOf(f.i != null && f.i >= 0 ? sc[f.i] : null, win));
  }
  const pages = await loadPdfmPages(doc, win);
  if (!Object.keys(pages).length) return null;
  // 재는 값이 0이 되지 않게 화면 밖에 잠깐 붙인다
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-20000px;top:0;width:1080px;height:1920px;visibility:hidden;pointer-events:none";
  document.body.appendChild(host);
  try {
    const r = createStage(host).build(pages, script as Parameters<ReturnType<typeof createStage>["build"]>[1]) as { log: string[]; fails?: { i?: number; pages?: number[] }[] };
    const sc = script.scenes || [];
    // 새 엔진은 fails(i = 대본 장면 번호)를 준다. 예전 장면 틀은 로그로 짚는다
    if (Array.isArray(r.fails)) return r.fails.map((f) => filteredOf(f.pages?.length ? f : f.i != null && f.i >= 0 ? sc[f.i] : null, win));
    return dropsOf(sc, r.log || []).filter((d) => !d.len).map((d) => filteredOf(sc[d.i], win));
  } catch {
    return null;
  } finally {
    host.remove();
  }
}
/** "6편 완성됐어요" 밑 한 줄: 다 세기 전에는 비워 둔다 */
export function FilterLine({ sid, className, style }: { sid: string; className?: string; style?: React.CSSProperties }) {
  useFilmStore();
  const [, bump] = useState(0);
  const s = getSeries(sid);
  const doc = pdfmOf(sid)?.doc || "";
  const eps = (s ? madeKs(s) : []).map((k) => ({ k, sh: pdfmShortOf(sid, k) })).filter((x) => !!x.sh);
  const keyOf = (k: number, n: number) => `${sid}:${k}:${n}`;
  const sig = eps.map((x) => keyOf(x.k, x.sh!.script.scenes?.length || 0)).join(",");
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const x of eps) {
        const key = keyOf(x.k, x.sh!.script.scenes?.length || 0);
        if (checked.has(key) || !doc) continue;
        checked.set(key, await checkEpisode(doc, x.sh!.pages, x.sh!.script, isV2Short(x.sh)).catch(() => null));
        if (live) bump((n) => n + 1);
      }
    })();
    return () => {
      live = false;
    };
    // sig가 같으면 같은 편들이다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, doc]);
  if (!eps.length) return null;
  const rs = eps.map((x) => checked.get(keyOf(x.k, x.sh!.script.scenes?.length || 0)));
  if (rs.some((r) => r === undefined)) return null;
  const ok = rs.filter((r): r is Filtered[] => !!r);
  if (!ok.length) return null;
  return (
    <p className={"filterline" + (className ? " " + className : "")} style={style}>
      {filterLine(ok.flat())}
    </p>
  );
}

/** 큰 제목: 지금 단계를 한 줄로 */
function headline(run: V2Run, p: Progress, finished: boolean): string {
  if (finished) return run.stage === "done" ? (p.readyShorts ? `${p.readyShorts}편 완성됐어요` : "다 만들었어요") : `${p.readyShorts}편을 만들었어요`;
  if (p.readyShorts) return `${p.readyShorts}편 볼 수 있어요`;
  if (run.stage === "inventory") return p.items ? `개념 ${p.items}개 찾았어요` : "쪽마다 개념을 찾고 있어요";
  if (run.stage === "map") return "편을 나누고 있어요";
  if (run.stage === "write") return "1편을 만들고 있어요";
  return "자료를 읽고 있어요";
}

/** v2 만드는 동안: 단계 표시(진행은 lib/film/progress.ts 하나만 읽는다), 기다리는 동안의 게임 자리, 1편 준비 알림, 기록 */
function MakingV2({ run, file }: { run: V2Run; file: string }) {
  const p = useProgress();
  const active = run.stage === "read" || run.stage === "inventory" || run.stage === "map" || run.stage === "write";
  const now = useNow(active);
  const at = stepIndex(p);
  const sid = run.sid;
  const finished = run.stage === "done" || run.stage === "paused";
  const left = run.stage === "paused" ? Math.max(p.left, run.left.length) : 0;
  const krw = (usd: number) => "₩" + Math.round(usd * KRW_PER_USD).toLocaleString("ko-KR");
  const detail = (i: number): string | undefined => {
    if (i === 1) return p.items ? `${p.items}개` : undefined;
    if (i === 2) return run.titles.length ? `${run.titles.length}편` : undefined;
    if (i === 4) return p.totalShorts ? `${p.readyShorts} / ${p.totalShorts}` : undefined;
    return undefined;
  };
  // ▼ WP9 RUNNER MOUNT: 기다리는 동안의 게임은 이 한 줄만 바꿔 넣는다 (예: <GameShell />). 게임은 lib/film/progress.ts만 읽는다. null이면 카드 더미가 보인다 ▼
  const game: ReactNode = <GameShell />;
  return (
    <div className="load">
      <div className="xtop">
        {active ? (
          <button type="button" className="xbtn" aria-label="그만두기" onClick={stopV2}>
            <Icon name="close" />
          </button>
        ) : (
          <button type="button" className="xbtn" aria-label="닫기" onClick={dismissV2}>
            <Icon name="close" />
          </button>
        )}
        <span className="fname">{file || "새 시리즈"}</span>
      </div>
      <div className="mid">
        {game ?? <CardStack label={run.titles.length ? run.titles[run.titles.length - 1] : p.terms.length ? p.terms[p.terms.length - 1] : "개념 찾는 중"} />}
        <h2 role="status">{headline(run, p, finished)}</h2>
        {finished && sid ? <FilterLine sid={sid} className="tip" /> : null}
        <div className="pbar" aria-hidden="true">
          <i style={{ width: p.pct + "%" }} />
        </div>
        <p className="tip">{active ? busyLine(run.jobs[0]?.message || p.message || run.message, run.t0, now) : run.message}</p>
      </div>
      <div className="checks">
        {V2_STEPS.map((s, i) => (
          <Check key={s.stage} state={i < at ? "done" : i === at && (active || left > 0) ? "doing" : "todo"} label={s.label} detail={detail(i)} />
        ))}
        {run.titles.length ? (
          <div className="tchips">
            {/* 편이 많으면 마지막 6편만 (단추가 밀려나지 않게) */}
            {run.titles.slice(-6).map((t, i) => (
              <span key={i}>{t}</span>
            ))}
          </div>
        ) : null}
      </div>
      <div className="foot2">
        {sid && p.readyShorts ? (
          <a className="btn onblue" href={`#s-${sid}`}>
            시리즈 보기
          </a>
        ) : (
          <button className="btn onblue" type="button" disabled>
            1편이 준비되면 바로 볼 수 있어요
          </button>
        )}
        {left && sid ? (
          <button className="btn onblue" type="button" onClick={() => resumeV2(sid)}>
            {`나머지 ${left}편은 눌러서 만들기`}
          </button>
        ) : null}
        {finished ? (
          <button
            className="btn onblue"
            type="button"
            onClick={() => {
              resetDraft();
              dismissV2();
              window.location.hash = "#make";
            }}
          >
            다른 자료로 만들기
          </button>
        ) : null}
        {finished && sid ? (
          <button className="btn ghost" type="button" onClick={() => exportRun(sid)}>
            만든 기록 내려받기
          </button>
        ) : null}
        <p className="fine">{`${Math.round(((finished ? Date.now() : now) - run.t0) / 1000)}초 · 비용 $${p.usd.toFixed(3)} (${krw(p.usd)})` + (Number.isFinite(run.budget) ? ` · 예산 $${run.budget.toFixed(2)}` : "")}</p>
      </div>
      {sid ? <ReadyToast sid={sid} /> : null}
    </div>
  );
}

/** v2: 고른 쪽의 분류 (그림 쪽과 수식 쪽은 그림으로도 읽는다)와 예산 */
function TriageNote({ d }: { d: MakeDraft }) {
  if (!d.kinds) return null;
  const want = pagesIn(d.range);
  const sel = d.kinds.filter((p) => !want.size || want.has(p.n));
  const count = (k: string) => sel.filter((p) => p.kind === k).length;
  const usd = USD_PER_PAGE * sel.length;
  return (
    <div className="gauge">
      <div className="gh">
        <span>고른 쪽</span>
        <b>{`${sel.length}쪽`}</b>
      </div>
      <p>{`글 쪽 ${count("text")} · 수식 쪽 ${count("formula")} · 그림 쪽 ${count("figure")} · 빈 쪽 ${count("blank")}. 쪽마다 개념을 빠짐없이 목록으로 만든 뒤 편을 나눠요.`}</p>
      <p className="fine">{`비용은 많아야 약 ₩${Math.round(usd * KRW_PER_USD).toLocaleString("ko-KR")}이에요. 넘을 것 같으면 남은 편은 눌러서 만들게 멈춰요.`}</p>
    </div>
  );
}

/** 고른 쪽과 그 양: 한 번에 보낼 수 있는 글자 수에 견준 비율 */
function amountOf(d: MakeDraft) {
  const cap = FILM_LIMITS.sourceChars;
  const paste = d.paste.trim();
  const pasteChars = paste ? Math.min(paste.length, d.pages ? Math.floor(cap / 3) : cap) : 0;
  if (!d.pages) return paste ? { pct: Math.round((paste.length / cap) * 100), pages: 0, used: 0, all: 0, lo: 0, hi: 0, cut: false, chars: paste.replace(/\s/g, "").length } : null;
  const want = pagesIn(d.range);
  const sel = (want.size ? d.pages.filter((p) => want.has(p.n)) : d.pages).filter((p) => p.text);
  const chars = sel.reduce((a, p) => a + p.text.length + 8, 0) + pasteChars;
  // 보여 주는 글자 수는 읽은 결과("글자 3,129자를 읽었어요")와 같은 셈으로 (빈칸 빼고)
  const shown = sel.reduce((a, p) => a + p.text.replace(/\s/g, "").length, 0);
  const picked = pickPages(d.pages, d.range, cap - pasteChars);
  const ns = want.size ? [...want].filter((n) => n >= 1) : picked.used.map((p) => p.n);
  const lo = ns.length ? Math.min(...ns) : 0;
  const hi = ns.length ? Math.max(...ns) : 0;
  return { pct: Math.round((chars / cap) * 100), pages: sel.length, used: picked.used.length, all: picked.all, lo, hi, cut: picked.used.length < picked.all, chars: shown };
}

/** 만들기 직전 안내: 파일의 몇 쪽 중 어디로 몇 부를 만드는지, 나머지는 어떻게 이어 가는지 (파일 전체에서 만든다고 여기지 않게) */
function rangeLine(d: MakeDraft): string {
  if (!d.pages || d.pages.length < 2) return "";
  const used = pickPages(d.pages, d.range, FILM_LIMITS.sourceChars).used;
  if (!used.length) return "";
  const last = d.pages[d.pages.length - 1].n;
  const lo = used[0].n, hi = used[used.length - 1].n;
  const part = nextPartOf(d.file, last);
  const n = FILM_LIMITS.planDefault;
  const span = lo === 1 && hi >= last ? `전체 ${last}쪽으로` : `${last}쪽 중 ${lo === hi ? lo : `${lo}–${hi}`}쪽으로`;
  const rest = hi < last ? ` 나머지 ${hi + 1}–${last}쪽은 다 본 뒤 "이어서 만들기"로 ${part + 1}부를 만들 수 있어요.` : ` 한 번에 ${n}편까지라, ${n}편에 다 못 담은 쪽은 다 본 뒤 이어서 만들 수 있어요.`;
  return `${span} ${part}부를 만들어요.` + rest;
}

/** 쪽 빨리 고르기 칩: 한 번에 되는 만큼(앞에서부터), 전체, 그다음 묶음 */
function rangeChips(d: MakeDraft): { label: string; range: string }[] {
  if (!d.pages || d.pages.length < 2) return [];
  const cap = FILM_LIMITS.sourceChars;
  const last = d.pages[d.pages.length - 1].n;
  const out: { label: string; range: string }[] = [];
  const front = pickPages(d.pages, "", cap).used;
  const fEnd = front.length ? front[front.length - 1].n : last;
  if (fEnd < last) out.push({ label: `추천 1–${fEnd}쪽`, range: `1-${fEnd}` });
  out.push({ label: `전체 1–${last}쪽`, range: `1-${last}` });
  // 한 번에 다 들어가는 짧은 자료는 앞뒤 절반도 고를 수 있게
  if (fEnd >= last && last >= 4) {
    const h = Math.floor(last / 2);
    out.push({ label: `앞 1–${h}쪽`, range: `1-${h}` }, { label: `뒤 ${h + 1}–${last}쪽`, range: `${h + 1}-${last}` });
    return out;
  }
  const want = pagesIn(d.range);
  const hi = want.size ? Math.max(...want) : fEnd;
  if (hi < last) {
    const next = pickPages(d.pages, `${hi + 1}-${last}`, cap).used;
    if (next.length) out.push({ label: `다음 ${hi + 1}–${next[next.length - 1].n}쪽`, range: `${hi + 1}-${next[next.length - 1].n}` });
  }
  return out;
}
const sameRange = (a: string, b: string) => {
  const x = pagesIn(a);
  const y = pagesIn(b);
  return x.size === y.size && [...x].every((n) => y.has(n));
};

function submitLabel(d: MakeDraft, v2 = false): string {
  if (d.reading) return "파일 읽는 중";
  if (v2Ready(d, v2) && d.kinds) {
    const want = pagesIn(d.range);
    const ns = d.kinds.map((p) => p.n).filter((n) => !want.size || want.has(n));
    if (ns.length > 1) return `${ns[0]}–${ns[ns.length - 1]}쪽으로 만들기`;
  }
  if (d.pages && d.pages.length > 1) {
    const a = amountOf(d);
    if (a && a.lo && a.hi) return (a.lo === a.hi ? `${a.lo}쪽으로` : `${a.lo}–${a.hi}쪽으로`) + " 만들기";
  }
  if (d.pages || d.images.length) return "올린 자료로 만들기";
  if (d.paste.trim()) return "붙여 넣은 글로 만들기";
  if (d.topic.trim()) return "이 주제로 만들기";
  return "계획 세우고 1편 만들기";
}

/** 디자인 템플릿 고르기: 자동 추천(자료의 낱말로)과 여섯 가지. 고른 디자인은 시리즈 전체가 입고, 보면서 설정에서 바꿀 수 있다 */
function DesignPicker({ d }: { d: MakeDraft }) {
  const text = [d.topic, d.paste, d.file, d.pages ? d.pages.slice(0, 40).map((p) => p.text).join(" ") : ""].join(" ");
  const auto = useMemo(() => recommendDesign(text), [text]);
  const sel = d.skin || auto.skin;
  const swatch = (id: string) => {
    const k = SKINS[id];
    return (
      <span className="dsw" aria-hidden="true" style={{ background: k.bg, borderColor: k.line }}>
        <i style={{ background: k.ink }} />
        <i style={{ background: k.primary }} />
        <i style={{ background: k.accent }} />
      </span>
    );
  };
  return (
    <div className="pick design">
      <h2>영상 디자인</h2>
      <p className="sub">{d.skin ? `모든 편을 ${SKINS[d.skin].name}로 만들어요.` : `자동: 편마다 그 개념에 맞는 디자인을 골라요. 이 자료는 주로 ${SKINS[auto.skin].name}이 어울려요.`}</p>
      <div className="dchips" role="group" aria-label="디자인 템플릿 고르기">
        <button type="button" className="chipbtn dchip" aria-pressed={!d.skin} onClick={() => setDraft({ skin: "" })}>
          {swatch(auto.skin)}
          <span>개념마다 자동</span>
        </button>
        {SKIN_LIST.map((s) => (
          <button key={s.id} type="button" className="chipbtn dchip" aria-pressed={!!d.skin && sel === s.id} onClick={() => setDraft({ skin: s.id })}>
            {swatch(s.id)}
            <span>{s.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export default function MakeView() {
  const gen = useGen();
  const d = useDraft();
  // v2 스위치는 주소(?v=2)와 이 기기의 기억을 읽어서, 서버가 그린 첫 화면과 어긋나지 않게 화면이 뜬 뒤에 읽는다
  const [v2, setV2] = useState(false);
  useEffect(() => setV2(filmV2()), []);
  const useV2 = v2Ready(d, v2);
  const busy = gen.busy && gen.busy.kind === "plan" ? gen.busy : null;
  const ok = gen.avail === "ok";
  // 한 번에 하나만 만든다: 다른 편을 만드는 동안에는 새 계획을 세울 수 없다
  const making = blocking(gen) && gen.busy?.kind === "short";
  // 서버 확인이 앞에서 실패했으면 이 화면에 들어올 때 다시 묻는다
  useEffect(() => {
    initGen();
  }, []);
  // 이미 고른 파일이나 적은 글이 있으면(다시 들어왔거나 "다음 범위 이어서 만들기") 바로 2단계로
  const [how, setHow] = useState<Way>(() => wayOf(getDraft()));
  const [step, setStep] = useState<1 | 2>(() => (wayOf(getDraft()) ? 2 : 1));
  const go = (w: Way) => {
    if (!w) return;
    // 고르지 않은 방법에 남아 있던 것은 비운다: 보이지 않는 글이 같이 보내지지 않게
    const cur = getDraft();
    if (w !== "pdf" && (cur.pages || cur.file)) setDraft({ file: "", pages: null, range: "", note: "", resume: null, kinds: null, doc: "" });
    if (w !== "topic" && cur.topic) setDraft({ topic: "" });
    if (w !== "paste" && cur.paste) setDraft({ paste: "" });
    setDraft({ err: "" });
    setHow(w);
    setStep(2);
  };

  const pick = (fs: FileList | File[] | null | undefined) => {
    if (fs && fs.length) void takeFiles(fs);
  };
  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    pick(e.dataTransfer?.files);
  };
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ok || blocking(gen) || d.reading) return;
    void submit(v2);
  };

  // 입력칸 바로 아래 알림: 무엇이 안 됐는지 한 줄, 할 일 한 줄
  const alert: { err: boolean; title: string; text?: string } | null = d.err
    ? { err: true, title: d.err }
    : gen.error && gen.error.kind === "plan"
      ? { err: true, title: "만들지 못했어요", text: gen.error.message }
      : gen.avail === "none"
        ? { err: true, title: "지금은 새로 만들 수 없어요", text: "이미 있는 시리즈는 그대로 볼 수 있어요." }
        : gen.avail === "down"
          ? { err: true, title: "서버에 연결하지 못했어요", text: "인터넷 연결을 확인하고 다시 시도해 주세요. 적은 내용은 그대로 남아 있어요." }
          : making
            ? { err: false, title: "지금 다른 편을 만드는 중이에요", text: "한 번에 하나씩 만들어서, 끝나면 새 계획을 세울 수 있어요." }
            : gen.busy?.ahead
              ? { err: false, title: "다음 편을 미리 만드는 중이에요", text: "새 계획을 세우면 미리 만들던 편은 멈추고, 그 편은 나중에 다시 만들 수 있어요." }
              : null;
  const failed = !d.err && !!gen.error && gen.error.kind === "plan";

  const run = gen.v2;
  if (run && run.stage !== "error" && run.stage !== "stopped") return <MakingV2 run={run} file={d.file || d.topic.trim()} />;
  if (busy) return <Planning message={busy.message} titles={busy.titles} t0={busy.t0} file={d.file || d.topic.trim()} />;

  const amount = amountOf(d);
  const chips = rangeChips(d);
  const last = d.pages && d.pages.length ? d.pages[d.pages.length - 1].n : 0;

  // 1단계: 무엇으로 만들지 고르기만 한다 (11/29, 한 화면에 한 가지 질문)
  if (step === 1)
    return (
      <div className="mkpage">
        <div className="xtop">
          <a className="xbtn" href="#home" aria-label="닫기">
            <Icon name="close" />
          </a>
          <span className="fname">1 / 2</span>
        </div>
        <div className="shead">
          <h1>무엇으로 만들까요?</h1>
        </div>
        <div className="ways" role="radiogroup" aria-label="만들 자료">
          {WAYS.map((w) => (
            <button key={w.id} type="button" role="radio" aria-checked={how === w.id} className="way" onClick={() => setHow(w.id)}>
              <span className="ic">
                <Icon name={w.icon} />
              </span>
              <span>
                <b>{w.name}</b>
                <span>{w.hint}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="dock">
          {how === "pdf" ? <p className="fine center">파일은 이 기기에서 열고, 뽑은 글자만 보내요.</p> : null}
          <button className="btn primary" type="button" disabled={!how} onClick={() => go(how)}>
            다음
          </button>
        </div>
      </div>
    );

  const way = WAYS.find((w) => w.id === how) || WAYS[0];
  return (
    <div className="mkpage">
      <div className="xtop">
        <button type="button" className="xbtn" aria-label="앞 단계로" onClick={() => setStep(1)}>
          <Icon name="back" />
        </button>
        <span className="fname">{(d.file || way.name) + " · 2 / 2"}</span>
      </div>
      <div className="shead">
        <h1>{way.ask}</h1>
      </div>
      <form className="form" noValidate onSubmit={onSubmit}>
        {how === "pdf" ? (
        <label className={"drop" + (d.pages || d.images.length ? " has" : "")} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
          <span className="ic">
            <Icon name={d.pages || d.images.length ? "check" : "up"} />
          </span>
          <b>{d.file || "PDF · 워드 · 사진 고르기"}</b>
          <span className="hint">{d.note || FILE_HINT}</span>
          <input
            type="file"
            accept={FILE_ACCEPT}
            multiple
            onChange={(e) => {
              pick(e.target.files);
              // 같은 파일을 다시 골라도 다시 읽도록 비운다
              e.target.value = "";
            }}
          />
        </label>
        ) : null}
        {how === "pdf" ? <p className="ownuse">{COPY.makeOwnUse}</p> : null}
        {how === "pdf" && d.pages && d.pages.length > 1 ? (
          <div className="pick">
            <h2>{d.pages.length > SET_PAGES ? "분량이 많아요. 어느 부분부터 만들까요?" : "어디까지 만들까요?"}</h2>
            <p className="sub">{`전체 ${last}쪽` + (amount ? ` · 고른 ${amount.pages}쪽 약 ${amount.chars.toLocaleString("ko-KR")}자` : "")}</p>
            {chips.length ? (
              <div className="chips" role="group" aria-label="읽을 쪽 빨리 고르기">
                {chips.map((c, i) => {
                  // 비워 두면 앞에서부터 읽으니 첫 칩(추천, 다 들어가면 전체)이 켜진 것과 같다
                  const on = d.range.trim() ? sameRange(d.range, c.range) : i === 0;
                  return (
                    <button key={c.label} type="button" className="chipbtn" aria-pressed={on} onClick={() => setDraft({ range: c.range, err: "" })}>
                      {c.label}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="field mt16">
              <label htmlFor="range">{`직접 적기 (모두 ${d.pages.length}쪽, 비워 두면 앞에서부터)`}</label>
              <input type="text" id="range" placeholder="예: 12-45" value={d.range} inputMode="text" enterKeyHint="done" pattern="[0-9,\- ~]*" autoComplete="off" onChange={(e) => setDraft({ range: e.target.value, err: "" })} />
            </div>
          </div>
        ) : null}
        {how === "topic" ? (
          <div className="field">
            <label htmlFor="topic">주제</label>
            <input type="text" id="topic" placeholder="예: 옵션 가격의 이항모형, 신용장 거래" value={d.topic} autoComplete="off" autoFocus onChange={(e) => setDraft({ topic: e.target.value, err: "" })} />
          </div>
        ) : null}
        {how === "paste" ? (
          <div className="field">
            <label htmlFor="paste">붙여 넣을 내용</label>
            <textarea id="paste" placeholder="교재나 필기 내용을 그대로 붙여 넣어요" value={d.paste} autoFocus onChange={(e) => setDraft({ paste: e.target.value, err: "" })} />
          </div>
        ) : null}
        {alert ? (
          <div className={"mkalert" + (alert.err ? " err" : "")} role={alert.err ? "alert" : "status"}>
            <span className="dot" aria-hidden="true">
              {alert.err ? "!" : "i"}
            </span>
            <div>
              <b>{alert.title}</b>
              {alert.text ? <span>{alert.text}</span> : null}
            </div>
          </div>
        ) : null}
        <DesignPicker d={d} />
        {useV2 ? <TriageNote d={d} /> : null}
        {amount && !useV2 ? (
          <div className={"gauge" + (amount.pct > 100 ? " over" : "")}>
            <div className="gh">
              <span>한 번에 만들 수 있는 양</span>
              <b>{amount.pct}%</b>
            </div>
            <div className="gbar" role="img" aria-label={`한 번에 만들 수 있는 양의 ${amount.pct}%`}>
              <i style={{ width: Math.min(100, amount.pct) + "%" }} />
            </div>
            <p>
              {amount.cut
                ? `한 번에 다 담지 못해서 앞 ${amount.used}쪽만 읽어요. 나머지는 쪽을 바꿔 다음 시리즈로 만들 수 있어요.`
                : amount.pct > 100
                  ? "글이 길어서 앞부분만 읽어요."
                  : `앞에서부터 ${FILM_LIMITS.planDefault}편까지 계획하고, 1편부터 바로 볼 수 있어요.`}
            </p>
          </div>
        ) : null}
        <div className="dock">
          {rangeLine(d) && !useV2 ? <p className="rline">{rangeLine(d)}</p> : null}
          {gen.avail === "down" ? (
            <button className="btn primary" type="button" onClick={retryGen}>
              다시 시도하기
            </button>
          ) : (
            <button className="btn primary" type="submit" disabled={!ok || d.reading || making}>
              {failed ? "다시 시도하기" : submitLabel(d, v2)}
            </button>
          )}
        </div>
      </form>
      {HOST.steps.length ? (
        <ol className="steps">
          {HOST.steps.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ol>
      ) : null}
      {HOST.privacy(FILM_LIMITS.planDefault) ? <p className="fine mt16">{HOST.privacy(FILM_LIMITS.planDefault)}</p> : null}
    </div>
  );
}
