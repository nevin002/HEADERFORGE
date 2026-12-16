import {
  applyTheme,
  clearBanner,
  getActiveTabInfo,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const alertEl = document.getElementById('analyzer-alert');
const urlInput = document.getElementById('target-url-input');
const summarySection = document.getElementById('summary-section');
const tbody = document.getElementById('analyzer-tbody');

function severityBadgeClass(sev) {
  const s = (sev || '').toLowerCase();
  if (s === 'critical' || s === 'high') return 'badge-red';
  if (s === 'medium') return 'badge-amber';
  if (s === 'low') return 'badge-cyan';
  return 'badge-muted';
}

function renderAnalysis(analysis) {
  if (!analysis) {
    summarySection.classList.add('hidden');
    return;
  }

  summarySection.classList.remove('hidden');
  urlInput.value = analysis.url || '';
  document.getElementById('sum-domain').textContent = analysis.domain || '—';
  document.getElementById('sum-total').textContent = String(analysis.summary.totalAnalyzed);
  document.getElementById('sum-present').textContent = String(analysis.summary.presentCount);
  document.getElementById('sum-missing').textContent = String(analysis.summary.missingCount);
  document.getElementById('sum-misconfig').textContent = String(analysis.summary.misconfigurationCount);
  document.getElementById('sum-overall').textContent = analysis.summary.overallAssessment;

  const rows = analysis.headers.map((h) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const code = document.createElement('code');
    code.textContent = h.name;
    tdName.appendChild(code);

    const tdExists = document.createElement('td');
    const exBadge = document.createElement('span');
    exBadge.className = `badge ${h.present ? 'badge-green' : 'badge-amber'}`;
    exBadge.textContent = h.present ? 'Yes' : 'No';
    tdExists.appendChild(exBadge);

    const tdSev = document.createElement('td');
    const sevBadge = document.createElement('span');
    sevBadge.className = `badge ${severityBadgeClass(h.severity)}`;
    sevBadge.textContent = h.severity;
    tdSev.appendChild(sevBadge);

    const tdVal = document.createElement('td');
    const valCode = document.createElement('code');
    valCode.style.wordBreak = 'break-all';
    valCode.textContent = h.value || '—';
    tdVal.appendChild(valCode);

    const tdDesc = document.createElement('td');
    const p1 = document.createElement('div');
    p1.textContent = h.assessment;
    const p2 = document.createElement('div');
    p2.style.marginTop = '4px';
    p2.style.fontSize = '11.5px';
    p2.style.color = 'var(--text-secondary)';
    p2.textContent = `Recommendation: ${h.recommendation}`;
    tdDesc.append(p1, p2);

    tr.append(tdName, tdExists, tdSev, tdVal, tdDesc);
    return tr;
  });

  tbody.replaceChildren(...rows);
}

document.getElementById('analyze-url-btn').addEventListener('click', async () => {
  clearBanner(alertEl);
  const url = urlInput.value.trim();
  if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
    showBanner(alertEl, 'Enter a valid http:// or https:// URL.', 'error');
    return;
  }
  const res = await sendMessage('ANALYZE_TAB', { url });
  if (res.ok) {
    renderAnalysis(res.analysis);
    showBanner(alertEl, `Analysis completed for ${res.analysis.domain}.`, 'success');
  } else {
    showBanner(alertEl, res.error || 'Analysis failed.', 'error');
  }
});

document.getElementById('analyze-tab-btn').addEventListener('click', async () => {
  clearBanner(alertEl);
  const tab = await getActiveTabInfo();
  if (!tab.url || (!tab.url.startsWith('http://') && !tab.url.startsWith('https://'))) {
    showBanner(alertEl, 'Active tab is not an HTTP/HTTPS page. Enter a URL above.', 'warning');
    return;
  }
  const res = await sendMessage('ANALYZE_TAB', { tabId: tab.tabId, url: tab.url });
  if (res.ok) {
    renderAnalysis(res.analysis);
    showBanner(alertEl, `Analyzed active tab: ${res.analysis.domain}.`, 'success');
  } else {
    showBanner(alertEl, res.error || 'Analysis failed.', 'error');
  }
});

async function init() {
  initSidebar('analyzer', () => {
    showBanner(alertEl, 'Emergency Disable executed.', 'warning');
  });
  const res = await sendMessage('GET_STATE');
  if (res.ok) {
    applyTheme(res.state.settings?.theme);
    if (res.state.analyses?.length > 0) {
      renderAnalysis(res.state.analyses[0]);
    }
  }
}

init();
