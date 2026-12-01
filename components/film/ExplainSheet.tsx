"use client";
// 쉽게 풀어보기 (design-final §3.4): 움직이는 그림이 다 보여 주지 못하는 것(식의 유도, 표, 예제, 왜, 자주 틀리는 점)을
// 화면 아래 62% 높이의 시트에 글로 풀어 준다. 순서: 핵심 한 줄 → 기호 칩 → 유도 → 표 → 예제 → 왜? → 자주 틀리는 점 → 원문 → 슬라이드 표기 주의.
// 이 파일에는 재생기(FeedView·Player)가 같이 쓰는 v2 조각도 있다: 원문 칩이 열 쪽을 고르는 함수, 영상 위 오른쪽 칩 줄(StageRail), 원문 조각(SourceCrop).
// 모두 v2(FILM_V2) 대본에만 쓰인다. v1 대본에는 ref도 explain도 없어서 아무것도 그리지 않는다.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Script } from "@/lib/film";
import type { Explain } from "@/lib/film/core";
import { eqSvg } from "@/lib/film/eqlayout";
import { pagesOfRef, parseLedger, type Ledger, type LedgerErrata } from "@/lib/film/ledger";
import { misOf } from "@/lib/film/mis9";
import { findBox, pageUrl } from "@/lib/film/pages";
import { getSeries, sourceInfoOf } from "@/lib/film/store";

// ---------- 원문 자리 ----------

/** 원문 시트를 열 자리: 쪽(1부터)과 칠할 ITEM */
export interface SourceAt {
  page: number;
  item?: string;
}

/** 대본의 장면마다 원문 자리(ref). 엔진이 건너뛰는 빈 장면은 빼서 재생기의 장면 번호와 맞춘다 */
export const beatRefs = (script: Script): (string | undefined)[] => (Array.isArray(script.beats) ? script.beats : []).filter((b) => !!b && typeof b === "object").map((b) => b.ref || undefined);

/** 지금 장면(0부터)의 ref. 지금 장면에 없으면 앞 장면의 것 (오른쪽 원문 칩은 늘 가장 최근에 본 쪽을 연다) */
export function refAt(refs: (string | undefined)[], beat: number): string | undefined {
  for (let i = Math.min(beat, refs.length - 1); i >= 0; i--) if (refs[i]) return refs[i];
  return undefined;
}

/** 대본에 ref가 하나도 없을 때 쓰는 이 편의 원문 자리: 여는 쪽(open), 다시 그리는 그림 쪽(fig), 계획의 src 첫 쪽 */
export function shortRef(sid: string, k: number, script: Script): string | undefined {
  const r = beatRefs(script).find(Boolean);
  if (r) return r;
  if (script.open && Number(script.open.p) > 0) return `p.${script.open.p}`;
  const ps = getSeries(sid)?.plan?.shorts[k - 1];
  if (ps?.fig && pagesOfRef(ps.fig).length) return ps.fig;
  const n = ps?.src ? /\d+/.exec(ps.src) : null;
  return n ? `p.${n[0]}` : undefined;
}

const ledgerCache = new Map<string, Ledger | null>();
/** 시리즈의 1단계 목록 (v2 시리즈만. 같은 글이면 다시 읽지 않는다) */
export function ledgerOf(sid: string): Ledger | null {
  const info = sourceInfoOf(sid);
  if (!info) return null;
  const key = sid + "\n" + info.ledgerText.length + "\n" + info.ledgerText.slice(0, 64);
  if (!ledgerCache.has(key)) ledgerCache.set(key, parseLedger(info.ledgerText));
  return ledgerCache.get(key) ?? null;
}

/**
 * "p.16" → 원문 시트를 열 자리. item을 주지 않으면, 이 편이 가르치는 ITEM(covers) 가운데 그 쪽에 상자가 있는 첫 것을 칠한다.
 * 쪽 표시가 아니면 null.
 */
export function sourceAt(sid: string, k: number, ref: string, item?: string): SourceAt | null {
  const pages = pagesOfRef(ref);
  if (!pages.length) return null;
  const page = pages[0];
  if (item) return { page, item };
  const L = ledgerOf(sid);
  const covers = getSeries(sid)?.plan?.shorts[k - 1]?.covers ?? [];
  const on = (id: string) => L?.items.find((x) => x.id === id && !!x.box && (x.page === page || x.pages.includes(page)));
  const hit = covers.map(on).find(Boolean) ?? L?.items.find((x) => x.vital && !!x.box && x.page === page);
  return { page, item: hit?.id };
}

/** 이 편의 끝에서 쉽게 풀어보기를 저절로 한 번 열지: 식(eq)이 있고 유도가 두 줄 이상일 때만 */
export const explainAuto = (script: Script): boolean =>
  !!script.explain && script.explain.derive.length >= 2 && (script.beats || []).some((b) => !!b && (b.do || []).some((a) => !!a && a.type === "eq"));

const autoShown = new Set<string>();
/** 저절로 열기는 이 편에서 한 번만 (이 탭이 열려 있는 동안) */
export function takeAuto(sid: string, k: number): boolean {
  const key = sid + "-" + k;
  if (autoShown.has(key)) return false;
  autoShown.add(key);
  return true;
}

// ---------- 영상 위 칩 ----------

/** 영상 위 칩: 자막 줄의 "p.16"(지금 장면에 ref가 있을 때), 오른쪽 줄의 "원문"과 "쉽게 풀어보기". 누름은 무대로 넘기지 않는다 */
export function StageRail({ capRef, railRef, explain, onSource, onExplain }: { capRef?: string; railRef?: string; explain: boolean; onSource: (ref: string) => void; onExplain: () => void }) {
  if (!capRef && !railRef && !explain) return null;
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <>
      {capRef ? (
        <button type="button" className="srcchip" data-nostage="" aria-label={`원문 ${capRef} 보기`} onPointerDown={stop} onPointerUp={stop} onClick={(e) => { e.stopPropagation(); onSource(capRef); }}>
          {capRef}
        </button>
      ) : null}
      <div className="vrail" data-nostage="" onPointerDown={stop} onPointerUp={stop} onClick={stop}>
        {railRef ? (
          <button type="button" className="vbtn" aria-label={`원문 ${railRef} 보기`} onClick={() => onSource(railRef)}>
            <span className="vi" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M6 3h8l4 4v14H6z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="M9 11h6M9 15h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            원문
          </button>
        ) : null}
        {explain ? (
          <button type="button" className="vbtn" aria-label="쉽게 풀어보기" onClick={onExplain}>
            <span className="vi" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
                <path d="M9.5 20.5h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </span>
            쉽게
          </button>
        ) : null}
      </div>
    </>
  );
}

// ---------- 원문 조각 ----------

/** 원문 쪽에서 ITEM 상자 부분만 잘라 보여 준다 (상자가 없으면 쪽 위쪽 절반). 쪽 그림이 이 기기에 없으면 아무것도 그리지 않는다 */
export function SourceCrop({ sid, page, item, label }: { sid: string; page: number; item?: string; label?: string }) {
  const [v, setV] = useState<{ url: string; w: number; h: number; box: [number, number, number, number] } | null>(null);
  useEffect(() => {
    let live = true;
    const info = sourceInfoOf(sid);
    const doc = info?.doc || "";
    if (!doc) return;
    void (async () => {
      const [u, f] = await Promise.all([pageUrl(doc, page), findBox({ doc, page, ledger: ledgerOf(sid), item })]);
      if (!live || !u) return;
      const b = f.box ?? [0, 0, 1, 0.5];
      // 상자 둘레에 조금 여백을 둔다
      const pad = 0.02;
      setV({ ...u, box: [Math.max(0, b[0] - pad), Math.max(0, b[1] - pad), Math.min(1, b[2] + pad), Math.min(1, b[3] + pad)] });
    })();
    return () => {
      live = false;
    };
  }, [sid, page, item]);
  if (!v) return null;
  const [x0, y0, x1, y1] = v.box;
  const bw = Math.max(0.05, x1 - x0);
  const bh = Math.max(0.05, y1 - y0);
  const box: CSSProperties = { aspectRatio: `${(bw * v.w).toFixed(1)} / ${(bh * v.h).toFixed(1)}` };
  // 세로 자리는 너비 기준(margin %)으로 잡는다: 칸이 max-height에 걸려 낮아져도 위쪽이 맞는다
  const img: CSSProperties = { width: `${(100 / bw).toFixed(3)}%`, left: `${((-x0 / bw) * 100).toFixed(3)}%`, top: 0, marginTop: `${(((-y0 * v.h) / (v.w * bw)) * 100).toFixed(3)}%` };
  return (
    <div className="xcrop" style={box}>
      <img src={v.url} alt={label || `원문 p.${page}`} style={img} draggable={false} />
    </div>
  );
}

// ---------- 쉽게 풀어보기 시트 ----------

/** 기호 칩의 색: 영상의 식과 같은 순서로 돌려 쓴다 */
const SYM_COLORS = ["#3182f6", "#f04452", "#03b26c", "#fe9800", "#8b5cf6", "#0bb4c4"];
/** 글자 없이 식만 있는 줄 (eqlayout으로 그린다) */
const isFormula = (s: string) => /[=≈]/.test(s) && !/[가-힣]/.test(s) && s.length <= 80;

function Formula({ src, colors }: { src: string; colors: Record<string, string> }) {
  const svg = useMemo(() => {
    try {
      return eqSvg(src, { size: 26, pad: 4, colors });
    } catch {
      return "";
    }
  }, [src, colors]);
  if (!svg) return <span className="xf">{src}</span>;
  return <span className="xeq" role="img" aria-label={src} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** 유도 한 줄: "설명: 식"이나 식만 있는 줄은 식을 그림으로, 나머지는 글로 */
function DeriveLine({ line, colors }: { line: string; colors: Record<string, string> }) {
  const t = line.trim();
  if (isFormula(t)) return <Formula src={t} colors={colors} />;
  const m = /^([^:：]{1,40})[:：]\s*(.+)$/.exec(t);
  if (m && isFormula(m[2].trim()))
    return (
      <>
        <span className="xdl">{m[1].trim()}</span>
        <Formula src={m[2].trim()} colors={colors} />
      </>
    );
  return <span>{t}</span>;
}

export interface ExplainSheetProps {
  sid: string;
  k: number;
  script: Script;
  /** 원문 조각 아래의 "원문 크게 보기"를 누르면 */
  onSource?: (ref: string) => void;
  /** 위에 원문 시트가 떠 있다: Escape는 그 시트의 것이다 */
  covered?: boolean;
  onClose: () => void;
}

export default function ExplainSheet({ sid, k, script, onSource, covered = false, onClose }: ExplainSheetProps) {
  const e = script.explain as Explain;
  const closeBtn = useRef<HTMLButtonElement>(null);
  const back = useRef<Element | null>(null);
  const live = useRef({ onClose, covered });
  live.current = { onClose, covered };
  useEffect(() => {
    back.current = document.activeElement;
    closeBtn.current?.focus({ preventScroll: true });
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && !live.current.covered) {
        ev.preventDefault();
        live.current.onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // 닫히면 연 단추로 초점을 돌려준다
      const b = back.current;
      if (b instanceof HTMLElement && b.isConnected) b.focus({ preventScroll: true });
    };
  }, []);

  const colors = useMemo(() => {
    const out: Record<string, string> = {};
    (e?.legend ?? []).forEach((l, i) => {
      out[l.sym] = SYM_COLORS[i % SYM_COLORS.length];
    });
    return out;
  }, [e]);
  const ref = shortRef(sid, k, script);
  const at = ref ? sourceAt(sid, k, ref) : null;
  // 이 편이 다루는 쪽의 슬라이드 표기 주의 (ERRATA)
  const errata = useMemo<LedgerErrata[]>(() => {
    const L = ledgerOf(sid);
    if (!L || !L.errata.length) return [];
    const ps = getSeries(sid)?.plan?.shorts[k - 1];
    const pages = new Set<number>([...beatRefs(script).flatMap((r) => (r ? pagesOfRef(r) : [])), ...(ps?.src ? (ps.src.match(/\d+/g) || []).map(Number) : []), ...(script.open ? [Number(script.open.p)] : [])]);
    const span = ps?.src ? /(\d+)\s*[-~–]\s*(\d+)/.exec(ps.src) : null;
    if (span) for (let n = +span[1]; n <= +span[2] && n <= +span[1] + 200; n++) pages.add(n);
    return L.errata.filter((x) => pages.has(x.page));
  }, [sid, k, script]);
  if (!e) return null;
  const traps = e.traps.map((id) => ({ id, mis: misOf(id, script.mis) }));

  return (
    <div className="xpwrap">
      <div className="scrim" aria-hidden="true" onClick={onClose} />
      <div className="xpsheet" role="dialog" aria-modal="true" aria-label="쉽게 풀어보기">
        <div className="grip" aria-hidden="true" />
        <div className="xphead">
          <h2>쉽게 풀어보기</h2>
          <button ref={closeBtn} type="button" className="ib" aria-label="닫기" onClick={onClose}>
            ✕
          </button>
        </div>
        <div className="xpbody">
          {e.core ? <p className="xcore">{e.core}</p> : null}
          {e.legend.length ? (
            <div className="xsyms" aria-label="기호">
              {e.legend.map((l) => (
                <span key={l.sym} className="xsym">
                  <b style={{ color: colors[l.sym] }}>{l.sym}</b>
                  {l.name}
                  {l.unit ? <small>{`[${l.unit}]`}</small> : null}
                </span>
              ))}
            </div>
          ) : null}
          {e.derive.length ? (
            <section className="xsec">
              <h3>한 걸음씩</h3>
              <ol className="xderive">
                {e.derive.map((d, i) => (
                  <li key={i}>
                    <DeriveLine line={d} colors={colors} />
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {e.table && e.table.rows.length ? (
            <section className="xsec">
              <h3>숫자로 보면</h3>
              <div className="xtable">
                <table>
                  <thead>
                    <tr>
                      {e.table.head.map((h, i) => (
                        <th key={i}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {e.table.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((c, j) => (j === 0 ? <th key={j}>{c}</th> : <td key={j}>{c}</td>))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
          {e.example ? (
            <section className="xsec">
              <h3>예제로 풀면</h3>
              <p>{e.example}</p>
            </section>
          ) : null}
          {e.why.length ? (
            <section className="xsec">
              <h3>왜 그럴까요?</h3>
              <ul>
                {e.why.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {traps.length ? (
            <section className="xsec">
              <h3>자주 틀리는 점</h3>
              <ul className="xtraps">
                {traps.map(({ id, mis }) => (
                  <li key={id}>
                    {mis ? (
                      <>
                        <b>{mis.text}</b>
                        <span>{mis.whyWrong}</span>
                        {mis.fix ? <span className="xfix">{`바르게: ${mis.fix}`}</span> : null}
                      </>
                    ) : (
                      <b>{id}</b>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {at && ref ? (
            <section className="xsec">
              <h3>{`원문 ${ref}`}</h3>
              <SourceCrop sid={sid} page={at.page} item={at.item} />
              {onSource ? (
                <button type="button" className="xsrc" onClick={() => onSource(ref)}>
                  원문 크게 보기
                </button>
              ) : null}
            </section>
          ) : null}
          {errata.length ? (
            <section className="xerr" role="note">
              <h3>슬라이드 표기 주의</h3>
              {errata.map((x, i) => (
                <p key={i}>
                  {`p.${x.page} 슬라이드에는 "${x.slide}"라고 되어 있어요. 올바르게 읽으면 ${x.fix}예요.`}
                  {x.note ? <small>{x.note}</small> : null}
                </p>
              ))}
            </section>
          ) : null}
        </div>
      </div>
    </div>
  );
}
