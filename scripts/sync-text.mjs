#!/usr/bin/env node
// StudyTok TEXT 최신 빌드(claude.ai 아티팩트용 내용만 있는 페이지)를 public/text/로 옮긴다.
//
//   node scripts/sync-text.mjs [--src <final 폴더>] [--base <1203 base 폴더>] [--out <대상, 기본 public/text>]
//
// - index.html은 <!doctype html> 문서로 감싸고, <base href="/text/">와 claude-shim.js를 다른 스크립트보다 먼저 넣는다.
// - 복사 목록: index.html이 가리키는 파일 + FILES.txt(FROM1203 줄 포함) + pdfjs/, fonts/, cmaps.json.
//   FROM1203 자산은 --src → --base → 저장소 public/ 순서로 찾는다. 못 찾으면 경고만 하고 넘어간다.
// - claude-shim.js는 저장소에 있는 것을 그대로 두고(덮어쓰지 않음), 그 밖의 예전 파일은 지운 뒤 새로 복사한다.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const T1203 = "/tmp/claude-0/-home-user/563b6553-02e5-52e7-84e4-d6d17398ec39/scratchpad/t1203";
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : def;
};
const SRC = opt("--src", process.env.TEXT_SRC || path.join(T1203, "final"));
const BASE = opt("--base", process.env.TEXT_BASE || path.join(T1203, "base"));
const OUT = opt("--out", path.join(ROOT, "public/text"));
const KEEP = new Set(["claude-shim.js"]);

const die = (m) => {
  console.error("sync-text: " + m);
  process.exit(1);
};
if (!fs.existsSync(path.join(SRC, "index.html"))) die(`index.html이 없어요: ${SRC}`);
if (!fs.existsSync(path.join(OUT, "claude-shim.js")) && !fs.existsSync(path.join(ROOT, "public/text/claude-shim.js"))) die("public/text/claude-shim.js가 없어요");

// 1. 복사할 파일 목록
const want = new Map(); // 상대 경로 → FROM1203 여부
const add = (rel, from1203 = false) => {
  rel = rel.replace(/^\.\//, "").split(/[?#]/)[0];
  if (!rel || /^(https?:|data:|\/\/|\/)/.test(rel) || rel.includes("..")) return;
  if (!want.has(rel)) want.set(rel, from1203);
};
const html = fs.readFileSync(path.join(SRC, "index.html"), "utf8");
for (const m of html.matchAll(/\b(?:src|href)\s*=\s*"([^"]+)"/g)) add(m[1]);
const filesTxt = path.join(SRC, "FILES.txt");
if (fs.existsSync(filesTxt)) {
  for (const raw of fs.readFileSync(filesTxt, "utf8").split("\n")) {
    const l = raw.trim();
    if (!l || l.startsWith("#")) continue;
    if (l.startsWith("FROM1203 ")) add(l.slice(9).trim(), true);
    else add(l);
  }
}
const walk = (dir, rel = "") => {
  const abs = path.join(dir, rel);
  if (!fs.existsSync(abs)) return [];
  return fs.readdirSync(abs, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(dir, path.join(rel, d.name)) : [path.join(rel, d.name)]));
};
// 빌드가 FILES.txt에 아직 적지 않은 같은 계열 파일(tg-feed.* 등)과 tg/, 글꼴·pdf.js 전체
for (const f of fs.readdirSync(SRC)) if (/^(app|tg-[\w-]+)\.(js|css)$/.test(f)) add(f);
for (const f of walk(SRC, "tg")) add(f);
for (const d of ["fonts", "pdfjs"]) for (const f of new Set([...walk(BASE, d), ...walk(SRC, d)])) add(f, true);
add("cmaps.json", true);
add("pdfm/scm9.pdf", true);
want.delete("index.html");
for (const k of KEEP) want.delete(k);

// 2. 예전 파일 정리 (claude-shim.js는 남긴다)
fs.mkdirSync(OUT, { recursive: true });
for (const f of walk(OUT)) if (!KEEP.has(f)) fs.rmSync(path.join(OUT, f));
for (const d of fs.readdirSync(OUT, { withFileTypes: true })) if (d.isDirectory()) fs.rmSync(path.join(OUT, d.name), { recursive: true, force: true });
if (!fs.existsSync(path.join(OUT, "claude-shim.js"))) fs.copyFileSync(path.join(ROOT, "public/text/claude-shim.js"), path.join(OUT, "claude-shim.js"));

// 3. 복사
const missing = [];
let copied = 0, bytes = 0;
for (const [rel, from1203] of want) {
  const cands = [path.join(SRC, rel)];
  if (from1203) cands.push(path.join(BASE, rel), path.join(ROOT, "public", rel));
  if (rel === "test/9.pdf") cands.push(path.join(SRC, "pdfm/scm9.pdf"), path.join(ROOT, "public/pdfm/scm9.pdf")); // 9강 = 공급망 9강 PDF
  const from = cands.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!from) {
    missing.push(rel);
    continue;
  }
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
  copied++;
  bytes += fs.statSync(to).size;
}

// 4. index.html을 문서로 감싸기: 앞쪽 title/meta/link는 <head>로, 나머지는 <body>로
const lines = html.replace(/^﻿/, "").replace(/<!doctype[^>]*>/i, "").split("\n");
const headLines = [];
let i = 0;
for (; i < lines.length; i++) {
  const l = lines[i].trim();
  if (!l) continue;
  if (/^<(title|meta|link)\b/i.test(l)) {
    if (!/^<meta\s+charset/i.test(l) && !/^<meta\s+name="viewport"/i.test(l)) headLines.push(l);
  } else break;
}
const bodyHtml = lines.slice(i).join("\n").trim();
if (/<script\b/i.test(headLines.join(""))) die("head 영역에 script가 있어요");
const doc = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<base href="/text/">
<!-- scripts/sync-text.mjs가 만든 파일: 직접 고치지 말고 빌드를 고친 뒤 다시 sync 하세요 -->
<script src="claude-shim.js"></script>
${headLines.join("\n")}
<style>html,body{height:100%;margin:0}</style>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
const firstScript = doc.search(/<script\b/i);
if (doc.slice(firstScript, firstScript + 40).indexOf("claude-shim.js") < 0) die("claude-shim.js가 첫 스크립트가 아니에요");
fs.writeFileSync(path.join(OUT, "index.html"), doc);

// 5. 스크립트 문법 확인
for (const rel of want.keys()) {
  if (!rel.endsWith(".js") || missing.includes(rel)) continue;
  try {
    new Function(fs.readFileSync(path.join(OUT, rel), "utf8"));
  } catch (e) {
    die(`${rel} 문법 오류: ${e.message}`);
  }
}

console.log(`sync-text: ${SRC} → ${path.relative(ROOT, OUT) || OUT}: ${copied}개 파일, ${(bytes / 1e6).toFixed(1)}MB + index.html`);
if (missing.length) console.warn(`sync-text: 못 찾은 파일 ${missing.length}개 (페이지는 동작, 해당 버튼만 404): ${missing.join(", ")}`);
