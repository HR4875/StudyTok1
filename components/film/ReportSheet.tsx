"use client";
// "내용이 이상해요" 신고 시트 (12/1 기획, 레드팀 1번: AI가 틀린 내용을 지어냄 대응).
// 이유 3개 중 하나를 고르면 이 기기와 서버 로그에 남기고, 그 편에 '확인 필요' 표시를 붙인다.
// 내가 만든 시리즈면 그 편만 다시 만들기를 제안하고, 예시·내장 시리즈는 안내만 한다.
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { blocking, getGen, makeShort } from "@/lib/film/gen";
import { getSeries, pagesOf, titleOf } from "@/lib/film/store";
import { REPORT_REASONS, reasonLabel, reportOf, sendReport, type Report } from "@/lib/report";
import { tossOn } from "@/components/toss/ui";

export const filmReportKey = (sid: string, k: number) => `film:${sid}:${k}`;
export const isReported = (sid: string, k: number) => !!reportOf(filmReportKey(sid, k));

export default function ReportSheet({ sid, k, onClose }: { sid: string; k: number; onClose: () => void }) {
  const [done, setDone] = useState<Report | null>(null);
  const [redo, setRedo] = useState("");
  const sheetRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    sheetRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, [done]);
  const s = getSeries(sid);
  const mine = s?.kind === "mine";
  const title = titleOf(sid, k);
  const pages = pagesOf(sid, k);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // 재생기 전체의 글쇠가 이 시트 안에서는 움직이지 않게 막는다
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (/^Arrow|^[1-4k]$/.test(e.key)) e.stopPropagation();
  };
  const pick = (reason: Report["reason"]) => {
    setDone(sendReport({ key: filmReportKey(sid, k), app: "film", deck: s?.title ?? "", term: title, pages: pages || undefined, reason, sample: !mine }));
  };
  const remake = () => {
    if (blocking(getGen())) {
      setRedo("다른 편을 만드는 중이에요. 끝나면 다시 눌러 주세요.");
      return;
    }
    void makeShort(sid, k, { redo: true });
    setRedo("이 편만 다시 만들기 시작했어요. 시리즈 목록에서 진행을 볼 수 있어요.");
  };
  return (
    <div className="setwrap" onKeyDown={onKey}>
      <div className="scrim" aria-hidden="true" onClick={onClose} />
      <div className="setsheet" ref={sheetRef} role="dialog" aria-modal="true" aria-label="내용이 이상해요" tabIndex={-1}>
        <div className="grip" aria-hidden="true" />
        <h2>{done ? "신고했어요" : "내용이 이상해요"}</h2>
        <p className="rpt-sub">{title + (pages ? ` · ${pages}` : "")}</p>
        {!done ? (
          <div className="rpt-list" role="group" aria-label="이유를 골라 주세요">
            {REPORT_REASONS.map((r) => (
              <button key={r.v} type="button" className="rpt-opt" onClick={() => pick(r.v)}>
                {r.label}
              </button>
            ))}
          </div>
        ) : (
          <>
            <p className="rpt-note">{`'${reasonLabel(done.reason)}'로 남겼어요. 이 편에는 '확인 필요' 표시가 붙고, 팀이 신고 내용을 확인해요.`}</p>
            {mine ? (
              redo ? (
                <p className="rpt-sub" role="status">
                  {redo}
                </p>
              ) : getGen().avail === "ok" ? (
                <button type="button" className="btn primary" onClick={remake}>
                  이 편만 다시 만들기
                </button>
              ) : null
            ) : (
              <p className="rpt-sub">예시 영상이라 다시 만들 수는 없어요. 쪽 표시를 보고 원문과 함께 확인해 주세요.</p>
            )}
          </>
        )}
        <button type="button" className="btn ghost" onClick={onClose}>
          {done || tossOn() ? "닫기" : "취소"}
        </button>
      </div>
    </div>
  );
}

/** 위쪽 줄 ⋯ 메뉴 (12/1 디자인 2B): "보기 설정 / 내용이 이상해요" 두 줄. */
export function MoreMenu({ onSettings, onReport, onClose }: { onSettings: () => void; onReport: () => void; onClose: () => void }) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    sheetRef.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }, []);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (/^Arrow|^[1-4k]$/.test(e.key)) e.stopPropagation();
  };
  return (
    <div className="setwrap" onKeyDown={onKey}>
      <div className="scrim" aria-hidden="true" onClick={onClose} />
      <div className="setsheet" ref={sheetRef} role="dialog" aria-modal="true" aria-label="더 보기" tabIndex={-1}>
        <div className="grip" aria-hidden="true" />
        <div className="mlist">
          <button type="button" className="mrow" onClick={onSettings}>
            <span>보기 설정</span>
            <small>속도 · 화면 · 소리 · 복습</small>
          </button>
          <button type="button" className="mrow" onClick={onReport}>
            <span>내용이 이상해요</span>
            <small>신고</small>
          </button>
        </div>
      </div>
    </div>
  );
}
