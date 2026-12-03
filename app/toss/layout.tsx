// /toss: the same StudyTok app in the grey-ramp style (design-final §8). Every grey-ramp rule lives in components/toss/tokens.css under .toss.
import "../film/film.css";
import "../film/player.css";
import "@/components/toss/tokens.css";
import { filmMetadata, filmViewport } from "../film/meta";

export const metadata = filmMetadata;
export const viewport = { ...filmViewport, themeColor: "#F2F4F6" };

export default function TossLayout({ children }: { children: React.ReactNode }) {
  return children;
}
