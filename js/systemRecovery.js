/**
 * systemRecovery.js
 * ──────────────────────────────────────────────
 * Auto-recovery mechanisms for camera and voice streams.
 * Exponential backoff, health checks, gesture stability.
 * ──────────────────────────────────────────────
 */

const BACKOFF_BASE    = 1000;  // ms
const BACKOFF_MAX     = 30000; // ms
const BACKOFF_FACTOR  = 2;

export class SystemRecovery {
  constructor(ui) {
    this.ui = ui;

    // Camera recovery state
    this._cameraRetryCount   = 0;
    this._cameraRetryTimer   = null;
    this._cameraActive       = false;
    this._cameraRecovering   = false;
    this._onCameraRecover    = null; // callback: async () => void

    // Voice recovery state
    this._voiceRetryCount    = 0;
    this._voiceRetryTimer    = null;
    this._voiceActive        = false;
    this._voiceRecovering    = false;
    this._onVoiceRecover     = null; // callback: () => void

    // Gesture stability buffer
    this._lastValidGesture   = null;
    this._gestureHoldTimer   = null;
    this._gestureHoldMs      = 3000; // hold last valid gesture 3s
  }

  // ══════════════════════════════════════
  //  Camera Recovery
  // ══════════════════════════════════════

  enableCameraRecovery(recoverCallback) {
    this._onCameraRecover  = recoverCallback;
    this._cameraActive     = true;
    this._cameraRetryCount = 0;
  }

  disableCameraRecovery() {
    this._cameraActive = false;
    if (this._cameraRetryTimer) clearTimeout(this._cameraRetryTimer);
    this._cameraRetryTimer  = null;
    this._cameraRecovering  = false;
    this._cameraRetryCount  = 0;
  }

  notifyCameraError(err) {
    if (!this._cameraActive || this._cameraRecovering) return;
    console.warn('[Recovery] Camera error:', err);
    this._scheduleCameraRetry();
  }

  notifyCameraSuccess() {
    this._cameraRetryCount = 0;
    this._cameraRecovering = false;
    if (this._cameraRetryTimer) clearTimeout(this._cameraRetryTimer);
    this._cameraRetryTimer = null;
    this.ui.hideRecoveryBanner();
    this.ui.setCameraHWStatus('active', 'Camera Active');
  }

  _scheduleCameraRetry() {
    this._cameraRecovering = true;
    const delay = Math.min(
      BACKOFF_BASE * Math.pow(BACKOFF_FACTOR, this._cameraRetryCount),
      BACKOFF_MAX
    );
    this._cameraRetryCount++;

    const secs = Math.round(delay / 1000);
    this.ui.showRecoveryBanner(`Reconnecting camera… retry in ${secs}s`);
    this.ui.setCameraHWStatus('recovering', 'Reconnecting…');
    this.ui.setStatus('recovering', 'Camera reconnecting…');

    console.log(`[Recovery] Camera retry #${this._cameraRetryCount} in ${delay}ms`);

    this._cameraRetryTimer = setTimeout(async () => {
      if (!this._cameraActive) return;
      try {
        await this._onCameraRecover();
        this.notifyCameraSuccess();
      } catch (e) {
        console.warn('[Recovery] Camera retry failed:', e);
        this._cameraRecovering = false;
        this._scheduleCameraRetry();
      }
    }, delay);
  }

  // ══════════════════════════════════════
  //  Voice Recovery
  // ══════════════════════════════════════

  enableVoiceRecovery(recoverCallback) {
    this._onVoiceRecover  = recoverCallback;
    this._voiceActive     = true;
    this._voiceRetryCount = 0;
  }

  disableVoiceRecovery() {
    this._voiceActive = false;
    if (this._voiceRetryTimer) clearTimeout(this._voiceRetryTimer);
    this._voiceRetryTimer  = null;
    this._voiceRecovering  = false;
    this._voiceRetryCount  = 0;
  }

  notifyVoiceStopped(reason) {
    if (!this._voiceActive || this._voiceRecovering) return;
    console.log('[Recovery] Voice stopped:', reason);
    // Short delay before restart to avoid tight restart loops
    this._scheduleVoiceRetry(reason === 'error' ? 500 : 200);
  }

  notifyVoiceSuccess() {
    this._voiceRetryCount = 0;
    this._voiceRecovering = false;
    if (this._voiceRetryTimer) clearTimeout(this._voiceRetryTimer);
    this._voiceRetryTimer = null;
    this.ui.hideRecoveryBanner();
    this.ui.setMicHWStatus('active', 'Mic Active');
    this.ui.setStatus('active', 'Listening…');
  }

  notifyVoiceError(event) {
    if (!this._voiceActive) return;
    const nonFatal = ['no-speech', 'audio-capture', 'network'];
    if (nonFatal.includes(event.error)) {
      this._scheduleVoiceRetry(1000);
    } else {
      console.warn('[Recovery] Voice error (fatal):', event.error);
      this.ui.showRecoveryBanner(`Mic error: ${event.error}. Retrying…`);
      this._scheduleVoiceRetry(2000);
    }
  }

  _scheduleVoiceRetry(delay) {
    if (!this._voiceActive || this._voiceRecovering) return;
    this._voiceRecovering = true;

    const backoffDelay = Math.min(
      delay * Math.pow(BACKOFF_FACTOR, this._voiceRetryCount),
      BACKOFF_MAX
    );
    this._voiceRetryCount++;

    this.ui.setMicHWStatus('recovering', 'Restarting…');

    this._voiceRetryTimer = setTimeout(() => {
      if (!this._voiceActive) return;
      this._voiceRecovering = false;
      try {
        this._onVoiceRecover();
        this.notifyVoiceSuccess();
      } catch (e) {
        console.warn('[Recovery] Voice restart failed:', e);
        this._scheduleVoiceRetry(1500);
      }
    }, backoffDelay);
  }

  // ══════════════════════════════════════
  //  Gesture Stability Buffer
  // ══════════════════════════════════════

  /**
   * Called by gestureEngine with new detection.
   * Returns the gesture to display (stable or held).
   */
  processGestureStability(newGesture) {
    if (newGesture) {
      this._lastValidGesture = newGesture;
      this._resetGestureHold();
      return newGesture;
    }

    // No new detection — return held gesture if within window
    return this._lastValidGesture;
  }

  _resetGestureHold() {
    if (this._gestureHoldTimer) clearTimeout(this._gestureHoldTimer);
    this._gestureHoldTimer = setTimeout(() => {
      this._lastValidGesture = null;
    }, this._gestureHoldMs);
  }

  clearGestureBuffer() {
    this._lastValidGesture = null;
    if (this._gestureHoldTimer) clearTimeout(this._gestureHoldTimer);
    this._gestureHoldTimer = null;
  }

  // ══════════════════════════════════════
  //  Full Reset
  // ══════════════════════════════════════

  reset() {
    this.disableCameraRecovery();
    this.disableVoiceRecovery();
    this.clearGestureBuffer();
    this.ui.hideRecoveryBanner();
  }
}
