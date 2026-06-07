/**
 * uiController.js
 * ──────────────────────────────────────────────
 * All DOM manipulation lives here.
 * No business logic — pure UI state management.
 * ──────────────────────────────────────────────
 */

export class UIController {
  constructor() {
    // ── Screens ──
    this.screens = {
      gateway:    document.getElementById('screen-gateway'),
      modeSelect: document.getElementById('screen-mode-select'),
      dashboard:  document.getElementById('screen-dashboard'),
    };

    // ── Gateway Elements ──
    this.gateway = {
      camStatus:   document.getElementById('perm-camera-status'),
      micStatus:   document.getElementById('perm-mic-status'),
      camItem:     document.getElementById('perm-camera-item'),
      micItem:     document.getElementById('perm-mic-item'),
      grantBtn:    document.getElementById('btn-grant-permissions'),
      retryBtn:    document.getElementById('btn-retry-permissions'),
      errorPanel:  document.getElementById('gateway-error'),
      errorMsg:    document.getElementById('gateway-error-msg'),
    };

    // ── Dashboard Elements ──
    this.dash = {
      modeLabel:      document.getElementById('dash-mode-label'),
      modeIcon:       document.getElementById('dash-mode-icon'),
      switchBtn:      document.getElementById('btn-switch-mode'),
      contrastBtn:    document.getElementById('btn-contrast-toggle'),
      statusDot:      document.getElementById('status-dot'),
      statusLabel:    document.getElementById('status-label'),

      // Detection panel
      detectionName:  document.getElementById('detection-name'),
      detectionSub:   document.getElementById('detection-sub'),
      confidenceFill: document.getElementById('confidence-fill'),
      confidenceVal:  document.getElementById('confidence-val'),
      lastAction:     document.getElementById('last-action'),
      historyList:    document.getElementById('history-list'),

      // Sign mode
      signPanel:      document.getElementById('panel-sign'),
      videoEl:        document.getElementById('sign-video'),
      canvasEl:       document.getElementById('sign-canvas'),
      cameraStatus:   document.getElementById('camera-hw-status'),

      // Voice mode
      voicePanel:     document.getElementById('panel-voice'),
      voiceTranscript:document.getElementById('voice-transcript'),
      voiceIntent:    document.getElementById('voice-intent-badge'),
      micStatus:      document.getElementById('mic-hw-status'),
      waveBar:        document.querySelectorAll('.wave-bar'),

      // Recovery
      recoveryBanner: document.getElementById('recovery-banner'),
      recoveryMsg:    document.getElementById('recovery-msg'),
    };

    this._highContrast = false;
    this._history = [];
    this._waveInterval = null;

    this._bindContrastToggle();
  }

  // ══════════════════════════════════════
  //  Screen Management
  // ══════════════════════════════════════

  showScreen(name) {
    Object.entries(this.screens).forEach(([key, el]) => {
      if (!el) return;
      el.classList.toggle('screen--active', key === name);
    });
  }

  // ══════════════════════════════════════
  //  Permission Gateway
  // ══════════════════════════════════════

  setPermissionStatus(device, state) {
    // state: 'pending' | 'granted' | 'denied'
    const statusEl = device === 'camera' ? this.gateway.camStatus : this.gateway.micStatus;
    const itemEl   = device === 'camera' ? this.gateway.camItem   : this.gateway.micItem;
    if (!statusEl || !itemEl) return;

    statusEl.className = `perm-status perm-status--${state}`;
    const icons = { pending: '⏳', granted: '✅', denied: '❌' };
    const labels = { pending: 'Pending', granted: 'Granted', denied: 'Denied' };
    statusEl.innerHTML = `<span class="perm-icon">${icons[state]}</span><span>${labels[state]}</span>`;
    itemEl.setAttribute('data-state', state);
  }

  enableGrantButton() {
    if (this.gateway.grantBtn) this.gateway.grantBtn.disabled = false;
  }

  showGatewayError(message) {
    if (this.gateway.errorPanel) this.gateway.errorPanel.classList.add('visible');
    if (this.gateway.errorMsg)   this.gateway.errorMsg.textContent = message;
    if (this.gateway.retryBtn)   this.gateway.retryBtn.style.display = 'inline-flex';
    if (this.gateway.grantBtn)   this.gateway.grantBtn.style.display = 'none';
  }

  hideGatewayError() {
    if (this.gateway.errorPanel) this.gateway.errorPanel.classList.remove('visible');
    if (this.gateway.retryBtn)   this.gateway.retryBtn.style.display = 'none';
    if (this.gateway.grantBtn)   this.gateway.grantBtn.style.display = 'inline-flex';
  }

  // ══════════════════════════════════════
  //  Dashboard Setup
  // ══════════════════════════════════════

  setDashboardMode(mode) {
    // mode: 'sign' | 'voice'
    const isSign = mode === 'sign';

    if (this.dash.modeLabel) this.dash.modeLabel.textContent = isSign ? 'Sign Language Mode' : 'Voice Navigation Mode';
    if (this.dash.modeIcon)  this.dash.modeIcon.textContent  = isSign ? '👋' : '🎤';

    document.documentElement.setAttribute('data-mode', mode);

    if (this.dash.signPanel)  this.dash.signPanel.classList.toggle('panel--active', isSign);
    if (this.dash.voicePanel) this.dash.voicePanel.classList.toggle('panel--active', !isSign);

    this.clearDetection();
    this.setStatus('initializing', 'Initializing…');

    if (!isSign) this._startWaveAnimation();
    else          this._stopWaveAnimation();
  }

  // ══════════════════════════════════════
  //  Status Indicator
  // ══════════════════════════════════════

  setStatus(type, label) {
    // type: 'initializing' | 'active' | 'idle' | 'recovering' | 'error'
    if (this.dash.statusDot)   this.dash.statusDot.setAttribute('data-state', type);
    if (this.dash.statusLabel) this.dash.statusLabel.textContent = label;
  }

  // ══════════════════════════════════════
  //  Gesture Detection Display
  // ══════════════════════════════════════

  displayGesture({ gesture, confidence, action }) {
    if (this.dash.detectionName) {
      this.dash.detectionName.textContent = gesture;
      this.dash.detectionName.classList.add('detection--flash');
      setTimeout(() => this.dash.detectionName.classList.remove('detection--flash'), 300);
    }
    if (this.dash.detectionSub) this.dash.detectionSub.textContent = `→ ${action}`;
    this._updateConfidence(confidence);
  }

  // ══════════════════════════════════════
  //  Voice Intent Display
  // ══════════════════════════════════════

  displayIntent({ intent, rawText, confidence }) {
    if (this.dash.detectionName) {
      this.dash.detectionName.textContent = intent;
      this.dash.detectionName.classList.add('detection--flash');
      setTimeout(() => this.dash.detectionName.classList.remove('detection--flash'), 300);
    }
    if (this.dash.detectionSub) this.dash.detectionSub.textContent = rawText;
    if (this.dash.voiceTranscript) this.dash.voiceTranscript.textContent = `"${rawText}"`;
    if (this.dash.voiceIntent)     this.dash.voiceIntent.textContent = intent;
    this._updateConfidence(confidence);
  }

  updateVoiceTranscript(text) {
    if (this.dash.voiceTranscript) this.dash.voiceTranscript.textContent = `"${text}"`;
  }

  // ══════════════════════════════════════
  //  Confidence Bar
  // ══════════════════════════════════════

  _updateConfidence(score) {
    const pct = Math.round((score || 0) * 100);
    if (this.dash.confidenceFill) {
      this.dash.confidenceFill.style.width = `${pct}%`;
      this.dash.confidenceFill.setAttribute('data-level',
        pct >= 80 ? 'high' : pct >= 50 ? 'mid' : 'low');
    }
    if (this.dash.confidenceVal) this.dash.confidenceVal.textContent = `${pct}%`;
  }

  // ══════════════════════════════════════
  //  Last Action + History
  // ══════════════════════════════════════

  setLastAction(label) {
    if (this.dash.lastAction) {
      this.dash.lastAction.textContent = label;
      this.dash.lastAction.classList.add('action--pulse');
      setTimeout(() => this.dash.lastAction.classList.remove('action--pulse'), 500);
    }
    this._addHistory(label);
  }

  _addHistory(entry) {
    this._history.unshift({ text: entry, time: new Date().toLocaleTimeString() });
    if (this._history.length > 8) this._history.pop();
    this._renderHistory();
  }

  _renderHistory() {
    if (!this.dash.historyList) return;
    this.dash.historyList.innerHTML = this._history
      .map(h => `<li class="history-item"><span class="history-text">${h.text}</span><span class="history-time">${h.time}</span></li>`)
      .join('');
  }

  clearDetection() {
    if (this.dash.detectionName) this.dash.detectionName.textContent = '—';
    if (this.dash.detectionSub)  this.dash.detectionSub.textContent  = 'Awaiting detection…';
    if (this.dash.voiceTranscript) this.dash.voiceTranscript.textContent = 'Listening…';
    if (this.dash.voiceIntent) this.dash.voiceIntent.textContent = '—';
    this._updateConfidence(0);
  }

  // ══════════════════════════════════════
  //  Hardware Status Pills
  // ══════════════════════════════════════

  setCameraHWStatus(state, label) {
    this._setHWStatus(this.dash.cameraStatus, state, label);
  }

  setMicHWStatus(state, label) {
    this._setHWStatus(this.dash.micStatus, state, label);
  }

  _setHWStatus(el, state, label) {
    if (!el) return;
    el.setAttribute('data-state', state);
    el.querySelector('.hw-label').textContent = label;
  }

  // ══════════════════════════════════════
  //  Recovery Banner
  // ══════════════════════════════════════

  showRecoveryBanner(message) {
    if (this.dash.recoveryBanner) this.dash.recoveryBanner.classList.add('banner--visible');
    if (this.dash.recoveryMsg)    this.dash.recoveryMsg.textContent = message;
  }

  hideRecoveryBanner() {
    if (this.dash.recoveryBanner) this.dash.recoveryBanner.classList.remove('banner--visible');
  }

  // ══════════════════════════════════════
  //  Wave Animation (Voice Mode)
  // ══════════════════════════════════════

  _startWaveAnimation() {
    const bars = document.querySelectorAll('.wave-bar');
    if (!bars.length) return;
    this._waveInterval = setInterval(() => {
      bars.forEach(bar => {
        const h = Math.random() * 60 + 10;
        bar.style.height = `${h}px`;
      });
    }, 180);
  }

  _stopWaveAnimation() {
    if (this._waveInterval) {
      clearInterval(this._waveInterval);
      this._waveInterval = null;
    }
    document.querySelectorAll('.wave-bar').forEach(b => b.style.height = '8px');
  }

  setWaveActive(active) {
    const container = document.getElementById('waveform');
    if (container) container.classList.toggle('waveform--active', active);
  }

  // ══════════════════════════════════════
  //  High Contrast Toggle
  // ══════════════════════════════════════

  _bindContrastToggle() {
    if (this.dash.contrastBtn) {
      this.dash.contrastBtn.addEventListener('click', () => this.toggleContrast());
    }
    // Respect OS preference on load
    if (window.matchMedia('(prefers-contrast: more)').matches) {
      this.setContrast(true);
    }
  }

  toggleContrast() {
    this.setContrast(!this._highContrast);
  }

  setContrast(val) {
    this._highContrast = val;
    document.documentElement.setAttribute('data-contrast', val ? 'high' : 'normal');
    if (this.dash.contrastBtn) {
      this.dash.contrastBtn.setAttribute('aria-pressed', String(val));
      this.dash.contrastBtn.title = val ? 'Disable High Contrast' : 'Enable High Contrast';
    }
  }
}
