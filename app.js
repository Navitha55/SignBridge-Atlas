/**
 * app.js
 * ──────────────────────────────────────────────
 * Application entry point.
 * Bootstraps permission gateway, wires mode switching.
 * ──────────────────────────────────────────────
 */

import { UIController }   from './js/uiController.js';
import { ModeController } from './js/modeController.js';
import { SystemRecovery } from './js/systemRecovery.js';

// ── Globals ──────────────────────────────────
let ui, recovery, mode;
let permissionsGranted = false;

// ── Bootstrap ────────────────────────────────
window.addEventListener('DOMContentLoaded', () => {
  ui       = new UIController();
  recovery = new SystemRecovery(ui);
  mode     = new ModeController(ui, recovery);

  ui.showScreen('gateway');
  bindGatewayEvents();
  bindDashboardEvents();
  bindModeSelectorEvents();
});

// ══════════════════════════════════════════════
//  Permission Gateway
// ══════════════════════════════════════════════

function bindGatewayEvents() {
  const grantBtn = document.getElementById('btn-grant-permissions');
  const retryBtn = document.getElementById('btn-retry-permissions');

  if (grantBtn) grantBtn.addEventListener('click', requestPermissions);
  if (retryBtn) retryBtn.addEventListener('click', retryPermissions);
}

async function requestPermissions() {
  const btn = document.getElementById('btn-grant-permissions');
  if (btn) { btn.disabled = true; btn.textContent = 'Requesting…'; }

  ui.setPermissionStatus('camera', 'pending');
  ui.setPermissionStatus('mic',    'pending');
  ui.hideGatewayError();

  let cameraOk = false;
  let micOk    = false;
  let errorMsg  = '';

  // Request Camera
  try {
    const camStream = await navigator.mediaDevices.getUserMedia({ video: true });
    camStream.getTracks().forEach(t => t.stop()); // release immediately
    cameraOk = true;
    ui.setPermissionStatus('camera', 'granted');
  } catch (err) {
    ui.setPermissionStatus('camera', 'denied');
    errorMsg = 'Camera permission denied. Sign Language Mode will be unavailable.';
  }

  // Request Microphone
  try {
    const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micStream.getTracks().forEach(t => t.stop()); // release immediately
    micOk = true;
    ui.setPermissionStatus('mic', 'granted');
  } catch (err) {
    ui.setPermissionStatus('mic', 'denied');
    if (errorMsg) errorMsg += '\nMicrophone permission denied. Voice Mode will be unavailable.';
    else errorMsg = 'Microphone permission denied. Voice Navigation Mode will be unavailable.';
  }

  // Both denied — hard block
  if (!cameraOk && !micOk) {
    ui.showGatewayError('Both permissions denied. Please allow at least one in browser settings and retry.');
    if (btn) { btn.disabled = false; btn.textContent = 'Grant Permissions'; }
    return;
  }

  // At least one granted — proceed
  permissionsGranted = true;

  if (errorMsg) {
    // Soft warning — still proceed
    console.warn('[Permissions]', errorMsg);
  }

  // Brief success animation
  await delay(600);
  ui.showScreen('modeSelect');
}

async function retryPermissions() {
  ui.setPermissionStatus('camera', 'pending');
  ui.setPermissionStatus('mic',    'pending');
  ui.hideGatewayError();
  await delay(300);
  await requestPermissions();
}

// ══════════════════════════════════════════════
//  Mode Selector
// ══════════════════════════════════════════════

function bindModeSelectorEvents() {
  const signCard  = document.getElementById('card-sign-mode');
  const voiceCard = document.getElementById('card-voice-mode');

  if (signCard)  signCard.addEventListener('click',  () => activateMode('sign'));
  if (voiceCard) voiceCard.addEventListener('click', () => activateMode('voice'));
}

async function activateMode(selectedMode) {
  if (!permissionsGranted) return;

  ui.showScreen('dashboard');
  await delay(100); // let screen transition paint

  try {
    await mode.switchMode(selectedMode);
  } catch (err) {
    console.error('[App] Mode activation failed:', err);
  }
}

// ══════════════════════════════════════════════
//  Dashboard Events
// ══════════════════════════════════════════════

function bindDashboardEvents() {
  const switchBtn = document.getElementById('btn-switch-mode');
  if (switchBtn) {
    switchBtn.addEventListener('click', () => {
      ui.showScreen('modeSelect');
      mode.stopAll().catch(console.warn);
    });
  }
}

// ══════════════════════════════════════════════
//  Utility
// ══════════════════════════════════════════════

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}
