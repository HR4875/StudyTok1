"use client";
// 디버그 창 (주소에 ?debug=1, 이 기기에 기억 · ?debug=0으로 끔). 사용자 화면에서 뺀 비용·시간은 여기에만 보인다.
import { useEffect, useState } from "react";
import { krw, RAW_MARK } from "@/lib/pdfm/make";
import { SYSTEM_PROMPT } from "@/lib/pdfm/prompt";
import { debugOn, getDebug, usePdfm } from "@/lib/pdfm/store";
import { resetDevice } from "@/lib/resetDevice";
import "./pdfm.css";

const s1 = (n: number | null | undefined) => (n == null ? "?" : n.toFixed(1));

export default function DebugPanel() {
  usePdfm();
  const [on, setOn] = useState(false);
  const [open, setOpen] = useState(true);
  const [ask, setAsk] = useState<"" | "ask" | "busy">("");
  useEffect(() => setOn(debugOn()), []);
  if (!on) return null;
  const d = getDebug();
  const st = d.stats;
  return (
    <aside className={"stdbg" + (open ? " open" : "")} aria-label="디버그">
      <button type="button" className="stdbg-t" onClick={() => setOpen(!open)}>
        디버그 {open ? "접기" : "열기"}
      </button>
      {open ? (
        <div className="stdbg-b">
          <p className="stdbg-h">사용자에게는 안 보여요</p>
          {st ? (
            <pre>
              {`${st.file} · p.${st.pages.join(", ")}${st.mock ? " · 가짜 AI(MOCK)" : ""}
첫 화면 ${s1(st.firstScreenS)}초 · 대본 ${s1(st.scriptS)}초 · 조립 ${st.buildMs.toFixed(0)}ms
비용 $${st.usd.toFixed(4)} (약 ${krw(st.usd).toLocaleString()}원) · 입력 ${st.inTok} 토큰 (캐시 읽기 ${st.cacheRead}${st.cacheWrite != null ? ` · 쓰기 ${st.cacheWrite}` : ""}) · 출력 ${st.outTok} 토큰${st.retry ? `\n패치 재요청: 어림 $${st.retry.estUsd.toFixed(4)} · 실제 $${st.retry.usd.toFixed(4)} · 출력 상한 ${st.retry.outMax}` : ""}
모델 ${st.model} · 영상 ${st.videoS.toFixed(0)}초
${st.log.filter((x) => /^(재요청|패치 재요청|★)/.test(x)).map((x) => x + "\n").join("")}${st.log.filter((x) => !/^(재요청|패치 재요청|★)/.test(x)).length ? "코드 검사에서 뺀 장면: " + st.log.filter((x) => !/^(재요청|패치 재요청|★)/.test(x)).join(" / ") : "모든 장면 통과"}
${st.pickNote}`}
            </pre>
          ) : (
            <pre>아직 이 기기에서 만든 원본 PDF 숏폼이 없어요.</pre>
          )}
          {d.note ? <pre className="warn">{d.note.split(RAW_MARK)[0]}</pre> : null}
          {d.note?.includes(RAW_MARK) ? (
            <details>
              <summary>깨진 대본 원문 (AI 답 그대로)</summary>
              <pre>{d.note.split(RAW_MARK)[1]}</pre>
            </details>
          ) : null}
          {d.seriesCost ? <pre>{`여러 편 시리즈 예상 비용: ${d.seriesCost}`}</pre> : null}
          <a className="stdbg-a" href="#m-ex">
            예시 영상 (AI 없이)
          </a>
          <div className="stdbg-reset">
            {ask === "" ? (
              <button type="button" onClick={() => setAsk("ask")}>
                처음 상태로 되돌리기
              </button>
            ) : (
              <>
                <p>
                  정말 지울까요? 이 기기의 시청 기록, 이어보기, 내 시리즈, 오답과 복습, 퀴즈 점수, 쪽 그림이 지워지고 홈이 처음 화면으로 돌아가요. 화면 색 설정은 그대로예요.
                </p>
                <button
                  type="button"
                  className="danger"
                  disabled={ask === "busy"}
                  onClick={() => {
                    setAsk("busy");
                    void resetDevice();
                  }}
                >
                  {ask === "busy" ? "지우는 중…" : "지우기"}
                </button>
                <button type="button" disabled={ask === "busy"} onClick={() => setAsk("")}>
                  취소
                </button>
              </>
            )}
          </div>
          <details>
            <summary>Sonnet에게 보내는 지시문</summary>
            <pre>{SYSTEM_PROMPT}</pre>
          </details>
          {d.script ? (
            <details>
              <summary>지금 영상의 대본 (JSON)</summary>
              <pre>{JSON.stringify(d.script, null, 1)}</pre>
            </details>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
