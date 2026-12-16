import {
  applyTheme,
  clearBanner,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const alertEl = document.getElementById('presets-alert');
const domainInput = document.getElementById('preset-target-domain');
const subInput = document.getElementById('preset-include-subdomains');
const activeIndicator = document.getElementById('active-preset-indicator');
const listContainer = document.getElementById('presets-list');
const form = document.getElementById('preset-form');
const editIdInput = document.getElementById('edit-preset-id');
const nameInput = document.getElementById('preset-name');
const descInput = document.getElementById('preset-desc');
const headersText = document.getElementById('preset-headers-text');
const formTitle = document.getElementById('preset-form-title');
const cancelEditBtn = document.getElementById('cancel-preset-edit');

let currentState = null;

function resetPresetForm() {
  editIdInput.value = '';
  form.reset();
  formTitle.textContent = 'Create Custom Preset';
  cancelEditBtn.classList.add('hidden');
}

cancelEditBtn.addEventListener('click', resetPresetForm);

function renderPresets() {
  const presets = currentState?.presets || [];
  const activeId = currentState?.activeProfileId;
  const activeDom = currentState?.activeProfileDomain;

  if (activeId) {
    const ap = presets.find((p) => p.id === activeId);
    activeIndicator.className = 'badge badge-green';
    activeIndicator.textContent = ap ? `Active: ${ap.name}${activeDom ? ` @ ${activeDom}` : ''}` : 'Active';
  } else {
    activeIndicator.className = 'badge badge-muted';
    activeIndicator.textContent = 'No Active Profile';
  }

  const cards = presets.map((p) => {
    const isActive = p.id === activeId;
    const card = document.createElement('div');
    card.className = 'panel';
    card.style.marginBottom = '0';

    const hdr = document.createElement('div');
    hdr.className = 'panel-header';
    const titleWrap = document.createElement('div');
    const title = document.createElement('h3');
    title.className = 'panel-title';
    title.textContent = p.name;
    const codeBadge = document.createElement('span');
    codeBadge.className = `badge ${p.builtin ? 'badge-cyan' : 'badge-amber'}`;
    codeBadge.textContent = p.code || (p.builtin ? 'BUILTIN' : 'CUSTOM');
    titleWrap.append(title);

    hdr.append(titleWrap, codeBadge);

    const desc = document.createElement('p');
    desc.style.fontSize = '12px';
    desc.style.color = 'var(--text-secondary)';
    desc.style.margin = '0 0 10px';
    desc.textContent = p.description || 'No description.';

    const hdrList = document.createElement('div');
    hdrList.style.display = 'flex';
    hdrList.style.flexDirection = 'column';
    hdrList.style.gap = '4px';
    hdrList.style.marginBottom = '12px';

    if (!p.headers || p.headers.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'badge badge-muted';
      empty.textContent = 'No request headers injected (passive analysis)';
      hdrList.appendChild(empty);
    } else {
      for (const h of p.headers) {
        const line = document.createElement('div');
        line.className = 'log-item';
        line.textContent = `${h.name}: ${h.value}`;
        hdrList.appendChild(line);
      }
    }

    const actions = document.createElement('div');
    actions.className = 'toolbar';
    actions.style.marginBottom = '0';

    if (isActive) {
      const disBtn = document.createElement('button');
      disBtn.type = 'button';
      disBtn.className = 'btn btn-sm btn-danger';
      disBtn.textContent = 'Disable';
      disBtn.addEventListener('click', async () => {
        const res = await sendMessage('DEACTIVATE_PRESET');
        if (res.ok) {
          currentState = res.state;
          renderPresets();
          showBanner(alertEl, `Preset "${p.name}" deactivated.`, 'info');
        }
      });
      actions.appendChild(disBtn);
    } else {
      const enBtn = document.createElement('button');
      enBtn.type = 'button';
      enBtn.className = 'btn btn-sm btn-primary';
      enBtn.textContent = 'Enable';
      enBtn.addEventListener('click', async () => {
        clearBanner(alertEl);
        const res = await sendMessage('ACTIVATE_PRESET', {
          presetId: p.id,
          domain: domainInput.value,
          includeSubdomains: subInput.checked
        });
        if (res.ok) {
          currentState = res.state;
          renderPresets();
          showBanner(alertEl, `Preset "${p.name}" activated.`, 'success');
        } else {
          showBanner(alertEl, res.error, 'error');
        }
      });
      actions.appendChild(enBtn);
    }

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-sm';
    editBtn.textContent = 'Edit';
    editBtn.addEventListener('click', () => {
      editIdInput.value = p.id;
      nameInput.value = p.name;
      descInput.value = p.description || '';
      headersText.value = (p.headers || []).map((h) => `${h.name}: ${h.value}`).join('\n');
      formTitle.textContent = `Edit Preset: ${p.name}`;
      cancelEditBtn.classList.remove('hidden');
      form.scrollIntoView({ behavior: 'smooth' });
    });

    const cloneBtn = document.createElement('button');
    cloneBtn.type = 'button';
    cloneBtn.className = 'btn btn-sm';
    cloneBtn.textContent = 'Clone';
    cloneBtn.addEventListener('click', async () => {
      const res = await sendMessage('CLONE_PRESET', { id: p.id });
      if (res.ok) {
        currentState = res.state;
        renderPresets();
        showBanner(alertEl, `Cloned "${p.name}" as "${res.preset.name}".`, 'success');
      }
    });

    actions.append(editBtn, cloneBtn);

    if (!p.builtin) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        const res = await sendMessage('DELETE_PRESET', { id: p.id });
        if (res.ok) {
          currentState = res.state;
          renderPresets();
          showBanner(alertEl, `Deleted custom preset "${p.name}".`, 'info');
        } else {
          showBanner(alertEl, res.error, 'error');
        }
      });
      actions.appendChild(delBtn);
    }

    card.append(hdr, desc, hdrList, actions);
    return card;
  });

  listContainer.replaceChildren(...cards);
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanner(alertEl);

  const lines = headersText.value
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const parsedHeaders = [];
  for (const line of lines) {
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) {
      showBanner(alertEl, `Invalid header line "${line}". Use "Header-Name: Value" format.`, 'error');
      return;
    }
    parsedHeaders.push({
      name: line.slice(0, colonIdx).trim(),
      value: line.slice(colonIdx + 1).trim(),
      operation: 'set',
      priority: 2
    });
  }

  const res = await sendMessage('SAVE_PRESET', {
    id: editIdInput.value || undefined,
    name: nameInput.value,
    description: descInput.value,
    headers: parsedHeaders
  });

  if (!res.ok) {
    showBanner(alertEl, res.error, 'error');
    return;
  }

  currentState = res.state;
  resetPresetForm();
  renderPresets();
  showBanner(alertEl, 'Preset saved successfully.', 'success');
});

async function init() {
  initSidebar('presets', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
    init();
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings?.theme);
    if (currentState.activeProfileDomain) {
      domainInput.value = currentState.activeProfileDomain;
      subInput.checked = Boolean(currentState.activeProfileIncludeSubdomains);
    }
    renderPresets();
  }
}

init();
