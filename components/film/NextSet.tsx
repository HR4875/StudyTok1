"use client";
// 분량 많은 PDF의 다음 세트 (12/3 결정): "앞 48쪽까지만 만들었어요" 알림과 "2세트 만들기" 단추.
// 누르면 그 세트의 편만 만든다. 쪽 그림이 없고 파일도 닫혔으면 같은 파일을 다시 고르게 한다.
import { useState } from "react";
import { makeNextSetPdfm, useGen, blocking } from "@/lib/film/gen";
import { getSeries, nextSetOf, pdfmOf, setNotice, useFilmStore } from "@/lib/film/store";
import { reopenPdf } from "./makeDraft";
import "./sets.css";

/** 다음 세트가 있으면 단추 글 ("2세트 만들기"), 없으면 빈 값 */
export const nextSetLabel = (sid: string): string => {
  const x = nextSetOf(sid);
  return x ? `${x.set}세트 만들기` : "";
};

export function NextSetButton({ sid, className = "btn primary", onDone }: { sid: string; className?: string; onDone?: () => void }) {
  useFilmStore();
  const gen = useGen();
  const [ask, setAsk] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const x = nextSetOf(sid);
  if (!x) return null;
  const file = getSeries(sid)?.kicker.replace(/^내 자료 · /, "") || "자료";
  const go = async () => {
    setBusy(true);
    setErr("");
    const r = await makeNextSetPdfm(sid);
    setBusy(false);
    if (r === "file") setAsk(true);
    else if (r === "busy") setErr("지금 다른 것을 만드는 중이에요. 끝나면 다시 눌러 주세요.");
    else if (r === "ok") {
      setAsk(false);
      if (onDone) onDone();
      else window.location.hash = "#s-" + sid;
    }
  };
  return (
    <>
      {ask ? (
        <label className={className}>
          {`‘${file}’ 다시 고르기`}
          <input
            type="file"
            accept=".pdf,application/pdf"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              const doc = pdfmOf(sid)?.doc;
              if (!f || !doc) return;
              if (await reopenPdf(f, doc)) void go();
              else setErr("처음에 올린 파일과 달라요. 같은 PDF를 골라 주세요.");
            }}
          />
        </label>
      ) : (
        <button type="button" className={className} disabled={busy || gen.avail !== "ok" || blocking(gen)} onClick={() => void go()}>
          {`${x.set}세트 만들기 · ${x.from}–${x.to}쪽`}
        </button>
      )}
      {ask ? <p className="fine">{`${x.set}세트 쪽 그림이 이 기기에 없어요. 같은 PDF를 한 번 더 골라 주세요.`}</p> : null}
      {err ? (
        <p className="fine" role="alert">
          {err}
        </p>
      ) : null}
    </>
  );
}

/** 알림과 단추를 같이: 시리즈 화면, 만들기 끝 화면 */
export function SetNotice({ sid, className }: { sid: string; className?: string }) {
  useFilmStore();
  const text = setNotice(sid);
  if (!text) return null;
  return (
    <section className={"setnote" + (className ? " " + className : "")} aria-label="남은 세트">
      <p>{text}</p>
      <NextSetButton sid={sid} className="btn ghost small" />
    </section>
  );
}
