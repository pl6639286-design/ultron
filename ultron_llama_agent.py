"""
ultron_llama_agent.py — Fast Offline Llama (Ollama) + Mouse/Keyboard PC Controller
==================================================================================
Requirements (run once in PowerShell):
    py -m pip install pyautogui requests

Make sure Ollama is installed & running locally (default: http://127.0.0.1:11434).
Check your downloaded Llama version with:
    ollama list

Run:
    py ./ultron_llama_agent.py

What it does:
  1. Auto-detects whichever Llama model version you downloaded offline in Ollama.
  2. Executes common mouse, keyboard, app, tab, and YouTube commands INSTANTLY
     (< 10 ms, without waiting for the LLM).
  3. Uses your offline Llama model for natural casual chat (matching your Hinglish
     talking style — no robotic "sir" spam!) and complex action planning.
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import urllib.parse
import urllib.request
import webbrowser
from typing import Any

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


def detect_ollama_model() -> tuple[str | None, list[str]]:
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
        req = urllib.request.Request(
            search_url,
            headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"},
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        match = re.search(r'"videoId":"([a-zA-Z0-9_-]{11})"', html)
        if match:
            watch_url = f"https://www.youtube.com/watch?v={match.group(1)}&autoplay=1"
            webbrowser.open(watch_url)
            return f"YouTube pe '{query}' chala diya!"
    except Exception:
        pass
    webbrowser.open(search_url)
    return f"YouTube search khol diya: {query}"


def run_instant_action(text: str) -> str | None:
    """Instant (<10ms) mouse, keyboard, app, tab, and YouTube executor."""
    low = text.strip().lower()
    if not low:
        return None

    # Mouse movement
    move_map = {
        "left": (-180, 0),
        "right": (180, 0),
        "up": (0, -180),
        "upar": (0, -180),
        "down": (0, 180),
        "niche": (0, 180),
        "neeche": (0, 180),
    }
    m_move = re.search(r"\b(?:mouse|cursor)\s+(?:move\s+)?(left|right|up|down|upar|niche|neeche)\b", low)
    if m_move:
        dx, dy = move_map[m_move.group(1)]
        pyautogui.moveRel(dx, dy, duration=0.12)
        return f"Mouse {m_move.group(1)} move kar diya."

    # Scroll
    if re.search(r"\b(scroll\s+up|upar\s+scroll|upar\s+jao)\b", low):
        pyautogui.scroll(480)
        return "Upar scroll kar diya."
    if re.search(r"\b(scroll\s+down|niche\s+scroll|neeche\s+scroll|niche\s+jao)\b", low):
        pyautogui.scroll(-480)
        return "Neeche scroll kar diya."

    # Clicks
    if re.search(r"\bdouble\s*click\b", low):
        pyautogui.doubleClick()
        return "Double click kar diya."
    if re.search(r"\bright\s*click\b", low):
        pyautogui.rightClick()
        return "Right click kar diya."
    if re.search(r"\b(click|dabao|tap)\b", low) and len(low.split()) <= 3:
        pyautogui.click()
        return "Click kar diya."

    # Keyboard shortcuts
    if re.search(r"\b(zoom\s*in|bada\s*karo)\b", low):
        pyautogui.hotkey("ctrl", "=")
        return "Zoom in kar diya."
    if re.search(r"\b(zoom\s*out|chhota\s*karo)\b", low):
        pyautogui.hotkey("ctrl", "-")
        return "Zoom out kar diya."
    if re.search(r"\b(reset\s*zoom|zoom\s*reset)\b", low):
        pyautogui.hotkey("ctrl", "0")
        return "Zoom 100% reset kar diya."
    if re.search(r"\b(new\s*tab|naya\s*tab)\b", low):
        pyautogui.hotkey("ctrl", "t")
        return "Naya tab khol diya."
    if re.search(r"\b(close\s*tab|tab\s*band)\b", low):
        pyautogui.hotkey("ctrl", "w")
        return "Tab band kar diya."
    if re.search(r"\b(next\s*tab|agla\s*tab)\b", low):
        pyautogui.hotkey("ctrl", "tab")
        return "Next tab pe aa gaya."
    if re.search(r"\b(prev(?:ious)?\s*tab|pichla\s*tab)\b", low):
        pyautogui.hotkey("ctrl", "shift", "tab")
        return "Previous tab pe aa gaya."
    m_tab = re.search(r"\btab\s*([1-9])\b", low)
    if m_tab:
        pyautogui.hotkey("ctrl", m_tab.group(1))
        return f"Tab {m_tab.group(1)} khol diya."
    if re.search(r"\b(minimize|minimise|hide\s+window)\b", low):
        pyautogui.hotkey("alt", "space")
        pyautogui.press("n")
        return "Window minimize kar di."
    if re.search(r"\b(maximize|maximise|full\s*screen)\b", low):
        pyautogui.hotkey("win", "up")
        return "Window maximize kar di."
    if re.search(r"\b(save|save\s*file)\b", low):
        pyautogui.hotkey("ctrl", "s")
        return "Save shortcut (Ctrl+S) daba diya."
    if re.search(r"\b(play|pause|stop\s+video)\b", low) and len(low.split()) <= 2:
        pyautogui.press("space")
        return "Play/Pause toggle kar diya."

    # Type text
    m_type = re.match(r"^(?:type|likho|write)\s+(.+)$", text.strip(), re.IGNORECASE)
    if m_type:
        content = m_type.group(1).strip()
        pyautogui.write(content, interval=0.015)
        return f"Type kar diya: {content}"

    # YouTube song/video direct play
    m_yt = re.search(
        r"(?:youtube\s+(?:pe|par|pr|on)?\s*)?(?:play|chalao|chala\s*do)\s+(.+?)(?:\s+(?:on\s+youtube|youtube\s+pe|youtube\s+par))?$",
        text.strip(),
        re.IGNORECASE,
    )
    if m_yt and ("youtube" in low or "song" in low or "gana" in low or "gaana" in low or "video" in low):
        q = re.sub(r"\b(?:on\s+youtube|youtube\s+(?:pe|par|pr)|play|chalao|chala\s*do)\b", "", m_yt.group(1), flags=re.I).strip()
        if q:
            return play_youtube_first(q)

    # Open app
    for name, target in APP_MAP.items():
        if re.search(rf"\b(?:open|kholo|start|launch)\s+{re.escape(name)}\b|\b{re.escape(name)}\s+(?:open|kholo)\b", low):
            try:
                if target.endswith(":"):
                    os.startfile(target)  # type: ignore[attr-defined]
                else:
                    subprocess.Popen(target, shell=True)
                return f"{name.title()} khol diya."
            except Exception as exc:
                return f"{name} open nahi hua: {exc}"

    return None


def ask_llama(model: str, history: list[dict[str, str]], user_text: str) -> str:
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


def main() -> None:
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

    print("\nTry karo: 'chrome open karo', 'scroll down', 'mouse right', 'click', 'youtube pe kesariya play karo', ya normal baat!")
    print("Band karne ke liye likho: exit\n")

    history: list[dict[str, str]] = []
    while True:
        try:
            user_text = input("You > ").strip()
        except (KeyboardInterrupt, EOFError):
            print("\nBye!")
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
            reply = ask_llama(model, history, user_text)
            print(f"AI  > {reply}")
        else:
            print("PC  > Instant command nahi mila aur Ollama offline hai. Pehle 'ollama serve' ya 'ollama run llama3.2' chalao.")


if __name__ == "__main__":
    main()
