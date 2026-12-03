"use client";
// 만들기 화면에 적은 것과 읽은 파일. 화면을 떠났다 돌아와도 남도록 화면 밖에 둔다 (페이지를 닫으면 사라진다).
import { useSyncExternalStore } from "react";
import { pickPages, blocksOf, type SourcePage } from "@/lib/film/plan";
import { FILM_LIMITS, type FilmImage } from "@/lib/film/types";
import { readDocx } from "@/lib/film/docx";
import { chaptersOf, hashBytes, isScannedDoc, openPdf, pageKinds, readPdfPages, type Chapter } from "@/lib/pdf";
import { filmPdfm, filmV2 } from "@/lib/film/flags";
import { metaOf, needsImage, prerender, putMeta, setOpenDoc, type PageMeta } from "@/lib/film/pages";

export interface MakeDraft {
  topic: string;
  paste: string;
  /** 읽을 쪽 범위 ("12-45") */
  range: string;
  /** 고른 파일 이름 (없으면 "") */
  file: string;
  /** 파일에서 읽은 쪽. 읽지 못했으면 null */
  pages: SourcePage[] | null;
  /** 파일 칸 아래에 보이는 말 (읽은 결과나 읽는 중) */
  note: string;
  reading: boolean;
  /** 이 화면에서 바로 알려 주는 말 (서버 오류가 아닌 것) */
  err: string;
  /** 고른 디자인 id ("": 자동 추천) */
  skin: string;
  /** 사진으로 올린 자료 (줄인 JPEG). 없으면 빈 배열 */
  images: FilmImage[];
  /** 완주 화면의 "다음 범위 이어서 만들기": 이 파일을 다시 고르면 from쪽부터 읽는다 */
  resume?: { file: string; from: number } | null;
  /** v2 (FILM_V2): PDF의 쪽 분류 (lib/pdf.ts pageKinds)와 파일 지문. v1이나 PDF가 아니면 없다 */
  kinds?: PageMeta[] | null;
  doc?: string;
  /** PDF의 단원 (목차나 머리글). 분량이 많을 때 범위 고르기에 쓴다 */
  chapters?: Chapter[];
}

let draft: MakeDraft = { topic: "", paste: "", range: "", file: "", pages: null, note: "", reading: false, err: "", skin: "", images: [] };
const listeners = new Set<() => void>();
// 앞 파일을 읽는 동안 다른 파일을 고르면 앞 파일의 결과는 버린다
let readSeq = 0;

export function setDraft(patch: Partial<MakeDraft>): void {
  draft = { ...draft, ...patch };
  listeners.forEach((fn) => fn());
}
export const getDraft = (): MakeDraft => draft;
/** 새 자료로 처음부터: 읽던 파일과 적은 것을 모두 비운다 (읽는 중인 파일의 결과도 버린다) */
export function resetDraft(): void {
  readSeq++;
  setDraft({ topic: "", paste: "", range: "", file: "", pages: null, note: "", reading: false, err: "", images: [], resume: null, kinds: null, doc: undefined, chapters: [] });
}

export function useDraft(): MakeDraft {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    () => draft,
    () => draft,
  );
}

const charsOf = (text: string) => text.replace(/\s/g, "").length;
const isPdf = (f: File) => /\.pdf$/i.test(f.name) || f.type === "application/pdf";
const isDocx = (f: File) => /\.docx$/i.test(f.name) || f.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
export const isImageFile = (f: File) => /^image\/(png|jpeg|webp|gif|bmp|heic|heif)$/.test(f.type) || /\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name);
/** 파일 고르기 칸이 받는 것: PDF, 워드, 사진, 텍스트 */
export const FILE_ACCEPT = ".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.gif,.bmp,.heic,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,image/*";

/** 사진을 긴 쪽 1568px 이하의 JPEG로 줄인다 (모델이 읽기에 충분하고 요청이 가볍다) */
async function shrinkImage(f: File): Promise<FilmImage> {
  const bmp = await createImageBitmap(f);
  const k = Math.min(1, 1568 / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("no canvas");
  g.fillStyle = "#fff";
  g.fillRect(0, 0, w, h);
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  let q = 0.85, url = c.toDataURL("image/jpeg", q);
  while (url.length > FILM_LIMITS.v1ImageChars && q > 0.4) url = c.toDataURL("image/jpeg", (q -= 0.15));
  return { type: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}

/** 여러 파일을 한 번에 골랐을 때: 사진이 있으면 사진을 모두(최대 6장) 읽고, 아니면 첫 파일을 읽는다 */
export async function takeFiles(list: FileList | File[] | null | undefined): Promise<void> {
  const files = Array.from(list || []);
  const pics = files.filter(isImageFile);
  if (pics.length) return takeImages(pics);
  if (files[0]) return takeFile(files[0]);
}

async function takeImages(pics: File[]): Promise<void> {
  const seq = ++readSeq;
  const use = pics.slice(0, FILM_LIMITS.v1Images);
  const name = use.length === 1 ? use[0].name : `사진 ${use.length}장`;
  setDraft({ file: name, pages: null, images: [], range: "", reading: true, note: "사진 읽는 중", err: "", kinds: null, doc: "" });
  const images: FilmImage[] = [];
  let failed = 0;
  for (const f of use) {
    try {
      images.push(await shrinkImage(f));
    } catch {
      failed++;
    }
    if (seq !== readSeq) return;
  }
  let note = images.length ? `사진 ${images.length}장을 올렸어요. 사진 속 글과 그림을 AI가 읽어요.` : "이 사진은 열지 못했어요. PNG나 JPG로 해 보세요.";
  if (failed && images.length) note += ` (${failed}장은 열지 못했어요)`;
  if (pics.length > use.length) note += ` 한 번에 ${FILM_LIMITS.v1Images}장까지 올릴 수 있어서 앞의 ${use.length}장만 썼어요.`;
  setDraft({ images, file: images.length ? name : "", note, reading: false });
}

/** 파일을 이 기기에서 읽어 쪽으로 나눈다. 파일 자체는 어디에도 보내지 않는다. */
export async function takeFile(f: File): Promise<void> {
  const seq = ++readSeq;
  setDraft({ file: f.name, pages: null, images: [], range: "", reading: true, note: "읽는 중", err: "", kinds: null, doc: "", chapters: [] });
  let chapters: Chapter[] = [];
  let pages: SourcePage[] | null = null;
  let note = "";
  let v2: { kinds: PageMeta[]; doc: string } | null = null;
  try {
    if (isPdf(f)) {
      const buf = await f.arrayBuffer();
      const doc = await openPdf(buf);
      // v2: 쪽 분류 뒤에도 파일을 열어 둔다 (쪽 그림을 쉬는 틈에 그리고, 원문 보기에서 글 쪽을 그린다)
      let keep = false;
      try {
        const read = await readPdfPages(doc, (a, b) => {
          // 그사이 다른 파일을 골랐으면 이 파일은 그만 읽는다
          if (seq !== readSeq) throw new Error("superseded");
          setDraft({ note: `읽는 중 ${a}/${b}쪽` });
        });
        if (isScannedDoc(read.map((p) => p.chars))) note = "글자가 들어 있지 않은 PDF(스캔본)예요. 지금은 글자가 있는 PDF만 읽을 수 있어요.";
        else {
          pages = read.map((p) => ({ n: p.n, text: p.text }));
          const chars = read.reduce((a, p) => a + p.chars, 0);
          const p = pickPages(pages, "", FILM_LIMITS.sourceChars);
          if (filmV2() || filmPdfm()) {
            // v2 (design-final §2.1): 쪽마다 빈 쪽·그림 쪽·수식 쪽·글 쪽을 가리고, 그림으로 보낼 쪽은 쉬는 틈에 미리 그린다
            const hash = await hashBytes(buf);
            const info = await pageKinds(doc, {
              onPage: (a, b) => {
                if (seq !== readSeq) throw new Error("superseded");
                if (a % 5 === 0) setDraft({ note: `쪽 살펴보는 중 ${a}/${b}쪽` });
              },
            });
            if (seq !== readSeq) throw new Error("superseded");
            setOpenDoc(hash, doc);
            keep = true;
            await putMeta(hash, info);
            void prerender(hash, info.filter(needsImage).map((x) => x.n));
            v2 = { kinds: info.map(metaOf), doc: hash };
            chapters = await chaptersOf(doc, info).catch(() => []);
            const fig = info.filter((x) => x.kind === "figure").length;
            const eq = info.filter((x) => x.kind === "formula").length;
            note = `${read.length}쪽, 글자 ${chars.toLocaleString("ko-KR")}자를 읽었어요.` + (fig || eq ? ` 그림 쪽 ${fig}개, 수식 쪽 ${eq}개는 그림으로도 읽어요.` : "");
          } else note = `${read.length}쪽, 글자 ${chars.toLocaleString("ko-KR")}자를 읽었어요.` + (p.used.length < p.all ? ` 한 번에 ${p.used.length}쪽까지 쓸 수 있어서, 아래에 읽을 쪽을 적어 주세요.` : "");
        }
      } finally {
        if (!keep) void doc.destroy();
      }
    } else if (isImageFile(f)) {
      await takeImages([f]);
      return;
    } else if (isDocx(f)) {
      const text = await readDocx(await f.arrayBuffer());
      if (text.trim()) {
        pages = blocksOf(text);
        note = `워드 문서에서 글자 ${charsOf(text).toLocaleString("ko-KR")}자를 읽었어요.`;
      } else note = "이 워드 문서에서 글자를 찾지 못했어요.";
    } else if (/\.(doc|hwp|pptx?|xlsx?)$/i.test(f.name)) {
      note = "이 형식은 아직 못 읽어요. 워드는 .docx로 저장하거나 PDF로 바꿔서 올려 주세요.";
    } else {
      const text = await f.text();
      if (text.trim()) {
        pages = blocksOf(text);
        note = `글자 ${charsOf(text).toLocaleString("ko-KR")}자를 읽었어요.`;
      } else note = "빈 파일이에요.";
    }
  } catch {
    pages = null;
    v2 = null;
    note = "이 파일은 열지 못했어요. 다른 파일로 해 보세요.";
  }
  if (seq !== readSeq) return;
  if (v2) setDraft({ kinds: v2.kinds, doc: v2.doc, chapters });
  const r = draft.resume;
  if (pages && pages.length && r && r.file === f.name && r.from <= pages[pages.length - 1].n) {
    setDraft({ pages, reading: false, resume: null, range: `${r.from}-${pages[pages.length - 1].n}`, note: `${note} 지난번에 이어서 ${r.from}쪽부터 만들어요.` });
  } else setDraft({ pages, note, reading: false });
}

/** 완주 화면에서 같은 PDF의 다음 쪽부터 이어서 만든다: 파일이 아직 열려 있으면 범위만 바꾸고, 아니면 다시 고르게 한다 */
export function continueRange(next: { file: string; from: number; last: number }): void {
  const d = draft;
  if (d.pages && d.file === next.file) setDraft({ range: `${next.from}-${next.last}`, topic: "", paste: "", err: "", resume: null, note: `지난번에 이어서 ${next.from}쪽부터 만들어요.` });
  else setDraft({ file: "", pages: null, range: "", topic: "", paste: "", err: "", resume: { file: next.file, from: next.from }, note: `‘${next.file}’을 다시 골라 주세요. ${next.from}쪽부터 이어서 만들어요.` });
  window.location.hash = "#make";
}

/** 닫힌 PDF를 다시 연다 (다음 세트를 만들 때 쪽 그림이 없으면). 같은 파일(지문이 같으면)일 때만 true */
export async function reopenPdf(f: File, doc: string): Promise<boolean> {
  try {
    const buf = await f.arrayBuffer();
    if ((await hashBytes(buf)) !== doc) return false;
    setOpenDoc(doc, await openPdf(buf));
    return true;
  } catch {
    return false;
  }
}

/** 계획 모델에 보낼 자료: 파일의 고른 쪽과 붙여 넣은 글 */
export function sourceOf(d: MakeDraft): string {
  const cap = FILM_LIMITS.sourceChars;
  const paste = d.paste.trim();
  if (!d.pages) return paste ? pickPages(blocksOf(paste), "", cap).text : "";
  if (!paste) return pickPages(d.pages, d.range, cap).text;
  // 둘 다 있으면 붙여 넣은 글을 앞에 둔다. 파일이 길어도 잘려 사라지지 않게 3분의 1까지 자리를 주고,
  // 쪽 표시([p.N])는 파일에만 둔다 (붙여 넣은 글에도 붙이면 파일의 쪽 번호와 겹친다).
  const head = "[붙여 넣은 글]\n" + paste.slice(0, Math.floor(cap / 3)) + "\n\n";
  return head + pickPages(d.pages, d.range, cap - head.length).text;
}
