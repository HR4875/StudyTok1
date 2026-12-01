"use client";
// 워드(.docx) 파일에서 글자만 뽑는다. docx는 zip 안의 word/document.xml이라, zip을 직접 풀고 문단(w:p)마다 한 줄로 읽는다.
// 파일은 이 기기에서만 연다.

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const out = new Blob([data as BlobPart]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** zip에서 이름이 name인 파일을 꺼낸다 (없으면 null) */
async function unzipOne(buf: ArrayBuffer, name: string): Promise<Uint8Array | null> {
  const v = new DataView(buf);
  // 끝에서 중앙 디렉터리 끝 표시(0x06054b50)를 찾는다
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) return null;
  const n = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let k = 0; k < n && p + 46 <= buf.byteLength; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) return null;
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), fl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), off = v.getUint32(p + 42, true);
    const fname = dec.decode(new Uint8Array(buf, p + 46, fl));
    if (fname === name) {
      const lfl = v.getUint16(off + 26, true), lxl = v.getUint16(off + 28, true);
      const data = new Uint8Array(buf, off + 30 + lfl + lxl, size);
      if (method === 0) return data;
      if (method === 8) return inflate(data);
      return null;
    }
    p += 46 + fl + xl + cl;
  }
  return null;
}

/** .docx의 글자: 문단마다 한 줄, 표의 칸은 탭으로 나눈다 */
export async function readDocx(buf: ArrayBuffer): Promise<string> {
  const xml = await unzipOne(buf, "word/document.xml");
  if (!xml) throw new Error("not a docx");
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
  const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
  const lines: string[] = [];
  const walk = (el: Element, acc: string[]) => {
    for (const c of Array.from(el.children)) {
      if (c.namespaceURI !== W) continue;
      const ln = c.localName;
      if (ln === "t") acc.push(c.textContent || "");
      else if (ln === "tab") acc.push("\t");
      else if (ln === "br" || ln === "cr") acc.push("\n");
      else if (ln === "p") {
        walk(c, acc);
        acc.push(" ");
      } else if (ln === "tc") {
        walk(c, acc);
        acc.push("\t");
      } else walk(c, acc);
    }
  };
  // 본문을 순서대로: 문단은 한 줄, 표는 줄마다 한 줄 (칸은 탭)
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  const block = (el: Element) => {
    for (const c of Array.from(el.children)) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === "p") {
        const acc: string[] = [];
        walk(c, acc);
        lines.push(acc.join(""));
      } else if (c.localName === "tbl") {
        for (const tr of Array.from(c.children).filter((x) => x.localName === "tr")) {
          const acc: string[] = [];
          walk(tr, acc);
          lines.push(acc.join("").replace(/\t+$/, "").replace(/\n/g, " "));
        }
      } else if (c.localName === "sdt" || c.localName === "sdtContent") block(c);
    }
  };
  if (body) block(body);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
