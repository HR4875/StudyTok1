"use client";
// 숫자 답 입력 (v2 시험 기능, design-final §3.4): 가운데 큰 숫자, 3×4 키패드(소수점·마이너스), 시간 문제면 일/주/월/년 단위 고르기.
// 채점은 부르는 쪽이 lib/film/grade.ts로 이 기기에서 바로 한다 (서버를 기다리지 않는다). 키보드 숫자·Backspace·Enter도 받는다.
import { useState, type CSSProperties, type KeyboardEvent } from "react";
import type { UnitKind } from "@/lib/film/core";
import { TIME_UNITS, groupDigits, timeUnitOf, type TimeUnit } from "@/lib/film/grade";
import "./exam.css";

export interface NumPadProps {
  /** 답의 단위 (개, $, %, 년 …) */
  unit?: string;
  unitKind?: UnitKind;
  /** 확인을 누르면: 입력한 글자와, 시간 문제면 고른 단위 */
  onSubmit: (text: string, unit?: TimeUnit) => void;
  /** 답한 뒤: 입력을 막고 입력한 값만 보인다 */
  disabled?: boolean;
  /** 화면 낭독기용 이름 (문제) */
  label?: string;
  submitLabel?: string;
}

const MAX = 14;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "-", "0", "."] as const;

export default function NumPad({ unit, unitKind, onSubmit, disabled, label, submitLabel }: NumPadProps) {
  const [text, setText] = useState("");
  const timed = unitKind === "time";
  const [tu, setTu] = useState<TimeUnit>(() => timeUnitOf(unit) || "일");
  const suffix = timed ? tu : unit || "";

  const press = (k: string) => {
    if (disabled) return;
    setText((t) => {
      if (k === "back") return t.slice(0, -1);
      if (k === "-") return t.startsWith("-") ? t.slice(1) : "-" + t;
      if (t.replace("-", "").length >= MAX) return t;
      if (k === ".") return t.includes(".") ? t : (t === "" || t === "-" ? t + "0" : t) + ".";
      // 앞자리 0은 하나만 (0.5는 된다)
      if (/^-?0$/.test(t)) return t.slice(0, -1) + k;
      return t + k;
    });
  };
  const ready = /\d/.test(text);
  const submit = () => {
    if (!disabled && ready) onSubmit(text, timed ? tu : undefined);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (disabled || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[0-9.]$/.test(e.key)) press(e.key);
    else if (e.key === "-") press("-");
    else if (e.key === "Backspace") press("back");
    else if (e.key === "Enter") submit();
    else return;
    e.preventDefault();
  };

  return (
    <div className={"npad" + (disabled ? " off" : "")} onKeyDown={onKey} role="group" aria-label={label ? `숫자 입력: ${label}` : "숫자 입력"}>
      <div className="namt" aria-live="polite">
        {/* key + --len: the grey-ramp keypad (tokens.css) pops each new digit and shrinks long amounts; no effect elsewhere */}
        <span key={text.length} className={"v" + (text ? "" : " ph")} style={{ "--len": text.length } as CSSProperties}>
          {text ? groupDigits(text) : "0"}
        </span>
        {suffix ? <span className="u">{suffix}</span> : null}
        {!disabled ? (
          <button type="button" className="nback" aria-label="한 글자 지우기" onClick={() => press("back")} disabled={!text}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 5h11v14H9l-6-7z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
              <path d="M12 9l5 6M17 9l-5 6" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>
      {timed ? (
        <div className="nunit" role="radiogroup" aria-label="단위">
          {TIME_UNITS.map((u) => (
            <button key={u} type="button" role="radio" aria-checked={tu === u} disabled={disabled} onClick={() => setTu(u)}>
              {u}
            </button>
          ))}
        </div>
      ) : null}
      {!disabled ? (
        <>
          <div className="nkeys">
            {KEYS.map((k) => (
              <button key={k} type="button" onClick={() => press(k)} aria-label={k === "-" ? "마이너스" : k === "." ? "소수점" : k}>
                {k === "-" ? "±" : k}
              </button>
            ))}
          </div>
          <button type="button" className="btn primary" disabled={!ready} onClick={submit}>
            {submitLabel || "확인"}
          </button>
        </>
      ) : null}
    </div>
  );
}
