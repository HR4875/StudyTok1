"use client";
// 원문 보기 (design-final §2.5): 아래에서 올라오는 시트에 PDF 쪽 그림을 보여 주고, 지금 배우는 곳(ITEM의 box)을 노랗게 칠한다.
// - 상자가 있으면 그 상자가 화면 너비에 맞게 확대해서 연다. "이 쪽 전체"를 누르면(또는 두 손가락으로 줄이면) 쪽 전체.
// - 상자가 없으면 쪽 전체를 2배로, 위쪽 절반부터 보여 준다.
// - 수식 쪽은 글자가 깨져 있어 글 찾기(find=)를 "찾았다"고 하지 않는다.
// 쪽 그림은 lib/film/pages.ts가 이 기기(IndexedDB)에 둔 것을 쓰고, 없으면 열려 있는 PDF에서 그린다.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { parseLedger } from "@/lib/film/ledger";
import { findBox, kindOf, pageUrl, type Found } from "@/lib/film/pages";
import { sourceInfoOf } from "@/lib/film/store";
import type { PageKind } from "@/lib/film/types";

export interface SourceSheetProps {
  sid: string;
  /** 쪽 번호 (1부터) */
  page: number;
  /** 칠할 ITEM id (예: "i18"). 그 ITEM의 box를 쓴다 */
  item?: string;
  /** ITEM이 없을 때 찾을 글 */
  find?: string;
  onClose: () => void;
}

type View = { url: string; w: number; h: number } | "none" | null;

const KIND_LABEL: Record<PageKind, string> = { figure: "그림 쪽", formula: "수식 쪽", text: "글 쪽", blank: "빈 쪽" };

export default function SourceSheet({ sid, page, item, find, onClose }: SourceSheetProps) {
  const info = useMemo(() => sourceInfoOf(sid), [sid]);
  const ledger = useMemo(() => (info ? parseLedger(info.ledgerText) : null), [info]);
  const [img, setImg] = useState<View>(null);
  const [hit, setHit] = useState<Found | null>(null);
  const [kind, setKind] = useState<PageKind | undefined>(undefined);
  const [whole, setWhole] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    setImg(null);
    setHit(null);
    setWhole(false);
    const doc = info?.doc || "";
    void (async () => {
      const k = doc ? await kindOf(doc, page) : undefined;
      const [u, f] = await Promise.all([doc ? pageUrl(doc, page) : Promise.resolve(null), findBox({ doc, page, ledger, item, find, kind: k })]);
      if (!live) return;
      setKind(k);
      setHit(f);
      setImg(u ?? "none");
    })();
    return () => {
      live = false;
    };
  }, [info, ledger, page, item, find]);

  // Esc로 닫고, 열리면 닫기 단추에 초점
  useEffect(() => {
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const b = hit?.box ?? null;
  // 확대 배율: 상자 너비(+여백)가 화면 너비에 맞게. 상자가 없으면 2배. 쪽 전체 보기는 1배
  const scale = whole ? 1 : b ? Math.min(4, Math.max(1, 1 / Math.min(1, b[2] - b[0] + 0.08))) : 2;

  // 그림이 뜨면 칠한 곳(없으면 위쪽 왼편)으로 옮긴다
  useEffect(() => {
    const vp = box.current;
    const el = inner.current;
    if (!vp || !el || !img || img === "none") return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    if (whole || !b) {
      vp.scrollTo({ left: 0, top: 0 });
      return;
    }
    vp.scrollTo({ left: Math.max(0, (b[0] - 0.04) * W), top: Math.max(0, b[1] * H - Math.max(24, (vp.clientHeight - (b[3] - b[1]) * H) / 3)) });
  }, [img, b, whole, scale]);

  const title = `원문 p.${page}`;
  const note = !info
    ? "이 시리즈에는 원문 쪽 정보가 없어요."
    : img === "none"
      ? "원문 그림이 이 기기에 없어요. 같은 PDF를 다시 올리면 볼 수 있어요."
      : hit && hit.how === "none" && find && kind === "formula"
        ? "수식 쪽은 글자가 깨져 있어서 찾는 글을 표시하지 않았어요. 쪽 전체를 보여 드려요."
        : hit && hit.how === "none" && (item || find)
          ? "표시할 곳을 찾지 못해서 쪽 전체를 보여 드려요."
          : "";

  return (
    <div style={S.backdrop} onClick={onClose} role="presentation">
      <div style={S.sheet} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div style={S.grip} aria-hidden="true" />
        <div style={S.head}>
          <b style={S.title}>{title}</b>
          {kind ? <span style={S.kind}>{KIND_LABEL[kind]}</span> : null}
          <span style={{ flex: 1 }} />
          {b && img && img !== "none" ? (
            <button type="button" style={S.chip} aria-pressed={whole} onClick={() => setWhole((w) => !w)}>
              {whole ? "표시한 곳 보기" : "이 쪽 전체"}
            </button>
          ) : null}
          <button ref={closeBtn} type="button" style={S.close} aria-label="원문 닫기" onClick={onClose}>
            ✕
          </button>
        </div>
        {note ? <p style={S.note}>{note}</p> : null}
        <div ref={box} style={S.view}>
          {img === null ? (
            <p style={S.wait} role="status">
              원문을 여는 중이에요
            </p>
          ) : img === "none" ? null : (
            <div ref={inner} style={{ position: "relative", width: `${scale * 100}%` }}>
              <img src={img.url} alt={`${title} 원문`} width={img.w} height={img.h} style={S.img} draggable={false} />
              {b ? <div aria-hidden="true" style={{ ...S.mark, left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${(b[2] - b[0]) * 100}%`, height: `${(b[3] - b[1]) * 100}%` }} /> : null}
            </div>
          )}
        </div>
        {b ? <p style={S.foot}>노란 칸이 지금 배운 곳이에요. 두 손가락으로 줄이면 쪽 전체가 보여요.</p> : null}
      </div>
    </div>
  );
}

const S: Record<string, CSSProperties> = {
  backdrop: { position: "fixed", inset: 0, zIndex: 80, background: "rgba(10,14,24,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" },
  sheet: {
    width: "100%",
    maxWidth: 560,
    height: "82vh",
    background: "#fff",
    color: "#191f28",
    borderRadius: "20px 20px 0 0",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 -8px 30px rgba(0,0,0,.25)",
    paddingBottom: "env(safe-area-inset-bottom)",
  },
  grip: { width: 40, height: 4, borderRadius: 2, background: "#d1d6db", margin: "8px auto 4px" },
  head: { display: "flex", alignItems: "center", gap: 8, padding: "4px 16px 8px" },
  title: { fontSize: 17, fontWeight: 700 },
  kind: { fontSize: 12, color: "#6b7684", background: "#f2f4f6", borderRadius: 999, padding: "2px 8px" },
  chip: { fontSize: 13, fontWeight: 600, color: "#0A5FC4", background: "#e8f3ff", border: "none", borderRadius: 999, padding: "6px 12px", cursor: "pointer" },
  close: { width: 36, height: 36, border: "none", borderRadius: 18, background: "#f2f4f6", color: "#4e5968", fontSize: 16, cursor: "pointer" },
  note: { margin: "0 16px 8px", fontSize: 13, color: "#6b7684", lineHeight: 1.45 },
  view: { flex: 1, overflow: "auto", background: "#f2f4f6", touchAction: "pan-x pan-y pinch-zoom", WebkitOverflowScrolling: "touch", overscrollBehavior: "contain" } as CSSProperties,
  wait: { margin: 24, fontSize: 14, color: "#6b7684", textAlign: "center" },
  img: { display: "block", width: "100%", height: "auto", userSelect: "none" },
  mark: { position: "absolute", background: "rgba(255,214,0,.22)", border: "2px solid #ffc800", borderRadius: 4, boxShadow: "0 0 0 9999px rgba(0,0,0,.08)", pointerEvents: "none" },
  foot: { margin: 0, padding: "8px 16px 12px", fontSize: 12, color: "#8b95a1" },
};
