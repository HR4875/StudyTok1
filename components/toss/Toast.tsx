"use client";
// design-final §8.3 toast: in with springPop (360 ms), hold 2,000 ms, out 160 ms. An optional action link sits on the right.
import { useEffect, useState } from "react";
import { DUR } from "./motion";

export interface ToastProps {
  text: string;
  action?: { label: string; href: string };
  /** called after the out animation */
  onDone: () => void;
  /** how long it stays (default 2,000 ms) */
  hold?: number;
}

export default function Toast({ text, action, onDone, hold = DUR.toastHold }: ToastProps) {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const a = window.setTimeout(() => setOut(true), DUR.pop + hold);
    const b = window.setTimeout(onDone, DUR.pop + hold + DUR.toastOut);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
    // the toast restarts only when its text changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className={"ttoast" + (out ? " out" : "")} role="status">
      <span>{text}</span>
      {action ? (
        <a className="tta" href={action.href}>
          {action.label}
        </a>
      ) : null}
    </div>
  );
}
