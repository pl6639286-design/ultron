# ULTRON OS — VS Code Import & Setup Guide

Complete step-by-step guide to import, configure, and run **ULTRON OS** locally in **VS Code** on Windows, macOS, or Linux.

---

## 1. Prerequisites
Install these first:
- **Node.js 20 LTS or 22 LTS** (`node -v` to verify)
- **VS Code**
- **Git** (optional, for cloning)
- **Python 3.10+** (only needed if you want Windows desktop mouse/keyboard/app automation via `ultron_pc_agent.py`)

---

## 2. Import the Project into VS Code
1. Export or clone the repository folder onto your PC (e.g., `C:\Users\YourName\ultron-os`).
2. Open **VS Code** → **File → Open Folder…** → select the project root folder (the folder containing `package.json`).
3. Open the VS Code terminal (**Ctrl + `**) and install all packages:
   ```bash
   npm install
   ```

### Important Files & Folders to Keep
```text
├── api/index.ts                 # Vercel serverless API entry
├── server.ts                    # Express API + Vite dev server (Gemini, NVIDIA, ElevenLabs)
├── server/firebaseAuth.ts       # Firebase ID token verification
├── src/
│   ├── App.tsx                  # Main state, auth gate, new-chat startup, voice loop
│   ├── index.css                # Tailwind v4 + projection animations
│   ├── assets/images/           # Chamber & hologram artwork
│   ├── components/
│   │   ├── CognitiveCoreView.tsx
│   │   ├── ResearchModeView.tsx
│   │   ├── UltronLiveVoiceOrb.tsx
│   │   ├── UltronTerminalPanel.tsx
│   │   ├── ChatHistoryDrawer.tsx
│   │   ├── SystemSideDrawer.tsx
│   │   ├── AutomationPanel.tsx
│   │   └── ResearchVisuals.tsx
│   └── lib/
│       ├── assistantMode.ts
│       ├── researchTopic.ts
│       ├── automation.ts
│       ├── firebase.ts
│       ├── memoryStore.ts
│       └── pcAgentTemplate.ts
├── firebase-applet-config.json  # Client Firebase project config
├── firestore.rules              # Firestore security rules
├── package.json
├── vite.config.ts
└── .env.example                 # Template of environment variables (copy to .env)
```

---

## 3. Environment Variables (`.env`)
Copy `.env.example` to a new file named **`.env`** in the project root:
```bash
cp .env.example .env
```
*(Never commit `.env` to GitHub!)*

Fill in the keys inside `.env`:
```env
# 1. Google AI Studio Gemini API (FREE tier works for chat, research & Screen Vision!)
# Get free key at: https://aistudio.google.com/apikey
GEMINI_API_KEY="your_google_ai_studio_key"

# 2. ElevenLabs Voice API (for real-time spoken replies)
# Get key at: https://elevenlabs.io
ELEVENLABS_API_KEY="your_elevenlabs_key"
ELEVENLABS_VOICE_ID=""

# 3. Optional NVIDIA Nemotron fallback key
# Get key at: https://build.nvidia.com
NVIDIA_API_KEY=""
NVIDIA_CHAT_MODEL="nvidia/nemotron-3.5-super-vl-120b-a12b"

# 4. Optional comma-separated Google emails allowlist (leave empty = any verified Google account)
ALLOWED_USER_EMAILS=""

# 5. App URL
APP_URL="http://localhost:3000"
```

> **Tip for Screen Vision:** When `GEMINI_API_KEY` is set, **Auto** mode automatically sends shared screen frames (`getDisplayMedia`) straight to Google AI Studio's `gemini-helium` model so ULTRON can see and understand what is on your screen.

---

## 4. No Login Setup Required
Firebase Authentication login has been removed — ULTRON opens directly into the workspace on **`http://localhost:3000`** with automatic local chat history and memory saving (`localStorage`). You do **not** need to download or configure any Firebase files.

---

## 5. Run Locally in VS Code
Start the full-stack server (Express backend + Vite React frontend on port `3000`):
```bash
npm run dev
```
Open **`http://localhost:3000`** in Chrome or Edge.

### Useful Scripts
| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start dev server (`server.ts` + Vite) on port 3000 |
| `npm run lint` | TypeScript type check (`tsc --noEmit`) |
| `npm run build` | Production frontend + server bundle into `dist/` |
| `npm start` | Run built production server (`node dist/server.js`) |

---

## 6. Optional: Real Windows PC Control (`ultron_pc_agent.py`)
Browsers cannot move your OS mouse or launch native `.exe` software directly.
To enable real desktop actions on Windows:
1. Sign in to ULTRON → open the right **Side Panel → Automation Hub → PC Bridge Setup**.
2. Download `ultron_pc_agent.py`.
3. Install the Python dependency:
   ```bash
   pip install pyautogui
   ```
4. Run the agent locally in a **second VS Code terminal**:
   ```bash
   python ultron_pc_agent.py
   ```
5. Copy the printed **Pairing Token** into **Automation Hub → PC Bridge** in the browser (`http://127.0.0.1:8787`). Every OS click/type/launch asks for confirmation in your terminal before executing.

---

## 7. Common VS Code Fixes
- **Port 3000 already in use:** Stop the previous terminal (`Ctrl + C`) or run on another port (`PORT=3001 npm run dev`).
- **Missing `tsx` / package error:** Delete `node_modules` and re-run `npm install`.
- **Google sign-in popup says `unauthorized-domain`:** Add `localhost` in Firebase Console → Authentication → Authorized domains.
- **Screen Vision says "no key":** Make sure `.env` is in the **root folder** (same folder as `package.json`), restart `npm run dev`, and check `/api/health` shows `"geminiConfigured": true`.
