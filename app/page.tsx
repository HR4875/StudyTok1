// 첫 주소(/)는 소비자가 보는 StudyTok 앱이다: 토스식 화면(디자인팀장 12/2 피드백 반영)이 기본.
// 앞서 쓰던 기본 화면은 /film, 카드 피드 앱은 /classic 에 남아 있다.
import "./film/film.css";
import "./film/player.css";
import "@/components/toss/tokens.css";
import { filmMetadata, filmViewport } from "./film/meta";
import TossPage from "./toss/page";

export const metadata = filmMetadata;
export const viewport = { ...filmViewport, themeColor: "#F2F4F6" };

export default TossPage;
