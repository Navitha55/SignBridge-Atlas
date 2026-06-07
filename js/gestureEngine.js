/**
 * gestureEngine.js
 * ──────────────────────────────────────────────
 * MediaPipe Hands integration + gesture classification.
 * Multi-frame stabilization, confidence scoring,
 * finger state detection, thumb vector analysis.
 * ──────────────────────────────────────────────
 */

// MediaPipe landmark indices
const LM = {
  WRIST:       0,
  THUMB_CMC:   1, THUMB_MCP:   2, THUMB_IP:    3, THUMB_TIP:   4,
  INDEX_MCP:   5, INDEX_PIP:   6, INDEX_DIP:   7, INDEX_TIP:   8,
  MIDDLE_MCP:  9, MIDDLE_PIP: 10, MIDDLE_DIP:  11, MIDDLE_TIP: 12,
  RING_MCP:   13, RING_PIP:   14, RING_DIP:    15, RING_TIP:   16,
  PINKY_MCP:  17, PINKY_PIP:  18, PINKY_DIP:   19, PINKY_TIP:  20,
};

const FINGER_TIPS = [LM.THUMB_TIP, LM.INDEX_TIP, LM.MIDDLE_TIP, LM.RING_TIP, LM.PINKY_TIP];
const FINGER_PIPS = [LM.THUMB_IP,  LM.INDEX_PIP, LM.MIDDLE_PIP, LM.RING_PIP, LM.PINKY_PIP];
const FINGER_MCPS = [LM.THUMB_MCP, LM.INDEX_MCP, LM.MIDDLE_MCP, LM.RING_MCP, LM.PINKY_MCP];

// Stabilization buffer size
const STABILITY_FRAMES = 5;
const PINCH_THRESHOLD  = 0.07;

// Gesture → action mapping
const GESTURE_ACTIONS = {
  'Hello':       { action: 'hello',       label: 'Wave Hello',     emoji: '👋' },
  'Stop':        { action: 'stop',        label: 'Stop / Halt',    emoji: '✋' },
  'Next':        { action: 'next',        label: 'Next Item',      emoji: '✌️' },
  'Yes':         { action: 'yes',         label: 'Confirm Yes',    emoji: '👍' },
  'No':          { action: 'no',          label: 'Confirm No',     emoji: '👎' },
  'Select':      { action: 'select',      label: 'Select / Click', emoji: '☝️' },
  'Back':        { action: 'back',        label: 'Go Back',        emoji: '⬅️' },
  'Forward':     { action: 'forward',     label: 'Go Forward',     emoji: '➡️' },
  'Zoom Toggle': { action: 'zoom_toggle', label: 'Toggle Zoom',    emoji: '🤏' },
};

export class GestureEngine {
  constructor(ui, recovery) {
    this.ui       = ui;
    this.recovery = recovery;

    this._hands        = null;
    this._camera       = null;
    this._videoEl      = null;
    this._canvasEl     = null;
    this._canvasCtx    = null;
    this._active       = false;

    // Stabilization
    this._frameBuffer  = [];   // last N gesture names
    this._stableGesture = null;
    this._lastEmittedGesture = null;

    // Callbacks
    this.onGestureDetected = null;
  }

  // ══════════════════════════════════════
  //  Lifecycle
  // ══════════════════════════════════════

  async start(videoEl, canvasEl) {
    if (this._active) return;
    this._videoEl  = videoEl;
    this._canvasEl = canvasEl;
    this._canvasCtx = canvasEl.getContext('2d');
    this._active   = true;
    this._frameBuffer = [];

    try {
      await this._initMediaPipe();
      await this._initCamera();
      this.ui.setCameraHWStatus('active', 'Camera Active');
      this.ui.setStatus('active', 'Detecting gestures…');
      this.recovery.enableCameraRecovery(() => this._reinitCamera());
    } catch (err) {
      this.ui.setCameraHWStatus('error', 'Camera Error');
      this.recovery.notifyCameraError(err);
      throw err;
    }
  }

  stop() {
    this._active = false;
    this.recovery.disableCameraRecovery();
    this.recovery.clearGestureBuffer();

    if (this._camera) {
      try { this._camera.stop(); } catch(_) {}
      this._camera = null;
    }
    if (this._videoEl && this._videoEl.srcObject) {
      this._videoEl.srcObject.getTracks().forEach(t => t.stop());
      this._videoEl.srcObject = null;
    }
    if (this._hands) {
      try { this._hands.close(); } catch(_) {}
      this._hands = null;
    }
    if (this._canvasCtx && this._canvasEl) {
      this._canvasCtx.clearRect(0, 0, this._canvasEl.width, this._canvasEl.height);
    }
    this._frameBuffer   = [];
    this._stableGesture = null;
    this.ui.setCameraHWStatus('idle', 'Camera Off');
  }

  // ══════════════════════════════════════
  //  MediaPipe Init
  // ══════════════════════════════════════

  async _initMediaPipe() {
    // Hands is loaded globally via CDN
    this._hands = new window.Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4/${file}`,
    });

    this._hands.setOptions({
      maxNumHands:       1,
      modelComplexity:   1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence:  0.6,
    });

    this._hands.onResults((results) => this._onHandsResults(results));
    await this._hands.initialize();
  }

  async _initCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: 'user' },
    });
    this._videoEl.srcObject = stream;
    await new Promise((res) => { this._videoEl.onloadedmetadata = res; });
    this._videoEl.play();

    // Use MediaPipe Camera utility if available, else manual RAF loop
    if (window.Camera) {
      this._camera = new window.Camera(this._videoEl, {
        onFrame: async () => {
          if (this._hands && this._active) {
            await this._hands.send({ image: this._videoEl });
          }
        },
        width: 640, height: 480,
      });
      this._camera.start();
    } else {
      this._rafLoop();
    }
  }

  async _reinitCamera() {
    if (this._camera) {
      try { this._camera.stop(); } catch(_) {}
      this._camera = null;
    }
    if (this._videoEl && this._videoEl.srcObject) {
      this._videoEl.srcObject.getTracks().forEach(t => t.stop());
    }
    await this._initCamera();
  }

  _rafLoop() {
    const loop = async () => {
      if (!this._active) return;
      if (this._hands) {
        await this._hands.send({ image: this._videoEl });
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ══════════════════════════════════════
  //  Results Handler
  // ══════════════════════════════════════

  _onHandsResults(results) {
    if (!this._active) return;

    // Draw canvas overlay
    this._drawOverlay(results);

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      this._pushFrame(null);
      return;
    }

    const landmarks = results.multiHandLandmarks[0];
    const rawGesture = this._classifyGesture(landmarks);
    this._pushFrame(rawGesture ? rawGesture.name : null);

    const stableName = this._getStableGesture();
    if (!stableName) return;

    const gesture = rawGesture || (stableName ? { name: stableName, confidence: 0.6 } : null);
    if (!gesture) return;

    const meta = GESTURE_ACTIONS[stableName];
    if (!meta) return;

    const payload = {
      gesture:    `${meta.emoji} ${stableName}`,
      action:     meta.label,
      confidence: gesture.confidence || 0.75,
    };

    // Only emit on change
    if (stableName !== this._lastEmittedGesture) {
      this._lastEmittedGesture = stableName;
      const stable = this.recovery.processGestureStability(payload);
      if (stable && this.onGestureDetected) {
        this.onGestureDetected(stable);
      }
    }
  }

  // ══════════════════════════════════════
  //  Canvas Overlay
  // ══════════════════════════════════════

  _drawOverlay(results) {
    if (!this._canvasCtx || !this._canvasEl) return;
    const ctx = this._canvasCtx;
    const { width, height } = this._canvasEl;
    ctx.clearRect(0, 0, width, height);

    if (!results.multiHandLandmarks) return;

    for (const landmarks of results.multiHandLandmarks) {
      // Draw connections
      if (window.drawConnectors && window.HAND_CONNECTIONS) {
        window.drawConnectors(ctx, landmarks, window.HAND_CONNECTIONS, {
          color: 'rgba(124, 58, 237, 0.7)', lineWidth: 3,
        });
      }
      // Draw landmarks
      if (window.drawLandmarks) {
        window.drawLandmarks(ctx, landmarks, {
          color: '#a78bfa', fillColor: '#7c3aed', lineWidth: 2, radius: 5,
        });
      }
    }
  }

  // ══════════════════════════════════════
  //  Multi-frame Stabilization
  // ══════════════════════════════════════

  _pushFrame(gestureName) {
    this._frameBuffer.push(gestureName);
    if (this._frameBuffer.length > STABILITY_FRAMES) {
      this._frameBuffer.shift();
    }
  }

  _getStableGesture() {
    if (this._frameBuffer.length < STABILITY_FRAMES) return null;
    const counts = {};
    for (const g of this._frameBuffer) {
      if (g) counts[g] = (counts[g] || 0) + 1;
    }
    // Require majority (> 60% of frames)
    const threshold = Math.ceil(STABILITY_FRAMES * 0.6);
    let best = null, bestCount = 0;
    for (const [name, count] of Object.entries(counts)) {
      if (count >= threshold && count > bestCount) {
        best = name; bestCount = count;
      }
    }
    return best;
  }

  // ══════════════════════════════════════
  //  Gesture Classification
  // ══════════════════════════════════════

  _classifyGesture(lm) {
    const fingers = this._getFingerStates(lm);
    const [thumb, index, middle, ring, pinky] = fingers;
    const allExtended  = fingers.every(Boolean);
    const noneExtended = !fingers.some(Boolean);
    const othersFolded = !middle && !ring && !pinky;

    // ── Fist / Stop ──
    if (noneExtended) {
      return { name: 'Stop', confidence: this._fistConfidence(lm) };
    }

    // ── Open Palm ──
    if (allExtended) {
      const wristX = lm[LM.WRIST].x;
      if (wristX < 0.35) return { name: 'Back',    confidence: 0.82 };
      if (wristX > 0.65) return { name: 'Forward', confidence: 0.82 };
      return { name: 'Hello', confidence: 0.90 };
    }

    // ── Peace / Next ──
    if (!thumb && index && middle && !ring && !pinky) {
      return { name: 'Next', confidence: 0.88 };
    }

    // ── Point / Select ──
    if (!thumb && index && !middle && !ring && !pinky) {
      return { name: 'Select', confidence: 0.90 };
    }

    // ── Thumb gestures ──
    if (thumb && !index && !middle && !ring && !pinky) {
      const tipY = lm[LM.THUMB_TIP].y;
      const wristY = lm[LM.WRIST].y;
      if (tipY < wristY - 0.05) return { name: 'Yes', confidence: 0.88 };
      if (tipY > wristY + 0.05) return { name: 'No',  confidence: 0.88 };
    }

    // ── Pinch / Zoom ──
    const pinchDist = this._dist(lm[LM.THUMB_TIP], lm[LM.INDEX_TIP]);
    if (pinchDist < PINCH_THRESHOLD && !middle && !ring && !pinky) {
      const confidence = 1 - (pinchDist / PINCH_THRESHOLD);
      return { name: 'Zoom Toggle', confidence: Math.min(confidence * 1.2, 0.92) };
    }

    return null;
  }

  // ══════════════════════════════════════
  //  Finger State Detection
  // ══════════════════════════════════════

  _getFingerStates(lm) {
    return [
      this._isThumbExtended(lm),
      this._isFingerExtended(lm, 1), // index
      this._isFingerExtended(lm, 2), // middle
      this._isFingerExtended(lm, 3), // ring
      this._isFingerExtended(lm, 4), // pinky
    ];
  }

  /** Non-thumb fingers: TIP y < PIP y (tip higher than pip = extended) */
  _isFingerExtended(lm, fingerIdx) {
    const tip = lm[FINGER_TIPS[fingerIdx]];
    const pip = lm[FINGER_PIPS[fingerIdx]];
    return tip.y < pip.y;
  }

  /** Thumb: use x-axis distance from index MCP as proxy for extension */
  _isThumbExtended(lm) {
    const thumbTip = lm[LM.THUMB_TIP];
    const indexMCP = lm[LM.INDEX_MCP];
    return this._dist(thumbTip, indexMCP) > 0.10;
  }

  _dist(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  _fistConfidence(lm) {
    // Higher confidence when all fingertips are close to palm
    const palmCenter = lm[LM.WRIST];
    const avgDist = FINGER_TIPS.reduce((sum, tipIdx) =>
      sum + this._dist(lm[tipIdx], palmCenter), 0) / FINGER_TIPS.length;
    return Math.max(0.6, 1 - avgDist * 2);
  }
}
