"use client";
// design-final §8.3 rollingNumber: each digit is a vertical strip 0–9 that rolls to its value. Digits start 40 ms apart from the
// right, each roll takes 500 ms on the springPop curve. It replaces the eased count-up. Under reduced motion the number just appears.
// Numbers are Pretendard 700 with tabular-nums (tokens.css .troll), so the width never jitters while rolling.
import { useEffect, useState } from "react";
import { DUR, SPRING, reducedMotion } from "./motion";

export interface RollingNumberProps {
  value: number;
  /** text after the number, e.g. "개" or "쪽" (not rolled) */
  suffix?: string;
  /** text before the number (not rolled) */
  prefix?: string;
  /** roll from 0 on mount (default true) */
  fromZero?: boolean;
  className?: string;
}

const DIGITS = "0123456789";

export default function RollingNumber({ value, suffix = "", prefix = "", fromZero = true, className }: RollingNumberProps) {
  const target = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
  // first paint shows 0 (or the value), the next frame rolls to the value so the transition runs
  const [shown, setShown] = useState(() => (fromZero ? 0 : target));
  const [still] = useState(() => reducedMotion());
  useEffect(() => {
    if (still) {
      setShown(target);
      return;
    }
    const id = window.requestAnimationFrame(() => window.requestAnimationFrame(() => setShown(target)));
    return () => window.cancelAnimationFrame(id);
  }, [target, still]);

  const text = target.toLocaleString("ko-KR");
  const cur = shown.toLocaleString("ko-KR").padStart(text.length, " ");
  const chars = text.split("");
  let fromRight = 0;
  const cols = chars
    .map((ch, i) => ({ ch, i, at: cur[i] }))
    .reverse()
    .map(({ ch, i, at }) => {
      if (!/\d/.test(ch)) return <span key={"s" + (chars.length - i)} className="tr-sep">{ch}</span>;
      const n = /\d/.test(at || "") ? Number(at) : 0;
      const delay = fromRight++ * DUR.rollStagger;
      return (
        <span key={"d" + (chars.length - i)} className="tr-col">
          <span
            className="tr-strip"
            style={{
              transform: `translateY(${-n * 10}%)`,
              transition: still ? "none" : `transform ${DUR.roll}ms ${SPRING} ${delay}ms`,
            }}
          >
            {DIGITS.split("").map((d) => (
              <span key={d}>{d}</span>
            ))}
          </span>
        </span>
      );
    })
    .reverse();

  return (
    <span className={"troll" + (className ? " " + className : "")} aria-label={prefix + text + suffix} role="text">
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      <span className="tr-num" aria-hidden="true">
        {cols}
      </span>
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
    </span>
  );
}
