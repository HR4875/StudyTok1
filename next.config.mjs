/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // FILM_V2=1 (design-final §0) also switches v2 on in the browser; FILM_V2=0 switches it off there too (lib/film/flags.ts)
  env: { NEXT_PUBLIC_FILM_V2: process.env.FILM_V2 || process.env.NEXT_PUBLIC_FILM_V2 || "" },
  webpack: (config) => {
    // pdfjs-dist는 node 전용 canvas 모듈을 선택적으로 찾으므로 브라우저 번들에서 제외
    config.resolve.alias.canvas = false;
    return config;
  },
};
export default nextConfig;
