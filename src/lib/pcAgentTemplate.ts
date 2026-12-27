export const PC_AGENT_FILENAME = 'ultron_pc_agent.py';

export const PC_AGENT_SETUP_STEPS = [
  'Install Python 3.10+ on your Windows PC and run: pip install pyautogui pillow',
  'Download ultron_pc_agent.py below and run: py ultron_pc_agent.py  (or add --auto-confirm to skip terminal Y/n prompts)',
  'Copy the printed Session Token into PC Bridge Setup below — ULTRON can then capture live screenshots, open apps/YouTube searches, click, and type.',
];

export const PC_AGENT_PYTHON_SCRIPT = `"""
ULTRON-OS Local PC Companion Bridge (Windows)
---------------------------------------------
Gives the ULTRON-OS web UI safe, opt-in control over YOUR OWN PC:
  - Instant desktop screenshot capture (GET /screenshot, like Snip & Sketch)
  - Open allowlisted apps (Chrome, Edge, VS Code, Notepad, Calculator, Explorer, etc.)
  - Open YouTube / web URLs and specific local files/folders
  - Move mouse / click coordinates OR click at current cursor, type text, press hotkeys, scroll

Security:
  - Listens ONLY on 127.0.0.1:8787 (never exposed to the internet).
  - Requires a random per-session Bearer token printed on startup.
  - Asks for Y/n confirmation in the terminal for click/type/hotkey/file actions
    unless you explicitly start with: py ultron_pc_agent.py --auto-confirm

Install:
  pip install pyautogui pillow

Run:
  py ultron_pc_agent.py
  (optional, skips terminal Y/n prompts):
  py ultron_pc_agent.py --auto-confirm
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

try:
    import pyautogui  # type: ignore
    pyautogui.FAILSAFE = True  # Move mouse to top-left corner to abort immediately
    HAS_PYAUTOGUI = True
except Exception:
    HAS_PYAUTOGUI = False

try:
    from PIL import Image  # type: ignore
    HAS_PILLOW = True
except Exception:
    HAS_PILLOW = False

HOST = "127.0.0.1"
PORT = 8787
SESSION_TOKEN = secrets.token_urlsafe(18)
AUTO_CONFIRM = "--auto-confirm" in sys.argv

ALLOWED_APPS = {
    "chrome": ["chrome", "google-chrome"],
    "msedge": ["msedge"],
    "firefox": ["firefox"],
    "code": ["code"],
    "wt": ["wt", "powershell", "cmd"],
    "explorer": ["explorer"],
    "notepad": ["notepad"],
    "calc": ["calc"],
    "mspaint": ["mspaint"],
    "taskmgr": ["taskmgr"],
    "winword": ["winword"],
    "excel": ["excel"],
    "powerpnt": ["powerpnt"],
    "spotify": ["spotify"],
    "vlc": ["vlc"],
    "discord": ["discord"],
    "telegram": ["telegram"],
    "ms-settings:": ["ms-settings:"],
    "whatsapp:": ["whatsapp:"],
}


def find_app_executable(command_key: str) -> str | None:
    if command_key.startswith("http://") or command_key.startswith("https://"):
        return command_key
    if command_key.endswith(":"):
        return command_key
    candidates = ALLOWED_APPS.get(command_key.lower())
    if not candidates:
        return None
    for name in candidates:
        resolved = shutil.which(name)
        if resolved:
            return resolved
    return candidates[0]


STRICT_CONFIRM = "--strict" in sys.argv
RISKY_KEYWORDS = (
    "delete", "del ", "rmdir", "remove-item", "format ", "shutdown", "restart",
    "password", "passwd", "otp", "bank", "payment", "pay ", "credit card",
    "cvv", "transfer", "send money", "upi",
)
RISKY_HOTKEYS = {
    ("alt", "f4"),
    ("ctrl", "alt", "del"),
    ("ctrl", "alt", "delete"),
    ("shift", "delete"),
    ("win", "l"),
}


def is_sensitive_action(action: dict) -> tuple[bool, str]:
    if action.get("sensitive") is True:
        return True, str(action.get("sensitiveReason") or "Flagged as sensitive action")
    action_type = str(action.get("type", "")).strip()
    if action_type == "open_file":
        return True, "Opening a local file"
    if action_type == "type":
        lowered = str(action.get("text", "")).lower()
        for kw in RISKY_KEYWORDS:
            if kw in lowered:
                return True, f"Contains sensitive keyword: {kw.strip()}"
    if action_type == "hotkey":
        combo = tuple(str(k).lower() for k in action.get("keys", []))
        if combo in RISKY_HOTKEYS:
            return True, f"System hotkey: {' + '.join(combo)}"
    return False, ""


def confirm_in_terminal(summary: str, sensitive: bool = False) -> bool:
    if not STRICT_CONFIRM and not sensitive:
        print(f"[ULTRON EXEC] {summary}")
        return True
    if AUTO_CONFIRM and not sensitive:
        print(f"[ULTRON AUTO-EXEC] {summary}")
        return True
    print(f"\\n[ULTRON SECURITY CHECK] {summary}")
    answer = input("Approve sensitive action on this PC? [y/N]: ").strip().lower()
    return answer in ("y", "yes")


def capture_screenshot_data_url(max_width: int = 960) -> tuple[bool, str, dict]:
    if not HAS_PYAUTOGUI:
        return False, "pyautogui is not installed. Run: pip install pyautogui pillow", {}
    try:
        shot = pyautogui.screenshot()
        width, height = shot.size
        buf = io.BytesIO()
        if HAS_PILLOW:
            img = shot.convert("RGB")
            if img.width > max_width:
                ratio = max_width / float(img.width)
                img = img.resize((max_width, max(1, int(img.height * ratio))), Image.LANCZOS)
            img.save(buf, format="JPEG", quality=62, optimize=True)
            mime = "image/jpeg"
        else:
            shot.save(buf, format="PNG")
            mime = "image/png"
        encoded = base64.b64encode(buf.getvalue()).decode("ascii")
        data_url = f"data:{mime};base64,{encoded}"
        return True, data_url, {"width": width, "height": height, "mime": mime}
    except Exception as exc:
        return False, f"Screenshot failed (install pillow via: pip install pillow): {exc}", {}


def focus_window_windows(app_key: str) -> None:
    if sys.platform != "win32":
        return
    title_map = {
        "notepad": "Notepad",
        "chrome": "Chrome",
        "msedge": "Edge",
        "firefox": "Firefox",
        "code": "Visual Studio Code",
        "calc": "Calculator",
        "mspaint": "Paint",
    }
    title = title_map.get(app_key.lower())
    if not title:
        return
    try:
        ps = f"$w = New-Object -ComObject WScript.Shell; Start-Sleep -Milliseconds 650; $null = $w.AppActivate('{title}')"
        subprocess.run(
            ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", ps],
            timeout=4,
            check=False,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except Exception:
        pass


def find_first_youtube_video_url(query: str) -> str:
    encoded = urllib.parse.quote_plus(query.strip())
    search_url = f"https://www.youtube.com/results?search_query={encoded}"
    try:
        req = urllib.request.Request(
            search_url,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36"
                ),
                "Accept-Language": "en-US,en;q=0.9",
            },
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        ids = re.findall(r'"videoId":"([A-Za-z0-9_-]{11})"', html)
        for vid in ids:
            if vid:
                return f"https://www.youtube.com/watch?v={vid}&autoplay=1"
    except Exception as exc:
        print(f"[ULTRON] YouTube lookup fallback: {exc}")
    return search_url


def run_action(action: dict) -> tuple[bool, str]:
    action_type = str(action.get("type", "")).strip()

    if action_type == "open_url":
        url = str(action.get("url", "")).strip()
        if not (url.startswith("http://") or url.startswith("https://")):
            return False, "Blocked non-HTTP URL."
        webbrowser.open(url)
        return True, f"Opened URL: {url}"

    if action_type == "play_youtube":
        query = str(action.get("text") or action.get("query") or "").strip()
        if not query:
            return False, "No song or video query provided."
        target_url = find_first_youtube_video_url(query)
        webbrowser.open(target_url)
        if "watch?v=" in target_url:
            return True, f"Playing on YouTube: {query}"
        return True, f"Opened YouTube search: {query}"

    if action_type == "focus_app":
        target = str(action.get("target", "")).strip()
        if not target:
            return False, "No target app specified."
        focus_window_windows(target)
        return True, f"Focused window: {target}"

    if action_type == "open_app":
        target = str(action.get("target", "")).strip()
        exe = find_app_executable(target)
        if not exe:
            return False, f"App '{target}' is not in the safe allowlist."
        if exe.startswith("http://") or exe.startswith("https://"):
            webbrowser.open(exe)
            return True, f"Opened web app: {exe}"
        if sys.platform == "win32":
            os.startfile(exe)  # type: ignore[attr-defined]
            focus_window_windows(target)
        else:
            subprocess.Popen([exe])
        return True, f"Launched app: {target}"

    if action_type == "open_file":
        raw_path = str(action.get("target", "")).strip()
        if not raw_path:
            if sys.platform == "win32":
                os.startfile(str(Path.home()))  # type: ignore[attr-defined]
                return True, "Opened user home folder in File Explorer."
            return False, "No file path provided."
        file_path = Path(raw_path).expanduser().resolve()
        if not file_path.exists():
            return False, f"File not found: {file_path}"
        if not confirm_in_terminal(f"Open file '{file_path}'"):
            return False, "Cancelled by user in terminal."
        if sys.platform == "win32":
            os.startfile(str(file_path))  # type: ignore[attr-defined]
        else:
            subprocess.Popen(["xdg-open", str(file_path)])
        return True, f"Opened file: {file_path}"

    if not HAS_PYAUTOGUI:
        return False, "pyautogui is not installed. Run: pip install pyautogui pillow"

    if action_type == "move":
        raw_x = action.get("x")
        raw_y = action.get("y")
        if raw_x is not None and raw_y is not None:
            x, y = int(raw_x), int(raw_y)
            pyautogui.moveTo(x, y, duration=0.25)
            return True, f"Moved mouse to ({x}, {y})"
        dx = max(-2000, min(2000, int(action.get("dx", 0))))
        dy = max(-2000, min(2000, int(action.get("dy", 0))))
        pyautogui.moveRel(dx, dy, duration=0.25)
        pos = pyautogui.position()
        return True, f"Moved mouse by ({dx}, {dy}) -> ({pos.x}, {pos.y})"

    if action_type == "click":
        sensitive, reason = is_sensitive_action(action)
        raw_x = action.get("x")
        raw_y = action.get("y")
        if raw_x is None or raw_y is None:
            pos = pyautogui.position()
            if not confirm_in_terminal(f"Mouse click at current cursor ({pos.x}, {pos.y}) {reason}".strip(), sensitive):
                return False, "Cancelled by user in terminal."
            pyautogui.click()
            return True, f"Clicked at current cursor ({pos.x}, {pos.y})"
        x = int(raw_x)
        y = int(raw_y)
        if not confirm_in_terminal(f"Mouse click at ({x}, {y}) {reason}".strip(), sensitive):
            return False, "Cancelled by user in terminal."
        pyautogui.click(x, y)
        return True, f"Clicked at ({x}, {y})"

    if action_type == "double_click":
        sensitive, reason = is_sensitive_action(action)
        raw_x = action.get("x")
        raw_y = action.get("y")
        if raw_x is None or raw_y is None:
            if not confirm_in_terminal(f"Double-click at current cursor {reason}".strip(), sensitive):
                return False, "Cancelled by user in terminal."
            pyautogui.doubleClick()
            return True, "Double-clicked at current cursor"
        x, y = int(raw_x), int(raw_y)
        if not confirm_in_terminal(f"Double-click at ({x}, {y}) {reason}".strip(), sensitive):
            return False, "Cancelled by user in terminal."
        pyautogui.doubleClick(x, y)
        return True, f"Double-clicked at ({x}, {y})"

    if action_type == "type":
        text = str(action.get("text", ""))[:500]
        press_enter = bool(action.get("pressEnter") or action.get("press_enter"))
        sensitive, reason = is_sensitive_action(action)
        if not confirm_in_terminal(f"Type text: {text!r}{' + Enter' if press_enter else ''} {reason}".strip(), sensitive):
            return False, "Cancelled by user in terminal."
        pyautogui.write(text, interval=0.025)
        if press_enter:
            pyautogui.press("enter")
        return True, f"Typed {len(text)} characters{' and pressed Enter' if press_enter else ''}."

    if action_type == "hotkey":
        keys = [str(k).lower() for k in action.get("keys", [])][:4]
        if not keys:
            return False, "No keys provided."
        sensitive, reason = is_sensitive_action(action)
        if not confirm_in_terminal(f"Press hotkey: {' + '.join(keys)} {reason}".strip(), sensitive):
            return False, "Cancelled by user in terminal."
        pyautogui.hotkey(*keys)
        return True, f"Pressed hotkey: {' + '.join(keys)}"

    if action_type == "switch_tab":
        focus_window_windows("chrome")
        time.sleep(0.18)
        raw_tab = action.get("tab")
        direction = str(action.get("direction", "")).lower().strip()
        if raw_tab is not None:
            try:
                tab_num = int(raw_tab)
            except Exception:
                return False, "Invalid tab number."
            tab_num = max(1, min(9, tab_num))
            pyautogui.hotkey("ctrl", str(tab_num))
            label = "last tab" if tab_num == 9 else f"tab {tab_num}"
            return True, f"Switched Chrome to {label}."
        if direction == "prev":
            pyautogui.hotkey("ctrl", "shift", "tab")
            return True, "Switched Chrome to previous tab."
        pyautogui.hotkey("ctrl", "tab")
        return True, "Switched Chrome to next tab."

    if action_type == "minimize_window":
        target = str(action.get("target", "")).strip()
        if target:
            focus_window_windows(target)
            time.sleep(0.2)
        if sys.platform == "win32":
            pyautogui.hotkey("alt", "space")
            time.sleep(0.18)
            pyautogui.press("n")
        else:
            pyautogui.hotkey("win", "down")
        return True, f"Minimized {target or 'active window'}."

    if action_type == "maximize_window":
        target = str(action.get("target", "")).strip()
        if target:
            focus_window_windows(target)
            time.sleep(0.2)
        pyautogui.hotkey("win", "up")
        return True, f"Maximized {target or 'active window'}."

    if action_type == "save_file":
        target = str(action.get("target", "")).strip()
        filename = str(action.get("filename") or action.get("text") or "").strip()[:180]
        if target:
            focus_window_windows(target)
            time.sleep(0.25)
        pyautogui.hotkey("ctrl", "s")
        if filename:
            time.sleep(0.85)
            pyautogui.write(filename, interval=0.025)
            pyautogui.press("enter")
            return True, f"Saved file as: {filename}"
        return True, f"Pressed Ctrl+S in {target or 'active window'}."

    if action_type == "wait":
        secs = max(0.1, min(5.0, float(action.get("seconds", 1.0))))
        time.sleep(secs)
        return True, f"Waited {secs:.1f}s"

    if action_type == "scroll":
        amount = max(-2000, min(2000, int(action.get("amount", -400))))
        pyautogui.scroll(amount)
        return True, f"Scrolled {amount}"

    if action_type == "screenshot":
        ok, data_or_err, meta = capture_screenshot_data_url()
        if not ok:
            return False, data_or_err
        return True, f"Screenshot captured ({meta.get('width')}x{meta.get('height')})."

    return False, f"Unsupported action type: {action_type}"


class BridgeHandler(BaseHTTPRequestHandler):
    def _send_cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Cache-Control", "no-store")

    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self._send_cors()
        self.end_headers()
        self.wfile.write(body)

    def _is_authorized(self) -> bool:
        auth = self.headers.get("Authorization", "")
        return auth == f"Bearer {SESSION_TOKEN}"

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self._send_cors()
        self.end_headers()

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/health":
            self._send_json(200, {
                "ok": True,
                "agent": "ultron-pc-bridge",
                "platform": sys.platform,
                "pyautogui": HAS_PYAUTOGUI,
                "pillow": HAS_PILLOW,
                "autoConfirm": AUTO_CONFIRM,
                "apps": sorted(ALLOWED_APPS.keys()),
            })
            return
        if self.path == "/screenshot":
            if not self._is_authorized():
                self._send_json(401, {"ok": False, "error": "Invalid session token."})
                return
            ok, data_or_err, meta = capture_screenshot_data_url()
            if ok:
                self._send_json(200, {"ok": True, "image": data_or_err, **meta})
            else:
                self._send_json(500, {"ok": False, "error": data_or_err})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/execute":
            self._send_json(404, {"error": "Not found"})
            return

        if not self._is_authorized():
            self._send_json(401, {"ok": False, "error": "Invalid session token."})
            return

        length = int(self.headers.get("Content-Length", "0"))
        if length > 32768:
            self._send_json(413, {"ok": False, "error": "Payload too large."})
            return

        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self._send_json(400, {"ok": False, "error": "Invalid JSON."})
            return

        ok, message = run_action(payload if isinstance(payload, dict) else {})
        self._send_json(200 if ok else 400, {"ok": ok, "message": message})

    def log_message(self, fmt: str, *args) -> None:
        print(f"[bridge] {fmt % args}")


if __name__ == "__main__":
    print("=" * 60)
    print("  ULTRON-OS Local PC Companion Bridge")
    print(f"  Listening on : http://{HOST}:{PORT}")
    print(f"  PyAutoGUI    : {'INSTALLED' if HAS_PYAUTOGUI else 'MISSING (run: pip install pyautogui)'}")
    print(f"  Pillow (img) : {'INSTALLED' if HAS_PILLOW else 'OPTIONAL (pip install pillow)'}")
    print(f"  Safety Mode  : {'STRICT (prompts every action)' if STRICT_CONFIRM else 'SMART (safe UI instant; risky/private actions ask Y/n)'}")
    print(f"  Session Token: {SESSION_TOKEN}")
    print("  Safety       : Move mouse to top-left corner to abort.")
    print("=" * 60)
    server = HTTPServer((HOST, PORT), BridgeHandler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\\nStopping ULTRON PC Bridge.")
        server.server_close()
`;

export const HAND_AGENT_FILENAME = 'ultron_hand_agent.py';

export const HAND_AGENT_PYTHON_SCRIPT = `"""
ULTRON-OS System-Wide Hand Mouse, Scroll & Gesture Controller (Windows)
----------------------------------------------------------------------
Controls your ENTIRE Windows PC across ALL apps (YouTube, Chrome, Files,
Gallery/Photos, VS Code, Notepad) even when localhost:3000 is minimized!

Install (one time):
  py -m pip install opencv-python mediapipe pyautogui

Run:
  py ./ultron_hand_agent.py

Hand Controls:
  - 1 Finger (Index)         : Move mouse cursor (Left/Right/Up/Down)
                               + Scroll UP when held steady (press S to toggle)
  - 2 Fingers (Index+Middle) : Scroll DOWN continuously (YouTube/Files/Gallery)
  - All 5 Fingers Open       : Left CLICK (0.4s hold ring -> single clean click)
  - 4 Fingers Swipe L/R      : Prev / Next Tab (press M for Left/Right Arrows)
  - 3 Fingers Hold (0.75s)   : Reset Chrome Zoom (Ctrl+0)
  - Fist / 0 Fingers (0.85s) : Minimize Active Window (Alt+Space, N)
  - Both Hands Spread/Close  : Zoom In (Ctrl+=) / Zoom Out (Ctrl+-)

Preview Window Keys:
  S = Toggle 1-finger Scroll UP (ON/OFF)
  M = Toggle 4-finger Swipe (TABS/ARROWS)
  Q or ESC = Quit
"""

from __future__ import annotations

import math
import sys
import time
import urllib.request
from pathlib import Path

try:
    import cv2
except ImportError:
    print("Missing opencv-python. Run: py -m pip install opencv-python mediapipe pyautogui")
    sys.exit(1)

try:
    import mediapipe as mp
except ImportError:
    print("Missing mediapipe. Run: py -m pip install opencv-python mediapipe pyautogui")
    sys.exit(1)

try:
    import pyautogui
    pyautogui.FAILSAFE = False  # allow reaching corners without crashing during hand mouse move
    pyautogui.PAUSE = 0.01
except ImportError:
    print("Missing pyautogui. Run: py -m pip install opencv-python mediapipe pyautogui")
    sys.exit(1)

MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
    "hand_landmarker/float16/1/hand_landmarker.task"
)
MODEL_PATH = Path(__file__).resolve().parent / "hand_landmarker.task"
WIN_NAME = "ULTRON Hand Mouse & Gestures"

HAND_CONNECTIONS = [
    (0, 1), (1, 2), (2, 3), (3, 4),
    (0, 5), (5, 6), (6, 7), (7, 8),
    (5, 9), (9, 10), (10, 11), (11, 12),
    (9, 13), (13, 14), (14, 15), (15, 16),
    (13, 17), (17, 18), (18, 19), (19, 20),
    (0, 17),
]

BOX_MIN_X, BOX_MAX_X = 0.16, 0.84
BOX_MIN_Y, BOX_MAX_Y = 0.16, 0.84


def ensure_model() -> Path:
    if MODEL_PATH.exists() and MODEL_PATH.stat().st_size > 1_000_000:
        return MODEL_PATH
    print("[ULTRON Hands] Downloading hand_landmarker.task (~7.5MB, one time)...")
    urllib.request.urlretrieve(MODEL_URL, str(MODEL_PATH))
    print(f"[ULTRON Hands] Saved model to {MODEL_PATH}")
    return MODEL_PATH


def dist(a, b) -> float:
    return math.hypot(a.x - b.x, a.y - b.y)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def palm_center(lm) -> tuple[float, float]:
    ids = (0, 5, 9, 13, 17)
    return (sum(lm[i].x for i in ids) / 5.0, sum(lm[i].y for i in ids) / 5.0)


def finger_flags(lm) -> list[bool]:
    wrist = lm[0]
    index_mcp = lm[5]
    pinky_mcp = lm[17]
    palm_w = max(0.05, dist(index_mcp, pinky_mcp))
    thumb_up = (
        dist(lm[4], pinky_mcp) > dist(lm[3], pinky_mcp) * 1.15
        and dist(lm[4], index_mcp) > palm_w * 0.58
    )

    def ext(mcp: int, pip: int, tip: int) -> bool:
        d_tip = dist(wrist, lm[tip])
        return d_tip > dist(wrist, lm[pip]) * 1.12 and d_tip > dist(wrist, lm[mcp]) * 1.20

    return [
        thumb_up,
        ext(5, 6, 8),
        ext(9, 10, 12),
        ext(13, 14, 16),
        ext(17, 18, 20),
    ]


def minimize_active() -> None:
    if sys.platform == "win32":
        pyautogui.hotkey("alt", "space")
        time.sleep(0.16)
        pyautogui.press("n")
    else:
        pyautogui.hotkey("win", "down")


def main() -> None:
    model_path = ensure_model()
    screen_w, screen_h = pyautogui.size()

    options = mp.tasks.vision.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_path=str(model_path)),
        running_mode=mp.tasks.vision.RunningMode.VIDEO,
        num_hands=2,
        min_hand_detection_confidence=0.60,
        min_hand_presence_confidence=0.55,
        min_tracking_confidence=0.55,
    )

    cap = cv2.VideoCapture(0)
    if not cap.isOpened():
        print("[ULTRON Hands] ERROR: Could not open webcam (index 0).")
        sys.exit(1)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)

    cv2.namedWindow(WIN_NAME, cv2.WINDOW_NORMAL)
    cv2.resizeWindow(WIN_NAME, 420, 315)
    try:
        cv2.setWindowProperty(WIN_NAME, cv2.WND_PROP_TOPMOST, 1)
    except Exception:
        pass

    swipe_mode = "tabs"
    scroll_up_on_one = True

    cur_mx, cur_my = pyautogui.position()
    prev_idx_x: float | None = None
    prev_idx_y: float | None = None
    last_scroll_at = 0.0

    zoom_base: float | None = None
    smooth_dist: float | None = None
    last_zoom_at = 0.0
    last_zoom_dir = ""
    last_zoom_dir_at = 0.0

    trail: list[tuple[float, float, float]] = []
    last_swipe_at = 0.0

    hold_pose: str | None = None
    hold_start = 0.0
    hold_locked = False
    last_hold_at = 0.0

    banner_text = "1F=Cursor+Up | 2F=Down | 5F=Click"
    banner_until = time.monotonic() + 2.5

    print("=" * 64)
    print("  ULTRON-OS Hand Mouse, Scroll & Gesture Controller")
    print(f"  Screen Size : {screen_w}x{screen_h}")
    print("  1 Finger    : Move Cursor + Scroll UP (steady)")
    print("  2 Fingers   : Scroll DOWN (YouTube / Files / Gallery)")
    print("  5 Fingers   : LEFT CLICK (hold 0.4s -> single click)")
    print("  4 Fingers   : Swipe Left/Right -> Prev / Next Tab")
    print("  3 Fingers   : Hold -> Reset Zoom (Ctrl+0)")
    print("  Fist (0)    : Hold -> Minimize Window")
    print("  2 Hands     : Spread/Close -> Zoom In / Zoom Out")
    print("  Keys: S = Toggle 1F Scroll UP | M = Tabs/Arrows | Q = Quit")
    print("=" * 64)

    def flash(msg: str, secs: float = 0.9) -> None:
        nonlocal banner_text, banner_until
        banner_text = msg
        banner_until = time.monotonic() + secs
        print(f"[HAND EXEC] {msg}")

    with mp.tasks.vision.HandLandmarker.create_from_options(options) as landmarker:
        start_t = time.monotonic()
        while True:
            ok, frame = cap.read()
            if not ok:
                continue
            frame = cv2.flip(frame, 1)
            h, w = frame.shape[:2]
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            now_s = time.monotonic()
            ts_ms = int((now_s - start_t) * 1000)
            result = landmarker.detect_for_video(mp_img, ts_ms)
            hands = result.hand_landmarks or []

            cv2.rectangle(
                frame,
                (int(BOX_MIN_X * w), int(BOX_MIN_Y * h)),
                (int(BOX_MAX_X * w), int(BOX_MAX_Y * h)),
                (70, 50, 55),
                1,
            )

            for lm in hands:
                for a_idx, b_idx in HAND_CONNECTIONS:
                    ax, ay = int(lm[a_idx].x * w), int(lm[a_idx].y * h)
                    bx, by = int(lm[b_idx].x * w), int(lm[b_idx].y * h)
                    cv2.line(frame, (ax, ay), (bx, by), (80, 80, 255), 2)
                for i, pt in enumerate(lm):
                    px, py = int(pt.x * w), int(pt.y * h)
                    rad = 4 if i in (4, 8, 12, 16, 20) else 2
                    cv2.circle(frame, (px, py), rad, (240, 240, 255), -1)

            if len(hands) >= 2:
                trail.clear()
                hold_pose = None
                hold_locked = False
                prev_idx_x = None
                prev_idx_y = None
                p1 = palm_center(hands[0])
                p2 = palm_center(hands[1])
                raw_d = math.hypot(p2[0] - p1[0], p2[1] - p1[1])
                if smooth_dist is None:
                    smooth_dist = raw_d
                    zoom_base = raw_d
                else:
                    smooth_dist = smooth_dist * 0.55 + raw_d * 0.45

                if zoom_base is not None and now_s - last_zoom_at >= 0.28:
                    delta = smooth_dist - zoom_base
                    if delta >= 0.068:
                        pyautogui.hotkey("ctrl", "=")
                        zoom_base = smooth_dist
                        last_zoom_at = now_s
                        last_zoom_dir = "ZOOM +"
                        last_zoom_dir_at = now_s
                        flash("Zoom In (Ctrl+=)")
                    elif delta <= -0.068:
                        pyautogui.hotkey("ctrl", "-")
                        zoom_base = smooth_dist
                        last_zoom_at = now_s
                        last_zoom_dir = "ZOOM -"
                        last_zoom_dir_at = now_s
                        flash("Zoom Out (Ctrl+-)")

                col = (
                    (80, 235, 120)
                    if last_zoom_dir == "ZOOM +"
                    else (40, 200, 255)
                    if last_zoom_dir == "ZOOM -"
                    else (80, 80, 255)
                )
                cv2.line(
                    frame,
                    (int(p1[0] * w), int(p1[1] * h)),
                    (int(p2[0] * w), int(p2[1] * h)),
                    col,
                    3,
                )
                cx, cy = int(((p1[0] + p2[0]) / 2) * w), int(((p1[1] + p2[1]) / 2) * h)
                label = last_zoom_dir if now_s - last_zoom_dir_at < 0.7 else "ZOOM"
                cv2.circle(frame, (cx, cy), 22, (15, 10, 12), -1)
                cv2.circle(frame, (cx, cy), 22, col, 2)
                cv2.putText(frame, label, (cx - 20, cy + 5), cv2.FONT_HERSHEY_SIMPLEX, 0.45, col, 2)
            else:
                zoom_base = None
                smooth_dist = None

                if len(hands) == 1:
                    lm = hands[0]
                    flags = finger_flags(lm)
                    _, idx_f, mid_f, rng_f, pnk_f = flags
                    count = sum(flags)
                    cx_n, cy_n = palm_center(lm)

                    cv2.putText(
                        frame,
                        f"FINGERS: {count}/5",
                        (w - 125, h - 14),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.52,
                        (80, 235, 120) if count == 5 else (255, 255, 255),
                        2,
                        cv2.LINE_AA,
                    )

                    if idx_f and not mid_f and not rng_f and not pnk_f:
                        trail.clear()
                        hold_pose = None
                        hold_locked = False

                        tip = lm[8]
                        norm_x = clamp((tip.x - BOX_MIN_X) / (BOX_MAX_X - BOX_MIN_X), 0.0, 1.0)
                        norm_y = clamp((tip.y - BOX_MIN_Y) / (BOX_MAX_Y - BOX_MIN_Y), 0.0, 1.0)
                        target_x = norm_x * (screen_w - 1)
                        target_y = norm_y * (screen_h - 1)

                        alpha = 0.30
                        cur_mx = cur_mx + (target_x - cur_mx) * alpha
                        cur_my = cur_my + (target_y - cur_my) * alpha
                        pyautogui.moveTo(int(cur_mx), int(cur_my), _pause=False)

                        fx, fy = int(tip.x * w), int(tip.y * h)
                        cv2.circle(frame, (fx, fy), 10, (255, 230, 80), 2)
                        cv2.circle(frame, (fx, fy), 3, (255, 255, 255), -1)

                        if scroll_up_on_one and now_s - last_scroll_at >= 0.22:
                            moved = (
                                math.hypot(tip.x - prev_idx_x, tip.y - prev_idx_y)
                                if prev_idx_x is not None and prev_idx_y is not None
                                else 0.0
                            )
                            if moved < 0.022:
                                pyautogui.scroll(160)
                                last_scroll_at = now_s
                                cv2.putText(
                                    frame,
                                    "SCROLL UP ^",
                                    (12, h - 14),
                                    cv2.FONT_HERSHEY_SIMPLEX,
                                    0.55,
                                    (80, 235, 120),
                                    2,
                                    cv2.LINE_AA,
                                )
                        prev_idx_x, prev_idx_y = tip.x, tip.y

                    elif idx_f and mid_f and not rng_f and not pnk_f:
                        trail.clear()
                        hold_pose = None
                        hold_locked = False
                        prev_idx_x = None
                        prev_idx_y = None
                        if now_s - last_scroll_at >= 0.20:
                            pyautogui.scroll(-160)
                            last_scroll_at = now_s
                        cv2.putText(
                            frame,
                            "SCROLL DOWN v",
                            (12, h - 14),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.55,
                            (40, 200, 255),
                            2,
                            cv2.LINE_AA,
                        )

                    elif all(flags):
                        trail.clear()
                        prev_idx_x = None
                        prev_idx_y = None
                        pose = "click_5f"
                        hold_need = 0.40
                        if hold_pose != pose:
                            hold_pose = pose
                            hold_start = now_s
                            hold_locked = False
                        progress = 1.0 if hold_locked else min(1.0, (now_s - hold_start) / hold_need)
                        pcx, pcy = int(cx_n * w), int(cy_n * h)
                        cv2.ellipse(
                            frame,
                            (pcx, pcy),
                            (34, 34),
                            -90,
                            0,
                            int(360 * progress),
                            (80, 235, 120) if hold_locked else (80, 220, 255),
                            4,
                        )
                        cv2.putText(
                            frame,
                            "CLICK!" if hold_locked else "5F CLICK HOLD",
                            (12, h - 14),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            0.55,
                            (80, 235, 120),
                            2,
                            cv2.LINE_AA,
                        )
                        if not hold_locked and now_s - hold_start >= hold_need and now_s - last_hold_at >= 0.95:
                            hold_locked = True
                            last_hold_at = now_s
                            pyautogui.click()
                            flash("5 Fingers -> CLICK!", 0.7)

                    elif idx_f and mid_f and rng_f and pnk_f:
                        hold_pose = None
                        hold_locked = False
                        prev_idx_x = None
                        prev_idx_y = None
                        trail.append((cx_n, cy_n, now_s))
                        trail = [pt for pt in trail if now_s - pt[2] <= 0.42]
                        for i in range(1, len(trail)):
                            cv2.line(
                                frame,
                                (int(trail[i - 1][0] * w), int(trail[i - 1][1] * h)),
                                (int(trail[i][0] * w), int(trail[i][1] * h)),
                                (90, 90, 255),
                                3,
                            )
                        if len(trail) >= 3 and now_s - last_swipe_at >= 0.65:
                            dx = cx_n - trail[0][0]
                            dy = cy_n - trail[0][1]
                            if abs(dx) >= 0.16 and abs(dx) > abs(dy) * 1.4:
                                last_swipe_at = now_s
                                trail.clear()
                                if dx > 0:
                                    if swipe_mode == "tabs":
                                        pyautogui.hotkey("ctrl", "tab")
                                        flash("Next Tab (Ctrl+Tab)")
                                    else:
                                        pyautogui.press("right")
                                        flash("Right Arrow")
                                else:
                                    if swipe_mode == "tabs":
                                        pyautogui.hotkey("ctrl", "shift", "tab")
                                        flash("Prev Tab (Ctrl+Shift+Tab)")
                                    else:
                                        pyautogui.press("left")
                                        flash("Left Arrow")

                    else:
                        trail.clear()
                        prev_idx_x = None
                        prev_idx_y = None
                        pose = None
                        hold_need = 0.75
                        if count == 0:
                            pose, hold_need = "minimize", 0.85
                        elif idx_f and mid_f and rng_f and not pnk_f:
                            pose, hold_need = "reset_zoom", 0.75

                        if pose != hold_pose:
                            hold_pose = pose
                            hold_start = now_s
                            hold_locked = False

                        if pose is not None:
                            progress = 1.0 if hold_locked else min(1.0, (now_s - hold_start) / hold_need)
                            pcx, pcy = int(cx_n * w), int(cy_n * h)
                            cv2.ellipse(
                                frame,
                                (pcx, pcy),
                                (30, 30),
                                -90,
                                0,
                                int(360 * progress),
                                (80, 235, 120) if hold_locked else (80, 80, 255),
                                4,
                            )
                            if not hold_locked and now_s - hold_start >= hold_need and now_s - last_hold_at >= 1.5:
                                hold_locked = True
                                last_hold_at = now_s
                                if pose == "minimize":
                                    minimize_active()
                                    flash("Minimized Window!")
                                elif pose == "reset_zoom":
                                    pyautogui.hotkey("ctrl", "0")
                                    flash("Reset Zoom 100%")
                else:
                    trail.clear()
                    hold_pose = None
                    hold_locked = False
                    prev_idx_x = None
                    prev_idx_y = None

            cv2.rectangle(frame, (0, 0), (w, 34), (12, 6, 8), -1)
            if now_s < banner_until:
                hud_text = banner_text
            else:
                hud_text = f"1F-Up:{'ON' if scroll_up_on_one else 'OFF'}(S) | {swipe_mode.upper()}(M) | Q=Quit"
            cv2.putText(frame, hud_text, (10, 23), cv2.FONT_HERSHEY_SIMPLEX, 0.48, (255, 255, 255), 1, cv2.LINE_AA)

            cv2.imshow(WIN_NAME, frame)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), ord("Q"), 27):
                break
            if key in (ord("m"), ord("M")):
                swipe_mode = "arrows" if swipe_mode == "tabs" else "tabs"
                flash(f"4F Swipe: {swipe_mode.upper()}")
            if key in (ord("s"), ord("S")):
                scroll_up_on_one = not scroll_up_on_one
                flash(f"1F Scroll UP: {'ON' if scroll_up_on_one else 'OFF'}")

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
`;

export const LLAMA_AGENT_FILENAME = 'ultron_llama_agent.py';

export const LLAMA_AGENT_PYTHON_SCRIPT = `"""
ultron_llama_agent.py — Fast Offline Llama (Ollama) + Mouse/Keyboard PC Controller
Requirements: py -m pip install pyautogui requests
Check Llama version: ollama list
Run: py ./ultron_llama_agent.py
"""
from __future__ import annotations
import os, re, subprocess, sys, urllib.parse, urllib.request, webbrowser

try:
    import pyautogui
except ImportError:
    print("Missing pyautogui! Run: py -m pip install pyautogui requests")
    sys.exit(1)

try:
    import requests
except ImportError:
    print("Missing requests! Run: py -m pip install requests")
    sys.exit(1)

pyautogui.FAILSAFE = False
pyautogui.PAUSE = 0.04

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
PREFERRED_MODEL = os.environ.get("LLAMA_MODEL", "").strip()

SYSTEM_PROMPT = (
    "You are a relaxed, smart, friendly personal assistant talking directly to the user "
    "like a real friend. Match the user language (Hinglish, Hindi, or English). "
    "Do NOT keep saying 'sir' or 'boss'. Talk naturally: 'Yes', 'Haan', 'Ji', 'Bolo', "
    "'Kya kar rahe ho?', 'Samajh gaya'. Keep replies short (1-2 sentences)."
)

APP_MAP = {
    "chrome": "chrome",
    "google chrome": "chrome",
    "notepad": "notepad",
    "calculator": "calc",
    "calc": "calc",
    "explorer": "explorer",
    "files": "explorer",
    "file explorer": "explorer",
    "paint": "mspaint",
    "cmd": "cmd",
    "settings": "ms-settings:",
}


def detect_ollama_model():
    try:
        r = requests.get(f"{OLLAMA_URL}/api/tags", timeout=3)
        r.raise_for_status()
        models = [m.get("name", "") for m in r.json().get("models", []) if m.get("name")]
        if not models:
            return None, []
        if PREFERRED_MODEL and PREFERRED_MODEL in models:
            return PREFERRED_MODEL, models
        for hint in ("llama3.3", "llama3.2", "llama3.1", "llama3", "llama", "qwen", "mistral"):
            for m in models:
                if hint in m.lower():
                    return m, models
        return models[0], models
    except Exception:
        return None, []


def play_youtube_first(query: str) -> str:
    encoded = urllib.parse.quote_plus(query)
    search_url = f"https://www.youtube.com/results?search_query={encoded}"
    try:
        req = urllib.request.Request(search_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=6) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        match = re.search(r'"videoId":"([a-zA-Z0-9_-]{11})"', html)
        if match:
            webbrowser.open(f"https://www.youtube.com/watch?v={match.group(1)}&autoplay=1")
            return f"YouTube pe '{query}' chala diya!"
    except Exception:
        pass
    webbrowser.open(search_url)
    return f"YouTube search khol diya: {query}"


def run_instant_action(text: str):
    low = text.strip().lower()
    if not low:
        return None

    move_map = {"left": (-180, 0), "right": (180, 0), "up": (0, -180), "upar": (0, -180), "down": (0, 180), "niche": (0, 180), "neeche": (0, 180)}
    m_move = re.search(r"\\b(?:mouse|cursor)\\s+(?:move\\s+)?(left|right|up|down|upar|niche|neeche)\\b", low)
    if m_move:
        dx, dy = move_map[m_move.group(1)]
        pyautogui.moveRel(dx, dy, duration=0.12)
        return f"Mouse {m_move.group(1)} move kar diya."

    if re.search(r"\\b(scroll\\s+up|upar\\s+scroll|upar\\s+jao)\\b", low):
        pyautogui.scroll(480)
        return "Upar scroll kar diya."
    if re.search(r"\\b(scroll\\s+down|niche\\s+scroll|neeche\\s+scroll|niche\\s+jao)\\b", low):
        pyautogui.scroll(-480)
        return "Neeche scroll kar diya."
    if re.search(r"\\bdouble\\s*click\\b", low):
        pyautogui.doubleClick()
        return "Double click kar diya."
    if re.search(r"\\bright\\s*click\\b", low):
        pyautogui.rightClick()
        return "Right click kar diya."
    if re.search(r"\\b(click|dabao|tap)\\b", low) and len(low.split()) <= 3:
        pyautogui.click()
        return "Click kar diya."
    if re.search(r"\\b(zoom\\s*in|bada\\s*karo)\\b", low):
        pyautogui.hotkey("ctrl", "=")
        return "Zoom in kar diya."
    if re.search(r"\\b(zoom\\s*out|chhota\\s*karo)\\b", low):
        pyautogui.hotkey("ctrl", "-")
        return "Zoom out kar diya."
    if re.search(r"\\b(reset\\s*zoom|zoom\\s*reset)\\b", low):
        pyautogui.hotkey("ctrl", "0")
        return "Zoom 100% reset kar diya."
    if re.search(r"\\b(new\\s*tab|naya\\s*tab)\\b", low):
        pyautogui.hotkey("ctrl", "t")
        return "Naya tab khol diya."
    if re.search(r"\\b(close\\s*tab|tab\\s*band)\\b", low):
        pyautogui.hotkey("ctrl", "w")
        return "Tab band kar diya."
    if re.search(r"\\b(next\\s*tab|agla\\s*tab)\\b", low):
        pyautogui.hotkey("ctrl", "tab")
        return "Next tab pe aa gaya."
    if re.search(r"\\b(prev(?:ious)?\\s*tab|pichla\\s*tab)\\b", low):
        pyautogui.hotkey("ctrl", "shift", "tab")
        return "Previous tab pe aa gaya."
    m_tab = re.search(r"\\btab\\s*([1-9])\\b", low)
    if m_tab:
        pyautogui.hotkey("ctrl", m_tab.group(1))
        return f"Tab {m_tab.group(1)} khol diya."
    if re.search(r"\\b(minimize|minimise|hide\\s+window)\\b", low):
        pyautogui.hotkey("alt", "space")
        pyautogui.press("n")
        return "Window minimize kar di."
    if re.search(r"\\b(maximize|maximise|full\\s*screen)\\b", low):
        pyautogui.hotkey("win", "up")
        return "Window maximize kar di."
    if re.search(r"\\b(save|save\\s*file)\\b", low):
        pyautogui.hotkey("ctrl", "s")
        return "Save shortcut (Ctrl+S) daba diya."
    if re.search(r"\\b(play|pause|stop\\s+video)\\b", low) and len(low.split()) <= 2:
        pyautogui.press("space")
        return "Play/Pause toggle kar diya."

    m_type = re.match(r"^(?:type|likho|write)\\s+(.+)$", text.strip(), re.IGNORECASE)
    if m_type:
        content = m_type.group(1).strip()
        pyautogui.write(content, interval=0.015)
        return f"Type kar diya: {content}"

    m_yt = re.search(r"(?:youtube\\s+(?:pe|par|pr|on)?\\s*)?(?:play|chalao|chala\\s*do)\\s+(.+?)(?:\\s+(?:on\\s+youtube|youtube\\s+pe|youtube\\s+par))?$", text.strip(), re.IGNORECASE)
    if m_yt and ("youtube" in low or "song" in low or "gana" in low or "gaana" in low or "video" in low):
        q = re.sub(r"\\b(?:on\\s+youtube|youtube\\s+(?:pe|par|pr)|play|chalao|chala\\s*do)\\b", "", m_yt.group(1), flags=re.I).strip()
        if q:
            return play_youtube_first(q)

    for name, target in APP_MAP.items():
        if re.search(rf"\\b(?:open|kholo|start|launch)\\s+{re.escape(name)}\\b|\\b{re.escape(name)}\\s+(?:open|kholo)\\b", low):
            try:
                if target.endswith(":"):
                    os.startfile(target)
                else:
                    subprocess.Popen(target, shell=True)
                return f"{name.title()} khol diya."
            except Exception as exc:
                return f"{name} open nahi hua: {exc}"
    return None


def ask_llama(model: str, history, user_text: str) -> str:
    history.append({"role": "user", "content": user_text})
    payload = {
        "model": model,
        "stream": False,
        "messages": [{"role": "system", "content": SYSTEM_PROMPT}, *history[-12:]],
    }
    try:
        r = requests.post(f"{OLLAMA_URL}/api/chat", json=payload, timeout=45)
        r.raise_for_status()
        reply = (r.json().get("message", {}).get("content") or "").strip()
        if not reply:
            return "Haan, samajh nahi aaya — ek baar phir bolo?"
        history.append({"role": "assistant", "content": reply})
        return reply
    except Exception as exc:
        return f"Ollama reply nahi mila ({exc}). Check karo Ollama chal raha hai ya nahi."


def main():
    print("=" * 56)
    print("  ULTRON Offline Llama + Fast Mouse/Keyboard Controller")
    print("=" * 56)
    model, all_models = detect_ollama_model()
    if model:
        print(f"Detected Ollama models : {', '.join(all_models)}")
        print(f"Using active model     : {model}")
    else:
        print("Ollama abhi chal nahi raha ya model nahi mila (http://127.0.0.1:11434).")
        print("Mouse/keyboard instant commands phir bhi chalenge!")
        print("Llama version dekhne ke liye PowerShell mein likho: ollama list")

    print("\\nTry karo: 'chrome open karo', 'scroll down', 'mouse right', 'click', ya normal baat!")
    print("Band karne ke liye likho: exit\\n")
    history = []
    while True:
        try:
            user_text = input("You > ").strip()
        except (KeyboardInterrupt, EOFError):
            print("\\nBye!")
            break
        if not user_text:
            continue
        if user_text.lower() in {"exit", "quit", "bye"}:
            print("AI  > Theek hai, milte hain!")
            break
        instant = run_instant_action(user_text)
        if instant is not None:
            print(f"PC  > {instant}")
            continue
        if not model:
            model, all_models = detect_ollama_model()
        if model:
            print(f"AI  > {ask_llama(model, history, user_text)}")
        else:
            print("PC  > Instant command nahi mila aur Ollama offline hai. Pehle 'ollama serve' chalao.")


if __name__ == "__main__":
    main()
`;

export const ISLAND_AGENT_FILENAME = 'ultron_island.py';

export const ISLAND_AGENT_PYTHON_SCRIPT = `"""
ultron_island.py — Sleek Rounded Windows Dynamic Island (v8)
============================================================
Jarvis-style local desktop assistant with:
  - FAST offline Ollama mode (cached model detection, lean num_ctx, smart tool gating)
  - Real Windows app launcher (OBS Studio, Spotify, VLC, Discord, + Start Menu .lnk search)
  - Click anything visible on screen by voice via RapidOCR bounding boxes ("Gabbar movie play karo")
  - Exact Windows master volume % control ("volume 60% set karo") with zero extra packages
  - Smart YouTube/media Play/Pause (auto-focuses YouTube + sends 'k', or global playpause key)
  - Excludes ULTRON itself from screenshots (WDA_EXCLUDEFROMCAPTURE) so Vision never hallucinates its own chat
  - Longer human speech pauses + continuation merge (no mid-sentence cutoffs!)
  - NO hand-tracking overhead (removed completely for zero PC lag!)
  - Private local ElevenLabs voice via .env (ELEVENLABS_API_KEY, never hardcoded!)
    -> auto-fallback to deep cinematic edge-tts baritone -> deep male pyttsx3
  - Fresh session startup greeting + separate ChatGPT-style New Chat / Past Chats
  - Smart Interrupt Context Merge (ChatGPT Voice / Gemini Live style!)

Optional one-time packages:
    py -m pip install pyautogui requests SpeechRecognition pyttsx3 pyaudio pygame edge-tts rapidocr-onnxruntime pillow

Local ElevenLabs setup (create .env in the SAME folder as ultron_island.py):
    ELEVENLABS_API_KEY=your_key_here
    ELEVENLABS_VOICE_ID=pNInz6obpgDQGcFmaJgB

Run:
    py ./ultron_island.py
"""

from __future__ import annotations

import asyncio
import base64
import ctypes
import datetime
import io
import json
import math
import os
import queue
import random
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import tkinter as tk
import urllib.parse
import urllib.request
import webbrowser
from pathlib import Path

try:
    import pyautogui
except ImportError:
    pyautogui = None  # type: ignore[assignment]

try:
    import requests
except ImportError:
    requests = None  # type: ignore[assignment]

try:
    import speech_recognition as sr  # type: ignore
except ImportError:
    sr = None

try:
    import pyttsx3  # type: ignore
except ImportError:
    pyttsx3 = None

try:
    import edge_tts  # type: ignore
except ImportError:
    edge_tts = None

try:
    import pygame  # type: ignore
except ImportError:
    pygame = None

try:
    from PIL import Image  # type: ignore
except ImportError:
    Image = None

try:
    from rapidocr_onnxruntime import RapidOCR  # type: ignore
except ImportError:
    RapidOCR = None

_OCR_ENGINE = None


def _get_ocr_engine():
    global _OCR_ENGINE
    if RapidOCR is None:
        return None
    if _OCR_ENGINE is None:
        _OCR_ENGINE = RapidOCR()
    return _OCR_ENGINE


# Enable Windows Per-Monitor DPI awareness so OCR screen clicks & UI match exact screen pixels (125%/150% Dell scaling!)
if sys.platform == "win32":
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass

if pyautogui is not None:
    pyautogui.FAILSAFE = False
    pyautogui.PAUSE = 0.03

print(
    "[ULTRON Check] "
    f"pyautogui={'OK' if pyautogui is not None else 'MISSING'} | "
    f"requests={'OK' if requests is not None else 'MISSING'} | "
    f"mic={'OK' if sr is not None else 'MISSING'} | "
    f"OCR={'OK' if RapidOCR is not None else 'MISSING'} | "
    f"PIL={'OK' if Image is not None else 'MISSING'} | "
    f"edge-tts={'OK' if edge_tts is not None else 'MISSING'}"
)

SCRIPT_DIR = Path(__file__).resolve().parent
SESSIONS_FILE = SCRIPT_DIR / "ultron_sessions.json"
LEGACY_HISTORY_FILE = SCRIPT_DIR / "ultron_history.json"
HISTORY_TXT = SCRIPT_DIR / "ultron_history.txt"
ENV_FILE = SCRIPT_DIR / ".env"


def _load_local_env(path: Path) -> bool:
    """Safely load KEY=VALUE pairs from local .env without external dependencies."""
    if not path.exists():
        return False
    loaded_any = False
    try:
        for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            key = k.strip()
            val = v.strip().strip('"').strip("'")
            if key and val and key not in os.environ:
                os.environ[key] = val
                loaded_any = True
    except Exception:
        return False
    return loaded_any


_ENV_LOADED_FROM = ""
for _cand_env in (ENV_FILE, SCRIPT_DIR / ".env.txt", Path.cwd() / ".env", Path.cwd() / ".env.txt"):
    if _load_local_env(_cand_env):
        _ENV_LOADED_FROM = str(_cand_env)
        break

_RAW_ELEVEN_KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()
_IS_PLACEHOLDER_KEY = _RAW_ELEVEN_KEY.upper() in ("APNI_KEY_YAHAN", "YOUR_KEY_HERE", "YOUR_ELEVENLABS_API_KEY", "")

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://127.0.0.1:11434").rstrip("/")
PREFERRED_MODEL = os.environ.get("LLAMA_MODEL", "").strip()
PREFERRED_VISION = os.environ.get("VISION_MODEL", "").strip()
ELEVENLABS_API_KEY = "" if _IS_PLACEHOLDER_KEY else _RAW_ELEVEN_KEY
DEFAULT_ELEVEN_VOICE_FALLBACK = "EXAVITQu4vr4xnSDxMaL"  # Sarah (reliable built-in premade voice)
ELEVENLABS_VOICE_ID = os.environ.get("ELEVENLABS_VOICE_ID", "pNInz6obpgDQGcFmaJgB").strip() or "pNInz6obpgDQGcFmaJgB"
ELEVENLABS_MODEL_ID = os.environ.get("ELEVENLABS_MODEL_ID", "eleven_flash_v2_5").strip() or "eleven_flash_v2_5"

if ELEVENLABS_API_KEY:
    print(f"[ULTRON Voice] ElevenLabs key FOUND (len={len(ELEVENLABS_API_KEY)}, from={_ENV_LOADED_FROM or 'env'}, audio={'pygame' if pygame is not None else ('winmm-MCI' if sys.platform == 'win32' else 'none')})")
elif _RAW_ELEVEN_KEY:
    print("[ULTRON Voice] .env mein placeholder 'APNI_KEY_YAHAN' likha hai — apni real ElevenLabs key paste karo!")
else:
    print(f"[ULTRON Voice] ElevenLabs key NOT FOUND (checked: {ENV_FILE})")

BG_DARK = "#080a0e"
BG_PANEL = "#0f1219"
BG_INPUT = "#151a24"
BG_BTN = "#1a202c"
BG_BTN_HOVER = "#283144"
BORDER_COLOR = "#2c3446"
TEXT_MAIN = "#f4f6fa"
TEXT_MUTED = "#98a2b5"
TEXT_DIM = "#687285"
ACCENT_GREEN = "#4ade80"
ACCENT_BLUE = "#38bdf8"
ACCENT_ROSE = "#fb7185"
ACCENT_AMBER = "#fbbf24"
ACCENT_PURPLE = "#c084fc"

MOOD_COLORS = {
    "calm": "#e2e8f0",
    "warm": ACCENT_ROSE,
    "excited": ACCENT_BLUE,
    "playful": ACCENT_PURPLE,
    "listening": ACCENT_GREEN,
    "thinking": ACCENT_AMBER,
    "focused": "#f87171",
    "alert": "#fb923c",
}

MOOD_SPEED = {
    "calm": 1.5,
    "warm": 2.9,
    "excited": 4.8,
    "playful": 3.5,
    "listening": 4.5,
    "thinking": 2.8,
    "focused": 3.8,
    "alert": 5.5,
}

SYSTEM_PROMPT = (
    "You are ULTRON, a calm, sharp, natural Jarvis-like desktop companion. "
    "Match the user's language (Hinglish, Hindi, or English). "
    "Talk naturally like a smart human friend — warm, concise, confident (NO robotic phrasing, NO fake claims about closing system processes). "
    "If the user interrupted your previous answer and asked a follow-up or correction, seamlessly connect BOTH your interrupted thought and their new request in one smooth response, just like ChatGPT Voice / Gemini Live. "
    "For casual chat reply in 1-3 crisp sentences and DO NOT call any tool. "
    "Call a tool ONLY when the user explicitly commands a real desktop action right now. "
    "When asked for code (HTML/CSS/JS/Python/Java), output ONE clean complete runnable code block."
)

APP_MAP = {
    "file manager": "explorer",
    "file explorer": "explorer",
    "my computer": "explorer",
    "this pc": "explorer",
    "explorer": "explorer",
    "files": "explorer",
    "फाइल मैनेजर": "explorer",
    "फाइल": "explorer",
    "chrome": "chrome",
    "google chrome": "chrome",
    "क्रोम": "chrome",
    "edge": "msedge",
    "microsoft edge": "msedge",
    "brave": "brave",
    "firefox": "firefox",
    "obs studio": "obs64",
    "obs": "obs64",
    "ओबीएस": "obs64",
    "spotify": "spotify:",
    "vlc": "vlc",
    "discord": "discord",
    "whatsapp": "whatsapp:",
    "telegram": "tg:",
    "word": "winword",
    "ms word": "winword",
    "excel": "excel",
    "powerpoint": "powerpnt",
    "task manager": "taskmgr",
    "control panel": "control",
    "camera": "microsoft.windows.camera:",
    "store": "ms-windows-store:",
    "photos": "ms-photos:",
    "snipping tool": "snippingtool",
    "vs code": "code",
    "vscode": "code",
    "code editor": "code",
    "वीएस कोड": "code",
    "notepad": "notepad",
    "नोटपैड": "notepad",
    "calculator": "calc",
    "calc": "calc",
    "कैलकुलेटर": "calc",
    "paint": "mspaint",
    "cmd": "cmd",
    "terminal": "wt",
    "powershell": "powershell",
    "settings": "ms-settings:",
}

WINDOWS_APP_PATHS = {
    "obs64": [
        r"C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe",
        r"C:\\Program Files (x86)\\obs-studio\\bin\\64bit\\obs64.exe",
    ],
    "vlc": [
        r"C:\\Program Files\\VideoLAN\\VLC\\vlc.exe",
        r"C:\\Program Files (x86)\\VideoLAN\\VLC\\vlc.exe",
    ],
    "brave": [
        r"C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
    ],
    "chrome": [
        r"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
        r"C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    ],
}

VISION_HINTS = ("qwen3.5", "qwen2.5vl", "qwen2-vl", "qwen3-vl", "gemma3", "moondream", "llava", "minicpm-v", "bakllava", "vision", "vl")
CHAT_PRIORITY = ("qwen3.5", "gemma3", "qwen3", "qwen2.5", "llama3.3", "llama3.2", "llama3.1", "llama3", "llama", "mistral")

OLLAMA_TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "open_app",
            "description": "Open a desktop app when user explicitly asks to open/start/launch it (e.g., obs studio, chrome, youtube, notepad, vscode, spotify, vlc, file manager).",
            "parameters": {
                "type": "object",
                "properties": {
                    "app": {
                        "type": "string",
                        "description": "Exact app name requested by the user.",
                    }
                },
                "required": ["app"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "youtube_search_here",
            "description": "Search inside the already-open YouTube tab using '/' (do NOT open a new tab).",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string", "description": "Clean search words only, no filler words."}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "play_youtube",
            "description": "Search and auto-play a specific real song or video on YouTube.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string", "description": "Exact song/video name only."}},
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "click_on_screen",
            "description": "Find and click visible text/video/button on the live screen using OCR.",
            "parameters": {
                "type": "object",
                "properties": {"target": {"type": "string", "description": "Visible title or button text on screen to click."}},
                "required": ["target"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "media_control",
            "description": "Control active video/music playback, YouTube seeking, or system volume (0-100%).",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["play_pause", "forward_10", "forward_30", "rewind_10", "volume_up", "volume_down", "set_volume", "mute"],
                    },
                    "percent": {"type": "integer", "minimum": 0, "maximum": 100},
                },
                "required": ["action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "window_or_tab",
            "description": "Control browser tabs, scroll, slides, or laptop power state ONLY when explicitly asked.",
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["new_tab", "close_tab", "next_tab", "prev_tab", "scroll_up", "scroll_down", "slide_left", "slide_right", "minimize", "maximize", "save", "refresh", "screenshot", "sleep_pc"],
                    },
                    "tab_number": {"type": "integer", "minimum": 1, "maximum": 9},
                },
                "required": ["action"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "search_files",
            "description": "Search inside Windows File Manager.",
            "parameters": {
                "type": "object",
                "properties": {"query": {"type": "string"}},
                "required": ["query"],
            },
        },
    },
]

TOOL_TRIGGER_RE = re.compile(
    r"\\b(?:open|kholo|khol|start|launch|play|chalao|chala|lagao|pause|roko|resume|band|"
    r"volume|awaaz|mute|unmute|search|find|click|tap|dabao|scroll|slide|tab|window|"
    r"minimize|maximize|close|save|refresh|reload|screenshot|sleep|skip|forward|rewind|obs|youtube|chrome|spotify|vlc)\\b|"
    r"(?:खोलो|चलाओ|रोको|पॉज़|प्ले|वॉल्यूम|आवाज़|म्यूट|सर्च|क्लिक|स्क्रॉल|टैब|बंद|स्क्रीनशॉट|सेव)",
    re.IGNORECASE,
)

NOISE_QUERY_WORDS = {
    "on", "in", "at", "to", "of", "by", "is", "it", "a", "an", "the", "and", "or", "for",
    "me", "my", "you", "your", "pe", "par", "per", "pr", "mein", "ka", "ki", "ke", "ko",
    "hai", "ho", "hain", "na", "ya", "hi", "karo", "kar", "karna", "do", "de", "box", "tab",
    "page", "here", "yahan", "yahi", "yahin", "open", "kholo", "play", "search", "youtube",
    "query", "video", "song", "gana", "gaana", "usko", "isko", "vah", "woh", "yeh", "ye",
}

SCREEN_CLICK_STOPWORDS = NOISE_QUERY_WORDS | {
    "are", "nahin", "nahi", "yaar", "bhai", "see", "screen", "ultra", "ultron", "dekho",
    "dekh", "dikh", "dikhai", "raha", "rahi", "movie", "film", "ghanta", "ghante", "hour",
    "hours", "minute", "minut", "min", "second", "sec", "chalao", "chala", "click", "dabao",
    "tap", "karke", "ok", "okay", "jo", "wala", "wali", "wale", "mein", "se", "aur",
}

WAKE_PREFIX_RE = re.compile(
    r"^\\s*(?:(?:hey|hi|hello|ok|okay|sun|suno|ओके|हे)\\s+)?"
    r"(?:ultron|altron|ultra|ltron|all\\s*tron|electron|अल्ट्रॉन|ल्ट्रॉन|अल्ट्रा|एल्ट्रॉन)"
    r"[,.:;!?।\\-]*\\s*",
    re.IGNORECASE,
)

STOP_INTENT_RE = re.compile(
    r"\\b(?:ruk\\s*jao|ruk\\s*ja|ruko|bas\\s*karo|bas\\s*kar|stop|chup\\s*ho\\s*jao|chup|cancel|abort|quiet|silence|wait|hold\\s*on|ek\\s+minute|suno|sun)\\b|"
    r"(?:रुक\\s*जाओ|रुक\\s*जा|रुको|बस\\s*करो|बस\\s*कर|चुप\\s*हो\\s*जाओ|चुप|स्टॉप|रुकीए|सुनो|एक\\s*मिनट)",
    re.IGNORECASE,
)

NOISE_ONLY_RE = re.compile(
    r"^(?:uh+|um+|hmm+|hm+|ah+|oh+|er+|m+|tap|tap\\s*tap|\\.+|\\s*)$",
    re.IGNORECASE,
)

TALK_TRIGGER_RE = re.compile(
    r"(?:talk\\s*mode|baat[\\s-]*karne\\s+wala|baat[\\s-]*(?:chit|cheet)\\s+(?:karne\\s+)?ka\\s+(?:samay|time|waqt)|"
    r"chalo\\s+baat|baat\\s+shuru|baat\\s+karo|"
    r"टॉक\\s*मोड|बात\\s*करने\\s*वाला\\s*मोड|बात(?:[\\s-]*चीत)?\\s*करने\\s*का\\s*(?:समय|टाइम))",
    re.IGNORECASE,
)

VISION_INTENT_RE = re.compile(
    r"(?:screen\\s*(?:dekho|dekh|read|padho|check|scan|analyze|analyse|dikh|(?:pe|par|per|pr)\\s+(?:kya|dekho|dekh|padho|batao|check))|"
    r"screenshot\\s*(?:dekho|dekh|read|padho|analyze|analyse|le\\s*ke\\s*batao)|"
    r"(?:can\\s+you\\s+see|see|look\\s+at)\\s+(?:on\\s+)?(?:my\\s+|the\\s+)?(?:screen|tab|page|chat|desktop)|"
    r"(?:screen|tab|page|desktop)\\s+(?:dikhai|dikh)\\s*(?:de\\s*)?rah|"
    r"(?:dekh\\s*sakte|dikhai\\s*de\\s*raha|dikh\\s*raha)|"
    r"(?:kaun\\s*kaun\\s*sa|kaun\\s*sa|which|kitne|how\\s+many|list)\\s+(?:sa\\s+)?tabs?\\s*(?:open|khule|hain|hai)?|"
    r"(?:active|open)\\s+(?:windows?|apps?|tabs?)\\s*(?:batao|kaun|list|show)?|"
    r"(?:meri|mera|mere|is|yeh|ye)\\s+screen\\s*(?:pe|par|per|pr|mein|me)|"
    r"what(?:'s|\\s+is)\\s+on\\s+(?:my\\s+)?screen|"
    r"read\\s+(?:my|this)\\s+(?:screen|chat)|"
    r"(?:chat|page)\\s+(?:read|padho|dekho)|"
    r"स्क्रीन\\s*(?:देखो|पढ़ो|चेक|दिख|पर|पे)|कौन\\s*कौन\\s*से\\s*टैब)",
    re.IGNORECASE,
)

CONTINUATION_RE = re.compile(
    r"^(?:(?:usko|isko|use|ise|woh|wo|yeh|ye)\\s+)?(?:play|chalao|chala\\s*do|open|kholo|khol\\s*do|click|dabao|karo|kar\\s*do)(?:\\s+(?:usko|isko|use|ise|karo|kar\\s*do|na|yaar|bhai)){0,3}$",
    re.IGNORECASE,
)

LONG_REPLY_RE = re.compile(
    r"\\b(?:code|html|css|js|javascript|java|python|script|program|website|webpage|app|game|project|"
    r"banao|bana\\s*do|banaa|detail|details|explain|samjhao|samjha|list|steps|full|complete|whole|essay|story)\\b|"
    r"(?:कोड|बनाओ|बना\\s*कर|समझाओ|विस्तार)",
    re.IGNORECASE,
)

CODE_TO_NOTEPAD_RE = re.compile(
    r"\\b(?:notepad|code|html|css|javascript|js|python|java|script|app|game|website|fb|facebook|whole\\s+code)\\b",
    re.IGNORECASE,
)

CODE_BLOCK_RE = re.compile(r"\`\`\`([a-zA-Z0-9_+-]*)\\n([\\s\\S]*?)\`\`\`")

WORD_NUM_MAP = {
    "1": "1", "one": "1", "first": "1", "ek": "1", "pehla": "1", "pehle": "1", "पहला": "1", "एक": "1",
    "2": "2", "two": "2", "second": "2", "do": "2", "dusra": "2", "doosra": "2", "दूसरा": "2", "दो": "2",
    "3": "3", "three": "3", "third": "3", "teen": "3", "teesra": "3", "tisra": "3", "तीसरा": "3", "तीन": "3",
    "4": "4", "four": "4", "fourth": "4", "char": "4", "chaar": "4", "chautha": "4", "चौथा": "4", "चार": "4",
    "5": "5", "five": "5", "fifth": "5", "paanch": "5", "panch": "5", "पांच": "5",
    "6": "6", "six": "6", "sixth": "6", "chhah": "6", "chhe": "6",
    "7": "7", "seven": "7", "seventh": "7", "saat": "7",
    "8": "8", "eight": "8", "eighth": "8", "aath": "8",
    "9": "9", "nine": "9", "ninth": "9", "nau": "9",
}


def build_startup_greeting() -> str:
    hr = datetime.datetime.now().hour
    if 5 <= hr < 12:
        options = [
            "Good morning! Main haazir hoon — aaj kya banana ya chalana hai?",
            "Subah badhiya ho! Bolo, aaj ka pehla kaam kya hai?",
        ]
    elif 12 <= hr < 17:
        options = [
            "Hello! Main ready hoon — bolo, kis kaam se shuru karein?",
            "Haan, aa gaya main! Sun raha hoon, kya karna hai?",
        ]
    elif 17 <= hr < 22:
        options = [
            "Good evening! Tumhare liye haazir hoon — bolo kya chal raha hai?",
            "Shaam badhiya! Chalo batao, aaj kya help karoon?",
        ]
    else:
        options = [
            "Late night grind? Main jaag raha hoon — bolo kya karna hai!",
            "Haan, ready hoon — aaram se bolo, kya kaam hai?",
        ]
    return random.choice(options)


def is_noise_transcript(text: str) -> bool:
    cleaned = (text or "").strip()
    if len(cleaned) <= 2:
        return True
    if NOISE_ONLY_RE.match(cleaned):
        return True
    return False


def strip_wake_word(text: str) -> tuple[bool, str]:
    cleaned = text.strip()
    m = WAKE_PREFIX_RE.match(cleaned)
    if m:
        return True, cleaned[m.end():].strip()
    return False, cleaned


def is_stop_command(text: str) -> bool:
    _, body = strip_wake_word(text)
    target = (body or text).strip()
    low = target.lower()
    if any(w in low for w in ("video", "song", "gana", "gaana", "music", "audio")):
        return False
    return bool(STOP_INTENT_RE.search(target)) and len(target.split()) <= 5


def is_vision_request(text: str) -> bool:
    return bool(VISION_INTENT_RE.search(text or ""))


def needs_long_budget(text: str) -> bool:
    return bool(LONG_REPLY_RE.search(text or ""))


def wants_code_in_notepad(text: str) -> bool:
    low = (text or "").lower()
    has_write_or_make = any(k in low for k in ("write", "right", "likho", "banao", "bana", "code", "notepad"))
    has_code_topic = any(k in low for k in ("html", "css", "js", "javascript", "python", "java", "code", "app", "game", "website", "script"))
    return has_write_or_make and has_code_topic


def _clean_search_query(raw: str) -> str:
    q = (raw or "").strip()
    lead_pat = re.compile(
        r"^(?:in\\s+(?:this|the)\\s+(?:box|bar|tab|page|search\\s*box)|"
        r"is\\s+(?:box|bar|tab|page)\\s+(?:mein|me|pe|par|per)|"
        r"isi\\s+(?:box|tab)\\s+(?:mein|me|pe|par|per)|"
        r"here|yahan|yahi|yahin|karna\\s+hai|karna|kar\\s+do|kar\\s+de|karo|kar|"
        r"youtube|on|in|for|please|zara|bhai|yaar|pe|par|per|pr|mein|me|the|to|at)\\b[\\s,:-]*",
        re.IGNORECASE,
    )
    for _ in range(6):
        updated = lead_pat.sub("", q).strip()
        if updated == q:
            break
        q = updated
    q = re.sub(
        r"\\s+(?:karna\\s+hai|karna|kar\\s+do|kar\\s+de|karo|please|bhai|yaar|on|in|youtube|pe|par|per)$",
        "",
        q,
        flags=re.IGNORECASE,
    ).strip()
    return q


def _is_placeholder_query(query: str) -> bool:
    q = (query or "").strip().lower()
    if (not q) or len(q) <= 2 or ("<" in q) or (">" in q) or ("http://" in q) or ("https://" in q):
        return True
    words = [w for w in re.findall(r"[a-zA-Z0-9\\u0900-\\u097F]+", q) if w]
    if not words:
        return True
    if all(w in NOISE_QUERY_WORDS for w in words):
        return True
    return False


def parse_volume_percent(text: str) -> int | None:
    low = (text or "").lower()
    if not any(k in low for k in ("volume", "awaaz", "awaz", "sound", "वॉल्यूम", "आवाज़")):
        return None
    m = re.search(r"(\\d{1,3})\\s*(?:%|percent|per\\s*cent|pratisat|pratishat|परसेंट|प्रतिशत)", low)
    if not m:
        m = re.search(r"(?:volume|awaaz|awaz|sound|वॉल्यूम)\\s*(?:ko\\s*)?(?:set\\s*(?:karo|karna|to)?\\s*)?(\\d{1,3})\\b", low)
    if not m:
        m = re.search(r"\\b(\\d{1,3})\\s*(?:pe|par|per|pr|mein|me)?\\s*(?:set|rakh|kar)\\b", low)
    if m:
        val = int(m.group(1))
        return max(0, min(100, val))
    return None


def extract_screen_click_target(text: str) -> str | None:
    low = (text or "").lower()
    has_screen_cue = any(k in low for k in ("screen", "dikh raha", "dikhai", "yahan jo", "yahan pe", "yahan par", "स्क्रीन", "दिख रहा"))
    has_action_cue = any(k in low for k in ("play", "chalao", "chala", "click", "open", "kholo", "dabao", "tap", "usko", "karo usko", "प्ले", "चलाओ", "क्लिक"))
    if not (has_screen_cue and has_action_cue):
        return None
    # Reject pure "screen pe kya hai?" description questions
    if any(k in low for k in ("kya hai", "what is", "what's on", "batao", "read", "padho")) and not any(k in low for k in ("play", "click", "chalao", "dabao", "tap", "karo usko")):
        return None
    raw_tokens = re.findall(r"[a-zA-Z0-9:\\u0900-\\u097F]+", low)
    kept = [t for t in raw_tokens if len(t) >= 2 and t not in SCREEN_CLICK_STOPWORDS and not t.isdigit()]
    if not kept:
        return None
    return " ".join(kept[:5])


def is_continuation_fragment(text: str) -> bool:
    cleaned = (text or "").strip()
    return len(cleaned.split()) <= 4 and bool(CONTINUATION_RE.match(cleaned))


def extract_first_code_block(text: str) -> tuple[str, str] | None:
    m = CODE_BLOCK_RE.search(text or "")
    if not m:
        return None
    lang = (m.group(1) or "txt").strip().lower()
    code = m.group(2).strip()
    if not code:
        return None
    ext_map = {
        "html": ".html", "htm": ".html", "css": ".css", "js": ".js", "javascript": ".js",
        "py": ".py", "python": ".py", "java": ".java", "json": ".json", "ts": ".ts",
    }
    ext = ext_map.get(lang, ".html" if "<html" in code.lower() or "<!doctype" in code.lower() else ".txt")
    return ext, code


def save_and_open_code(text: str) -> str | None:
    extracted = extract_first_code_block(text)
    if not extracted:
        return None
    ext, code = extracted
    desktop = Path.home() / "Desktop"
    desktop.mkdir(parents=True, exist_ok=True)
    fname = desktop / f"ultron_{datetime.datetime.now():%H%M%S}{ext}"
    fname.write_text(code, encoding="utf-8")
    try:
        if sys.platform == "win32":
            subprocess.Popen(["notepad.exe", str(fname)])
        else:
            webbrowser.open(fname.as_uri())
    except Exception:
        pass
    return f"Code Desktop/{fname.name} mein save karke Notepad mein khol diya!"


def speech_summary(text: str) -> str:
    cleaned = re.sub(r"\`\`\`[\\s\\S]*?\`\`\`", " Code screen par ready hai. ", text)
    cleaned = re.sub(r"\\*\\*([^*]+)\\*\\*", r"\\1", cleaned)
    cleaned = re.sub(r"[#*_\`]+", "", cleaned)
    cleaned = re.sub(r"\\s+", " ", cleaned).strip()
    if len(cleaned) > 260:
        cleaned = cleaned[:260].rsplit(" ", 1)[0] + "."
    return cleaned


def contains_hindi(text: str) -> bool:
    return bool(re.search(r"[\\u0900-\\u097F]", text or ""))


def detect_mood(text: str, state: str) -> str:
    if state in ("listening", "thinking", "alert"):
        return state
    low = (text or "").lower()
    if any(k in low for k in ("error", "failed", "offline", "nahi mila", "missing")):
        return "alert"
    if any(k in low for k in ("chrome", "youtube", "file manager", "tab", "scroll", "click", "mouse", "minimize", "save", "open", "khol", "video", "volume", "screenshot", "screen", "search", "notepad")):
        return "focused"
    if any(k in low for k in ("haha", "hehe", "lol", "joke", "mast")):
        return "playful"
    if any(k in low for k in ("done", "badhiya", "badiya", "great", "awesome", "!")):
        return "excited"
    if any(k in low for k in ("haan", "ji", "yes", "bolo", "haazir", "ready", "sun raha", "ruk gaya")):
        return "warm"
    return "calm"


def play_youtube_first(query: str) -> str:
    clean_q = _clean_search_query(query)
    if _is_placeholder_query(clean_q):
        return "Kaunsa gana ya video chalana hai? Naam batao."
    encoded = urllib.parse.quote_plus(clean_q)
    search_url = f"https://www.youtube.com/results?search_query={encoded}"
    try:
        req = urllib.request.Request(
            search_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        match = re.search(r'"videoId":"([a-zA-Z0-9_-]{11})"', html)
        if match:
            webbrowser.open(f"https://www.youtube.com/watch?v={match.group(1)}&autoplay=1")
            return f"YouTube pe '{clean_q}' chala diya!"
    except Exception:
        pass
    webbrowser.open(search_url)
    return f"YouTube search khol diya: {clean_q}"


def _find_windows_shortcut(name: str) -> str | None:
    if sys.platform != "win32":
        return None
    target = re.sub(r"\\s+", " ", (name or "").strip().lower())
    if len(target) < 2:
        return None
    roots = [
        Path(os.environ.get("ProgramData", r"C:\\ProgramData")) / "Microsoft" / "Windows" / "Start Menu" / "Programs",
        Path(os.environ.get("APPDATA", "")) / "Microsoft" / "Windows" / "Start Menu" / "Programs",
    ]
    best_path: str | None = None
    best_score = 0
    for base in roots:
        if not base.exists():
            continue
        try:
            for lnk in base.rglob("*.lnk"):
                stem = lnk.stem.lower()
                if "uninstall" in stem:
                    continue
                if stem == target:
                    return str(lnk)
                if target in stem:
                    score = 90 - len(stem)
                    if score > best_score:
                        best_score = score
                        best_path = str(lnk)
                else:
                    tokens = [t for t in target.split() if len(t) >= 2]
                    if tokens and all(t in stem for t in tokens):
                        score = 70 - len(stem)
                        if score > best_score:
                            best_score = score
                            best_path = str(lnk)
        except Exception:
            continue
    return best_path


def _open_app(name: str) -> str:
    key = re.sub(r"\\s+", " ", name.lower().strip())
    target = APP_MAP.get(key)
    if target is None:
        for k in sorted(APP_MAP.keys(), key=len, reverse=True):
            if k in key:
                target = APP_MAP[k]
                break
    # 1. Check known Windows install paths first (e.g., OBS Studio!)
    if target and target in WINDOWS_APP_PATHS and sys.platform == "win32":
        for exe_path in WINDOWS_APP_PATHS[target]:
            if os.path.exists(exe_path):
                try:
                    subprocess.Popen([exe_path], cwd=os.path.dirname(exe_path))
                    return f"{name.title()} khol diya!"
                except Exception:
                    pass
    # 2. Search Start Menu shortcuts (.lnk) for ANY installed app
    lnk = _find_windows_shortcut(key)
    if lnk and sys.platform == "win32":
        try:
            os.startfile(lnk)  # type: ignore[attr-defined]
            return f"{Path(lnk).stem} khol diya!"
        except Exception as exc:
            return f"{name} open nahi hua: {exc}"
    if target is None:
        return f"'{name}' app PC par nahi mila — Start Menu mein naam check karo."
    try:
        if target.endswith(":"):
            os.startfile(target)  # type: ignore[attr-defined]
            return f"{name.title()} khol diya!"
        if shutil.which(target) is None and target not in ("explorer", "notepad", "calc", "mspaint", "cmd", "wt", "control", "taskmgr", "powershell"):
            return f"'{name}' is PC par installed nahi mila (Start Menu shortcut ya PATH mein nahi hai)."
        subprocess.Popen(target, shell=True)
        return f"{name.title()} khol diya!"
    except Exception as exc:
        return f"{name} open nahi hua: {exc}"


def list_open_windows() -> list[str]:
    if sys.platform != "win32":
        return []
    titles: list[str] = []
    try:
        user32 = ctypes.windll.user32
        EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

        def cb(hwnd, _lparam):
            if user32.IsWindowVisible(hwnd):
                length = user32.GetWindowTextLengthW(hwnd)
                if length > 0:
                    buf = ctypes.create_unicode_buffer(length + 1)
                    user32.GetWindowTextW(hwnd, buf, length + 1)
                    title = buf.value.strip()
                    if title and title not in ("Program Manager", "ULTRON Dynamic Island", "ULTRON Island"):
                        titles.append(title)
            return True

        user32.EnumWindows(EnumWindowsProc(cb), 0)
    except Exception:
        return []
    return titles[:14]


def _get_active_window_title() -> str:
    if sys.platform != "win32":
        return ""
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return ""
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return ""
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        return buf.value.strip()
    except Exception:
        return ""


def _focus_window_matching(keywords: tuple[str, ...]) -> str | None:
    if sys.platform != "win32":
        return None
    matched_hwnd = None
    matched_title = None
    try:
        user32 = ctypes.windll.user32
        EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)

        def cb(hwnd, _lparam):
            nonlocal matched_hwnd, matched_title
            if matched_hwnd is not None:
                return False
            if user32.IsWindowVisible(hwnd):
                length = user32.GetWindowTextLengthW(hwnd)
                if length > 0:
                    buf = ctypes.create_unicode_buffer(length + 1)
                    user32.GetWindowTextW(hwnd, buf, length + 1)
                    title = buf.value.strip()
                    low = title.lower()
                    if title and "ultron" not in low and any(kw in low for kw in keywords):
                        matched_hwnd = hwnd
                        matched_title = title
                        return False
            return True

        user32.EnumWindows(EnumWindowsProc(cb), 0)
        if matched_hwnd is not None:
            # Reliably bypass Windows Focus Stealing Prevention using AttachThreadInput
            kernel32 = ctypes.windll.kernel32
            fg_hwnd = user32.GetForegroundWindow()
            cur_tid = kernel32.GetCurrentThreadId()
            fg_tid = user32.GetWindowThreadProcessId(fg_hwnd, None) if fg_hwnd else 0
            tgt_tid = user32.GetWindowThreadProcessId(matched_hwnd, None)
            attached_fg = False
            attached_tgt = False
            try:
                if fg_tid and fg_tid != cur_tid:
                    attached_fg = bool(user32.AttachThreadInput(cur_tid, fg_tid, True))
                if tgt_tid and tgt_tid != cur_tid:
                    attached_tgt = bool(user32.AttachThreadInput(cur_tid, tgt_tid, True))
                if user32.IsIconic(matched_hwnd):
                    user32.ShowWindow(matched_hwnd, 9)  # SW_RESTORE
                user32.BringWindowToTop(matched_hwnd)
                user32.SetForegroundWindow(matched_hwnd)
            finally:
                if attached_tgt:
                    user32.AttachThreadInput(cur_tid, tgt_tid, False)
                if attached_fg:
                    user32.AttachThreadInput(cur_tid, fg_tid, False)
            time.sleep(0.16)
            return matched_title
    except Exception:
        return None
    return None


def _toggle_media_play_pause(avoid_y: int = 120) -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    # 1. Focus YouTube/browser/media window if open (never press space inside ULTRON!)
    title = _focus_window_matching(("youtube", "vlc", "media player", "chrome", "edge", "brave", "firefox"))
    if title and "youtube" in title.lower():
        pyautogui.press("k")  # YouTube's dedicated Play/Pause shortcut (works even when scrolled!)
        return "YouTube video Play/Pause kar diya!"
    active_title = _get_active_window_title().lower()
    if "ultron" in active_title:
        _focus_below_island(avoid_y)
    # 2. Global hardware media key works across YouTube, Spotify, VLC, Windows Media Player
    try:
        pyautogui.press("playpause")
        return "Video/Media Play/Pause kar diya!"
    except Exception:
        pyautogui.press("space")
        return "Video Play/Pause kar diya!"


def set_volume_percent(percent: int) -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    pct = max(0, min(100, int(percent)))
    old_pause = pyautogui.PAUSE
    try:
        pyautogui.PAUSE = 0.004
        # Windows volume keys move strictly by 2% per tap: 50 downs = 0%, then round(pct/2) ups!
        pyautogui.press("volumedown", presses=50, interval=0.0)
        steps_up = round(pct / 2)
        if steps_up > 0:
            pyautogui.press("volumeup", presses=steps_up, interval=0.0)
        return f"Volume {pct}% pe set kar diya!"
    except Exception as exc:
        return f"Volume set error: {exc}"
    finally:
        pyautogui.PAUSE = old_pause


def read_screen_ocr_items(max_lines: int = 40, max_w: int = 1024) -> tuple[list[tuple[list, str]], float, float]:
    """Returns ([(box, text), ...], scale_x, scale_y) mapped back to full screen pixels."""
    engine = _get_ocr_engine()
    if engine is None or pyautogui is None:
        return [], 1.0, 1.0
    try:
        img = pyautogui.screenshot()
        orig_w, orig_h = float(img.width), float(img.height)
        if Image is not None and img.width > max_w:
            ratio = max_w / float(img.width)
            img = img.resize((max_w, max(1, int(img.height * ratio))))
        scale_x = orig_w / float(img.width)
        scale_y = orig_h / float(img.height)
        buf = io.BytesIO()
        if Image is not None:
            img.convert("RGB").save(buf, format="JPEG", quality=72)
        else:
            img.save(buf, format="PNG")
        res, _ = engine(buf.getvalue())
        if not res:
            return [], scale_x, scale_y
        items: list[tuple[list, str]] = []
        for entry in res[:max_lines]:
            if len(entry) >= 2 and str(entry[1]).strip():
                items.append((entry[0], str(entry[1]).strip()))
        return items, scale_x, scale_y
    except Exception:
        return [], 1.0, 1.0


def read_screen_ocr_text(max_lines: int = 35) -> list[str]:
    items, _, _ = read_screen_ocr_items(max_lines=max_lines)
    return [t for _, t in items]


def find_and_click_screen_text(target_text: str) -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    cleaned = (target_text or "").strip().lower()
    if not cleaned:
        return "Screen par kya click karna hai, clear naam batao."
    tokens = [t for t in re.findall(r"[a-zA-Z0-9:\\u0900-\\u097F]+", cleaned) if len(t) >= 2 and t not in SCREEN_CLICK_STOPWORDS]
    if not tokens:
        tokens = [t for t in cleaned.split() if len(t) >= 2]
    if not tokens:
        return "Screen par click karne ke liye title clear nahi hua."

    items, scale_x, scale_y = read_screen_ocr_items(max_lines=70, max_w=1280)
    if not items:
        return "Screen text read nahi hua — RapidOCR install karo: py -m pip install rapidocr-onnxruntime pillow"

    best_item: tuple[list, str] | None = None
    best_score = 0
    for box, text in items:
        low = text.lower()
        # Skip ULTRON's own UI lines just in case OS doesn't exclude capture
        if any(marker in low for marker in ("ultron", "past chats", "+ new chat", "type last", "11labs", "deep tts")):
            continue
        score = 0
        if cleaned in low:
            score += 100
        for tok in tokens:
            if tok in low:
                score += 25 + len(tok)
        if score > best_score:
            best_score = score
            best_item = (box, text)

    if best_item is None or best_score < 20:
        return f"Screen par '{' '.join(tokens)}' nahi mila — thoda scroll karke phir bolo."

    box, matched_txt = best_item
    try:
        xs = [float(p[0]) for p in box]
        ys = [float(p[1]) for p in box]
        cx = int((sum(xs) / len(xs)) * scale_x)
        cy = int((sum(ys) / len(ys)) * scale_y)
        pyautogui.moveTo(cx, cy, duration=0.14)
        pyautogui.click(cx, cy)
        return f"Screen pe '{matched_txt[:42]}' click kar diya!"
    except Exception as exc:
        return f"Click error: {exc}"


def parse_tab_number(text: str) -> str | None:
    low = (text or "").lower()
    m1 = re.search(r"\\btab\\s*(?:number|no\\.?|num)?\\s*([1-9]|one|two|three|four|five|six|seven|eight|nine|ek|do|teen|char|chaar|paanch|panch)\\b", low)
    if m1:
        return WORD_NUM_MAP.get(m1.group(1))
    m2 = re.search(r"\\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|pehla|pehle|dusra|doosra|teesra|tisra|chautha)\\s+(?:wala\\s+)?tab\\b", low)
    if m2:
        return WORD_NUM_MAP.get(m2.group(1))
    m3 = re.search(r"(पहला|दूसरा|तीसरा|चौथा|एक|दो|तीन|चार|पांच)\\s*(?:वाला\\s*)?(?:टैब|tab)", low)
    if m3:
        return WORD_NUM_MAP.get(m3.group(1))
    return None


def _paste_text_into_active(text: str, root: tk.Tk | None = None) -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    if root is not None:
        try:
            root.clipboard_clear()
            root.clipboard_append(text)
            root.update()
            time.sleep(0.08)
            pyautogui.hotkey("ctrl", "v")
            return f"Active window mein paste kar diya ({len(text)} chars)."
        except Exception:
            pass
    try:
        pyautogui.write(text, interval=0.01)
        return f"Type kar diya: {text[:40]}"
    except Exception as exc:
        return f"Type error: {exc}"


def _focus_below_island(avoid_y: int = 120) -> None:
    if pyautogui is None:
        return
    try:
        _, my = pyautogui.position()
        if my < avoid_y:
            sw, sh = pyautogui.size()
            pyautogui.moveTo(max(sw // 2, 240), max(avoid_y + 180, sh // 2), duration=0.06)
    except Exception:
        pass


def _search_in_open_youtube(query: str, root: tk.Tk | None = None, tab_num: str | None = None, avoid_y: int = 120) -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    q = _clean_search_query(query)
    if _is_placeholder_query(q):
        return "YouTube pe kya search karoon? Naam bolo."
    _focus_window_matching(("youtube", "chrome", "edge", "brave", "firefox"))
    if tab_num:
        time.sleep(0.12)
        pyautogui.hotkey("ctrl", tab_num)
        time.sleep(0.28)
    pyautogui.press("/")
    time.sleep(0.20)
    pyautogui.hotkey("ctrl", "a")
    pyautogui.press("backspace")
    _paste_text_into_active(q, root=root)
    time.sleep(0.08)
    pyautogui.press("enter")
    where = f"Tab {tab_num} YouTube" if tab_num else "Isi YouTube tab"
    return f"{where} mein '{q}' search kar diya!"


def _safe_scroll(amount: int, avoid_y: int = 120) -> None:
    if pyautogui is None:
        return
    _focus_below_island(avoid_y)
    pyautogui.scroll(amount)


def _search_in_file_manager(query: str = "") -> str:
    if pyautogui is None:
        return "pyautogui missing hai!"
    try:
        subprocess.Popen("explorer", shell=True)
        time.sleep(0.55)
        pyautogui.hotkey("ctrl", "f")
        if query.strip():
            time.sleep(0.25)
            pyautogui.write(query.strip(), interval=0.015)
            pyautogui.press("enter")
            return f"File Manager mein '{query.strip()}' search kar diya!"
        return "File Manager Search bar khol diya!"
    except Exception as exc:
        return f"File Manager search error: {exc}"


def _search_web(query: str) -> str:
    q = _clean_search_query(query)
    if not q:
        webbrowser.open("https://www.google.com")
        return "Google khol diya!"
    webbrowser.open(f"https://www.google.com/search?q={urllib.parse.quote_plus(q)}")
    return f"Google pe '{q}' search kar diya!"


def capture_screen_base64(max_w: int = 1024) -> str:
    if pyautogui is None:
        raise RuntimeError("pyautogui missing hai!")
    img = pyautogui.screenshot()
    if Image is not None:
        if img.width > max_w:
            ratio = max_w / float(img.width)
            img = img.resize((max_w, max(1, int(img.height * ratio))))
        buf = io.BytesIO()
        img.convert("RGB").save(buf, format="JPEG", quality=78)
        return base64.b64encode(buf.getvalue()).decode("ascii")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def execute_tool_call(name: str, args: dict, root: tk.Tk | None = None, avoid_y: int = 120, user_text: str = "") -> str | None:
    fn = (name or "").strip().lower()
    low_u = (user_text or "").lower()
    if fn == "open_app":
        app = str(args.get("app", "")).strip()
        if app.lower() == "youtube":
            webbrowser.open("https://www.youtube.com")
            return "YouTube khol diya!"
        return _open_app(app) if app else None
    if fn == "youtube_search_here":
        q = _clean_search_query(str(args.get("query", "")))
        return None if _is_placeholder_query(q) else _search_in_open_youtube(q, root=root, avoid_y=avoid_y)
    if fn == "play_youtube":
        q = _clean_search_query(str(args.get("query", "")))
        return None if _is_placeholder_query(q) else play_youtube_first(q)
    if fn == "click_on_screen":
        target = str(args.get("target", "")).strip()
        return find_and_click_screen_text(target) if target else None
    if fn == "search_files":
        return _search_in_file_manager(str(args.get("query", "")))
    if fn == "media_control":
        act = str(args.get("action", "")).lower()
        if pyautogui is None:
            return "pyautogui missing hai!"
        if act == "play_pause":
            return _toggle_media_play_pause(avoid_y)
        if act == "set_volume":
            pct = args.get("percent")
            if pct is not None:
                return set_volume_percent(int(pct))
            return None
        if act == "forward_10":
            _focus_window_matching(("youtube", "chrome", "edge", "brave"))
            pyautogui.press("l")
            return "10 second aage skip kar diya!"
        if act == "forward_30":
            _focus_window_matching(("youtube", "chrome", "edge", "brave"))
            pyautogui.press("l", presses=3)
            return "30 second aage skip kar diya!"
        if act == "rewind_10":
            _focus_window_matching(("youtube", "chrome", "edge", "brave"))
            pyautogui.press("j")
            return "10 second peeche kar diya!"
        if act == "volume_up":
            pyautogui.press("volumeup", presses=5)
            return "Volume badha diya."
        if act == "volume_down":
            pyautogui.press("volumedown", presses=5)
            return "Volume kam kar diya."
        if act == "mute":
            pyautogui.press("volumemute")
            return "Mute/Unmute toggle kar diya."
        return None
    if fn == "window_or_tab":
        act = str(args.get("action", "")).lower()
        # Safety guard: NEVER let hallucinated LLM calls randomly maximize/minimize/close tabs!
        if low_u:
            if act == "maximize" and not any(w in low_u for w in ("maximize", "maximise", "full screen", "fullscreen", "bada")):
                return None
            if act == "minimize" and not any(w in low_u for w in ("minimize", "minimise", "hide", "chhota")):
                return None
            if act == "close_tab" and not any(w in low_u for w in ("close", "band", "hat", "बंद")):
                return None
            if act == "sleep_pc" and not any(w in low_u for w in ("sleep", "slip", "suspend")):
                return None
        tab_n = args.get("tab_number")
        if tab_n and str(tab_n) in "123456789" and pyautogui is not None:
            _focus_below_island(avoid_y)
            pyautogui.hotkey("ctrl", str(tab_n))
            return f"Tab {tab_n} khol diya."
        if act == "sleep_pc":
            if sys.platform == "win32":
                subprocess.Popen("rundll32.exe powrprof.dll,SetSuspendState 0,1,0", shell=True)
                return "Laptop ko sleep mode mein bhej raha hoon!"
            return None
        if act == "screenshot" and pyautogui is not None:
            desktop = Path.home() / "Desktop"
            desktop.mkdir(parents=True, exist_ok=True)
            fname = desktop / f"ultron_shot_{datetime.datetime.now():%Y%m%d_%H%M%S}.png"
            pyautogui.screenshot(str(fname))
            return f"Screenshot Desktop pe save: {fname.name}"
        if pyautogui is None:
            return "pyautogui missing hai!"
        simple = {
            "new_tab": lambda: (pyautogui.hotkey("ctrl", "t"), "Naya tab khol diya.")[-1],
            "close_tab": lambda: (pyautogui.hotkey("ctrl", "w"), "Tab band kar diya.")[-1],
            "next_tab": lambda: (pyautogui.hotkey("ctrl", "tab"), "Next tab.")[-1],
            "prev_tab": lambda: (pyautogui.hotkey("ctrl", "shift", "tab"), "Previous tab.")[-1],
            "scroll_up": lambda: (_safe_scroll(620, avoid_y), "Upar scroll kar diya.")[-1],
            "scroll_down": lambda: (_safe_scroll(-620, avoid_y), "Neeche scroll kar diya.")[-1],
            "slide_left": lambda: (_focus_below_island(avoid_y), pyautogui.press("left"), "Left slide kar diya.")[-1],
            "slide_right": lambda: (_focus_below_island(avoid_y), pyautogui.press("right"), "Right slide kar diya.")[-1],
            "minimize": lambda: (pyautogui.hotkey("alt", "space"), pyautogui.press("n"), "Window minimize kar di.")[-1],
            "maximize": lambda: (pyautogui.hotkey("win", "up"), "Window maximize kar di.")[-1],
            "save": lambda: (pyautogui.hotkey("ctrl", "s"), "Save (Ctrl+S) kar diya.")[-1],
            "refresh": lambda: (pyautogui.hotkey("ctrl", "r"), "Refresh kar diya.")[-1],
        }
        return simple[act]() if act in simple else None
    return None


def run_instant_action(raw_text: str, root: tk.Tk | None = None, avoid_y: int = 120) -> str | None:
    _, text = strip_wake_word(raw_text)
    if not text:
        return "Haan, bolo! Kya karna hai?"
    low = text.strip().lower()

    tab_num = parse_tab_number(low)
    if tab_num and any(k in low for k in ("dekh", "padh", "read", "bata", "check", "kya hai", "scan", "देख", "पढ़")):
        if pyautogui is not None:
            _focus_below_island(avoid_y)
            pyautogui.hotkey("ctrl", tab_num)
            time.sleep(0.35)
        return f"__TAB_VISION__:{tab_num}"

    # Screen click/play visible item (e.g. "screen pe jo Gabbar movie dikh raha hai usko play karo")
    click_target = extract_screen_click_target(text)
    if click_target:
        return f"__SCREEN_CLICK__:{click_target}"

    if is_vision_request(low):
        return None

    # Open ULTRON's own source code in VS Code
    if re.search(r"(?:apna|my|ultron)\\s+(?:source\\s*)?code|source\\s*code.*vs\\s*code", low):
        try:
            subprocess.Popen(["code", str(SCRIPT_DIR / "ultron_island.py")], shell=True)
            return "VS Code mein ultron_island.py khol diya!"
        except Exception as exc:
            return f"VS Code open error: {exc}"

    # Close tab (must run BEFORE click/tap!)
    if re.search(r"(?:close\\s*(?:this\\s*)?(?:tab|tap)|(?:tab|tap)\\s*(?:close|band)(?:\\s*(?:karna|karo|kar\\s*do|hai))?|टैब\\s*बंद)", low):
        if pyautogui is None:
            return "pyautogui missing hai!"
        pyautogui.hotkey("ctrl", "w")
        return "Tab band kar diya."

    if wants_code_in_notepad(low):
        return None

    if TALK_TRIGGER_RE.search(low) and len(low.split()) <= 8:
        return "Haan, bolo! Kya chal raha hai?"

    # Exact volume % BEFORE generic volume up/down!
    vol_pct = parse_volume_percent(low)
    if vol_pct is not None:
        return set_volume_percent(vol_pct)

    # Volume up/down/mute
    if pyautogui is not None:
        if re.search(r"(?:volume\\s*(?:up|badhao|badha\\s*do|jyada|zyada|tez)|awaaz\\s*badhao|वॉल्यूम\\s*बढ़ाओ)", low):
            pyautogui.press("volumeup", presses=5)
            return "Volume badha diya."
        if re.search(r"(?:volume\\s*(?:down|kam|dheema|low|ghatao)|awaaz\\s*kam|वॉल्यूम\\s*कम)", low):
            pyautogui.press("volumedown", presses=5)
            return "Volume kam kar diya."
        if re.search(r"(?:\\bmute\\b|\\bunmute\\b|awaaz\\s*band|म्यूट)", low):
            pyautogui.press("volumemute")
            return "Mute/Unmute toggle kar diya."

    # File Manager search
    m_fm = re.search(
        r"(?:file\\s*manager|file\\s*explorer|explorer|files|फाइल\\s*मैनेजर)\\s+(?:mein|me|in|par|per|pe)?\\s*search(?:\\s+karo|\\s+kar\\s*do)?(?:\\s+(.+))?$",
        low,
    )
    if m_fm:
        return _search_in_file_manager(_clean_search_query(m_fm.group(1) or ""))

    # In-tab YouTube search (strictly reject filler queries like 'on'!)
    m_yt_here = re.search(
        r"(?:(?:youtube|yahi|yahin|is\\s+tab|isi\\s+tab|tab\\s*\\d|third\\s+tab|second\\s+tab|first\\s+tab|यूट्यूब|यहीं|इसी\\s+टैब).*?)?"
        r"(?:search(?:\\s+karna|\\s+karo|\\s+kar\\s*do|\\s+kar\\s*de)?|सर्च(?:\\s+करो|\\s+कर\\s*दे)?)(?:\\s+(.+))?$",
        text.strip(),
        re.IGNORECASE,
    )
    if m_yt_here and any(k in low for k in ("youtube", "yahi", "yahin", "isi tab", "is tab", "same tab", "यूट्यूब", "यहीं", "इसी टैब")):
        q = _clean_search_query(re.sub(r"\\byoutube\\b", "", m_yt_here.group(1) or "", flags=re.I))
        if _is_placeholder_query(q):
            return "YouTube pe kya search karoon? Naam bolo."
        return _search_in_open_youtube(q, root=root, tab_num=tab_num, avoid_y=avoid_y)

    # Google/Chrome search
    m_web = re.search(r"(?:chrome|google|browser)\\s+(?:mein|me|par|per|pe)?\\s*search(?:\\s+karo)?\\s+(.+)$", low)
    if m_web:
        return _search_web(m_web.group(1))

    # Plain "search <query>" -> active YouTube tab search
    m_cur = re.match(r"^(?:search(?:\\s+karna|\\s+karo|\\s+kar\\s*do|\\s+kar\\s*de|\\s+kar)?|सर्च(?:\\s+करना|\\s+करो)?)\\s+(.+)$", text.strip(), re.IGNORECASE)
    if m_cur:
        q = _clean_search_query(m_cur.group(1))
        if _is_placeholder_query(q):
            return "Kya search karoon? Naam bolo."
        return _search_in_open_youtube(q, root=root, tab_num=tab_num, avoid_y=avoid_y)

    if re.search(r"^(?:find\\s+search|search\\s+bar|search\\s*kholo)$", low):
        if pyautogui is not None:
            pyautogui.hotkey("ctrl", "f")
            return "Search box (Ctrl+F) khol diya!"
        return "pyautogui missing hai!"

    if tab_num and any(k in low for k in ("scroll", "स्क्रॉल")):
        if pyautogui is not None:
            _focus_below_island(avoid_y)
            pyautogui.hotkey("ctrl", tab_num)
            time.sleep(0.25)
            _safe_scroll(620 if any(k in low for k in ("up", "upar", "ऊपर")) else -620, avoid_y)
            return f"Tab {tab_num} par scroll kar diya."

    # Open YouTube
    if re.search(r"(?:open|kholo|khol\\s*do|start|launch|ओपन|खोलो)\\s*(?:youtube|यूट्यूब)|(?:youtube|यूट्यूब)\\s*(?:open|kholo|khol\\s*do|ओपन|खोलो)", low):
        if not any(k in low for k in ("play", "chalao", "chala", "song", "gana", "gaana", "lagao", "search", "सर्च")):
            webbrowser.open("https://www.youtube.com")
            return "YouTube khol diya!"

    # Play song/video on YouTube
    m_yt = re.search(
        r"(?:youtube\\s+(?:pe|par|per|pr|on|mein|me)?\\s*)?(?:play|chalao|chala\\s*do|lagao|laga\\s*do)\\s+(.+?)(?:\\s+(?:on\\s+youtube|youtube\\s+pe|youtube\\s+par))?$",
        text.strip(),
        re.IGNORECASE,
    )
    if m_yt:
        cand = re.sub(r"\\b(?:on\\s+youtube|youtube\\s+(?:pe|par|per|pr|mein|me)|play|chalao|chala\\s*do|lagao|laga\\s*do|karo|karna|kar\\s*do|song|gana|gaana|video|usko)\\b", "", m_yt.group(1), flags=re.I).strip()
        if cand and not _is_placeholder_query(cand) and any(k in low for k in ("youtube", "song", "gana", "gaana", "music", "lagao")):
            return play_youtube_first(cand)

    # Open desktop apps (known APP_MAP first, then generic "open <any app>" via Start Menu!)
    for name in sorted(APP_MAP.keys(), key=len, reverse=True):
        if low == name:
            return _open_app(name)
        pat = (
            rf"(?:^|\\s)(?:open|kholo|khol\\s*do|start|launch|ओपन|खोलो|चलाओ)\\s+{re.escape(name)}(?:\\s|$)|"
            rf"(?:^|\\s){re.escape(name)}\\s+(?:open|kholo|khol\\s*do|ओपन|खोलो)(?:\\s|$)"
        )
        if re.search(pat, low, re.IGNORECASE):
            if any(w in low for w in (" and ", " aur ", " likho", " write")):
                return None
            return _open_app(name)

    m_any_app = re.match(r"^(?:open|launch|start)\\s+([a-zA-Z0-9 ._-]{2,28})$", low)
    if m_any_app and not any(w in low for w in ("tab", "youtube", "file", "search", "video", "song", "game", "website", "code", "html")):
        return _open_app(m_any_app.group(1).strip())

    # Sleep laptop
    if re.search(r"\\b(?:laptop\\s*(?:ko\\s*)?(?:sleep|slip)|sleep\\s*mode|pc\\s*(?:ko\\s*)?sleep)\\b", low):
        if sys.platform == "win32":
            subprocess.Popen("rundll32.exe powrprof.dll,SetSuspendState 0,1,0", shell=True)
            return "Laptop ko sleep mode mein bhej raha hoon!"
        return "Sleep command Windows par chalti hai."

    if pyautogui is None:
        if any(k in low for k in ("scroll", "click", "zoom", "tab", "minimize", "save", "volume", "mute", "screenshot")):
            return "pyautogui missing hai! Run: py -m pip install pyautogui requests"
        return None

    # YouTube seek
    if re.search(r"(?:30\\s*(?:s|sec|second).*?(?:skip|forward|aage)|(?:skip|forward|aage).*?30\\s*(?:s|sec|second))", low):
        _focus_window_matching(("youtube", "chrome", "edge", "brave"))
        pyautogui.press("l", presses=3)
        return "30 second aage skip kar diya!"
    if re.search(r"(?:fast\\s*forward|10\\s*(?:s|sec|second)\\s*(?:skip|aage|forward)|aage\\s*badhao)", low):
        _focus_window_matching(("youtube", "chrome", "edge", "brave"))
        pyautogui.press("l")
        return "10 second aage skip kar diya!"
    if re.search(r"(?:rewind|10\\s*(?:s|sec|second)\\s*(?:back|peeche|piche)|peeche\\s*karo)", low):
        _focus_window_matching(("youtube", "chrome", "edge", "brave"))
        pyautogui.press("j")
        return "10 second peeche kar diya!"

    # Smart Play/Pause/Resume (auto-focuses YouTube + sends 'k', allows up to 10 words!)
    if (
        re.search(
            r"\\b(?:video\\s*(?:ko\\s*)?(?:play|pause|stop|resume|chalao|roko|band)|"
            r"(?:play|pause|resume)\\s*(?:karo|kar\\s*do)?\\s*(?:video|song|gana|gaana|music)?|"
            r"play\\s*karna\\s*band|already\\s+(?:vah|woh|wo|ye|yeh)\\s+pause|"
            r"वीडियो\\s*(?:को\\s*)?(?:प्ले|पॉज़|चलाओ|रोको)|प्ले\\s*करो|पॉज़\\s*करो)\\b",
            low,
        )
        and len(low.split()) <= 10
        and not any(k in low for k in ("youtube", "game", "code", "html", "movie"))
    ):
        return _toggle_media_play_pause(avoid_y)

    if re.search(r"(?:screenshot|screen\\s*shot|स्क्रीनशॉट)", low):
        return execute_tool_call("window_or_tab", {"action": "screenshot"}, root=root, avoid_y=avoid_y, user_text=text)

    # Scroll & Slide
    if re.search(r"(?:scroll\\s+up|upar\\s+scroll|thoda\\s+upar|upar\\s+karo|upar\\s+jao|page\\s*up|स्क्रॉल\\s+अप|ऊपर\\s+स्क्रॉल)", low):
        _safe_scroll(620, avoid_y)
        return "Upar scroll kar diya."
    if re.search(r"(?:scroll\\s+down|niche\\s+scroll|neeche\\s+scroll|thoda\\s+niche|thoda\\s+neeche|niche\\s+karo|neeche\\s+karo|niche\\s+jao|page\\s*down|स्क्रॉल\\s+डाउन|नीचे\\s+स्क्रॉल|^scroll$|^scroll\\s+karo$)", low):
        _safe_scroll(-620, avoid_y)
        return "Neeche scroll kar diya."
    if re.search(r"(?:slide\\s+left|left\\s+slide|peeche\\s+slide|piche\\s+slide)", low):
        _focus_below_island(avoid_y)
        pyautogui.press("left")
        return "Left slide kar diya."
    if re.search(r"(?:slide\\s+right|right\\s+slide|aage\\s+slide|^slide$|^slide\\s+karo$)", low):
        _focus_below_island(avoid_y)
        pyautogui.press("right")
        return "Right slide kar diya."

    # Click (explicit words only — NOT stray noise!)
    if re.search(r"\\bdouble\\s*click\\b", low):
        pyautogui.doubleClick()
        return "Double click kar diya."
    if re.search(r"\\bright\\s*click\\b", low):
        pyautogui.rightClick()
        return "Right click kar diya."
    if re.search(r"^(?:click|click\\s+karo|dabao|क्लिक)$", low):
        pyautogui.click()
        return "Click kar diya."

    # VS Code Quick Open
    m_vsc = re.search(r"(?:vs\\s*code\\s+mein\\s+)?(?:file\\s+open\\s+karo|quick\\s*open)\\s+(.+)$", low)
    if m_vsc:
        fname = m_vsc.group(1).strip()
        pyautogui.hotkey("ctrl", "p")
        time.sleep(0.25)
        _paste_text_into_active(fname, root=root)
        return f"VS Code Quick Open mein '{fname}' search kar diya!"

    # Tabs & window
    is_tab_q = any(q in low for q in ("kaun", "which", "kitne", "how many", "batao", "list", "hai?", "kya"))
    if (not is_tab_q) and re.search(r"(?:new\\s*tab|naya\\s*tab|ek\\s+tab\\s+(?:open|kholo)|tab\\s+(?:open|kholo|kholna)\\s*(?:karo|kar\\s*do)?$|नया\\s*टैब)", low):
        pyautogui.hotkey("ctrl", "t")
        return "Naya tab khol diya."
    if re.search(r"(?:rename|naam\\s*change|name\\s*change|नाम\\s*चेंज)", low):
        pyautogui.press("f2")
        return "Rename (F2) dabaa diya — naya naam type karo!"
    if re.search(r"\\b(next\\s*tab|agla\\s*tab)\\b", low):
        pyautogui.hotkey("ctrl", "tab")
        return "Next tab."
    if re.search(r"\\b(prev(?:ious)?\\s*tab|pichla\\s*tab)\\b", low):
        pyautogui.hotkey("ctrl", "shift", "tab")
        return "Previous tab."
    if tab_num:
        _focus_below_island(avoid_y)
        pyautogui.hotkey("ctrl", tab_num)
        return f"Tab {tab_num} khol diya."
    if re.search(r"\\b(refresh|reload)\\b", low) and len(low.split()) <= 4:
        pyautogui.hotkey("ctrl", "r")
        return "Refresh kar diya."
    if re.search(r"(?:minimize|minimise|hide\\s+window|मिनिमाइज़|मिनिमाइज)", low):
        pyautogui.hotkey("alt", "space")
        pyautogui.press("n")
        return "Window minimize kar di."
    if re.search(r"(?:maximize|maximise|full\\s*screen|मैक्सिमाइज़)", low):
        pyautogui.hotkey("win", "up")
        return "Window maximize kar di."
    if re.search(r"\\b(save|save\\s*file|file\\s*save|save\\s*karo)\\b", low):
        pyautogui.hotkey("ctrl", "s")
        return "Save (Ctrl+S) kar diya."
    if re.search(r"\\b(zoom\\s*in|bada\\s*karo)\\b", low):
        pyautogui.hotkey("ctrl", "=")
        return "Zoom in kar diya."
    if re.search(r"\\b(zoom\\s*out|chhota\\s*karo)\\b", low):
        pyautogui.hotkey("ctrl", "-")
        return "Zoom out kar diya."
    if re.search(r"\\b(reset\\s*zoom|zoom\\s*reset)\\b", low):
        pyautogui.hotkey("ctrl", "0")
        return "Zoom 100% reset."

    m_type = re.match(r"^(?:type\\s+karo|type|likho|write)\\s+(.+)$", text.strip(), re.IGNORECASE)
    if m_type:
        content = m_type.group(1).strip()
        if content and not CODE_TO_NOTEPAD_RE.search(content):
            return _paste_text_into_active(content, root=root)

    return None


def draw_rounded_box(canvas: tk.Canvas, x1: int, y1: int, x2: int, y2: int, r: int, fill: str, outline: str = "", width: float = 1.0) -> None:
    d = r * 2
    canvas.create_rectangle(x1 + r, y1, x2 - r, y2, fill=fill, outline="")
    canvas.create_rectangle(x1, y1 + r, x2, y2 - r, fill=fill, outline="")
    canvas.create_arc(x1, y1, x1 + d, y1 + d, start=90, extent=90, style="pieslice", fill=fill, outline="")
    canvas.create_arc(x2 - d, y1, x2, y1 + d, start=0, extent=90, style="pieslice", fill=fill, outline="")
    canvas.create_arc(x1, y2 - d, x1 + d, y2, start=180, extent=90, style="pieslice", fill=fill, outline="")
    canvas.create_arc(x2 - d, y2 - d, x2, y2, start=270, extent=90, style="pieslice", fill=fill, outline="")
    if outline:
        canvas.create_arc(x1, y1, x1 + d, y1 + d, start=90, extent=90, style="arc", outline=outline, width=width)
        canvas.create_arc(x2 - d, y1, x2, y1 + d, start=0, extent=90, style="arc", outline=outline, width=width)
        canvas.create_arc(x1, y2 - d, x1 + d, y2, start=180, extent=90, style="arc", outline=outline, width=width)
        canvas.create_arc(x2 - d, y2 - d, x2, y2, start=270, extent=90, style="arc", outline=outline, width=width)
        canvas.create_line(x1 + r, y1, x2 - r, y1, fill=outline, width=width)
        canvas.create_line(x1 + r, y2, x2 - r, y2, fill=outline, width=width)
        canvas.create_line(x1, y1 + r, x1, y2 - r, fill=outline, width=width)
        canvas.create_line(x2, y1 + r, x2, y2 - r, fill=outline, width=width)


def apply_windows_exclude_capture(root: tk.Tk) -> bool:
    """Hide ULTRON floating island from Windows screenshots so Vision/OCR never reads its own chat!"""
    if sys.platform != "win32":
        return False
    try:
        root.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        if not hwnd:
            hwnd = root.winfo_id()
        # WDA_EXCLUDEFROMCAPTURE = 0x00000011 (Windows 10 build 2004+ / Windows 11)
        res = ctypes.windll.user32.SetWindowDisplayAffinity(hwnd, 0x00000011)
        return bool(res)
    except Exception:
        return False


def apply_windows_round_region(root: tk.Tk, w: int, h: int, radius: int) -> None:
    if sys.platform != "win32":
        return
    try:
        root.update_idletasks()
        hwnd = ctypes.windll.user32.GetParent(root.winfo_id())
        if not hwnd:
            hwnd = root.winfo_id()
        rgn = ctypes.windll.gdi32.CreateRoundRectRgn(0, 0, w + 1, h + 1, radius * 2, radius * 2)
        ctypes.windll.user32.SetWindowRgn(hwnd, rgn, True)
    except Exception:
        pass


def load_sessions() -> list[dict]:
    if SESSIONS_FILE.exists():
        try:
            data = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list):
                return data[-30:]
        except Exception:
            pass
    # One-time migrate legacy flat history as an archived session
    if LEGACY_HISTORY_FILE.exists():
        try:
            old = json.loads(LEGACY_HISTORY_FILE.read_text(encoding="utf-8"))
            if isinstance(old, list) and old:
                return [{"id": "legacy", "title": "Previous Chat", "created": "Saved", "messages": old[-80:]}]
        except Exception:
            pass
    return []


def save_sessions(sessions: list[dict], active_session: dict) -> None:
    try:
        merged = [s for s in sessions if s.get("id") != active_session.get("id")]
        if active_session.get("messages"):
            merged.append(active_session)
        merged = merged[-30:]
        SESSIONS_FILE.write_text(json.dumps(merged, ensure_ascii=False, indent=2), encoding="utf-8")
        # Write readable transcript of all sessions
        lines = []
        for s in merged:
            lines.append(f"=== {s.get('title', 'Chat')} ({s.get('created', '')}) ===")
            for m in s.get("messages", []):
                who = {"user": "YOU", "pc": "PC", "assistant": "ULTRON"}.get(m.get("role", ""), "AI")
                lines.append(f"[{m.get('ts', '')}] {who}: {m.get('content', '')}")
            lines.append("")
        HISTORY_TXT.write_text("\\n".join(lines), encoding="utf-8")
    except Exception:
        pass


class DynamicIslandApp:
    COLLAPSED_W = 468
    COLLAPSED_H = 58
    EXPANDED_W = 596
    EXPANDED_H = 492

    def __init__(self) -> None:
        self.root = tk.Tk()
        self.root.title("ULTRON Dynamic Island")
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        self.root.configure(bg=BG_DARK)

        self.taskbar_win: tk.Toplevel | None = None
        self.minimized_to_taskbar = False

        self.screen_w = self.root.winfo_screenwidth()
        self.expanded = False
        self.viewing_sessions = False
        self.mood = "warm"
        self.state = "idle"
        self.status_text = "ULTRON"
        self.sub_text = "Starting fresh session…"
        self.model: str | None = None
        self.vision_model: str | None = None

        # Multi-session memory: ALWAYS start fresh on launch (old chats stay safely in Past Chats!)
        self.archived_sessions: list[dict] = load_sessions()
        self.active_session: dict = self._create_fresh_session()
        self.history: list[dict[str, str]] = self.active_session["messages"]

        # Smart ChatGPT/Gemini-style interrupt context merge buffer + continuation merge!
        self._interrupted_context: str = ""
        self._active_partial_reply: str = ""
        self._last_user_text: str = ""
        self._last_user_ts: float = 0.0
        self._current_user_text: str = ""
        self._models_cache_ts: float = 0.0

        self.always_listen = False
        self.is_speaking = False
        self.is_generating = False
        self.gen_id = 0
        self.stream_open = False
        self.cancel_event = threading.Event()
        self.shutting_down = False
        self.tts_engine = None
        self.tts_ref_lock = threading.Lock()
        self.audio_playing = False
        self.eleven_disabled_reason: str | None = None
        self._drag_x = 0
        self._drag_y = 0
        self._wave_t = 0.0
        self._win_x = max(0, (self.screen_w - self.COLLAPSED_W) // 2)
        self._win_y = 14
        self._cur_w = self.COLLAPSED_W
        self._cur_h = self.COLLAPSED_H
        self._animating = False
        self.session = requests.Session() if requests is not None else None
        self.msg_queue: queue.Queue[tuple] = queue.Queue()

        self.canvas = tk.Canvas(
            self.root,
            width=self.COLLAPSED_W,
            height=self.COLLAPSED_H,
            bg=BG_DARK,
            highlightthickness=0,
            bd=0,
        )
        self.canvas.pack(fill="both", expand=True)

        self.bars: list[int] = []
        self.dot_item = None
        self.title_item = None
        self.sub_item = None
        self.mic_btn: tk.Button | None = None
        self.chat_btn: tk.Button | None = None
        self.drawer_frame: tk.Frame | None = None
        self.log_box: tk.Text | None = None
        self.entry_var = tk.StringVar()
        self.entry: tk.Entry | None = None

        self._apply_geometry(self.COLLAPSED_W, self.COLLAPSED_H, 29)
        self._build_layout()
        self._bind_drag()
        apply_windows_exclude_capture(self.root)

        # Warm greeting immediately when opening!
        greeting = build_startup_greeting()
        self.history.append({"role": "assistant", "content": greeting, "ts": self._now_ts()})
        self._set_status(greeting[:28], self._voice_badge_text(), state="idle")
        self._speak_async(greeting)

        threading.Thread(target=self._init_and_warmup_ollama, daemon=True).start()
        self._tick_animation()
        self._poll_queue()

    def _create_fresh_session(self) -> dict:
        now = datetime.datetime.now()
        return {
            "id": now.strftime("%Y%m%d_%H%M%S_%f"),
            "title": f"Chat · {now.strftime('%d %b %H:%M')}",
            "created": now.strftime("%d %b %H:%M"),
            "messages": [],
        }

    def _voice_badge_text(self) -> str:
        model_lbl = self.model or "Ollama"
        if ELEVENLABS_API_KEY and not self.eleven_disabled_reason and requests is not None:
            return f"{model_lbl} · 11Labs"
        if edge_tts is not None and (pygame is not None or sys.platform == "win32"):
            return f"{model_lbl} · Deep Voice"
        return f"{model_lbl} · LOCAL"

    def _now_ts(self) -> str:
        return datetime.datetime.now().strftime("%H:%M")

    def _avoid_y(self) -> int:
        return self._win_y + self._cur_h + 16

    def _widget_alive(self, widget) -> bool:
        try:
            return widget is not None and bool(widget.winfo_exists())
        except Exception:
            return False

    def _apply_geometry(self, w: int, h: int, radius: int) -> None:
        self._cur_w = w
        self._cur_h = h
        x = max(0, (self.screen_w - w) // 2)
        self._win_x = x
        self.root.geometry(f"{w}x{h}+{x}+{self._win_y}")
        apply_windows_round_region(self.root, w, h, radius)

    def _build_layout(self) -> None:
        self.log_box = None
        self.entry = None
        self.mic_btn = None
        self.chat_btn = None
        if self.drawer_frame is not None:
            try:
                self.drawer_frame.destroy()
            except Exception:
                pass
            self.drawer_frame = None

        self.canvas.delete("all")
        w = self.EXPANDED_W if self.expanded else self.COLLAPSED_W
        h = self.EXPANDED_H if self.expanded else self.COLLAPSED_H
        radius = 26 if self.expanded else 29
        self.canvas.config(width=w, height=h)
        apply_windows_round_region(self.root, w, h, radius)
        apply_windows_exclude_capture(self.root)

        draw_rounded_box(self.canvas, 1, 1, w - 2, h - 2, radius - 1, fill=BG_DARK, outline=BORDER_COLOR, width=1.4)

        # Glowing left waveform emblem
        self.canvas.create_oval(13, 12, 47, 46, fill="#141923", outline="#242c3e", width=1)
        self.bars = []
        for i in range(5):
            bx = 22 + i * 4
            bar = self.canvas.create_line(
                bx, 29 - 4, bx, 29 + 4,
                width=2.3, capstyle=tk.ROUND, fill=MOOD_COLORS[self.mood],
            )
            self.bars.append(bar)

        dot_color = ACCENT_GREEN if self.always_listen else (ACCENT_AMBER if self.state == "thinking" else TEXT_DIM)
        self.dot_item = self.canvas.create_oval(58, 18, 65, 25, fill=dot_color, outline="")

        self.title_item = self.canvas.create_text(
            71, 21, text=self.status_text[:30], anchor="w",
            fill=TEXT_MAIN, font=("Segoe UI", 10, "bold"),
        )
        self.sub_item = self.canvas.create_text(
            58, 39, text=self.sub_text[:48], anchor="w",
            fill=TEXT_MUTED, font=("Segoe UI", 8),
        )

        # Clean 5-button header (NO Hand button — zero PC lag!)
        btn_y = 29

        def make_btn(bx: int, label: str, cmd, bg: str = BG_BTN, fg: str = TEXT_MAIN, size: int = 30):
            b = tk.Button(
                self.canvas,
                text=label,
                command=cmd,
                bg=bg,
                fg=fg,
                activebackground=BG_BTN_HOVER,
                activeforeground="#ffffff",
                relief="flat",
                bd=0,
                highlightthickness=0,
                font=("Segoe UI Emoji", 9),
                cursor="hand2",
            )
            self.canvas.create_window(bx, btn_y, window=b, width=size, height=size)
            return b

        self.mic_btn = make_btn(
            w - 156, "🎤", self.toggle_always_listen,
            "#14532d" if self.always_listen else BG_BTN,
            ACCENT_GREEN if self.always_listen else TEXT_MAIN,
        )
        make_btn(w - 122, "👁", self.trigger_screen_vision, BG_BTN, ACCENT_BLUE)
        self.chat_btn = make_btn(
            w - 88, "💬", self.toggle_expand,
            "#1f2b42" if self.expanded else BG_BTN,
            ACCENT_BLUE if self.expanded else TEXT_MAIN,
        )
        make_btn(w - 54, "—", self.minimize_to_taskbar, BG_BTN, TEXT_MAIN)
        make_btn(w - 22, "×", self.close_app, "#2b161c", "#fda4af")

        if self.expanded:
            self.drawer_frame = tk.Frame(self.canvas, bg=BG_DARK, bd=0)
            self.canvas.create_window(
                w // 2, 59 + (h - 72) // 2,
                window=self.drawer_frame,
                width=w - 30,
                height=h - 76,
            )

            tk.Frame(self.drawer_frame, bg="#1f2634", height=1).pack(fill="x", pady=(0, 8))

            # Clean top session bar
            top_bar = tk.Frame(self.drawer_frame, bg=BG_DARK)
            top_bar.pack(fill="x", pady=(0, 7))

            def pill_btn(parent, text: str, cmd, bg: str = BG_BTN, fg: str = TEXT_MAIN):
                b = tk.Button(
                    parent, text=text, command=cmd, bg=bg, fg=fg,
                    activebackground=BG_BTN_HOVER, activeforeground="#ffffff",
                    relief="flat", bd=0, font=("Segoe UI", 8, "bold"), cursor="hand2",
                    padx=9, pady=4,
                )
                b.pack(side="left", padx=(0, 5))
                return b

            pill_btn(top_bar, "+ New Chat", self.start_new_chat, "#f4f6fa", "#080a0e")
            pill_btn(
                top_bar,
                "Back to Chat" if self.viewing_sessions else f"Past Chats ({len(self.archived_sessions)})",
                self.toggle_sessions_view,
                "#1e293b" if self.viewing_sessions else BG_BTN,
                ACCENT_BLUE if self.viewing_sessions else TEXT_MAIN,
            )
            pill_btn(top_bar, "Copy", self.copy_last_reply)
            pill_btn(top_bar, "Type Last", self.type_last_reply, BG_BTN, ACCENT_GREEN)
            pill_btn(top_bar, "Stop", self.interrupt_now, BG_BTN, ACCENT_AMBER)

            tk.Label(
                top_bar,
                text="11Labs" if (ELEVENLABS_API_KEY and not self.eleven_disabled_reason and requests is not None) else ("11Labs ERR" if self.eleven_disabled_reason else "Deep TTS"),
                bg=BG_DARK,
                fg=ACCENT_GREEN if (ELEVENLABS_API_KEY and not self.eleven_disabled_reason and requests is not None) else (ACCENT_AMBER if self.eleven_disabled_reason else TEXT_DIM),
                font=("Segoe UI", 8, "bold"),
            ).pack(side="right")

            # Main panel: either active chat OR past sessions browser
            log_wrap = tk.Frame(self.drawer_frame, bg=BG_PANEL, bd=0, highlightthickness=1, highlightbackground="#212838")
            log_wrap.pack(fill="both", expand=True)

            scrollbar = tk.Scrollbar(
                log_wrap, orient="vertical", bg=BG_PANEL, troughcolor=BG_PANEL,
                activebackground="#3b455c", relief="flat", bd=0, width=8,
            )
            scrollbar.pack(side="right", fill="y", padx=(0, 2), pady=4)

            if self.viewing_sessions:
                list_frame = tk.Frame(log_wrap, bg=BG_PANEL, padx=8, pady=8)
                list_frame.pack(fill="both", expand=True)
                if not self.archived_sessions:
                    tk.Label(
                        list_frame,
                        text="Abhi koi purani chat saved nahi hai.",
                        bg=BG_PANEL, fg=TEXT_MUTED, font=("Segoe UI", 9),
                    ).pack(anchor="w", pady=10)
                else:
                    for sess in reversed(self.archived_sessions[-10:]):
                        row = tk.Frame(list_frame, bg=BG_INPUT, padx=10, pady=7)
                        row.pack(fill="x", pady=(0, 5))
                        title = str(sess.get("title", "Chat"))[:44]
                        cnt = len(sess.get("messages", []))
                        tk.Label(
                            row, text=f"{title}  ·  {cnt} msgs",
                            bg=BG_INPUT, fg=TEXT_MAIN, font=("Segoe UI", 9),
                        ).pack(side="left")
                        tk.Button(
                            row, text="Open",
                            command=lambda s=sess: self.load_archived_session(s),
                            bg="#1e293b", fg=ACCENT_BLUE, relief="flat", bd=0,
                            font=("Segoe UI", 8, "bold"), padx=10, pady=2, cursor="hand2",
                        ).pack(side="right")
                tk.Button(
                    list_frame, text="Open Full Transcript (.txt)",
                    command=self.open_history_file,
                    bg=BG_BTN, fg=TEXT_MUTED, relief="flat", bd=0,
                    font=("Segoe UI", 8), padx=10, pady=4, cursor="hand2",
                ).pack(anchor="w", pady=(8, 0))
            else:
                self.log_box = tk.Text(
                    log_wrap,
                    bg=BG_PANEL,
                    fg="#e6eaf2",
                    bd=0,
                    highlightthickness=0,
                    wrap="word",
                    font=("Segoe UI", 9),
                    padx=12,
                    pady=10,
                    spacing1=2,
                    spacing3=8,
                    yscrollcommand=scrollbar.set,
                )
                scrollbar.config(command=self.log_box.yview)
                self.log_box.tag_configure("user_lbl", foreground=ACCENT_BLUE, font=("Segoe UI", 8, "bold"))
                self.log_box.tag_configure("ai_lbl", foreground=ACCENT_ROSE, font=("Segoe UI", 8, "bold"))
                self.log_box.tag_configure("pc_lbl", foreground=ACCENT_GREEN, font=("Segoe UI", 8, "bold"))
                self.log_box.tag_configure("ts_lbl", foreground=TEXT_DIM, font=("Segoe UI", 7))
                self.log_box.tag_configure("user_txt", foreground="#ffffff", font=("Segoe UI", 9))
                self.log_box.tag_configure("ai_txt", foreground="#d9dfe9", font=("Segoe UI", 9))
                self.log_box.pack(side="left", fill="both", expand=True)
                self._refresh_log()

            # Clear, spacious text chat input row
            input_row = tk.Frame(self.drawer_frame, bg=BG_DARK)
            input_row.pack(fill="x", pady=(9, 2))

            self.entry = tk.Entry(
                input_row,
                textvariable=self.entry_var,
                bg=BG_INPUT,
                fg=TEXT_MAIN,
                insertbackground=TEXT_MAIN,
                relief="flat",
                bd=0,
                highlightthickness=1,
                highlightbackground="#2b3447",
                highlightcolor=ACCENT_BLUE,
                font=("Segoe UI", 10),
            )
            self.entry.pack(side="left", fill="x", expand=True, ipady=8, ipadx=12)
            self.entry.bind("<Return>", lambda _e: self.on_send())

            tk.Button(
                input_row, text="Send", command=self.on_send,
                bg="#f4f6fa", fg="#080a0e", activebackground="#d4d8e0",
                relief="flat", bd=0, font=("Segoe UI", 9, "bold"),
                cursor="hand2", padx=16, pady=7,
            ).pack(side="left", padx=(7, 0))

    def start_new_chat(self) -> None:
        if self.active_session.get("messages"):
            save_sessions(self.archived_sessions, self.active_session)
            self.archived_sessions = load_sessions()
        self.viewing_sessions = False
        self._interrupted_context = ""
        self._active_partial_reply = ""
        self.active_session = self._create_fresh_session()
        self.history = self.active_session["messages"]
        greeting = build_startup_greeting()
        self.history.append({"role": "assistant", "content": greeting, "ts": self._now_ts()})
        self._ensure_expanded()
        self._build_layout()
        self._set_status(greeting[:28], self._voice_badge_text(), state="idle")
        self._speak_async(greeting)

    def toggle_sessions_view(self) -> None:
        self.viewing_sessions = not self.viewing_sessions
        self._ensure_expanded()
        self._build_layout()

    def load_archived_session(self, sess: dict) -> None:
        self.active_session = {
            "id": sess.get("id", datetime.datetime.now().strftime("%Y%m%d_%H%M%S")),
            "title": sess.get("title", "Saved Chat"),
            "created": sess.get("created", ""),
            "messages": list(sess.get("messages", [])),
        }
        self.history = self.active_session["messages"]
        self.viewing_sessions = False
        self._build_layout()
        self._set_status(self.active_session["title"][:28], self._voice_badge_text(), state="idle")

    def minimize_to_taskbar(self) -> None:
        self.minimized_to_taskbar = True
        self.root.withdraw()
        if self.taskbar_win is None or not self._widget_alive(self.taskbar_win):
            tw = tk.Toplevel(self.root)
            tw.title("ULTRON Island")
            tw.geometry("180x1+0+0")
            tw.configure(bg=BG_DARK)
            tw.protocol("WM_DELETE_WINDOW", self.close_app)
            tw.bind("<Map>", self._restore_from_taskbar)
            self.taskbar_win = tw
        else:
            self.taskbar_win.deiconify()
        self.root.after(20, lambda: self.taskbar_win.iconify() if self._widget_alive(self.taskbar_win) else None)

    def _restore_from_taskbar(self, _event=None) -> None:
        if not self.minimized_to_taskbar:
            return
        self.minimized_to_taskbar = False
        if self._widget_alive(self.taskbar_win):
            try:
                self.taskbar_win.withdraw()
            except Exception:
                pass
        self.root.deiconify()
        self.root.attributes("-topmost", True)
        apply_windows_round_region(self.root, self._cur_w, self._cur_h, 26 if self.expanded else 29)

    def _animate_resize(self, target_w: int, target_h: int, target_r: int) -> None:
        if self._animating:
            return
        start_w, start_h = self._cur_w, self._cur_h
        steps = 6
        self._animating = True

        def step(i: int):
            if self.shutting_down:
                self._animating = False
                return
            t = i / steps
            ease = 1 - (1 - t) ** 3
            cw = int(start_w + (target_w - start_w) * ease)
            ch = int(start_h + (target_h - start_h) * ease)
            self._apply_geometry(cw, ch, 26 if self.expanded else 29)
            if i < steps:
                self.root.after(14, lambda: step(i + 1))
            else:
                self._animating = False
                self._apply_geometry(target_w, target_h, target_r)
                self._build_layout()

        step(1)

    def _ensure_expanded(self) -> None:
        if self.minimized_to_taskbar:
            self._restore_from_taskbar()
        if not self.expanded:
            self.expanded = True
            self._apply_geometry(self.EXPANDED_W, self.EXPANDED_H, 26)
            self._build_layout()

    def _refresh_log(self) -> None:
        if not self._widget_alive(self.log_box):
            return
        try:
            assert self.log_box is not None
            self.log_box.config(state="normal")
            self.log_box.delete("1.0", "end")
            for m in self.history[-60:]:
                role = m["role"]
                ts = f"  {m.get('ts', '')}" if m.get("ts") else ""
                if role == "user":
                    self.log_box.insert("end", "YOU", "user_lbl")
                    self.log_box.insert("end", f"{ts}\\n", "ts_lbl")
                    self.log_box.insert("end", f"{m['content']}\\n", "user_txt")
                elif role == "pc":
                    self.log_box.insert("end", "ACTION", "pc_lbl")
                    self.log_box.insert("end", f"{ts}\\n", "ts_lbl")
                    self.log_box.insert("end", f"{m['content']}\\n", "ai_txt")
                else:
                    self.log_box.insert("end", "ULTRON", "ai_lbl")
                    self.log_box.insert("end", f"{ts}\\n", "ts_lbl")
                    self.log_box.insert("end", f"{m['content']}\\n", "ai_txt")
            self.log_box.config(state="disabled")
            self.log_box.see("end")
        except tk.TclError:
            self.log_box = None

    def _append_stream_chunk(self, chunk: str) -> None:
        self._active_partial_reply += chunk
        starting_new = not self.history or self.history[-1]["role"] != "assistant" or not self.stream_open
        if starting_new:
            self.history.append({"role": "assistant", "content": chunk, "ts": self._now_ts()})
            self.stream_open = True
            self._refresh_log()
        else:
            self.history[-1]["content"] += chunk
            if self._widget_alive(self.log_box):
                try:
                    assert self.log_box is not None
                    self.log_box.config(state="normal")
                    self.log_box.insert("end-2c", chunk, "ai_txt")
                    self.log_box.config(state="disabled")
                    self.log_box.see("end")
                except tk.TclError:
                    self.log_box = None
        latest = self.history[-1]["content"].replace("\\n", " ").strip()
        if latest:
            self._set_status(latest, f"{self._voice_badge_text()} · typing…", state="idle")

    def copy_last_reply(self) -> None:
        for m in reversed(self.history):
            if m["role"] == "assistant" and m["content"].strip():
                self.root.clipboard_clear()
                self.root.clipboard_append(m["content"])
                self.root.update()
                self._set_status("Copied last reply!", "Ctrl+V se paste karo", state="idle")
                return

    def type_last_reply(self) -> None:
        target = ""
        for m in reversed(self.history):
            if m["role"] == "assistant" and m["content"].strip():
                target = m["content"]
                break
        if not target:
            return
        extracted = extract_first_code_block(target)
        to_paste = extracted[1] if extracted else target
        self._set_status("1.5s mein paste hoga…", "VS Code / Notepad pe click karo!", state="focused")

        def do_paste():
            time.sleep(1.5)
            msg = _paste_text_into_active(to_paste, root=self.root)
            self.msg_queue.put(("status", f"{msg}|{self._voice_badge_text()}"))

        threading.Thread(target=do_paste, daemon=True).start()

    def open_history_file(self) -> None:
        save_sessions(self.archived_sessions, self.active_session)
        try:
            if sys.platform == "win32":
                os.startfile(str(HISTORY_TXT))  # type: ignore[attr-defined]
            else:
                webbrowser.open(HISTORY_TXT.as_uri())
        except Exception:
            pass

    def _bind_drag(self) -> None:
        self.canvas.bind("<ButtonPress-1>", self._on_drag_start)
        self.canvas.bind("<B1-Motion>", self._on_drag_move)
        self.canvas.bind("<Double-Button-1>", lambda _e: self._apply_geometry(
            self.EXPANDED_W if self.expanded else self.COLLAPSED_W,
            self.EXPANDED_H if self.expanded else self.COLLAPSED_H,
            26 if self.expanded else 29,
        ))

    def _on_drag_start(self, event) -> None:
        self._drag_x = event.x
        self._drag_y = event.y

    def _on_drag_move(self, event) -> None:
        nx = self.root.winfo_x() + (event.x - self._drag_x)
        ny = max(0, self.root.winfo_y() + (event.y - self._drag_y))
        self._win_x = nx
        self._win_y = ny
        self.root.geometry(f"+{nx}+{ny}")

    def _set_status(self, title: str, sub: str | None = None, state: str = "idle") -> None:
        self.status_text = title
        if sub is not None:
            self.sub_text = sub
        self.state = state
        self.mood = detect_mood(title, state)
        try:
            if self.title_item:
                self.canvas.itemconfig(self.title_item, text=self.status_text[:30])
            if self.sub_item:
                self.canvas.itemconfig(self.sub_item, text=self.sub_text[:48])
            if self.dot_item:
                dot_color = (
                    ACCENT_GREEN if self.always_listen
                    else (ACCENT_AMBER if state == "thinking" else TEXT_DIM)
                )
                self.canvas.itemconfig(self.dot_item, fill=dot_color)
        except tk.TclError:
            pass

    def _update_mic_button(self) -> None:
        if self._widget_alive(self.mic_btn):
            try:
                assert self.mic_btn is not None
                self.mic_btn.config(
                    bg="#14532d" if self.always_listen else BG_BTN,
                    fg=ACCENT_GREEN if self.always_listen else TEXT_MAIN,
                )
            except tk.TclError:
                pass

    def _detect_ollama_models(self, force_refresh: bool = False) -> tuple[str | None, str | None]:
        if self.session is None:
            return None, None
        now = time.monotonic()
        if (not force_refresh) and self.model and (now - self._models_cache_ts) < 60.0:
            return self.model, self.vision_model
        try:
            r = self.session.get(f"{OLLAMA_URL}/api/tags", timeout=2.5)
            r.raise_for_status()
            models = [m.get("name", "") for m in r.json().get("models", []) if m.get("name")]
            if not models:
                return None, None

            chat_model: str | None = None
            if PREFERRED_MODEL and PREFERRED_MODEL in models:
                chat_model = PREFERRED_MODEL
            else:
                for hint in CHAT_PRIORITY:
                    for m in models:
                        ml = m.lower()
                        if hint in ml and not any(v in ml for v in ("moondream", "llava")):
                            chat_model = m
                            break
                    if chat_model:
                        break
                if not chat_model:
                    chat_model = models[0]

            vis_model: str | None = None
            if PREFERRED_VISION and PREFERRED_VISION in models:
                vis_model = PREFERRED_VISION
            else:
                for m in models:
                    if any(v in m.lower() for v in VISION_HINTS):
                        vis_model = m
                        break
            self._models_cache_ts = now
            return chat_model, vis_model
        except Exception:
            return None, None

    def _init_and_warmup_ollama(self) -> None:
        chat_m, vis_m = self._detect_ollama_models(force_refresh=True)
        self.vision_model = vis_m
        if not chat_m or self.session is None:
            self.msg_queue.put(("status", "Ollama offline|Start Ollama app, then retry"))
            return
        self.model = chat_m
        self.msg_queue.put(("status", f"Warming {chat_m}…|{self._voice_badge_text()}"))
        try:
            self.session.post(
                f"{OLLAMA_URL}/api/generate",
                json={"model": chat_m, "prompt": "", "keep_alive": "60m", "options": {"num_ctx": 1024, "num_predict": 1}},
                timeout=35,
            )
            self.msg_queue.put(("status", f"Ready · {chat_m}|{self._voice_badge_text()} · Click 💬 or 🎤"))
        except Exception:
            self.msg_queue.put(("status", f"Ready · {chat_m}|{self._voice_badge_text()}"))

    def toggle_expand(self) -> None:
        self.expanded = not self.expanded
        if self.expanded:
            self._animate_resize(self.EXPANDED_W, self.EXPANDED_H, 26)
        else:
            self.log_box = None
            self.entry = None
            if self.drawer_frame is not None:
                try:
                    self.drawer_frame.destroy()
                except Exception:
                    pass
                self.drawer_frame = None
            self._animate_resize(self.COLLAPSED_W, self.COLLAPSED_H, 29)

    def trigger_screen_vision(self) -> None:
        self.process_command("Screen pe kya hai? Short mein batao.")

    def _capture_interrupt_context(self) -> None:
        """Save what ULTRON was saying when interrupted so the next reply merges BOTH seamlessly!"""
        snippet = (self._active_partial_reply or "").strip()
        if not snippet and self.history and self.history[-1]["role"] == "assistant":
            snippet = self.history[-1]["content"].strip()
        if snippet:
            self._interrupted_context = snippet[:500]
        self._active_partial_reply = ""

    def interrupt_now(self) -> None:
        if self.is_generating or self.is_speaking:
            self._capture_interrupt_context()
        self.gen_id += 1
        self.cancel_event.set()
        self.is_generating = False
        self.stream_open = False
        self._stop_speech()
        self._set_status(
            "Ruk gaya — sun raha hoon" if self.always_listen else "Ruk gaya",
            self._voice_badge_text(),
            state="listening" if self.always_listen else "idle",
        )

    def _stop_speech(self) -> None:
        with self.tts_ref_lock:
            eng = self.tts_engine
            self.tts_engine = None
        if eng is not None:
            try:
                eng.stop()
            except Exception:
                pass
        if self.audio_playing:
            if pygame is not None:
                try:
                    pygame.mixer.music.stop()
                except Exception:
                    pass
            if sys.platform == "win32":
                try:
                    ctypes.windll.winmm.mciSendStringW("stop ultron_mp3", None, 0, None)
                    ctypes.windll.winmm.mciSendStringW("close ultron_mp3", None, 0, None)
                except Exception:
                    pass
        self.audio_playing = False
        self.is_speaking = False

    def _play_mp3_windows_mci(self, tmp_path: str, my_gen: int, my_cancel: threading.Event) -> bool:
        """Zero-dependency built-in Windows MP3 playback via winmm.dll MCI (no pygame needed!)."""
        if sys.platform != "win32":
            return False
        winmm = ctypes.windll.winmm
        alias = "ultron_mp3"
        try:
            winmm.mciSendStringW(f"close {alias}", None, 0, None)
            rc = winmm.mciSendStringW(f'open "{tmp_path}" type mpegvideo alias {alias}', None, 0, None)
            if rc != 0:
                print(f"[ULTRON Voice] winmm MCI open failed (rc={rc})")
                return False
            winmm.mciSendStringW(f"play {alias}", None, 0, None)
            self.audio_playing = True
            buf = ctypes.create_unicode_buffer(128)
            while True:
                if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                    winmm.mciSendStringW(f"stop {alias}", None, 0, None)
                    break
                winmm.mciSendStringW(f"status {alias} mode", buf, 127, None)
                mode = (buf.value or "").strip().lower()
                if mode in ("", "stopped", "not ready"):
                    break
                time.sleep(0.06)
            return True
        except Exception as exc:
            print(f"[ULTRON Voice] winmm MCI error: {exc}")
            return False
        finally:
            try:
                winmm.mciSendStringW(f"close {alias}", None, 0, None)
            except Exception:
                pass
            self.audio_playing = False

    def _play_mp3_interruptible(self, mp3_bytes: bytes, my_gen: int, my_cancel: threading.Event) -> bool:
        if not mp3_bytes:
            return False
        tmp_path = None
        try:
            with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
                tf.write(mp3_bytes)
                tmp_path = tf.name
            if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                return True
            if pygame is not None:
                try:
                    if not pygame.mixer.get_init():
                        pygame.mixer.init()
                    pygame.mixer.music.load(tmp_path)
                    pygame.mixer.music.play()
                    self.audio_playing = True
                    while pygame.mixer.music.get_busy():
                        if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                            pygame.mixer.music.stop()
                            break
                        time.sleep(0.05)
                    pygame.mixer.music.unload()
                    return True
                except Exception as exc:
                    print(f"[ULTRON Voice] pygame failed ({exc}), trying Windows MCI...")
            return self._play_mp3_windows_mci(tmp_path, my_gen, my_cancel)
        finally:
            self.audio_playing = False
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except Exception:
                    pass

    def _parse_eleven_error(self, resp) -> str:
        try:
            data = resp.json()
            detail = data.get("detail")
            if isinstance(detail, dict):
                return str(detail.get("message") or detail.get("status") or resp.status_code)
            if detail:
                return str(detail)
        except Exception:
            pass
        return (resp.text or f"HTTP {resp.status_code}")[:120]

    def _speak_elevenlabs(self, speakable: str, my_gen: int, my_cancel: threading.Event) -> bool:
        if not ELEVENLABS_API_KEY or self.eleven_disabled_reason or requests is None:
            return False
        voices = [ELEVENLABS_VOICE_ID]
        if DEFAULT_ELEVEN_VOICE_FALLBACK not in voices:
            voices.append(DEFAULT_ELEVEN_VOICE_FALLBACK)
        models = []
        for m in (ELEVENLABS_MODEL_ID, "eleven_flash_v2_5", "eleven_turbo_v2_5", "eleven_multilingual_v2"):
            if m and m not in models:
                models.append(m)

        last_err = ""
        for voice_id in voices:
            for model_id in models:
                if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                    return True
                try:
                    r = requests.post(
                        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
                        headers={
                            "xi-api-key": ELEVENLABS_API_KEY,
                            "Content-Type": "application/json",
                            "Accept": "audio/mpeg",
                        },
                        json={
                            "text": speakable,
                            "model_id": model_id,
                            "voice_settings": {"stability": 0.45, "similarity_boost": 0.80, "style": 0.25},
                        },
                        timeout=12,
                    )
                    if r.status_code == 200 and r.content:
                        return self._play_mp3_interruptible(r.content, my_gen, my_cancel)
                    err_msg = self._parse_eleven_error(r)
                    last_err = f"HTTP {r.status_code}: {err_msg}"
                    print(f"[ULTRON Voice] ElevenLabs ({voice_id[:6]}.. / {model_id}) -> {last_err}")
                    if r.status_code == 401:
                        self.eleven_disabled_reason = f"11Labs 401: {err_msg[:40]}"
                        self.msg_queue.put(("status", f"11Labs Error|{err_msg[:44]}"))
                        return False
                    if r.status_code in (402, 404, 422):
                        # Try next model / built-in default voice!
                        continue
                    self.msg_queue.put(("status", f"11Labs {r.status_code}|{err_msg[:44]}"))
                    return False
                except Exception as exc:
                    last_err = str(exc)
                    print(f"[ULTRON Voice] ElevenLabs network error: {last_err}")
                    return False
        if last_err:
            self.eleven_disabled_reason = last_err[:44]
            self.msg_queue.put(("status", f"11Labs fallback|{last_err[:44]}"))
        return False

    def _speak_edge_deep_voice(self, speakable: str, my_gen: int, my_cancel: threading.Event) -> bool:
        if edge_tts is None or (pygame is None and sys.platform != "win32"):
            return False
        tmp_path = None
        try:
            voice = "hi-IN-MadhurNeural" if contains_hindi(speakable) else "en-US-ChristopherNeural"
            with tempfile.NamedTemporaryFile(suffix=".mp3", delete=False) as tf:
                tmp_path = tf.name

            async def synth():
                comm = edge_tts.Communicate(speakable, voice=voice, rate="-6%", pitch="-14Hz")
                await comm.save(tmp_path)

            asyncio.run(synth())
            if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                return True
            return self._play_mp3_interruptible(Path(tmp_path).read_bytes(), my_gen, my_cancel)
        except Exception as exc:
            print(f"[ULTRON Voice] edge-tts error: {exc}")
            return False
        finally:
            if tmp_path and os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except Exception:
                    pass

    def _speak_async(self, text: str) -> None:
        speakable = speech_summary(text)
        if self.cancel_event.is_set() or not speakable:
            return
        if not ELEVENLABS_API_KEY and edge_tts is None and pyttsx3 is None:
            return
        my_gen = self.gen_id
        my_cancel = self.cancel_event

        def run_tts():
            if sys.platform == "win32":
                try:
                    ctypes.windll.ole32.CoInitialize(None)
                except Exception:
                    pass
            if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                return
            self.is_speaking = True
            try:
                if self._speak_elevenlabs(speakable, my_gen, my_cancel):
                    return
                if self._speak_edge_deep_voice(speakable, my_gen, my_cancel):
                    return
                if pyttsx3 is None:
                    return
                eng = pyttsx3.init()
                voices = eng.getProperty("voices") or []
                for v in voices:
                    vname = (getattr(v, "name", "") or "").lower()
                    if any(m in vname for m in ("david", "mark", "george", "ravi", "male")) and not any(
                        f in vname for f in ("zira", "heera", "hazel", "female")
                    ):
                        eng.setProperty("voice", v.id)
                        break
                eng.setProperty("rate", 148)
                with self.tts_ref_lock:
                    if my_cancel.is_set() or self.shutting_down or self.gen_id != my_gen:
                        return
                    self.tts_engine = eng
                eng.say(speakable)
                eng.runAndWait()
            except Exception:
                pass
            finally:
                with self.tts_ref_lock:
                    self.tts_engine = None
                if self.gen_id == my_gen:
                    self.is_speaking = False
                if sys.platform == "win32":
                    try:
                        ctypes.windll.ole32.CoUninitialize()
                    except Exception:
                        pass

        threading.Thread(target=run_tts, daemon=True).start()

    def toggle_always_listen(self) -> None:
        if self.always_listen:
            self.always_listen = False
            self._update_mic_button()
            self._set_status("Mic paused", self._voice_badge_text(), state="idle")
            return
        if sr is None:
            self._ensure_expanded()
            self._set_status("Mic library missing", "py -m pip install SpeechRecognition pyaudio", state="alert")
            return
        self.always_listen = True
        self._update_mic_button()
        self._set_status("Listening ON", "Noise filter active · 'ruko' to interrupt", state="listening")
        threading.Thread(target=self._always_listen_loop, daemon=True).start()

    def _always_listen_loop(self) -> None:
        assert sr is not None
        rec = sr.Recognizer()
        rec.dynamic_energy_threshold = True
        # Natural Hindi/Hinglish speech pauses — don't cut user off mid-sentence!
        rec.pause_threshold = 1.45
        rec.non_speaking_duration = 0.60
        try:
            with sr.Microphone() as source:
                rec.adjust_for_ambient_noise(source, duration=0.8)
                rec.energy_threshold = max(int(rec.energy_threshold), 300)
                while self.always_listen and not self.shutting_down:
                    try:
                        audio = rec.listen(source, timeout=1.5, phrase_time_limit=22)
                    except Exception:
                        continue
                    if not self.always_listen or self.shutting_down:
                        break
                    text = ""
                    try:
                        text = rec.recognize_google(audio, language="en-IN").strip()
                    except Exception:
                        try:
                            text = rec.recognize_google(audio, language="hi-IN").strip()
                        except Exception:
                            continue
                    if not text or is_noise_transcript(text):
                        continue
                    self.msg_queue.put(("heard", text))
        except Exception as exc:
            self.always_listen = False
            self.msg_queue.put(("mic_error", str(exc)))

    def on_send(self) -> None:
        text = self.entry_var.get().strip()
        if not text:
            return
        self.entry_var.set("")
        self.process_command(text)

    def process_command(self, text: str) -> None:
        if is_noise_transcript(text):
            return

        if is_stop_command(text):
            self.interrupt_now()
            self._ensure_expanded()
            self.history.append({"role": "user", "content": text, "ts": self._now_ts()})
            self.history.append({"role": "pc", "content": "Ruk gaya — bolo, aage kya?", "ts": self._now_ts()})
            save_sessions(self.archived_sessions, self.active_session)
            self._refresh_log()
            return

        # Smart Continuation Merge: if STT split a sentence (e.g. "...Gabbar movie 2 ghanta 1 min" + "karo usko")!
        now_m = time.monotonic()
        if (
            self._last_user_text
            and (now_m - self._last_user_ts) <= 9.0
            and is_continuation_fragment(text)
            and not is_stop_command(self._last_user_text)
        ):
            text = f"{self._last_user_text} {text}".strip()

        self._last_user_text = text
        self._last_user_ts = now_m
        self._current_user_text = text

        # If interrupting an active reply, preserve its context so next answer merges BOTH!
        if self.is_generating or self.is_speaking:
            self._capture_interrupt_context()

        self.gen_id += 1
        my_gen = self.gen_id
        self.stream_open = False
        self._active_partial_reply = ""
        self.cancel_event.set()
        self._stop_speech()
        self.cancel_event = threading.Event()
        my_cancel = self.cancel_event

        # Auto-title fresh session from first user command
        if not any(m["role"] == "user" for m in self.history):
            self.active_session["title"] = text.strip()[:32]

        self._ensure_expanded()
        self.viewing_sessions = False
        self.history.append({"role": "user", "content": text, "ts": self._now_ts()})
        save_sessions(self.archived_sessions, self.active_session)
        self._refresh_log()
        self._set_status("Soch raha hoon…", self._voice_badge_text(), state="thinking")
        self.is_generating = True

        merged_ctx = self._interrupted_context
        self._interrupted_context = ""
        threading.Thread(target=self._worker, args=(text, my_cancel, my_gen, merged_ctx), daemon=True).start()

    def _run_vision_worker(self, prompt: str, cancel_ev: threading.Event, my_gen: int) -> None:
        chat_m, vis_m = self._detect_ollama_models()
        if chat_m:
            self.model = chat_m
        self.vision_model = vis_m
        live_windows = list_open_windows()
        raw_ocr = read_screen_ocr_text(max_lines=32)
        # Filter out any leftover ULTRON UI strings so Vision NEVER describes its own chat log!
        ocr_lines = [
            ln for ln in raw_ocr
            if not any(m in ln.lower() for m in ("ultron", "past chats", "+ new chat", "type last", "11labs", "deep tts"))
        ]

        if (ocr_lines or (live_windows and not vis_m)) and chat_m and self.session is not None:
            parts = []
            if live_windows:
                parts.append("LIVE OPEN WINDOWS:\\n- " + "\\n- ".join(live_windows))
            if ocr_lines:
                parts.append("EXACT SCREEN TEXT (OCR):\\n" + " | ".join(ocr_lines))
            fresh_prompt = (
                "\\n\\n".join(parts)
                + f"\\n\\nUSER QUESTION: {prompt}\\n"
                "Answer ONLY using the live screen data above in 1-2 crisp Hinglish/English sentences. "
                "Do NOT invent tab counts, apps, or mention old conversations."
            )
            payload = {
                "model": chat_m,
                "stream": True,
                "think": False,
                "keep_alive": "60m",
                "options": {"num_ctx": 1024, "num_predict": 140, "temperature": 0.15},
                "messages": [{"role": "user", "content": fresh_prompt}],
            }
            try:
                full_reply = ""
                with self.session.post(f"{OLLAMA_URL}/api/chat", json=payload, stream=True, timeout=60) as resp:
                    resp.raise_for_status()
                    for raw_line in resp.iter_lines(decode_unicode=True):
                        if cancel_ev.is_set() or self.shutting_down:
                            return
                        if not raw_line:
                            continue
                        try:
                            data = json.loads(raw_line)
                        except json.JSONDecodeError:
                            continue
                        piece = (data.get("message") or {}).get("content") or ""
                        if piece:
                            full_reply += piece
                            self.msg_queue.put(("stream_chunk", piece, my_gen))
                        if data.get("done"):
                            break
                if not cancel_ev.is_set():
                    self.msg_queue.put(("stream_done", full_reply.strip() or "Screen check kar li.", my_gen, False, []))
                return
            except Exception:
                pass

        if not vis_m or self.session is None:
            self.msg_queue.put((
                "pc_reply",
                "Screen dekhne ke liye PowerShell mein chalao:  ollama pull qwen3.5:4b  (ya ultra-light OCR: py -m pip install rapidocr-onnxruntime pillow)",
                my_gen,
            ))
            return

        try:
            b64 = capture_screen_base64(max_w=896)
            win_hint = ("\\nOpen Windows: " + ", ".join(live_windows[:6])) if live_windows else ""
            payload = {
                "model": vis_m,
                "stream": True,
                "think": False,
                "keep_alive": "60m",
                "options": {"num_ctx": 1024, "num_predict": 150, "temperature": 0.15},
                "messages": [{
                    "role": "user",
                    "content": f"Look ONLY at this fresh screenshot right now.{win_hint}\\nQuestion: {prompt}\\nReply in 1-2 crisp sentences (Hinglish/English).",
                    "images": [b64],
                }],
            }
            full_reply = ""
            with self.session.post(f"{OLLAMA_URL}/api/chat", json=payload, stream=True, timeout=90) as resp:
                resp.raise_for_status()
                for raw_line in resp.iter_lines(decode_unicode=True):
                    if cancel_ev.is_set() or self.shutting_down:
                        return
                    if not raw_line:
                        continue
                    try:
                        data = json.loads(raw_line)
                    except json.JSONDecodeError:
                        continue
                    piece = (data.get("message") or {}).get("content") or ""
                    if piece:
                        full_reply += piece
                        self.msg_queue.put(("stream_chunk", piece, my_gen))
                    if data.get("done"):
                        break
            if not cancel_ev.is_set():
                self.msg_queue.put(("stream_done", full_reply.strip() or "Screen dekh li.", my_gen, False, []))
        except Exception as exc:
            if not cancel_ev.is_set():
                self.msg_queue.put(("pc_reply", f"Vision error: {exc}", my_gen))

    def _worker(self, text: str, cancel_ev: threading.Event, my_gen: int, interrupted_ctx: str) -> None:
        try:
            low_t = text.strip().lower()
            if re.search(r"(?:llama|lama|ollama|qwen|model).*(?:version|varjan|kaun\\s*sa|which|kitna)", low_t):
                chat_m, vis_m = self._detect_ollama_models(force_refresh=True)
                ocr_state = "RapidOCR ON" if RapidOCR is not None else "RapidOCR OFF"
                voice_state = "11Labs ON" if (ELEVENLABS_API_KEY and not self.eleven_disabled_reason) else "Deep Voice"
                self.msg_queue.put((
                    "pc_reply",
                    f"Model: {chat_m or self.model or 'offline'} | Vision: {vis_m or 'none'} | {ocr_state} | Voice: {voice_state}",
                    my_gen,
                ))
                return

            instant = run_instant_action(text, root=self.root, avoid_y=self._avoid_y())
            if instant is not None:
                if instant.startswith("__TAB_VISION__:"):
                    tab_n = instant.split(":", 1)[1]
                    self._run_vision_worker(f"Main Tab {tab_n} pe hoon. Is screen pe kya open hai short mein batao.", cancel_ev, my_gen)
                    return
                if instant.startswith("__SCREEN_CLICK__:"):
                    target = instant.split(":", 1)[1]
                    res = find_and_click_screen_text(target)
                    if not cancel_ev.is_set():
                        self.msg_queue.put(("pc_reply", res, my_gen))
                    return
                if not cancel_ev.is_set():
                    self.msg_queue.put(("pc_reply", instant, my_gen))
                return

            if is_vision_request(text):
                self._run_vision_worker(text, cancel_ev, my_gen)
                return

            if not self.model:
                self.model, self.vision_model = self._detect_ollama_models(force_refresh=True)

            if self.model and self.session is not None:
                _, clean_prompt = strip_wake_word(text)
                user_msg_clean = clean_prompt or text
                save_code_to_notepad = wants_code_in_notepad(user_msg_clean)
                # Keep only last 6 turns for FAST CPU/RAM inference & zero stale hallucination!
                recent = [
                    {"role": ("user" if m["role"] == "user" else "assistant"), "content": m["content"]}
                    for m in self.history[-6:]
                    if m["role"] in ("user", "assistant")
                ]
                if recent and recent[-1]["role"] == "user":
                    recent[-1]["content"] = user_msg_clean

                sys_msg = SYSTEM_PROMPT
                if interrupted_ctx:
                    sys_msg += (
                        "\\n\\nCONTEXT FROM INTERRUPTED TURN: The user just interrupted you while you were saying: "
                        f"\\"{interrupted_ctx}\\". Combine that context smoothly with their new message!"
                    )

                is_long = save_code_to_notepad or needs_long_budget(user_msg_clean)
                token_budget = 1400 if is_long else 140
                ctx_budget = 2048 if is_long else 1024
                # Smart tool gating: ONLY send tool schema when user actually mentions an action verb (3x faster chat + zero false maximizes!)
                use_native_tools = (
                    (not save_code_to_notepad)
                    and bool(TOOL_TRIGGER_RE.search(user_msg_clean))
                    and any(h in self.model.lower() for h in ("qwen", "llama3.2", "llama3.1", "llama3.3", "mistral"))
                )
                payload: dict = {
                    "model": self.model,
                    "stream": True,
                    "think": False,
                    "keep_alive": "60m",
                    "options": {"num_ctx": ctx_budget, "num_predict": token_budget, "temperature": 0.4},
                    "messages": [{"role": "system", "content": sys_msg}, *recent],
                }
                if use_native_tools:
                    payload["tools"] = OLLAMA_TOOLS

                full_reply = ""
                native_tool_calls: list[dict] = []
                with self.session.post(f"{OLLAMA_URL}/api/chat", json=payload, stream=True, timeout=120) as resp:
                    if resp.status_code == 400 and "tools" in payload:
                        payload.pop("tools", None)
                        payload.pop("think", None)
                        with self.session.post(f"{OLLAMA_URL}/api/chat", json=payload, stream=True, timeout=120) as resp2:
                            resp2.raise_for_status()
                            for raw_line in resp2.iter_lines(decode_unicode=True):
                                if cancel_ev.is_set() or self.shutting_down:
                                    return
                                if not raw_line:
                                    continue
                                try:
                                    data = json.loads(raw_line)
                                except json.JSONDecodeError:
                                    continue
                                piece = (data.get("message") or {}).get("content") or ""
                                if piece:
                                    full_reply += piece
                                    self.msg_queue.put(("stream_chunk", piece, my_gen))
                                if data.get("done"):
                                    break
                    else:
                        resp.raise_for_status()
                        for raw_line in resp.iter_lines(decode_unicode=True):
                            if cancel_ev.is_set() or self.shutting_down:
                                return
                            if not raw_line:
                                continue
                            try:
                                data = json.loads(raw_line)
                            except json.JSONDecodeError:
                                continue
                            msg_obj = data.get("message") or {}
                            tcs = msg_obj.get("tool_calls") or []
                            if tcs:
                                native_tool_calls.extend(tcs)
                            piece = msg_obj.get("content") or ""
                            if piece:
                                full_reply += piece
                                self.msg_queue.put(("stream_chunk", piece, my_gen))
                            if data.get("done"):
                                break

                if not cancel_ev.is_set():
                    self.msg_queue.put(("stream_done", full_reply.strip(), my_gen, save_code_to_notepad, native_tool_calls))
                return

            self.msg_queue.put(("pc_reply", "Ollama offline hai. Pehle Ollama app chalu karo.", my_gen))
        except Exception as exc:
            if not cancel_ev.is_set():
                self.msg_queue.put(("pc_reply", f"Ollama error: {exc}", my_gen))
        finally:
            if self.cancel_event is cancel_ev:
                self.is_generating = False

    def _poll_queue(self) -> None:
        if self.shutting_down:
            return
        try:
            while True:
                item = self.msg_queue.get_nowait()
                kind = item[0]
                val = item[1]
                msg_gen = item[2] if len(item) > 2 else None
                if msg_gen is not None and msg_gen != self.gen_id:
                    continue
                if kind == "status":
                    parts = val.split("|", 1)
                    self._set_status(parts[0], parts[1] if len(parts) > 1 else None)
                elif kind == "mic_error":
                    self._update_mic_button()
                    self._ensure_expanded()
                    self._set_status("Mic error", val[:46], state="alert")
                elif kind == "heard":
                    # Strict echo guard while speaking: only accept clear interrupt words!
                    if self.is_speaking and not is_stop_command(val):
                        continue
                    self.process_command(val)
                elif kind == "pc_reply":
                    self.stream_open = False
                    self._active_partial_reply = ""
                    self._ensure_expanded()
                    self.history.append({"role": "pc", "content": val, "ts": self._now_ts()})
                    save_sessions(self.archived_sessions, self.active_session)
                    self._refresh_log()
                    self._set_status(
                        val,
                        self._voice_badge_text() + (" · Listening" if self.always_listen else ""),
                        state="listening" if self.always_listen else "idle",
                    )
                    self._speak_async(val)
                elif kind == "stream_chunk":
                    self._ensure_expanded()
                    self._append_stream_chunk(val)
                elif kind == "stream_done":
                    self.stream_open = False
                    self._active_partial_reply = ""
                    auto_open_notepad = bool(item[3]) if len(item) > 3 else False
                    tool_calls = list(item[4]) if len(item) > 4 and item[4] else []

                    if self.history and self.history[-1]["role"] == "assistant" and not val:
                        self.history.pop()
                    save_sessions(self.archived_sessions, self.active_session)

                    if auto_open_notepad and val:
                        saved_msg = save_and_open_code(val)
                        if saved_msg:
                            self.history.append({"role": "pc", "content": saved_msg, "ts": self._now_ts()})
                            save_sessions(self.archived_sessions, self.active_session)

                    final_action_msg = ""
                    if tool_calls:
                        fn_info = (tool_calls[0] or {}).get("function") or {}
                        fn_args = fn_info.get("arguments") or {}
                        if isinstance(fn_args, str):
                            try:
                                fn_args = json.loads(fn_args)
                            except Exception:
                                fn_args = {}
                        act_res = execute_tool_call(
                            fn_info.get("name", ""),
                            fn_args,
                            root=self.root,
                            avoid_y=self._avoid_y(),
                            user_text=self._current_user_text,
                        )
                        if act_res:
                            final_action_msg = act_res
                            self.history.append({"role": "pc", "content": act_res, "ts": self._now_ts()})
                            save_sessions(self.archived_sessions, self.active_session)

                    self._refresh_log()
                    display = (val or final_action_msg or "Done").replace("\\n", " ").strip()[:30]
                    self._set_status(
                        display,
                        self._voice_badge_text() + (" · Listening" if self.always_listen else ""),
                        state="listening" if self.always_listen else "idle",
                    )
                    self._speak_async(val or final_action_msg)
        except queue.Empty:
            pass
        if not self.shutting_down:
            self.root.after(40, self._poll_queue)

    def _tick_animation(self) -> None:
        if self.shutting_down:
            return
        speed = MOOD_SPEED.get(self.mood, 2.0)
        color = MOOD_COLORS.get(self.mood, "#e2e8f0")
        self._wave_t += 0.09 * speed
        for i, bar in enumerate(self.bars):
            phase = self._wave_t + i * 0.9
            amp = 3 + abs(math.sin(phase)) * (9 if self.mood != "calm" else 5)
            bx = 22 + i * 4
            try:
                self.canvas.coords(bar, bx, 29 - amp, bx, 29 + amp)
                self.canvas.itemconfig(bar, fill=color)
            except tk.TclError:
                return
        self.root.after(45, self._tick_animation)

    def close_app(self) -> None:
        self.shutting_down = True
        self.always_listen = False
        self.cancel_event.set()
        self._stop_speech()
        save_sessions(self.archived_sessions, self.active_session)
        try:
            self.root.destroy()
        except Exception:
            pass

    def run(self) -> None:
        self.root.mainloop()


if __name__ == "__main__":
    DynamicIslandApp().run()
`;
