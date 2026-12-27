"""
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

# Inner webcam zone mapped to full screen so corners are easy to reach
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
    """Return [thumb, index, middle, ring, pinky] extended flags (rotation-invariant)."""
    wrist = lm[0]
    index_mcp = lm[5]
    pinky_mcp = lm[17]
    palm_w = max(0.05, dist(index_mcp, pinky_mcp))

    # Strict 5-finger-safe thumb check (works mirrored for both left & right hands)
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

    swipe_mode = "tabs"  # "tabs" or "arrows"
    scroll_up_on_one = True

    # Smooth mouse cursor state
    cur_mx, cur_my = pyautogui.position()
    prev_idx_x: float | None = None
    prev_idx_y: float | None = None
    last_scroll_at = 0.0

    # Two-hand zoom state
    zoom_base: float | None = None
    smooth_dist: float | None = None
    last_zoom_at = 0.0
    last_zoom_dir = ""
    last_zoom_dir_at = 0.0

    # 4-finger swipe state
    trail: list[tuple[float, float, float]] = []
    last_swipe_at = 0.0

    # Static hold state (5F click, 3F reset zoom, Fist minimize)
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
            frame = cv2.flip(frame, 1)  # mirror like selfie camera
            h, w = frame.shape[:2]
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
            now_s = time.monotonic()
            ts_ms = int((now_s - start_t) * 1000)
            result = landmarker.detect_for_video(mp_img, ts_ms)
            hands = result.hand_landmarks or []

            # Draw active cursor zone box (subtle)
            cv2.rectangle(
                frame,
                (int(BOX_MIN_X * w), int(BOX_MIN_Y * h)),
                (int(BOX_MAX_X * w), int(BOX_MAX_Y * h)),
                (70, 50, 55),
                1,
            )

            # Draw hand skeletons
            for lm in hands:
                for a_idx, b_idx in HAND_CONNECTIONS:
                    ax, ay = int(lm[a_idx].x * w), int(lm[a_idx].y * h)
                    bx, by = int(lm[b_idx].x * w), int(lm[b_idx].y * h)
                    cv2.line(frame, (ax, ay), (bx, by), (80, 80, 255), 2)
                for i, pt in enumerate(lm):
                    px, py = int(pt.x * w), int(pt.y * h)
                    rad = 4 if i in (4, 8, 12, 16, 20) else 2
                    cv2.circle(frame, (px, py), rad, (240, 240, 255), -1)

            # --- 1. TWO-HAND ZOOM ---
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

                    # Badge showing exact recognized finger count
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

                    # --- 2. 1 FINGER (INDEX): MOVE MOUSE CURSOR + SCROLL UP ---
                    if idx_f and not mid_f and not rng_f and not pnk_f:
                        trail.clear()
                        hold_pose = None
                        hold_locked = False

                        tip = lm[8]
                        norm_x = clamp((tip.x - BOX_MIN_X) / (BOX_MAX_X - BOX_MIN_X), 0.0, 1.0)
                        norm_y = clamp((tip.y - BOX_MIN_Y) / (BOX_MAX_Y - BOX_MIN_Y), 0.0, 1.0)
                        target_x = norm_x * (screen_w - 1)
                        target_y = norm_y * (screen_h - 1)

                        # Smooth cursor glide
                        alpha = 0.30
                        cur_mx = cur_mx + (target_x - cur_mx) * alpha
                        cur_my = cur_my + (target_y - cur_my) * alpha
                        pyautogui.moveTo(int(cur_mx), int(cur_my), _pause=False)

                        # Draw cyan crosshair on fingertip
                        fx, fy = int(tip.x * w), int(tip.y * h)
                        cv2.circle(frame, (fx, fy), 10, (255, 230, 80), 2)
                        cv2.circle(frame, (fx, fy), 3, (255, 255, 255), -1)

                        # Scroll UP smoothly when 1 finger is held steady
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

                    # --- 3. 2 FINGERS (INDEX + MIDDLE): SCROLL DOWN ---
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

                    # --- 4. ALL 5 FINGERS OPEN: LEFT CLICK (WITH HOLD RING) ---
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

                    # --- 5. 4 FINGERS (THUMB TUCKED): SWIPE LEFT / RIGHT FOR TABS ---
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

                    # --- 6. STATIC HOLDS: 3F = RESET ZOOM, FIST (0F) = MINIMIZE ---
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

            # Top HUD bar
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
