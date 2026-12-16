import {
  applyTheme,
  clearBanner,
  downloadTextFile,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const alertEl = document.getElementById('headers-alert');
const form = document.getElementById('header-form');
const idInput = document.getElementById('hdr-id');
const nameInput = document.getElementById('hdr-name');
const opSelect = document.getElementById('hdr-operation');
const valInput = document.getElementById('hdr-value');
const domInput = document.getElementById('hdr-domain');
const prioInput = document.getElementById('hdr-priority');
const descInput = document.getElementById('hdr-desc');
const subInput = document.getElementById('hdr-subdomains');
const enabledInput = document.getElementById('hdr-enabled');
const formTitle = document.getElementById('form-title');
const saveBtn = document.getElementById('save-hdr-btn');
const cancelEditBtn = document.getElementById('cancel-edit-btn');
const tbody = document.getElementById('headers-tbody');
const searchInput = document.getElementById('hdr-search');
const statusFilter = document.getElementById('hdr-filter-status');

let currentState = null;

opSelect.addEventListener('change', () => {
  valInput.disabled = opSelect.value === 'remove';
  if (opSelect.value === 'remove') valInput.value = '';
});

function resetForm() {
  idInput.value = '';
  form.reset();
  enabledInput.checked = true;
  valInput.disabled = false;
  formTitle.textContent = 'Add Custom Request Header';
  saveBtn.textContent = 'Add New Header';
  cancelEditBtn.classList.add('hidden');
}

cancelEditBtn.addEventListener('click', resetForm);

function renderTable() {
  const headers = currentState?.headers || [];
  const q = searchInput.value.trim().toLowerCase();
  const status = statusFilter.value;

  const filtered = headers.filter((h) => {
    if (status === 'enabled' && !h.enabled) return false;
    if (status === 'disabled' && h.enabled) return false;
    if (q) {
      const hay = `${h.name} ${h.value} ${h.domain} ${h.description || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  document.getElementById('rule-count').textContent = String(filtered.length);

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.style.textAlign = 'center';
    td.style.color = 'var(--text-muted)';
    td.textContent = 'No header rules match the current filter.';
    tr.appendChild(td);
    tbody.replaceChildren(tr);
    return;
  }

  const rows = filtered.map((h) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const codeName = document.createElement('code');
    codeName.textContent = h.name;
    const opBadge = document.createElement('span');
    opBadge.className = 'badge badge-cyan';
    opBadge.style.marginLeft = '6px';
    opBadge.textContent = h.operation;
    tdName.append(codeName, opBadge);

    const tdVal = document.createElement('td');
    const codeVal = document.createElement('code');
    codeVal.textContent = h.operation === 'remove' ? '(removed)' : h.value;
    tdVal.appendChild(codeVal);

    const tdDom = document.createElement('td');
    tdDom.textContent = `${h.domain}${h.includeSubdomains ? ' (+sub)' : ''}`;

    const tdEnabled = document.createElement('td');
    const label = document.createElement('label');
    label.className = 'switch';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(h.enabled);
    chk.addEventListener('change', async () => {
      const res = await sendMessage('TOGGLE_HEADER', { id: h.id, enabled: chk.checked });
      if (res.ok) {
        currentState = res.state;
        renderTable();
      } else {
        showBanner(alertEl, res.error, 'error');
        chk.checked = !chk.checked;
      }
    });
    const slider = document.createElement('span');
    slider.className = 'slider';
    label.append(chk, slider);
    tdEnabled.appendChild(label);

    const tdActions = document.createElement('td');
    tdActions.style.display = 'flex';
    tdActions.style.gap = '6px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      idInput.value = h.id;
      nameInput.value = h.name;
      opSelect.value = h.operation;
      valInput.value = h.value || '';
      valInput.disabled = h.operation === 'remove';
      domInput.value = h.domain;
      prioInput.value = h.priority || 1;
      descInput.value = h.description || '';
      subInput.checked = Boolean(h.includeSubdomains);
      enabledInput.checked = Boolean(h.enabled);
      formTitle.textContent = `Edit Header: ${h.name}`;
      saveBtn.textContent = 'Save Changes';
      cancelEditBtn.classList.remove('hidden');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const res = await sendMessage('DELETE_HEADER', { id: h.id });
      if (res.ok) {
        currentState = res.state;
        renderTable();
        showBanner(alertEl, `Deleted header "${h.name}".`, 'info');
      } else {
        showBanner(alertEl, res.error, 'error');
      }
    });

    tdActions.append(editBtn, delBtn);
    tr.append(tdName, tdVal, tdDom, tdEnabled, tdActions);
    return tr;
  });

  tbody.replaceChildren(...rows);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner(alertEl);

  const payload = {
    id: idInput.value || undefined,
    name: nameInput.value,
    operation: opSelect.value,
    value: valInput.value,
    domain: domInput.value,
    priority: Number(prioInput.value || 1),
    description: descInput.value,
    includeSubdomains: subInput.checked,
    enabled: enabledInput.checked
  };

  const type = payload.id ? 'UPDATE_HEADER' : 'ADD_HEADER';
  const res = await sendMessage(type, payload);
  if (!res.ok) {
    showBanner(alertEl, res.error || 'Failed to save header rule.', 'error');
    return;
  }

  currentState = res.state;
  resetForm();
  renderTable();
  if (res.warning) {
    showBanner(alertEl, `Rule saved with notice: ${res.warning}`, 'warning');
  } else {
    showBanner(alertEl, `Header rule "${res.rule.name}" saved and applied to Chrome Declarative Net Request.`, 'success');
  }
});

document.getElementById('bulk-enable-btn').addEventListener('click', async () => {
  const res = await sendMessage('BULK_TOGGLE_HEADERS', { enabled: true });
  if (res.ok) { currentState = res.state; renderTable(); }
});

document.getElementById('bulk-disable-btn').addEventListener('click', async () => {
  const res = await sendMessage('BULK_TOGGLE_HEADERS', { enabled: false });
  if (res.ok) { currentState = res.state; renderTable(); }
});

document.getElementById('export-headers-btn').addEventListener('click', () => {
  const data = JSON.stringify({ headers: currentState?.headers || [] }, null, 2);
  downloadTextFile('headerforge-headers.json', data, 'application/json');
});

document.getElementById('import-headers-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const res = await sendMessage('IMPORT_CONFIG', { headers: parsed.headers || parsed });
    if (res.ok) {
      currentState = res.state;
      renderTable();
      showBanner(alertEl, 'Header rules imported and applied.', 'success');
    } else {
      showBanner(alertEl, res.error, 'error');
    }
  } catch {
    showBanner(alertEl, 'Invalid JSON file.', 'error');
  }
  e.target.value = '';
});

searchInput.addEventListener('input', renderTable);
statusFilter.addEventListener('change', renderTable);

async function init() {
  initSidebar('headers', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
    init();
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings?.theme);
    renderTable();
  }
}

init();
