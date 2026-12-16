import { applyTheme, clearBanner, getActiveTabInfo, sendMessage, showBanner } from '../scripts/ui-common.js';

const globalToggle = document.getElementById('global-toggle');
const statusBadge = document.getElementById('status-badge');
const currentDomainEl = document.getElementById('current-domain');
const headersListEl = document.getElementById('headers-list');
const hdrCountEl = document.getElementById('hdr-count');
const popupAlert = document.getElementById('popup-alert');
const form = document.getElementById('quick-add-form');
const nameInput = document.getElementById('q-name');
const valueInput = document.getElementById('q-value');
const domainInput = document.getElementById('q-domain');

function renderPopup(state) {
  applyTheme(state.settings?.theme);
  const isEnabled = Boolean(state.globalEnabled && !state.emergencyDisabled);
  globalToggle.checked = isEnabled;

  if (state.emergencyDisabled) {
    statusBadge.className = 'badge badge-red';
    statusBadge.textContent = 'DISABLED';
  } else if (isEnabled) {
    statusBadge.className = 'badge badge-green';
    statusBadge.textContent = 'ON';
  } else {
    statusBadge.className = 'badge badge-amber';
    statusBadge.textContent = 'PAUSED';
  }

  const headers = state.headers || [];
  hdrCountEl.textContent = String(headers.length);

  if (headers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted-text';
    empty.textContent = 'No custom headers yet. Add one above.';
    headersListEl.replaceChildren(empty);
    return;
  }

  const nodes = headers.map((h) => {
    const row = document.createElement('div');
    row.className = 'header-row';

    const info = document.createElement('div');
    info.className = 'header-info';

    const kv = document.createElement('div');
    kv.className = 'header-kv';
    kv.title = `${h.name}: ${h.value}`;
    kv.textContent = `${h.name}: ${h.value}`;

    const dom = document.createElement('div');
    dom.className = 'header-dom';
    dom.textContent = h.domain;

    info.append(kv, dom);

    const controls = document.createElement('div');
    controls.className = 'header-controls';

    const label = document.createElement('label');
    label.className = 'switch';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(h.enabled);
    chk.addEventListener('change', async () => {
      const res = await sendMessage('TOGGLE_HEADER', { id: h.id, enabled: chk.checked });
      if (res.ok) {
        renderPopup(res.state);
      } else {
        showBanner(popupAlert, res.error, 'error');
        chk.checked = !chk.checked;
      }
    });
    const slider = document.createElement('span');
    slider.className = 'slider';
    label.append(chk, slider);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'del-btn';
    delBtn.title = 'Delete header';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', async () => {
      const res = await sendMessage('DELETE_HEADER', { id: h.id });
      if (res.ok) renderPopup(res.state);
    });

    controls.append(label, delBtn);
    row.append(info, controls);
    return row;
  });

  headersListEl.replaceChildren(...nodes);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner(popupAlert);

  const res = await sendMessage('ADD_HEADER', {
    name: nameInput.value,
    value: valueInput.value,
    domain: domainInput.value,
    operation: 'set',
    priority: 1,
    enabled: true
  });

  if (!res.ok) {
    showBanner(popupAlert, res.error || 'Invalid header.', 'error');
    return;
  }

  nameInput.value = '';
  valueInput.value = '';
  renderPopup(res.state);
  if (res.warning) {
    showBanner(popupAlert, res.warning, 'warning');
  }
});

globalToggle.addEventListener('change', async () => {
  clearBanner(popupAlert);
  const res = await sendMessage('SET_GLOBAL_ENABLED', { enabled: globalToggle.checked });
  if (res.ok) {
    renderPopup(res.state);
  } else {
    showBanner(popupAlert, res.error || 'Failed to update status.', 'error');
  }
});

document.getElementById('emergency-disable-btn').addEventListener('click', async () => {
  const res = await sendMessage('EMERGENCY_DISABLE');
  if (res.ok) {
    renderPopup(res.state);
    showBanner(popupAlert, 'All custom headers disabled.', 'warning');
  }
});

document.getElementById('open-dashboard-link').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});

async function init() {
  const tab = await getActiveTabInfo();
  const isWeb = tab.url && (tab.url.startsWith('http://') || tab.url.startsWith('https://'));
  currentDomainEl.textContent = isWeb ? `Site: ${tab.domain}` : 'Local / Non-HTTP tab';
  if (isWeb && !domainInput.value) {
    domainInput.value = tab.domain;
  }

  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    renderPopup(res.state);
  } else {
    showBanner(popupAlert, res.error || 'Failed to load state.', 'error');
  }
}

init();
