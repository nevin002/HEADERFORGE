import {
  applyTheme,
  downloadTextFile,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const alertEl = document.getElementById('settings-alert');
const themeSelect = document.getElementById('set-theme');
const defaultProfileSelect = document.getElementById('set-default-profile');
const retentionInput = document.getElementById('set-retention');
const redactChk = document.getElementById('set-redact');
const notifChk = document.getElementById('set-notifications');

let currentState = null;

function renderSettings() {
  const s = currentState.settings || {};
  applyTheme(s.theme);
  themeSelect.value = s.theme || 'dark';
  retentionInput.value = s.requestRetention || 200;
  redactChk.checked = s.redactSensitiveHeaders !== false;
  notifChk.checked = Boolean(s.notificationsEnabled);

  const noneOpt = document.createElement('option');
  noneOpt.value = '';
  noneOpt.textContent = 'None';
  const opts = (currentState.presets || []).map((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    return opt;
  });
  defaultProfileSelect.replaceChildren(noneOpt, ...opts);
  defaultProfileSelect.value = s.defaultProfileId || '';
}

document.getElementById('settings-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const payload = {
    theme: themeSelect.value,
    defaultProfileId: defaultProfileSelect.value,
    requestRetention: Math.max(20, Math.min(1000, Number(retentionInput.value || 200))),
    redactSensitiveHeaders: redactChk.checked,
    notificationsEnabled: notifChk.checked
  };
  const res = await sendMessage('UPDATE_SETTINGS', payload);
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings.theme);
    showBanner(alertEl, 'Settings saved.', 'success');
  } else {
    showBanner(alertEl, res.error || 'Failed to save settings.', 'error');
  }
});

document.getElementById('export-all-btn').addEventListener('click', () => {
  const exportPayload = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    headers: currentState.headers || [],
    domains: currentState.domains || [],
    presets: currentState.presets || [],
    settings: currentState.settings || {}
  };
  downloadTextFile('headerforge-backup.json', JSON.stringify(exportPayload, null, 2), 'application/json');
  showBanner(alertEl, 'Full configuration exported.', 'success');
});

document.getElementById('import-all-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const res = await sendMessage('IMPORT_CONFIG', parsed);
    if (res.ok) {
      currentState = res.state;
      renderSettings();
      showBanner(alertEl, 'Configuration imported successfully.', 'success');
    } else {
      showBanner(alertEl, res.error, 'error');
    }
  } catch {
    showBanner(alertEl, 'Invalid JSON configuration file.', 'error');
  }
  e.target.value = '';
});

document.getElementById('clear-data-btn').addEventListener('click', async () => {
  const res = await sendMessage('CLEAR_DATA');
  if (res.ok) {
    currentState = res.state;
    showBanner(alertEl, 'Local request history, activity logs, and analysis snapshots cleared.', 'info');
  }
});

document.getElementById('reset-ext-btn').addEventListener('click', async () => {
  const res = await sendMessage('RESET_EXTENSION');
  if (res.ok) {
    currentState = res.state;
    renderSettings();
    showBanner(alertEl, 'Extension reset to factory defaults.', 'warning');
  }
});

async function init() {
  initSidebar('settings', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    renderSettings();
  }
}

init();
