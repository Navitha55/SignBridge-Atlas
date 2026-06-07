/**
 * voiceEngine.js
 * ──────────────────────────────────────────────
 * Web Speech API continuous recognition.
 * Intent-based (not rigid command) matching.
 * 1.5s debounce, noise filtering, auto-restart.
 * ──────────────────────────────────────────────
 */

const DEBOUNCE_MS      = 1500;
const MIN_CONFIDENCE   = 0.25;
const MIN_WORD_COUNT   = 1;

/** Intent patterns — each entry: [regex, intentName, actionLabel] */
const INTENT_PATTERNS = [
  // Navigation
  [/scroll\s*(up|top)/i,              'Scroll Up',      'Scrolled up'],
  [/scroll\s*(down|bottom)/i,         'Scroll Down',    'Scrolled down'],
  [/go\s*back|previous|back/i,        'Go Back',        'Navigated back'],
  [/go\s*forward|next\s*page/i,       'Go Forward',     'Navigated forward'],
  [/scroll\s*left/i,                  'Scroll Left',    'Scrolled left'],
  [/scroll\s*right/i,                 'Scroll Right',   'Scrolled right'],

  // Control
  [/\bstart\b/i,                      'Start',          'Started'],
  [/\bstop\b|\bhalt\b/i,              'Stop',           'Stopped'],
  [/\bpause\b/i,                      'Pause',          'Paused'],
  [/\bresume\b|\bcontinue\b/i,        'Resume',         'Resumed'],
  [/\brefresh\b|\breload\b/i,         'Refresh',        'Page refreshed'],

  // Action
  [/\bselect\b|\bchoose\b|\bpick\b/i, 'Select',         'Item selected'],
  [/\bconfirm\b|\byes\b|\bok\b/i,     'Confirm',        'Confirmed'],
  [/\bcancel\b|\bno\b|\bdismiss\b/i,  'Cancel',         'Cancelled'],
  [/\bopen\b/i,                       'Open',           'Opened'],
  [/\bclose\b/i,                      'Close',          'Closed'],
  [/\bsubmit\b/i,                     'Submit',         'Submitted'],
  [/\bsearch\b/i,                     'Search',         'Search triggered'],

  // Accessibility
  [/increase\s*font|bigger\s*text|font\s*up/i,    'Font Larger',   'Font size increased'],
  [/decrease\s*font|smaller\s*text|font\s*down/i, 'Font Smaller',  'Font size decreased'],
  [/dark\s*mode|night\s*mode/i,       'Dark Mode',      'Dark mode toggled'],
  [/light\s*mode|day\s*mode/i,        'Light Mode',     'Light mode toggled'],
  [/high\s*contrast/i,                'High Contrast',  'High contrast toggled'],
  [/zoom\s*in/i,                      'Zoom In',        'Zoomed in'],
  [/zoom\s*out/i,                     'Zoom Out',       'Zoomed out'],
  [/\bhelp\b/i,                       'Help',           'Help opened'],
];

export class VoiceEngine {
  constructor(ui, recovery) {
    this.ui       = ui;
    this.recovery = recovery;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      this._supported = false;
      return;
    }
    this._supported = true;
    this._recognition = new SpeechRec();
    this._active      = false;
    this._debounceTimer = null;
    this._lastCommandAt = 0;
    this._intentionalStop = false;

    this.onIntentDetected = null;

    this._configureRecognition();
  }

  get isSupported() { return this._supported; }

  // ══════════════════════════════════════
  //  Configuration
  // ══════════════════════════════════════

  _configureRecognition() {
    const r = this._recognition;
    r.continuous   = true;
    r.interimResults = true;
    r.lang         = 'en-US';
    r.maxAlternatives = 3;

    r.onstart = () => {
      this._active = true;
      this.ui.setMicHWStatus('active', 'Mic Active');
      this.ui.setStatus('active', 'Listening…');
      this.ui.setWaveActive(true);
      this.recovery.notifyVoiceSuccess();
    };

    r.onresult = (event) => this._onResult(event);
    r.onerror  = (event) => this._onError(event);
    r.onend    = () => this._onEnd();
  }

  // ══════════════════════════════════════
  //  Lifecycle
  // ══════════════════════════════════════

  start() {
    if (!this._supported) {
      this.ui.setMicHWStatus('error', 'Not Supported');
      this.ui.setStatus('error', 'Web Speech API not supported');
      return;
    }
    if (this._active) return;

    this._intentionalStop = false;
    try {
      this._recognition.start();
      this.ui.setMicHWStatus('initializing', 'Starting…');
      this.recovery.enableVoiceRecovery(() => this._safeRestart());
    } catch (err) {
      console.warn('[Voice] Start error:', err);
      this.recovery.notifyVoiceStopped('error');
    }
  }

  stop() {
    this._intentionalStop = true;
    this._active = false;
    this.recovery.disableVoiceRecovery();
    clearTimeout(this._debounceTimer);

    try { this._recognition.stop(); } catch(_) {}
    this.ui.setMicHWStatus('idle', 'Mic Off');
    this.ui.setWaveActive(false);
  }

  _safeRestart() {
    if (this._intentionalStop) return;
    try {
      this._recognition.start();
    } catch (e) {
      // Already running — this is fine
      if (e.name !== 'InvalidStateError') throw e;
    }
  }

  // ══════════════════════════════════════
  //  Recognition Handlers
  // ══════════════════════════════════════

  _onResult(event) {
    let finalText = '';
    let interimText = '';

    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      const text   = result[0].transcript.trim();
      if (result.isFinal) {
        finalText += text + ' ';
      } else {
        interimText += text;
      }
    }

    // Show interim text as live transcript
    if (interimText) {
      this.ui.updateVoiceTranscript(interimText);
    }

    if (!finalText.trim()) return;

    // Noise filter: minimum word count
    const words = finalText.trim().split(/\s+/);
    if (words.length < MIN_WORD_COUNT) return;

    // Best confidence across alternatives
    let bestConfidence = 0;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      if (event.results[i].isFinal) {
        bestConfidence = Math.max(bestConfidence, event.results[i][0].confidence || 0.5);
      }
    }
    if (bestConfidence < MIN_CONFIDENCE && bestConfidence > 0) return;

    this._processText(finalText.trim(), bestConfidence || 0.7);
  }

  _onError(event) {
    console.warn('[Voice] Recognition error:', event.error);
    this._active = false;
    this.ui.setWaveActive(false);
    if (!this._intentionalStop) {
      this.recovery.notifyVoiceError(event);
    }
  }

  _onEnd() {
    this._active = false;
    this.ui.setWaveActive(false);
    if (!this._intentionalStop) {
      this.recovery.notifyVoiceStopped('end');
    }
  }

  // ══════════════════════════════════════
  //  Intent Matching
  // ══════════════════════════════════════

  _processText(text, confidence) {
    // Debounce: ignore commands within cooldown window
    const now = Date.now();
    if (now - this._lastCommandAt < DEBOUNCE_MS) {
      console.log('[Voice] Debounced:', text);
      return;
    }

    const match = this._matchIntent(text);
    if (!match) {
      this.ui.updateVoiceTranscript(text);
      return;
    }

    this._lastCommandAt = now;

    const payload = {
      intent:     match.intent,
      rawText:    text,
      confidence: Math.max(confidence, 0.6),
      action:     match.action,
    };

    this.ui.displayIntent(payload);
    this.ui.setLastAction(match.action);
    this.ui.setStatus('active', 'Listening…');

    if (this.onIntentDetected) {
      this.onIntentDetected(payload);
    }

    // Execute accessibility actions
    this._executeAction(match.intent);
  }

  _matchIntent(text) {
    for (const [pattern, intent, action] of INTENT_PATTERNS) {
      if (pattern.test(text)) {
        return { intent, action };
      }
    }
    return null;
  }

  // ══════════════════════════════════════
  //  Accessibility Action Execution
  // ══════════════════════════════════════

  _executeAction(intent) {
    switch (intent) {
      case 'Scroll Up':
        window.scrollBy({ top: -200, behavior: 'smooth' });
        break;
      case 'Scroll Down':
        window.scrollBy({ top: 200, behavior: 'smooth' });
        break;
      case 'Go Back':
        history.back();
        break;
      case 'Go Forward':
        history.forward();
        break;
      case 'Refresh':
        location.reload();
        break;
      case 'Font Larger':
        this._adjustFontSize(2);
        break;
      case 'Font Smaller':
        this._adjustFontSize(-2);
        break;
      case 'High Contrast': {
        const current = document.documentElement.getAttribute('data-contrast');
        document.documentElement.setAttribute('data-contrast',
          current === 'high' ? 'normal' : 'high');
        break;
      }
      case 'Zoom In':
        document.body.style.zoom = String(parseFloat(document.body.style.zoom || '1') + 0.1);
        break;
      case 'Zoom Out':
        document.body.style.zoom = String(Math.max(0.5, parseFloat(document.body.style.zoom || '1') - 0.1));
        break;
      default:
        break;
    }
  }

  _adjustFontSize(delta) {
    const root = document.documentElement;
    const current = parseFloat(getComputedStyle(root).fontSize);
    root.style.fontSize = `${Math.max(12, Math.min(28, current + delta))}px`;
  }
}
