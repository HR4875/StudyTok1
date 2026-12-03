"use client";
// 원본 PDF 모션그래픽 편의 작은 화면 조각: 포스터(첫 쪽 그림)와 퀴즈 카드 위의 "힌트!" 공식.
import { useEffect, useState } from "react";
import { entryOf, pdfmOf } from "@/lib/film/store";
import { hiresUrl, pageTextsOf } from "@/lib/film/pages";
import { wordsOf, type PdfmShort } from "@/lib/film/pdfm";
import { boxOf, pickWords } from "./stage";
import { Icon } from "../icons";
import "./pdfm.css";

/** 이 편이 원본 PDF 모션그래픽이면 그 대본 */
export function pdfmShortOf(sid: string, k: number): PdfmShort | null {
  const e = entryOf(sid, k);
  return e && e.from === "mine" && e.made.pdfm ? e.made.pdfm : null;
}

export function PdfmPoster({ sid, k }: { sid: string; k: number }) {
  const sh = pdfmShortOf(sid, k);
  const doc = pdfmOf(sid)?.doc || "";
  const first = sh ? sh.pages[0] : 0;
  // "": 아직 불러오는 중, "none": 그림을 못 구함 (회색 바탕 + 재생 아이콘)
  const [url, setUrl] = useState("");
  useEffect(() => {
    let live = true;
    if (!doc || !first) setUrl("none");
    else void hiresUrl(doc, first).then((r) => live && setUrl(r ? r.url : "none"), () => live && setUrl("none"));
    return () => {
      live = false;
    };
  }, [doc, first]);
  if (url === "none")
    return (
      <div className="pm-poster none" aria-hidden="true">
        <Icon name="play" />
      </div>
    );
  return <div className="pm-poster">{url ? <img src={url} alt="" draggable={false} onError={() => setUrl("none")} /> : null}</div>;
}

/** 힌트 글자에 정답 보기가 (공백·기호 빼고) 거의 그대로 들어 있으면 true */
function givesAway(hintText: string, quiz: { choices?: unknown; answer?: unknown } | null | undefined): boolean {
  if (!quiz || !Array.isArray(quiz.choices)) return false;
  const ans = quiz.choices[Number(quiz.answer)];
  const norm = (x: unknown) => String(x ?? "").replace(/[\s.,·:;()\[\]'"“”‘’\-–—]/g, "").toLowerCase();
  const a = norm(ans);
  const h = norm(hintText);
  if (a.length < 2 || !h) return false;
  return h.includes(a) || (a.includes(h) && h.length >= a.length * 0.6);
}

/** 퀴즈를 풀 때 위쪽에 띄우는 공식 (대본의 quiz.hint 자리를 쪽 그림에서 잘라 온다).
 *  처음에는 "힌트 보기" 단추만 보이고, 눌러야 공식이 열린다 (12/3 사용자: 힌트가 바로 보이면 답을 알려 주는 셈) */
export function PdfmHint({ sid, k }: { sid: string; k: number }) {
  const sh = pdfmShortOf(sid, k);
  const doc = pdfmOf(sid)?.doc || "";
  const quiz = sh ? (sh.script.scenes || []).find((s) => s && s.type === "quiz") : null;
  const hint = quiz && typeof quiz.hint === "object" && quiz.hint ? (quiz.hint as { p?: unknown; ids?: unknown }) : null;
  const p = hint ? Number(hint.p) : 0;
  const [crop, setCrop] = useState<{ url: string; bw: number; bh: number; bx: number; by: number; pw: number; ph: number } | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [sid, k]);
  useEffect(() => {
    let live = true;
    if (!doc || !p || !hint) return;
    void (async () => {
      const img = await hiresUrl(doc, p);
      const texts = await pageTextsOf(doc);
      if (!img || !live) return;
      try {
        const words = wordsOf(texts[p] || [], img.h / img.w);
        const hw = pickWords(words, hint.ids);
        // 힌트가 정답 보기를 그대로 담고 있으면 답을 알려 주는 셈이라 힌트를 보이지 않는다 (12/3 사용자)
        if (givesAway(hw.map((w) => w[4]).join(""), quiz)) {
          setCrop(null);
          return;
        }
        const b = boxOf(hw, 8);
        setCrop({ url: img.url, bw: b.w, bh: b.h, bx: b.x, by: b.y, pw: 1000, ph: (1000 * img.h) / img.w });
      } catch {
        setCrop(null);
      }
    })();
    return () => {
      live = false;
    };
    // hint는 대본에서 오는 값이라 쪽과 번호가 같으면 같은 힌트다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, p, JSON.stringify(hint && hint.ids)]);
  if (!crop) return null;
  // 카드 너비(최대 320px)에 맞추고 높이는 120px까지
  const s = Math.min(320 / crop.bw, 120 / crop.bh);
  return (
    <div className="pm-qhint">
      {open ? (
        <span className="tag">힌트</span>
      ) : (
        <button type="button" className="tag" onClick={() => setOpen(true)}>
          힌트 보기
        </button>
      )}
      {open ? (
      <div
        className="crop"
        role="img"
        aria-label={`힌트 공식, 원문 p.${p}`}
        style={{ width: crop.bw * s, height: crop.bh * s, backgroundImage: `url("${crop.url}")`, backgroundSize: `${crop.pw * s}px ${crop.ph * s}px`, backgroundPosition: `${-crop.bx * s}px ${-crop.by * s}px` }}
      />
      ) : null}
    </div>
  );
}
