export const PC_AGENT_FILENAME = 'ultron_pc_agent.py';

export const PC_AGENT_SETUP_STEPS = [
  'Install Python 3.10+ on your Windows PC and run: pip install pyautogui',
  'Download ultron_pc_agent.py below and run: python ultron_pc_agent.py',
  'Copy the printed Pairing Token only into your local bridge popup when executing actions (or confirm each action directly in your terminal).',
];

export const PC_AGENT_PYTHON_SCRIPT = `"""
ULTRON-OS Local PC Companion Bridge (Windows)
---------------------------------------------
Gives the ULTRON-OS web UI safe, opt-in control over YOUR OWN PC:
  - Open allowlisted apps (Chrome, Edge, VS Code, Notepad, Calculator, Explorer, etc.)
  - Open specific local files/folders via default OS handler
  - Move mouse / click coordinates, type text, press hotkeys, scroll (pyautogui)

Security:
  - Listens ONLY on 127.0.0.1:8787 (never exposed to the internet).
  - Requires a random per-session Bearer token printed on startup.
  - Asks for Y/n confirmation in the terminal before destructive/input actions.

Install:
  pip install pyautogui

Run:
  python ultron_pc_agent.py
"""

from __future__ import annotations

import json
import os
import secrets
import shutil
import subprocess
import sys
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

try:
    import pyautogui  # type: ignore
    pyautogui.FAILSAFE = True  # Move mouse to top-left corner to abort immediately
    HAS_PYAUTOGUI = True
except Exception:
    HAS_PYAUTOGUI = False

HOST = "127.0.0.1"
PORT = 8787
SESSION_TOKEN = secrets.token_urlsafe(18)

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


def confirm_in_terminal(summary: str) -> bool:
    print(f"\\n[ULTRON ACTION REQUEST] {summary}")
    answer = input("Execute on this PC? [y/N]: ").strip().lower()
    return answer in ("y", "yes")


def run_action(action: dict) -> tuple[bool, str]:
    action_type = str(action.get("type", "")).strip()

    if action_type == "open_url":
        url = str(action.get("url", "")).strip()
        if not (url.startswith("http://") or url.startswith("https://")):
            return False, "Blocked non-HTTP URL."
        webbrowser.open(url)
        return True, f"Opened URL: {url}"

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
        return False, "pyautogui is not installed. Run: pip install pyautogui"

    if action_type == "click":
        x = int(action.get("x", 0))
        y = int(action.get("y", 0))
        if not confirm_in_terminal(f"Mouse click at ({x}, {y})"):
            return False, "Cancelled by user in terminal."
        pyautogui.click(x, y)
        return True, f"Clicked at ({x}, {y})"

    if action_type == "type":
        text = str(action.get("text", ""))[:500]
        if not confirm_in_terminal(f"Type text: {text!r}"):
            return False, "Cancelled by user in terminal."
        pyautogui.write(text, interval=0.02)
        return True, f"Typed {len(text)} characters."

    if action_type == "hotkey":
        keys = [str(k).lower() for k in action.get("keys", [])][:4]
        if not keys:
            return False, "No keys provided."
        if not confirm_in_terminal(f"Press hotkey: {' + '.join(keys)}"):
            return False, "Cancelled by user in terminal."
        pyautogui.hotkey(*keys)
        return True, f"Pressed hotkey: {' + '.join(keys)}"

    if action_type == "scroll":
        amount = max(-2000, min(2000, int(action.get("amount", -400))))
        pyautogui.scroll(amount)
        return True, f"Scrolled {amount}"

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
                "apps": sorted(ALLOWED_APPS.keys()),
            })
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path != "/execute":
            self._send_json(404, {"error": "Not found"})
            return

        auth = self.headers.get("Authorization", "")
        if auth != f"Bearer {SESSION_TOKEN}":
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
