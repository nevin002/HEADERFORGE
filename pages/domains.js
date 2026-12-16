import {
  applyTheme,
  clearBanner,
  downloadTextFile,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const alertEl = document.getElementById('domains-alert');
const form = document.getElementById('domain-form');
const idInput = document.getElementById('dom-id');
const domInput = document.getElementById('dom-name');
const profileSelect = document.getElementById('dom-profile');
const notesInput = document.getElementById('dom-notes');
const subInput = document.getElementById('dom-subdomains');
const enabledInput = document.getElementById('dom-enabled');
const formTitle = document.getElementById('dom-form-title');
const saveBtn = document.getElementById('save-dom-btn');
const cancelEditBtn = document.getElementById('cancel-dom-edit');
const tbody = document.getElementById('domains-tbody');
const searchInput = document.getElementById('dom-search');

let currentState = null;

function resetForm() {
  idInput.value = '';
  form.reset();
  enabledInput.checked = true;
  formTitle.textContent = 'Add Domain Configuration';
  saveBtn.textContent = 'Add Domain';
  cancelEditBtn.classList.add('hidden');
}

cancelEditBtn.addEventListener('click', resetForm);

function populateProfileOptions() {
  const presets = currentState?.presets || [];
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = 'None (Custom Headers Only)';
  const opts = presets.map((p) => {
    const opt = document.createElement('option');
    opt.value = p.id;
    opt.textContent = p.name;
    return opt;
  });
  profileSelect.replaceChildren(defaultOpt, ...opts);
}

function renderDomains() {
  const domains = currentState?.domains || [];
  const presets = currentState?.presets || [];
  const headers = currentState?.headers || [];
  const presetMap = new Map(presets.map((p) => [p.id, p]));
  const q = searchInput.value.trim().toLowerCase();

  const filtered = domains.filter((d) => {
    if (!q) return true;
    return `${d.domain} ${d.notes || ''}`.toLowerCase().includes(q);
  });

  document.getElementById('dom-count').textContent = String(filtered.length);

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 5;
    td.style.textAlign = 'center';
    td.style.color = 'var(--text-muted)';
    td.textContent = 'No domain rules configured.';
    tr.appendChild(td);
    tbody.replaceChildren(tr);
    return;
  }

  const rows = filtered.map((d) => {
    const tr = document.createElement('tr');

    const tdDom = document.createElement('td');
    const strong = document.createElement('strong');
    strong.textContent = d.domain;
    tdDom.appendChild(strong);
    if (d.includeSubdomains) {
      const sub = document.createElement('span');
      sub.className = 'badge badge-cyan';
      sub.style.marginLeft = '6px';
      sub.textContent = '+subdomains';
      tdDom.appendChild(sub);
    }
    if (d.notes) {
      const note = document.createElement('div');
      note.style.fontSize = '11px';
      note.style.color = 'var(--text-muted)';
      note.textContent = d.notes;
      tdDom.appendChild(note);
    }

    const tdProf = document.createElement('td');
    const assigned = presetMap.get(d.profileId);
    tdProf.textContent = assigned ? assigned.name : 'None';

    const tdRules = document.createElement('td');
    const customCount = headers.filter((h) => h.domain.toLowerCase() === d.domain.toLowerCase()).length;
    const profileCount = assigned ? (assigned.headers || []).length : 0;
    tdRules.textContent = `${customCount} custom, ${profileCount} profile`;

    const tdEn = document.createElement('td');
    const label = document.createElement('label');
    label.className = 'switch';
    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.checked = Boolean(d.enabled);
    chk.addEventListener('change', async () => {
      const res = await sendMessage('TOGGLE_DOMAIN', { id: d.id, enabled: chk.checked });
      if (res.ok) {
        currentState = res.state;
        renderDomains();
      } else {
        showBanner(alertEl, res.error, 'error');
        chk.checked = !chk.checked;
      }
    });
    const slider = document.createElement('span');
    slider.className = 'slider';
    label.append(chk, slider);
    tdEn.appendChild(label);

    const tdAct = document.createElement('td');
    tdAct.style.display = 'flex';
    tdAct.style.gap = '6px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      idInput.value = d.id;
      domInput.value = d.domain;
      profileSelect.value = d.profileId || '';
      notesInput.value = d.notes || '';
      subInput.checked = Boolean(d.includeSubdomains);
      enabledInput.checked = Boolean(d.enabled);
      formTitle.textContent = `Edit Domain: ${d.domain}`;
      saveBtn.textContent = 'Save Changes';
      cancelEditBtn.classList.remove('hidden');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-sm btn-danger';
    delBtn.textContent = 'Remove';
    delBtn.addEventListener('click', async () => {
      const res = await sendMessage('DELETE_DOMAIN', { id: d.id });
      if (res.ok) {
        currentState = res.state;
        renderDomains();
        showBanner(alertEl, `Removed domain "${d.domain}".`, 'info');
      }
    });

    tdAct.append(editBtn, delBtn);
    tr.append(tdDom, tdProf, tdRules, tdEn, tdAct);
    return tr;
  });

  tbody.replaceChildren(...rows);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner(alertEl);
  const payload = {
    id: idInput.value || undefined,
    domain: domInput.value,
    profileId: profileSelect.value,
    notes: notesInput.value,
    includeSubdomains: subInput.checked,
    enabled: enabledInput.checked
  };
  const res = await sendMessage(payload.id ? 'UPDATE_DOMAIN' : 'ADD_DOMAIN', payload);
  if (!res.ok) {
    showBanner(alertEl, res.error, 'error');
    return;
  }
  currentState = res.state;
  resetForm();
  renderDomains();
  showBanner(alertEl, 'Domain rule saved.', 'success');
});

document.getElementById('export-domains-btn').addEventListener('click', () => {
  const data = JSON.stringify({ domains: currentState?.domains || [] }, null, 2);
  downloadTextFile('headerforge-domains.json', data, 'application/json');
});

document.getElementById('import-domains-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const res = await sendMessage('IMPORT_CONFIG', { domains: parsed.domains || parsed });
    if (res.ok) {
      currentState = res.state;
      renderDomains();
      showBanner(alertEl, 'Domain configurations imported.', 'success');
    } else {
      showBanner(alertEl, res.error, 'error');
    }
  } catch {
    showBanner(alertEl, 'Invalid JSON file.', 'error');
  }
  e.target.value = '';
});

searchInput.addEventListener('input', renderDomains);

async function init() {
  initSidebar('domains', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
    init();
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings?.theme);
    populateProfileOptions();
    renderDomains();
  }
}

init();
