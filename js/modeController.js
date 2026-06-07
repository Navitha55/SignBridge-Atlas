/**
 * modeController.js
 * ──────────────────────────────────────────────
 * Manages the active mode state machine.
 * Enforces mutual exclusivity between Sign & Voice.
 * Cleans up streams before switching.
 * ──────────────────────────────────────────────
 */

import { GestureEngine } from './gestureEngine.js';
import { VoiceEngine }   from './voiceEngine.js';

export class ModeController {
  constructor(ui, recovery) {
    this.ui       = ui;
    this.recovery = recovery;

    this._currentMode  = null;   // null | 'sign' | 'voice'
    this._transitioning = false;

    this._gesture = new GestureEngine(ui, recovery);
    this._voice   = new VoiceEngine(ui, recovery);

    // Wire gesture events
    this._gesture.onGestureDetected = (data) => this._handleGesture(data);
    this._voice.onIntentDetected    = (data) => this._handleIntent(data);
  }

  get currentMode() { return this._currentMode; }

  // ══════════════════════════════════════
  //  Mode Switching (Public API)
  // ══════════════════════════════════════

  async switchMode(newMode) {
    if (this._transitioning) return;
    if (newMode === this._currentMode) return;

    this._transitioning = true;
    console.log(`[Mode] Switching: ${this._currentMode ?? 'none'} → ${newMode}`);

    try {
      // 1. Stop current mode
      await this._stopCurrentMode();

      // 2. Reset recovery state
      this.recovery.reset();

      // 3. Update UI for new mode
      this.ui.setDashboardMode(newMode);
      this._currentMode = newMode;

      // 4. Initialize new mode
      await this._startMode(newMode);
    } catch (err) {
      console.error('[Mode] Switch failed:', err);
      this.ui.setStatus('error', `Failed to start ${newMode} mode`);
    } finally {
      this._transitioning = false;
    }
  }

  async stopAll() {
    await this._stopCurrentMode();
    this._currentMode = null;
    this.recovery.reset();
  }

  // ══════════════════════════════════════
  //  Internal Mode Lifecycle
  // ══════════════════════════════════════

  async _stopCurrentMode() {
    if (!this._currentMode) return;

    if (this._currentMode === 'sign') {
      this._gesture.stop();
    } else if (this._currentMode === 'voice') {
      this._voice.stop();
    }

    // Brief pause to let hardware release
    await new Promise(r => setTimeout(r, 250));
  }

  async _startMode(mode) {
    if (mode === 'sign') {
      const video  = document.getElementById('sign-video');
      const canvas = document.getElementById('sign-canvas');

      if (!video || !canvas) {
        throw new Error('Video/canvas elements not found');
      }

      this.ui.setCameraHWStatus('initializing', 'Starting camera…');
      await this._gesture.start(video, canvas);

    } else if (mode === 'voice') {
      if (!this._voice.isSupported) {
        this.ui.setMicHWStatus('error', 'Not Supported');
        this.ui.setStatus('error', 'Speech recognition not available in this browser');
        this.ui.showRecoveryBanner('Web Speech API not supported. Try Chrome or Edge.');
        return;
      }
      this._voice.start();
    }
  }

  // ══════════════════════════════════════
  //  Event Handlers
  // ══════════════════════════════════════

  _handleGesture(data) {
    if (this._currentMode !== 'sign') return;
    this.ui.displayGesture(data);
    this.ui.setLastAction(data.action);
    this.ui.setStatus('active', 'Gesture detected');

    // Execute gesture actions
    this._executeGestureAction(data);
  }

  _handleIntent(data) {
    if (this._currentMode !== 'voice') return;
    // voiceEngine already calls ui.displayIntent and ui.setLastAction
    // and executes accessibility actions — nothing extra needed here
    console.log('[Mode] Intent:', data.intent, '|', data.rawText);
  }

  // ══════════════════════════════════════
  //  Gesture Action Execution
  // ══════════════════════════════════════

  _executeGestureAction({ gesture, action }) {
    // Extract clean action name from gesture string (removes emoji)
    const actionKey = action.toLowerCase().replace(/\s+/g, '_');

    switch (actionKey) {
      case 'go_back':
        history.back();
        break;
      case 'go_forward':
        history.forward();
        break;
      case 'scrolled_up':
      case 'scroll_up':
        window.scrollBy({ top: -200, behavior: 'smooth' });
        break;
      case 'scrolled_down':
      case 'scroll_down':
        window.scrollBy({ top: 200, behavior: 'smooth' });
        break;
      case 'toggle_zoom': {
        const zoom = parseFloat(document.body.style.zoom || '1');
        document.body.style.zoom = String(zoom > 1 ? 1 : 1.3);
        break;
      }
      default:
        break; // hello, yes, no, next, select — display only
    }
  }
}
