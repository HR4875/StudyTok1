"use client";
// 원본 PDF 모션그래픽 만들기 대기 화면 (토스식 단계 표시). 단계: PDF 읽기 → 공식 쪽 고르기 → 쉬운 말 대본 → 장면 조립.
// 다 되면 바로 재생기로 넘어간다. 비용·시간 숫자는 여기 보이지 않고 디버그 창에만 남는다.
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/film/icons";
import { cancelMake } from "@/lib/pdfm/make";
import { setJob, useJob, type Job } from "@/lib/pdfm/store";

const STEPS = ["PDF 읽기", "공식이 많은 쪽 고르기", "쉬운 말 대본 쓰기", "장면 조립하기"];
const idx = (j: Job) => (j.stage === "read" ? 0 : j.stage === "pick" ? 1 : j.stage === "write" ? 2 : j.stage === "build" ? 3 : 4);

export default function PdfmWaiting({ onRetry }: { onRetry: () => void }) {
  const j = useJob();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, []);
  useEffect(() => {
    if (j?.stage === "done" && j.id) {
      const id = j.id;
      setJob(null);
      window.location.hash = "#m-" + id;
    }
  }, [j]);
  const max = useRef(0);
  if (!j) return null;
  const at = idx(j);
  // 막대는 뒤로 가지 않고, 대본을 기다리는 동안 천천히 92%까지 찬다
  let raw = at === 0 ? (j.read[1] ? (j.read[0] / j.read[1]) * 25 : 2) : at === 1 ? 30 : at === 2 ? 35 + 55 * (1 - Math.exp(-(Date.now() - (j.tWrite || Date.now())) / 9000)) : 96;
  if (j.stage === "done") raw = 100;
  max.current = Math.max(max.current, Math.min(j.stage === "done" ? 100 : 96, raw));
  const head =
    j.stage === "error" ? (
      <>만들지 못했어요</>
    ) : at === 0 ? (
      <>
        PDF를 <b>읽고 있어요</b>
      </>
    ) : at === 1 ? (
      <>
        공식이 많은 쪽을 <b>고르고 있어요</b>
      </>
    ) : at === 2 ? (
      <>
        AI가 <b>쉬운 말로</b> 풀고 있어요
      </>
    ) : (
      <>
        거의 다 됐어요
      </>
    );
  return (
    <div className="twait">
      <header className="tnav">
        <button
          type="button"
          className="tib"
          aria-label="그만 만들기"
          onClick={() => {
            cancelMake();
          }}
        >
          <Icon name="close" />
        </button>
        <span className="tnt">{j.file}</span>
      </header>
      <h1 className="t2 thead" role="status">
        {head}
      </h1>
      <div className="tprog" aria-hidden="true">
        <i style={{ transform: `scaleX(${max.current / 100})` }} />
      </div>
      {j.stage === "error" ? (
        <p className="terr" role="alert">
          {j.err}
        </p>
      ) : null}
      <ol className="tstep">
        {STEPS.map((label, i) => {
          const s = j.stage === "error" ? (i < at ? "done" : "todo") : i < at ? "done" : i === at ? "doing" : "todo";
          const detail = i === 0 && j.read[1] ? `${j.read[0]} / ${j.read[1]}쪽` : i === 1 && j.picked.length ? `p.${j.picked.join(", ")}` : "";
          return (
            <li key={label} className={s}>
              <span className="tdotc" aria-hidden="true">
                {s === "done" ? (
                  <svg viewBox="0 0 24 24">
                    <path d="M6 12.5l4 4L18 8" />
                  </svg>
                ) : null}
              </span>
              <span className="tl">{label}</span>
              {detail ? <em>{detail}</em> : null}
            </li>
          );
        })}
      </ol>
      {j.stage !== "error" ? (
        <section className="tgcard twaitnote">
          <p className="t6">
            <b>쪽 범위를 고를 필요 없어요.</b>
            <br />
            공식이 가장 많이 몰린 쪽을 앱이 골라, 원본 쪽에서 공식을 그대로 떼어 와 풀어 줘요. 보통 20초 안에 끝나요.
          </p>
        </section>
      ) : null}
      <div className="tdock">
        {j.stage === "error" ? (
          <>
            {j.errCode !== "NO_KEY" && j.errCode !== "LIMIT" && j.errCode !== "no_text" && j.errCode !== "thin" ? (
              <button className="btn primary" type="button" onClick={onRetry}>
                다시 만들기
              </button>
            ) : null}
            <button className="btn ghost" type="button" onClick={() => setJob(null)}>
              다른 자료 고르기
            </button>
            <a className="textbtn" href="#m-ex" style={{ textAlign: "center" }}>
              예시로 먼저 보기
            </a>
          </>
        ) : (
          <button className="btn primary" type="button" disabled>
            만드는 중이에요
          </button>
        )}
      </div>
    </div>
  );
}
