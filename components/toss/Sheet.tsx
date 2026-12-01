"use client";
// design-final §8.3/§8.5 bottom sheet: rises with springSheet (420 ms), radius 24, a grab handle.
// Drag the handle or header down to dismiss: it closes past 30% of its height or when let go faster than 0.5 px/ms,
// otherwise it springs back. Esc and the scrim close it too. Under reduced motion it fades in 120 ms.
import { useEffect, useRef, useState, type ReactNode, type PointerEvent as RPointerEvent } from "react";
import { DUR, SPRING, reducedMotion } from "./motion";

export interface SheetProps {
  label: string;
  onClose: () => void;
  children: ReactNode;
  /** share of the viewport the sheet may take (default 62%) */
  height?: string;
  /** no scrim click / drag close (e.g. while a result is showing) */
  locked?: boolean;
  className?: string;
}

export default function Sheet({ label, onClose, children, height = "62%", locked, className }: SheetProps) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y0: number; py: number; pt: number; y: number; t: number; h: number } | null>(null);
  const [dy, setDy] = useState(0);
  const [leaving, setLeaving] = useState(false);
  const [settling, setSettling] = useState(false);

  const close = () => {
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(onClose, reducedMotion() ? DUR.reducedFade : DUR.back);
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (locked || e.button > 0) return;
    const h = ref.current?.getBoundingClientRect().height || 1;
    drag.current = { y0: e.clientY, py: e.clientY, pt: e.timeStamp, y: e.clientY, t: e.timeStamp, h };
    setSettling(false);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is optional */
    }
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const v = Math.max(0, e.clientY - d.y0);
    // past the top it resists
    setDy(e.clientY - d.y0 < 0 ? (e.clientY - d.y0) / 6 : v);
    d.py = d.y;
    d.pt = d.t;
    d.y = e.clientY;
    d.t = e.timeStamp;
  };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const travel = Math.max(0, e.clientY - d.y0);
    // release speed from the last two moves (px/ms)
    const speed = (e.clientY - d.py) / Math.max(1, e.timeStamp - d.pt);
    if (travel > d.h * 0.3 || (speed > 0.5 && travel > 12)) {
      close();
      return;
    }
    setSettling(true);
    setDy(0);
  };

  const style: React.CSSProperties = {
    maxHeight: height,
    transform: leaving ? "translateY(105%)" : dy ? `translateY(${dy}px)` : undefined,
    transition: leaving
      ? reducedMotion()
        ? `opacity ${DUR.reducedFade}ms linear`
        : `transform ${DUR.back}ms cubic-bezier(.4,0,1,1)`
      : settling
        ? `transform ${DUR.pop}ms ${SPRING}`
        : "none",
    opacity: leaving && reducedMotion() ? 0 : undefined,
  };

  return (
    <div className={"tsheet-wrap" + (leaving ? " out" : "")} data-nostage>
      <div className="tscrim" onClick={locked ? undefined : close} aria-hidden="true" />
      <div ref={ref} className={"tsheet" + (className ? " " + className : "")} role="dialog" aria-modal="true" aria-label={label} style={style}>
        <div className="tgrab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span aria-hidden="true" />
        </div>
        <div className="tsheet-body">{children}</div>
      </div>
    </div>
  );
}
