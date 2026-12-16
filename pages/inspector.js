import {
  applyTheme,
  downloadTextFile,
  formatTime,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';
import { filterRequests } from '../scripts/request-monitor.js';

const alertEl = document.getElementById('inspector-alert');
const tbody = document.getElementById('req-tbody');
const searchInput = document.getElementById('req-search');
const domFilter = document.getElementById('req-domain-filter');
const methFilter = document.getElementById('req-method-filter');
const statFilter = document.getElementById('req-status-filter');
const detailPanel = document.getElementById('req-detail-panel');
const detailUrl = document.getElementById('detail-url');
const detailReqHeaders = document.getElementById('detail-req-headers');
const detailRespHeaders = document.getElementById('detail-resp-headers');

let currentState = null;

function renderHeaderList(container, headers) {
  if (!headers || headers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'log-item';
    empty.textContent = 'No headers captured or available.';
    container.replaceChildren(empty);
    return;
  }
  const nodes = headers.map((h) => {
    const row = document.createElement('div');
    row.className = 'log-item';
    const nameEl = document.createElement('strong');
    nameEl.textContent = `${h.name}:`;
    const valEl = document.createElement('span');
    valEl.textContent = h.value;
    if (h.redacted) valEl.style.color = 'var(--amber)';
    row.append(nameEl, valEl);
    return row;
  });
  container.replaceChildren(...nodes);
}

function showDetails(req) {
  detailPanel.classList.remove('hidden');
  detailUrl.textContent = req.url;
  renderHeaderList(detailReqHeaders, req.requestHeaders);
  renderHeaderList(detailRespHeaders, req.responseHeaders);
}

function renderRequests() {
  const all = currentState?.requestHistory || [];
  const filtered = filterRequests(all, {
    search: searchInput.value,
    domain: domFilter.value,
    method: methFilter.value,
    status: statFilter.value
  });

  if (filtered.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 6;
    td.style.textAlign = 'center';
    td.style.color = 'var(--text-muted)';
    td.textContent = all.length === 0
      ? 'No HTTP requests captured yet. Browse a webpage and click Refresh.'
      : 'No requests match the current filters.';
    tr.appendChild(td);
    tbody.replaceChildren(tr);
    return;
  }

  const rows = filtered.map((req) => {
    const tr = document.createElement('tr');
    tr.style.cursor = 'pointer';
    tr.addEventListener('click', () => showDetails(req));

    const tdTime = document.createElement('td');
    tdTime.className = 'mono';
    tdTime.textContent = formatTime(req.timestamp);

    const tdMeth = document.createElement('td');
    const mBadge = document.createElement('span');
    mBadge.className = 'badge badge-cyan';
    mBadge.textContent = req.method || 'GET';
    tdMeth.appendChild(mBadge);

    const tdStat = document.createElement('td');
    const sCode = req.statusCode ? String(req.statusCode) : (req.error ? 'ERR' : '—');
    const sBadge = document.createElement('span');
    sBadge.className = req.statusCode >= 400 || req.error
      ? 'badge badge-red'
      : req.statusCode >= 300
        ? 'badge badge-amber'
        : 'badge badge-green';
    sBadge.textContent = sCode;
    tdStat.appendChild(sBadge);

    const tdDom = document.createElement('td');
    tdDom.textContent = req.domain || '—';

    const tdType = document.createElement('td');
    tdType.textContent = req.type || '—';

    const tdUrl = document.createElement('td');
    tdUrl.className = 'mono';
    tdUrl.style.maxWidth = '360px';
    tdUrl.style.overflow = 'hidden';
    tdUrl.style.textOverflow = 'ellipsis';
    tdUrl.style.whiteSpace = 'nowrap';
    tdUrl.textContent = req.url;

    tr.append(tdTime, tdMeth, tdStat, tdDom, tdType, tdUrl);
    return tr;
  });

  tbody.replaceChildren(...rows);
}

async function load() {
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    currentState = res.state;
    applyTheme(currentState.settings?.theme);
    renderRequests();
  }
}

document.getElementById('refresh-req-btn').addEventListener('click', load);
document.getElementById('clear-req-btn').addEventListener('click', async () => {
  const res = await sendMessage('CLEAR_REQUESTS');
  if (res.ok) {
    currentState = res.state;
    detailPanel.classList.add('hidden');
    renderRequests();
    showBanner(alertEl, 'Request history cleared.', 'info');
  }
});

document.getElementById('export-req-btn').addEventListener('click', () => {
  const filtered = filterRequests(currentState?.requestHistory || [], {
    search: searchInput.value,
    domain: domFilter.value,
    method: methFilter.value,
    status: statFilter.value
  });
  downloadTextFile('headerforge-requests.json', JSON.stringify(filtered, null, 2), 'application/json');
});

[searchInput, domFilter].forEach((el) => el.addEventListener('input', renderRequests));
[methFilter, statFilter].forEach((el) => el.addEventListener('change', renderRequests));

initSidebar('inspector', () => {
  showBanner(alertEl, 'Emergency Disable executed.', 'warning');
  load();
});

load();
