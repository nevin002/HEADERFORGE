import { applyTheme, clearBanner, getActiveTabInfo, sendMessage, showBanner } from '../scripts/ui-common.js';
import { matchesDomain } from '../scripts/domain-matcher.js';

const globalToggle = document.getElementById('global-toggle');
const statusBadge = document.getElementById('status-badge');
const currentDomainEl = document.getElementById('current-domain');
const headersListEl = document.getElementById('headers-list');
const hdrCountEl = document.getElementById('hdr-count');
const popupAlert = document.getElementById('popup-alert');
const form = document.getElementById('quick-add-form');
const idInput = document.getElementById('q-id');
const nameInput = document.getElementById('q-name');
const valueInput = document.getElementById('q-value');
const opSelect = document.getElementById('q-op');
const domainInput = document.getElementById('q-domain');
const subInput = document.getElementById('q-subdomains');
const submitBtn = document.getElementById('q-submit-btn');
const cancelBtn = document.getElementById('q-cancel-btn');

let currentTab = { tabId: null, url: '', domain: '' };
let currentState = null;

opSelect.addEventListener('change', () => {
  valueInput.disabled = opSelect.value === 'remove';
  if (opSelect.value === 'remove') valueInput.value = '';
});

function resetForm() {
  idInput.value = '';
  nameInput.value = '';
  valueInput.value = '';
  opSelect.value = 'set';
  valueInput.disabled = false;
  submitBtn.textContent = '+ Add';
  cancelBtn.classList.add('hidden');
}

cancelBtn.addEventListener('click', resetForm);

function renderPopup(state, dnrCount) {
  currentState = state;
  applyTheme(state.settings?.theme);
  const isEnabled = Boolean(state.globalEnabled && !state.emergencyDisabled);
  globalToggle.checked = isEnabled;

  const countText = typeof dnrCount === 'number' ? ` · ${dnrCount} active` : '';

  if (state.emergencyDisabled) {
    statusBadge.className = 'badge badge-red';
    statusBadge.textContent = 'DISABLED';
  } else if (isEnabled) {
    statusBadge.className = 'badge badge-green';
    statusBadge.textContent = `ON${countText}`;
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
    const valDisplay = h.operation === 'remove' ? '(remove)' : h.value;
    kv.title = `${h.name}: ${valDisplay}`;
    kv.textContent = `${h.name}: ${valDisplay}`;

    const dom = document.createElement('div');
    dom.className = 'header-dom';
    dom.textContent = `${h.domain}${h.includeSubdomains ? ' (+sub)' : ''} · ${h.operation}`;

    info.append(kv, dom);

    const controls = document.createElement('div');
    controls.className = 'header-controls';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-btn';
    editBtn.title = 'Edit header';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      idInput.value = h.id;
      nameInput.value = h.name;
      valueInput.value = h.value || '';
      opSelect.value = h.operation || 'set';
      valueInput.disabled = opSelect.value === 'remove';
      domainInput.value = h.domain;
      subInput.checked = Boolean(h.includeSubdomains);
      submitBtn.textContent = 'Save';
      cancelBtn.classList.remove('hidden');
      nameInput.focus();
    });

    const label = document.createElement('label');
    label.className = 'switch';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(h.enabled);
    chk.addEventListener('change', async () => {
      const res = await sendMessage('TOGGLE_HEADER', { id: h.id, enabled: chk.checked });
      if (res.ok) {
        renderPopup(res.state, res.dnrResult?.appliedCount);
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
      if (res.ok) renderPopup(res.state, res.dnrResult?.appliedCount);
    });

    controls.append(editBtn, label, delBtn);
    row.append(info, controls);
    return row;
  });

  headersListEl.replaceChildren(...nodes);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner(popupAlert);

  if (opSelect.value !== 'remove' && !valueInput.value.trim() && valueInput.value === '') {
    showBanner(popupAlert, 'Header value is required for set/append.', 'error');
    return;
  }

  const isEdit = Boolean(idInput.value);
  const payload = {
    id: idInput.value || undefined,
    name: nameInput.value,
    value: valueInput.value,
    domain: domainInput.value,
    includeSubdomains: subInput.checked,
    operation: opSelect.value,
    priority: 1,
    enabled: true
  };

  const res = await sendMessage(isEdit ? 'UPDATE_HEADER' : 'ADD_HEADER', payload);
  if (!res.ok) {
    showBanner(popupAlert, res.error || 'Invalid header.', 'error');
    return;
  }

  resetForm();
  renderPopup(res.state, res.dnrResult?.appliedCount);
  if (res.warning) {
    showBanner(popupAlert, res.warning, 'warning');
  } else {
    showBanner(
      popupAlert,
      `${isEdit ? 'Updated' : 'Added'} "${res.rule.name}" (${res.dnrResult?.appliedCount ?? 0} active Chrome DNR rules).`,
      'success'
    );
  }
});

globalToggle.addEventListener('change', async () => {
  clearBanner(popupAlert);
  const res = await sendMessage('SET_GLOBAL_ENABLED', { enabled: globalToggle.checked });
  if (res.ok) {
    renderPopup(res.state, res.dnrResult?.appliedCount);
  } else {
    showBanner(popupAlert, res.error || 'Failed to update status.', 'error');
  }
});

document.getElementById('verify-btn').addEventListener('click', async () => {
  clearBanner(popupAlert);
  const res = await sendMessage('GET_STATE');
  if (!res.ok) {
    showBanner(popupAlert, res.error || 'Failed to query Chrome DNR.', 'error');
    return;
  }

  const activeCount = res.activeDynamicRuleCount ?? 0;
  if (!res.state.globalEnabled || res.state.emergencyDisabled) {
    showBanner(popupAlert, `HeaderForge is paused/disabled. 0 Chrome DNR rules active.`, 'warning');
    return;
  }

  if (currentTab.url && (currentTab.url.startsWith('http://') || currentTab.url.startsWith('https://'))) {
    const matching = (res.state.headers || []).filter(
      (h) => h.enabled && matchesDomain(currentTab.url, h.domain, { includeSubdomains: Boolean(h.includeSubdomains) })
    );
    showBanner(
      popupAlert,
      `Chrome DNR has ${activeCount} active rule(s). ${matching.length} rule(s) match ${currentTab.domain}.`,
      matching.length > 0 ? 'success' : 'info'
    );
  } else {
    showBanner(popupAlert, `Chrome DNR has ${activeCount} active rule(s) registered.`, 'info');
  }
});

document.getElementById('emergency-disable-btn').addEventListener('click', async () => {
  const res = await sendMessage('EMERGENCY_DISABLE');
  if (res.ok) {
    renderPopup(res.state, 0);
    showBanner(popupAlert, 'All custom headers disabled and removed from Chrome DNR.', 'warning');
  }
});

document.getElementById('open-dashboard-link').addEventListener('click', (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard/dashboard.html') });
});

async function init() {
  currentTab = await getActiveTabInfo();
  const isWeb = currentTab.url && (currentTab.url.startsWith('http://') || currentTab.url.startsWith('https://'));
  currentDomainEl.textContent = isWeb ? `Site: ${currentTab.domain}` : 'Local / Non-HTTP tab';
  if (isWeb && !domainInput.value) {
    domainInput.value = currentTab.domain;
  }

  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    renderPopup(res.state, res.activeDynamicRuleCount);
  } else {
    showBanner(popupAlert, res.error || 'Failed to load state.', 'error');
  }
}

init();
