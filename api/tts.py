"""남자1 voice for newly made shorts (12/11 owner: "처음 접속한 사람들도 부드럽게, 알아서 남자1 목소리").

The browser never downloads the voice model. When a short is made, the page posts its story lines here and gets one
small MP3 per line back; the scene player (public/text/tg-fun.js, clip runner) plays them and spreads the captions
over each clip. A line that gets no clip is read by the device's voice, so a failure here never blocks a short.

Voice: Supertonic 2 (Supertone), voice style M1. Model licence OpenRAIL-M: hosting is allowed, its use restrictions
apply to what is read, and the page says the voice is machine made. The model (about 250 MB) does not fit in the
function bundle, so a cold instance fetches it once into /tmp from the model's public repository.

POST {"lines": ["…", …], "speed": 1.25}  →  {"voice": "M1", "rate": 1.25, "clips": [{"ms": 1830, "a": "<base64 mp3>"} | null, …]}
"""
from http.server import BaseHTTPRequestHandler
import base64, io, json, os, re, threading, time

os.environ.setdefault("SUPERTONIC_CACHE_DIR", "/tmp/supertonic2")
os.environ.setdefault("HF_HOME", "/tmp/hf")

MAX_LINES, MAX_CHARS, VOICE = 16, 160, "M1"
_lock = threading.Lock()
_tts = None
_style = None


def _engine():
    global _tts, _style
    with _lock:
        if _tts is None:
            from supertonic import TTS
            _tts = TTS(model="supertonic-2")
            _style = _tts.get_voice_style(VOICE)
    return _tts, _style


def _josa(prev):
    """은/는 after the last letter before '=' (받침 → 은)."""
    for ch in reversed(prev):
        if "가" <= ch <= "힣":
            return "은" if (ord(ch) - 0xAC00) % 28 else "는"
        if ch.isdigit():
            return "은" if ch in "013678" else "는"
        if not ch.isspace():
            break
    return "는"


def speakable(s):
    """Symbols the model has no sound for are said as words; nothing else is changed."""
    s = re.sub(r"==|\*\*|\{\{|\}\}|\$", "", str(s))
    out = []
    for ch in s:
        if ch == "=":
            while out and out[-1] == " ":
                out.pop()
            out.append(_josa("".join(out)) + " ")
        else:
            out.append({"×": " 곱하기 ", "÷": " 나누기 ", "+": " 더하기 ", "%": "퍼센트", "→": ", ", "·": ", ", "~": "에서 ", "＝": " "}.get(ch, ch))
    s = "".join(out)
    s = re.sub(r"[^0-9A-Za-z가-힣ㄱ-ㅎㅏ-ㅣ .,!?'\"()\-:]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def synth(lines, speed=1.25):
    import numpy as np
    import soundfile as sf
    tts, style = _engine()
    clips = []
    for line in lines:
        text = speakable(line)[:MAX_CHARS]
        if not re.search(r"[0-9A-Za-z가-힣]", text):
            clips.append(None)
            continue
        try:
            wav, _dur = tts.synthesize(text, voice_style=style, lang="ko", speed=speed)
            wav = np.asarray(wav, dtype=np.float32).reshape(-1)
            sr = int(getattr(tts, "sample_rate", 44100))
            buf = io.BytesIO()
            sf.write(buf, wav, sr, format="MP3")
            clips.append({"ms": int(round(len(wav) * 1000 / sr)), "a": base64.b64encode(buf.getvalue()).decode("ascii")})
        except Exception as e:  # one unreadable line must not lose the others
            print("[tts] line failed:", type(e).__name__, str(e)[:120])
            clips.append(None)
    return clips


class handler(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._send(200, {"ok": True, "voice": VOICE, "warm": _tts is not None})

    def do_POST(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
            if n <= 0 or n > 20000:
                return self._send(413, {"error": "too_large"})
            req = json.loads(self.rfile.read(n).decode("utf-8"))
            lines = [str(x)[:MAX_CHARS * 2] for x in (req.get("lines") or []) if isinstance(x, str)][:MAX_LINES]
            speed = max(0.9, min(1.5, float(req.get("speed") or 1.25)))
            if not lines:
                return self._send(400, {"error": "no_lines"})
            t0 = time.time()
            clips = synth(lines, speed)
            self._send(200, {"voice": VOICE, "rate": speed, "clips": clips, "sec": round(time.time() - t0, 2)})
        except Exception as e:
            print("[tts] failed:", type(e).__name__, str(e)[:200])
            self._send(500, {"error": "tts_failed"})
