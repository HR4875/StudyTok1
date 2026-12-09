/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // FILM_V2=1 (design-final §0) also switches v2 on in the browser; FILM_V2=0 switches it off there too (lib/film/flags.ts)
  env: { NEXT_PUBLIC_FILM_V2: process.env.FILM_V2 || process.env.NEXT_PUBLIC_FILM_V2 || "" },
  // TEXT 앱(public/text, scripts/sync-text.mjs로 채움): /text → /text/index.html
  // TEXT를 첫 화면으로 바꾸려면 Vercel 환경변수 TEXT_AS_HOME=1 (아래 한 줄이 그 스위치). 끄면 기존 홈(app/page.tsx) 그대로.
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/text", destination: "/text/index.html" },
        { source: "/text/", destination: "/text/index.html" },
        // 발표 자료(HTML PPT): /deck → /deck/index.html (public/deck)
        { source: "/deck", destination: "/deck/index.html" },
        { source: "/deck/", destination: "/deck/index.html" },
        ...(process.env.TEXT_AS_HOME === "1" ? [{ source: "/", destination: "/text/index.html" }] : []), // ← TEXT를 홈으로 (TEXT_AS_HOME=1)
      ],
    };
  },
  webpack: (config) => {
    // pdfjs-dist는 node 전용 canvas 모듈을 선택적으로 찾으므로 브라우저 번들에서 제외
    config.resolve.alias.canvas = false;
    return config;
  },
};
export default nextConfig;
