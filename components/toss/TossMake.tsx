"use client";
// design-final §8.5 Make and Waiting for the grey-ramp UI.
//   Make: "어떤 자료로 공부할까요?", a 240 px drop zone that scales to 1.02 while a file is dragged over it, a page-count chip
//         (RollingNumber), the cost line ("30쪽에 약 1,000원이에요") and a CTA that turns on once there is something to make.
//   Waiting: a stepper whose checks draw in, a 4 px bar that never moves back (holds at 92%), the runner card, and the
//         "첫 숏폼 준비됐어요 · 보기" toast. Generation itself is the same code as MakeView (submit, gen.ts, progress.ts).
import { useEffect, useRef, useState, type DragEvent } from "react";
import { blocking, dismissV2, initGen, resumeV2, retryGen, stopGen, stopV2, useGen, USD_PER_PAGE, type V2Run } from "@/lib/film/gen";
import { filmV2 } from "@/lib/film/flags";
import { onShortReady, useProgress } from "@/lib/film/progress";
import { pagesIn } from "@/lib/film/plan";
import { COPY, type Rich } from "@/lib/film/copy";
import { Icon } from "@/components/film/icons";
import { submit } from "@/components/film/MakeView";
import { FILE_ACCEPT, setDraft, takeFiles, useDraft, type MakeDraft } from "@/components/film/makeDraft";
import { GameShell } from "@/components/film/games/GameShell";
import RollingNumber from "./RollingNumber";
import Toast from "./Toast";
import PdfmWaiting from "@/components/pdfm/PdfmWaiting";
import { makeFromPdf } from "@/lib/pdfm/make";
import { pdfmShortsFor } from "@/lib/film/pdfm";
import { setDebug, useJob } from "@/lib/pdfm/store";
import { HOST } from "@/lib/film/host";

// 원본 PDF 모션그래픽(1202_C 방식)은 PDF 원본 바이트가 필요하다. 고른 PDF를 여기 들고 있는다 (탭을 닫으면 사라진다).
let lastPdf: { buf: ArrayBuffer; name: string; fixed?: number[] } | null = null;
async function keepPdf(fs: FileList | File[]) {
  const f = Array.from(fs).find((x) => /pdf$/i.test(x.type) || /\.pdf$/i.test(x.name));
  lastPdf = f ? { buf: await f.arrayBuffer(), name: f.name } : null;
}
function startPdfm() {
  if (lastPdf) void makeFromPdf(lastPdf.buf.slice(0), lastPdf.name, lastPdf.fixed);
}
/** 발표·처음 써 보는 사람용: 9강 PDF로 바로 만들기 (공식 쪽 17~19 고정) */
async function tryExample() {
  try {
    const r = await fetch("/pdfm/scm9.pdf");
    if (!r.ok) throw new Error(String(r.status));
    lastPdf = { buf: await r.arrayBuffer(), name: "공급사슬관리 9강.pdf", fixed: [17, 18, 19] };
    startPdfm();
  } catch {
    setDraft({ err: "예시 PDF를 받지 못했어요. 인터넷 연결을 확인해 주세요." });
  }
}

const KRW_PER_USD = 1430;

const RichText = ({ r }: { r: Rich }) => (
  <>
    {r.a}
    {r.b ? <b>{r.b}</b> : null}
    {r.c}
  </>
);

/** pages that will be read (the range if one is typed, otherwise every page with text) */
function pageCount(d: MakeDraft): number {
  if (!d.pages) return 0;
  const want = pagesIn(d.range);
  return (want.size ? d.pages.filter((p) => want.has(p.n)) : d.pages).length;
}

/** §8.5 Waiting. `run` is the v2 job; without it (v1 planning) the same screen runs on the plan's titles. */
function Waiting({ run, plan, file }: { run: V2Run | null; plan: { message: string; titles: string[]; t0: number } | null; file: string }) {
  const p = useProgress();
  const active = run ? run.stage === "read" || run.stage === "inventory" || run.stage === "map" || run.stage === "write" : true;
  const finished = !!run && (run.stage === "done" || run.stage === "paused");
  const sid = run?.sid || "";
  const items = run ? p.items : 0;
  const ready = run ? p.readyShorts : 0;

  // step index 0..5 (5 = all done)
  let at: number;
  if (!run) at = plan && plan.titles.length ? 2 : 1;
  else if (run.stage === "done") at = 5;
  else if (ready) at = 4;
  else at = run.stage === "read" ? 0 : run.stage === "inventory" ? 1 : run.stage === "map" ? 2 : 3;

  // the bar never moves back and holds at 92% until the end (progress.ts already keeps pct monotone; v1 has no pct, so it is derived)
  const raw = run ? p.pct : plan ? Math.min(92, plan.titles.length ? 25 + plan.titles.length * 6 : 8) : 0;
  const max = useRef(0);
  max.current = Math.max(max.current, Math.min(finished && run?.stage === "done" ? 100 : 92, raw));
  const pct = max.current;

  const head: Rich = finished
    ? { a: COPY.waitDone }
    : ready
      ? COPY.waitReady(ready)
      : at >= 3
        ? { a: COPY.waitAlmost }
        : at === 2
          ? items
            ? COPY.waitFound(items)
            : { a: COPY.waitMap }
          : items
            ? COPY.waitFound(items)
            : { a: COPY.waitRead };

  // toast: "첫 숏폼 준비됐어요 · 보기", once, for the first short. Shorts finish in parallel (up to 3 jobs), so a toast per short
  // replaced the first one within a few hundred ms and the user only ever saw "N번째 …"; the heading already counts the rest.
  const [toast, setToast] = useState<{ k: number } | null>(null);
  const toasted = useRef(false);
  useEffect(() => {
    if (!sid) return;
    return onShortReady((s, k) => {
      if (s !== sid || toasted.current) return;
      toasted.current = true;
      setToast({ k });
    });
  }, [sid]);

  const left = run && run.stage === "paused" ? Math.max(p.left, run.left.length) : 0;
  const titles = run ? run.titles : plan?.titles || [];
  return (
    <div className="twait">
      <header className="tnav">
        {active ? (
          <button type="button" className="tib" aria-label={COPY.waitStop} onClick={run ? stopV2 : stopGen}>
            <Icon name="close" />
          </button>
        ) : (
          <button type="button" className="tib" aria-label={COPY.close} onClick={dismissV2}>
            <Icon name="close" />
          </button>
        )}
        <span className="tnt">{file || "새 시리즈"}</span>
      </header>
      <h1 className="t2 thead" role="status">
        <RichText r={head} />
      </h1>
      <div className="tprog" aria-hidden="true">
        <i style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      <ol className="tstep">
        {COPY.waitSteps.map((label, i) => {
          const st = i < at ? "done" : i === at && (active || left > 0) ? "doing" : "todo";
          const detail = i === 1 && items ? `${items}개` : i === 2 && titles.length ? `${titles.length}개` : i === 4 && p.totalShorts && run ? `${ready} / ${p.totalShorts}` : "";
          return (
            <li key={label} className={st}>
              <span className="tdotc" aria-hidden="true">
                {st === "done" ? (
                  <svg viewBox="0 0 24 24">
                    <path d="M6 12.5l4 4L18 8" />
                  </svg>
                ) : null}
              </span>
              <span className="tl">
                {label}
                <span className="sr">{st === "done" ? " (끝남)" : st === "doing" ? " (하는 중)" : " (아직)"}</span>
              </span>
              {detail ? <em>{detail}</em> : null}
            </li>
          );
        })}
      </ol>
      {active ? (
        <section className="trun">
          <p className="t6">{COPY.waitGame}</p>
          <GameShell />
        </section>
      ) : null}
      <div className="tdock">
        {/* 알림은 아래 버튼 바로 위에 (디자인팀장 12/2 피드백 3: 제목이나 단계 목록을 가리지 않게) */}
        {toast ? (
          <Toast
            key={toast.k}
            text={COPY.waitToastFirst}
            action={{ label: COPY.waitToastGo, href: `#w-${sid}-${toast.k}` }}
            onDone={() => setToast(null)}
          />
        ) : null}
        {sid && ready ? (
          <a className="btn primary" href={`#s-${sid}`}>
            {COPY.waitSeries}
          </a>
        ) : (
          <button className="btn primary" type="button" disabled>
            {COPY.waitDisabled}
          </button>
        )}
        {left && sid ? (
          <button className="btn ghost" type="button" onClick={() => resumeV2(sid)}>
            {COPY.waitRest(left)}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export default function TossMake() {
  const gen = useGen();
  const d = useDraft();
  const job = useJob();
  const [v2, setV2] = useState(false);
  useEffect(() => {
    setV2(filmV2());
    initGen();
  }, []);
  const [over, setOver] = useState(false);
  const [topicOpen, setTopicOpen] = useState(() => !!d.topic.trim() && !d.pages);
  // 만들 수 있는지 확인이 길어지면(허용 창 대기, 연결 지연) 아무 안내 없이 단추만 꺼져 있지 않게: 8초 뒤 "다시 시도" 단추를 보인다 (12/3 사용자 제보)
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (gen.avail !== "wait") return;
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [gen.avail]);

  const run = gen.v2;
  if (job) return <PdfmWaiting onRetry={startPdfm} />;
  const busy = gen.busy && gen.busy.kind === "plan" ? gen.busy : null;
  const file = d.file || d.topic.trim();
  if (run && run.stage !== "error" && run.stage !== "stopped") return <Waiting run={run} plan={null} file={file} />;
  if (busy) return <Waiting run={null} plan={busy} file={file} />;

  const ok = gen.avail === "ok";
  const making = blocking(gen) && gen.busy?.kind === "short";
  const pages = pageCount(d);
  const has = !!(d.pages || d.images.length || (topicOpen && d.topic.trim()));
  const shorts = Math.max(1, Math.round(pages / 3));
  const krw = pages * USD_PER_PAGE * KRW_PER_USD;
  const isPdf = !!(d.pages && lastPdf && d.file === lastPdf.name);
  const err = d.err || (gen.error && gen.error.kind === "plan" ? gen.error.message : "") || (gen.avail === "none" ? HOST.makeNone : "") || (gen.avail === "down" ? HOST.makeDown : "");

  const onDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setOver(false);
    const fs = e.dataTransfer?.files;
    if (fs && fs.length) {
      setTopicOpen(false);
      void keepPdf(fs);
      void takeFiles(fs);
    }
  };

  return (
    <div className="tmake">
      <header className="tnav">
        <a className="tib" href="#home" aria-label={COPY.makeClose}>
          <Icon name="back" />
        </a>
      </header>
      <h1 className="t2 thead">{COPY.makeTitle}</h1>
      <label
        className={"tdrop" + (over ? " over" : "") + (d.pages || d.images.length ? " has" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          if (!over) setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        <span className="tic blue" aria-hidden="true">
          <Icon name={d.pages || d.images.length ? "check" : "up"} />
        </span>
        <b className="t4">{over ? COPY.makeDropOver : d.file || COPY.makeDrop}</b>
        <span className="t7">{d.reading ? COPY.makeReading : COPY.makeDropHint}</span>
        <input
          type="file"
          accept={FILE_ACCEPT}
          multiple
          onChange={(e) => {
            const fs = e.target.files;
            if (fs && fs.length) {
              setTopicOpen(false);
              void keepPdf(Array.from(fs));
              void takeFiles(fs);
            }
            e.target.value = "";
          }}
        />
      </label>

      {d.reading ? (
        <div className="tskel" aria-hidden="true">
          <i />
          <i />
        </div>
      ) : pages ? (
        <div className="tinfo">
          <p className="tchip-pages">
            <b>
              <RollingNumber value={pages} suffix="쪽" />
            </b>
            {isPdf ? (
              <>
                {" 자료예요 · 공식이 몰린 쪽으로 숏폼 "}
                <b>{`약 ${pdfmShortsFor(pages)}편`}</b>
                {"을 만들어요"}
              </>
            ) : (
              <>
                {" 자료예요 · 숏폼 "}
                <b>{`약 ${shorts}개`}</b>
                {"로 나눌게요"}
              </>
            )}
          </p>
          <DebugCost text={COPY.makeCost(pages, krw)} />
        </div>
      ) : null}

      {!d.pages ? (
        topicOpen ? (
          <div className="tfield">
            <label htmlFor="ttopic" className="t7">
              {COPY.makeTopicLabel}
            </label>
            <input id="ttopic" type="text" value={d.topic} placeholder={COPY.makeTopicPh} autoComplete="off" autoFocus onChange={(e) => setDraft({ topic: e.target.value, err: "" })} />
          </div>
        ) : (
          <div className="tlinks">
            <button type="button" className="tgcard trow tex" onClick={() => void tryExample()}>
              <span className="tic blue" aria-hidden="true">
                <Icon name="play" />
              </span>
              <span className="tx">
                <b>9강 교재 PDF로 바로 만들어 보기</b>
                <span>공급사슬관리 9강 · EOQ 공식</span>
              </span>
            </button>
            <button type="button" className="textbtn tlink" onClick={() => setTopicOpen(true)}>
              {COPY.makeTopic}
            </button>
          </div>
        )
      ) : null}

      {err ? (
        <p className="terr" role="alert">
          {err}
        </p>
      ) : null}

      <div className="tdock">
        {gen.avail === "wait" ? (
          <p className="t7 tcenter twait" role="status">
            {HOST.makeWait}
          </p>
        ) : (
          <p className="t7 tcenter">{COPY.makePrivacy}</p>
        )}
        {gen.avail === "down" || (gen.avail === "wait" && slow) ? (
          <button className="btn primary" type="button" onClick={retryGen}>
            {COPY.makeRetry}
          </button>
        ) : (
          <button
            className="btn primary"
            type="button"
            disabled={!has || !ok || d.reading || making}
            onClick={() => {
              if (!ok || blocking(gen) || d.reading) return;
              // PDF: 공식이 몰린 쪽 묶음마다 한 편씩, 최대 6편 시리즈 (1202_C). 시리즈·오답노트·1·3·7 복습과 이어진다
              if (!topicOpen && d.topic && d.pages) setDraft({ topic: "" });
              void submit(v2);
            }}
          >
            {COPY.makeCta}
          </button>
        )}
      </div>
    </div>
  );
}

/** 예상 비용 줄은 사용자 화면에서 뺐다 (디자인 결정 12/2). 디버그 창에만 남긴다. */
function DebugCost({ text }: { text: string }) {
  useEffect(() => {
    setDebug({ seriesCost: text });
  }, [text]);
  return null;
}
