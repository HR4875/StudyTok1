"use client";
import dynamic from "next/dynamic";

// Same as /film: browser storage, audio and PDF reading, so no server render. FilmApp ui="toss" turns the grey-ramp UI on.
const FilmApp = dynamic(() => import("@/components/film/FilmApp"), { ssr: false, loading: () => <div className="film" /> });

export default function TossPage() {
  return (
    <div className="toss" data-ui="toss">
      <FilmApp ui="toss" />
    </div>
  );
}
