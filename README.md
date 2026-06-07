# 🌉 SignBridge Atlas

**A production-grade, browser-based accessibility system for Sign Language Recognition and Voice Navigation.**

[![Static Site](https://img.shields.io/badge/deployment-static-brightgreen)](https://pages.github.com)
[![No Dependencies](https://img.shields.io/badge/runtime_deps-none-blue)](.)
[![Accessibility](https://img.shields.io/badge/accessibility-WCAG_2.1-purple)](.)
[![MediaPipe](https://img.shields.io/badge/AI-MediaPipe_Hands-orange)](https://mediapipe.dev)

---

## Overview

SignBridge Atlas is a **privacy-first, mode-driven** accessibility tool that runs entirely in the browser. It requires no server, no build step, and stores no data. All processing is 100% local.

### Key Principles
- 🔐 **Permission-First**: Requests camera + mic upfront, activates only what the selected mode needs
- 🧭 **Mode Isolation**: Only one mode is ever active — hardware is fully released before switching
- 🔁 **Auto-Recovery**: Camera disconnects and voice recognition failures are handled automatically
- 📦 **Static Deployable**: Works on GitHub Pages, Vercel, Netlify out of the box

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    SignBridge Atlas                      │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │           Permission Gateway Screen             │   │
│  │   Camera ✅  │  Microphone ✅  →  [Proceed]     │   │
│  └───────────────────────┬─────────────────────────┘   │
│                          │                              │
│  ┌───────────────────────▼─────────────────────────┐   │
│  │              Mode Selector Screen               │   │
│  │    ┌─────────────┐    ┌─────────────────┐       │   │
│  │    │  Sign Mode  │    │   Voice Mode    │       │   │
│  │    │   👋 Cam    │    │    🎤 Mic       │       │   │
│  │    └──────┬──────┘    └────────┬────────┘       │   │
│  └───────────┼────────────────────┼────────────────┘   │
│              │                    │                     │
│  ┌───────────▼────────────────────▼────────────────┐   │
│  │                 Dashboard Screen                │   │
│  │  ┌──────────────┐    ┌──────────────────────┐  │   │
│  │  │  Feed Panel  │    │    Status Panel      │  │   │
│  │  │ (Video/Wave) │    │  • Detected          │  │   │
│  │  │              │    │  • Confidence        │  │   │
│  │  │ Gesture Ref  │    │  • Last Action       │  │   │
│  │  │ Voice Cmds   │    │  • History           │  │   │
│  │  └──────────────┘    └──────────────────────┘  │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌──────────────────────────────────────────────────┐  │
│  │             Module Layer (ES6)                   │  │
│  │  modeController → gestureEngine / voiceEngine   │  │
│  │  systemRecovery → auto-restart with backoff     │  │
│  │  uiController   → all DOM updates               │  │
│  └──────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

---

## Project Structure

```
SignBridge-Atlas/
│
├── index.html              # 3-screen app shell
├── style.css               # Main stylesheet
├── app.js                  # Entry point, permission flow
│
├── js/
│   ├── modeController.js   # Mode state machine
│   ├── gestureEngine.js    # MediaPipe + gesture logic
│   ├── voiceEngine.js      # Web Speech API + intents
│   ├── systemRecovery.js   # Auto-restart, backoff
│   └── uiController.js     # DOM updates only
│
├── assets/
│   └── styles/
│       └── variables.css   # CSS design tokens
│
├── README.md
├── .gitignore
└── package.json            # Optional dev server
```

---

## Gesture Mapping

| Gesture | Hand Shape | Action | Description |
|---------|-----------|--------|-------------|
| 👋 Hello | Open Palm (center) | `hello` | Wave greeting |
| ✋ Stop | Closed Fist | `stop` | Stop / Halt current process |
| ✌️ Next | Peace Sign | `next` | Move to next item |
| 👍 Yes | Thumb Up | `yes` | Confirm / Approve |
| 👎 No | Thumb Down | `no` | Reject / Deny |
| ☝️ Select | Point (index only) | `select` | Select / Click |
| ⬅️ Back | Open Palm (left side) | `back` | Navigate backwards |
| ➡️ Forward | Open Palm (right side) | `forward` | Navigate forwards |
| 🤏 Zoom | Pinch (thumb + index) | `zoom_toggle` | Toggle zoom |

**Stabilization**: Gesture must appear in 3+ of 5 consecutive frames to trigger (60% majority vote).

---

## Voice Intent Mapping

| Say | Intent | Action Performed |
|-----|--------|------------------|
| "Scroll up" / "Scroll top" | Scroll Up | `window.scrollBy(-200)` |
| "Scroll down" / "Scroll bottom" | Scroll Down | `window.scrollBy(200)` |
| "Go back" / "Previous" / "Back" | Go Back | `history.back()` |
| "Go forward" / "Next page" | Go Forward | `history.forward()` |
| "Refresh" / "Reload" | Refresh | `location.reload()` |
| "Start" | Start | Display only |
| "Stop" / "Halt" | Stop | Display only |
| "Pause" | Pause | Display only |
| "Resume" / "Continue" | Resume | Display only |
| "Select" / "Choose" / "Pick" | Select | Display only |
| "Confirm" / "Yes" / "OK" | Confirm | Display only |
| "Cancel" / "No" / "Dismiss" | Cancel | Display only |
| "Increase font" / "Bigger text" | Font Larger | `fontSize += 2px` |
| "Decrease font" / "Smaller text" | Font Smaller | `fontSize -= 2px` |
| "Dark mode" / "Night mode" | Dark Mode | CSS class toggle |
| "High contrast" | High Contrast | `data-contrast` toggle |
| "Zoom in" | Zoom In | `document.body.style.zoom +0.1` |
| "Zoom out" | Zoom Out | `document.body.style.zoom -0.1` |
| "Help" | Help | Display only |
| "Search" | Search | Display only |
| "Submit" | Submit | Display only |
| "Open" | Open | Display only |
| "Close" | Close | Display only |

**Debounce**: 1.5 second cooldown between commands to prevent accidental triggers.

---

## Setup & Running Locally

### Option 1: Direct File Open
Simply open `index.html` in **Chrome** or **Edge**. Camera/mic permissions work over `file://` in most Chromium browsers.

> ⚠️ For Firefox, you must use a local HTTP server (see below).

### Option 2: Local Dev Server
```bash
# Install once
npm install

# Run
npm run dev
# → Opens at http://localhost:3000
```

Or without npm:
```bash
npx serve . -p 3000
```

---

## Deployment Guide

### GitHub Pages
1. Push this folder to a GitHub repository
2. Go to **Settings → Pages**
3. Set Source to `main` branch, root `/`
4. Your app is live at `https://yourusername.github.io/SignBridge-Atlas`

### Vercel
```bash
npx vercel --prod
```
Or connect your GitHub repo at [vercel.com](https://vercel.com) — zero configuration needed.

### Netlify
Drag-and-drop the `SignBridge-Atlas/` folder to [app.netlify.com/drop](https://app.netlify.com/drop).

> No build step required for any platform. This is a fully static site.

---

## Browser Permission Requirements

| Permission | Required For | Notes |
|------------|-------------|-------|
| Camera | Sign Language Mode | HD preferred (640×480+) |
| Microphone | Voice Navigation Mode | Any mic works |

Both permissions are requested on first load. If denied:
- The affected mode is disabled with a clear error message
- The other mode remains available
- A retry button allows re-requesting permissions

---

## Browser Compatibility

| Browser | Sign Mode | Voice Mode | Notes |
|---------|-----------|------------|-------|
| Chrome 80+ | ✅ Full | ✅ Full | Recommended |
| Edge 80+ | ✅ Full | ✅ Full | Recommended |
| Firefox | ✅ Full | ⚠️ Partial | `SpeechRecognition` may require flag |
| Safari 15+ | ⚠️ Limited | ❌ Not supported | WebKit SpeechRecognition issues |

---

## System Recovery

### Camera Recovery
When the camera disconnects or MediaPipe fails:
1. `systemRecovery.notifyCameraError()` is called
2. A yellow "Reconnecting camera…" banner appears
3. Auto-retry with **exponential backoff**: 1s → 2s → 4s → 8s → 30s max
4. On success, banner hides and detection resumes automatically

### Voice Recovery
When speech recognition stops (network error, browser timeout, silence):
1. `onend` / `onerror` handlers fire
2. `systemRecovery.notifyVoiceStopped()` is called
3. Auto-restart after short delay (200–500ms for non-errors)
4. Exponential backoff for persistent failures

### Gesture Stability Buffer
- Last valid gesture is held for **3 seconds** after detection stops
- Prevents flickering between "no gesture" and a gesture during brief occlusions
- Cleared on mode switch

---

## Accessibility Features

- **ARIA roles & labels** on all interactive elements
- **aria-live regions** for all dynamic content (detections, status, transcript)
- **Keyboard navigation**: Mode cards focusable with Tab, activatable with Enter/Space
- **High contrast mode**: UI toggle + respects `prefers-contrast: more`
- **Reduced motion**: All CSS transitions disabled when `prefers-reduced-motion: reduce`
- **Focus rings**: Clear focus indicators on all interactive elements
- **Semantic HTML**: `<section>`, `<header>`, `<aside>`, `<article>`, `<ul>` throughout

---

## Technical Details

### MediaPipe Hands
- Model: `@mediapipe/hands@0.4` (CDN)
- Detection confidence: 0.7 minimum
- Tracking confidence: 0.6 minimum
- Max hands: 1 (performance optimized)

### Gesture Algorithm
```
1. Extract 21 landmarks (x, y, z normalized coordinates)
2. Compute finger states (extended/folded) per finger
3. Analyze thumb direction via tip-to-wrist vector
4. Check pinch distance (thumb tip ↔ index tip)
5. Push result to 5-frame rolling buffer
6. Emit only if 60%+ majority vote across buffer
7. Hold last valid gesture for 3s (stability buffer)
```

### Voice Intent Algorithm
```
1. Web Speech API emits interim + final results
2. Interim results shown live in transcript display
3. Final results: filter < 1 word, < 0.25 confidence
4. Run through 25 regex intent patterns
5. Apply 1.5s debounce to prevent duplicate triggers
6. Execute corresponding DOM/navigation action
7. Log to history panel
```

---

## License

MIT — Free to use, modify, and deploy.

---

*Built with ❤️ for accessibility. Powered by MediaPipe Hands and the Web Speech API.*
