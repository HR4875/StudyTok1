"use client";
// 분량 많은 PDF (12/3 기획팀장 결정): 만들기 전에 "분량이 많아요. 어느 부분부터 만들까요?"
// 단원(목차·머리글) → 48쪽 묶음 → 전체(6편씩 세트) → 쪽 직접 적기. 고른 범위가 48쪽을 넘으면 세트로 나눠 1세트만 먼저 만든다.
import { useState } from "react";
import type { Chapter } from "@/lib/pdf";
import { SET_PAGES, pagesLabel, setsFor, shortsFor } from "@/lib/film/sets";
import Sheet from "./Sheet";
import "@/components/film/sets.css";

/** 고를 쪽이 몇 편, 몇 세트가 되는지 */
const sizeOf = (pages: number): string => {
  const sets = setsFor(pages);
  return sets > 1 ? `${sets}세트 · 1세트 6편 먼저` : `${shortsFor(pages)}편`;
};

export default function RangeSheet({ first, last, chapters, onPick, onClose }: { first: number; last: number; chapters: Chapter[]; onPick: (range: string) => void; onClose: () => void }) {
  const [a, setA] = useState(String(first));
  const [b, setB] = useState(String(Math.min(last, first + SET_PAGES - 1)));
  const [err, setErr] = useState("");
  const total = last - first + 1;
  const chunks: { from: number; to: number }[] = [];
  for (let n = first; n <= last; n += SET_PAGES) chunks.push({ from: n, to: Math.min(last, n + SET_PAGES - 1) });
  const typed = () => {
    const x = parseInt(a, 10),
      y = parseInt(b, 10);
    if (!(x >= 1 && y >= 1)) return setErr("쪽 번호를 숫자로 적어 주세요.");
    const lo = Math.max(first, Math.min(x, y)),
      hi = Math.min(last, Math.max(x, y));
    if (lo > hi) return setErr(`${first}쪽부터 ${last}쪽 사이에서 적어 주세요.`);
    onPick(`${lo}-${hi}`);
  };
  return (
    <Sheet label="만들 범위 고르기" onClose={onClose} height="86%" className="trange">
      <h2 className="t3 tq">분량이 많아요. 어느 부분부터 만들까요?</h2>
      <p className="t7 tsub rsub">{`${total}쪽이에요. 8쪽에 한 편, 6편을 한 세트로 만들어요. 단원별로 고르면 공부하기 편해요.`}</p>

      {chapters.length ? (
        <section className="rsec" aria-label="단원으로 고르기">
          <h3 className="t7 tsub">단원</h3>
          <div className="topts">
            {chapters.map((c) => (
              <button key={`${c.from}-${c.title}`} type="button" className="opt rrow" onClick={() => onPick(`${c.from}-${c.to}`)}>
                <span className="t">{c.title}</span>
                <span className="rmeta">{`${pagesLabel(c.from, c.to)} · ${sizeOf(c.to - c.from + 1)}`}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      <section className="rsec" aria-label="쪽 묶음으로 고르기">
        <h3 className="t7 tsub">{`${SET_PAGES}쪽씩 (1세트 분량)`}</h3>
        <div className="rchips">
          {chunks.map((c) => (
            <button key={c.from} type="button" className="chipbtn rchip" onClick={() => onPick(`${c.from}-${c.to}`)}>
              {pagesLabel(c.from, c.to)}
            </button>
          ))}
        </div>
      </section>

      <section className="rsec" aria-label="쪽 직접 적기">
        <h3 className="t7 tsub">쪽 직접 적기</h3>
        <div className="rtype">
          <input inputMode="numeric" aria-label="첫 쪽" value={a} onChange={(e) => (setA(e.target.value.replace(/\D/g, "")), setErr(""))} />
          <span aria-hidden="true">–</span>
          <input inputMode="numeric" aria-label="마지막 쪽" value={b} onChange={(e) => (setB(e.target.value.replace(/\D/g, "")), setErr(""))} />
          <span>쪽</span>
          <button type="button" className="btn small" onClick={typed}>
            이 범위로
          </button>
        </div>
        {err ? (
          <p className="terr" role="alert">
            {err}
          </p>
        ) : null}
      </section>

      <button type="button" className="btn ghost rall" onClick={() => onPick(`${first}-${last}`)}>
        {`전체 ${total}쪽 (6편씩 ${setsFor(total)}세트로 나눠요)`}
      </button>
    </Sheet>
  );
}
