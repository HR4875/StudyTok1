// 디버그 창의 "처음 상태로 되돌리기" (12/3 발표 시연용): 이 기기에 남은 기록을 지워 홈이 파란 표지부터 나오게 한다.
// 지우는 것: 시청 기록 · 이어보기 · 내 시리즈 · 오답과 복습 · 퀴즈 점수 · 게임 최고 기록 · 쪽 그림과 한 편 영상(IndexedDB).
// 남기는 것: 화면 색(film.theme)과 주소로 켠 스위치들(film.v, film.pdfm, film.ui, st.debug, 탭의 시연 모드).
const KEEP = new Set(["film.theme", "film.v", "film.v2", "film.pdfm", "film.ui", "st.debug", "studytok.demo"]);
const OURS = /^(film\.|st\.|studytok[.-])/;
// IndexedDB는 열린 연결이 있으면 지우기(deleteDatabase)가 막히므로, 저장소 안의 내용만 비운다.
const DBS = ["studytok-pages", "studytok-pdfm"];

function wipe(s: Storage) {
  const keys: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k && OURS.test(k) && !KEEP.has(k)) keys.push(k);
  }
  for (const k of keys) s.removeItem(k);
}

function clearDb(name: string): Promise<void> {
  return new Promise((done) => {
    try {
      const req = indexedDB.open(name);
      // 아직 없는 DB면 만들지 않고 그만둔다 (빈 DB가 생기면 앱이 저장소를 못 만든다)
      req.onupgradeneeded = () => req.transaction?.abort();
      req.onerror = () => done();
      req.onblocked = () => done();
      req.onsuccess = () => {
        const db = req.result;
        const names = Array.from(db.objectStoreNames);
        if (!names.length) {
          db.close();
          return done();
        }
        const tx = db.transaction(names, "readwrite");
        for (const n of names) tx.objectStore(n).clear();
        tx.oncomplete = tx.onerror = tx.onabort = () => {
          db.close();
          done();
        };
      };
    } catch {
      done();
    }
  });
}

/** 이 기기의 기록을 지우고 홈을 처음부터 다시 연다 (화면 색 설정은 남긴다) */
export async function resetDevice(): Promise<void> {
  for (const s of [() => window.localStorage, () => window.sessionStorage]) {
    try {
      wipe(s());
    } catch {
      /* 저장이 막힌 브라우저에는 지울 것도 없다 */
    }
  }
  if (typeof indexedDB !== "undefined") await Promise.all(DBS.map(clearDb));
  // 메모리에 올라 있는 상태까지 비우려고 다시 연다 (?debug=1 같은 주소는 그대로, #화면만 홈으로).
  // 아티팩트처럼 주소를 바꿀 수 없는 틀 안에서도 되도록 해시만 비우고 새로 고친다.
  try {
    if (window.location.hash) window.location.hash = "";
  } catch {
    /* 해시를 못 바꿔도 새로 고침은 한다 */
  }
  window.location.reload();
}
