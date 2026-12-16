import {
  applyTheme,
  formatTime,
  getActiveTabInfo,
  initSidebar,
  sendMessage,
  showBanner
} from '../scripts/ui-common.js';

const dashAlert = document.getElementById('dash-alert');
const statusBadge = document.getElementById('ext-status-badge');
const globalToggle = document.getElementById('dash-global-toggle');

function renderDashboard(state, activeDynamicRuleCount, tabInfo) {
  applyTheme(state.settings?.theme);
  const enabled = Boolean(state.globalEnabled && !state.emergencyDisabled);
  globalToggle.checked = enabled;

  if (state.emergencyDisabled) {
    statusBadge.className = 'badge badge-red';
    statusBadge.textContent = 'Emergency Disabled';
  } else if (enabled) {
    statusBadge.className = 'badge badge-green';
    statusBadge.textContent = 'Active';
  } else {
    statusBadge.className = 'badge badge-amber';
    statusBadge.textContent = 'Paused';
  }

  document.getElementById('stat-domain').textContent = tabInfo?.domain || 'N/A';
  document.getElementById('stat-active-rules').textContent = String(activeDynamicRuleCount ?? 0);
  document.getElementById('stat-profiles').textContent = String((state.presets || []).length);
  document.getElementById('stat-requests').textContent = String((state.requestHistory || []).length);

  const latestAnalysis = state.analyses?.[0];
  const findingsCount = latestAnalysis
    ? latestAnalysis.headers.filter((h) => h.status === 'missing' || h.status === 'misconfigured').length
    : 0;
  document.getElementById('stat-findings').textContent = String(findingsCount);

  const activePreset = (state.presets || []).find((p) => p.id === state.activeProfileId);
  document.getElementById('stat-active-profile').textContent = activePreset
    ? `${activePreset.name}${state.activeProfileDomain ? ` (${state.activeProfileDomain})` : ''}`
    : 'None';

  const actContainer = document.getElementById('activity-container');
  const logs = state.activityLog || [];
  if (logs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No activity recorded yet. Add a header rule, activate a preset, or analyze a website to begin.';
    actContainer.replaceChildren(empty);
  } else {
    const list = document.createElement('div');
    list.className = 'log-list';
    for (const item of logs.slice(0, 30)) {
      const row = document.createElement('div');
      row.className = 'log-item';
      const timeSpan = document.createElement('span');
      timeSpan.className = 'log-time';
      timeSpan.textContent = `[${formatTime(item.timestamp)}]`;
      const msgSpan = document.createElement('span');
      msgSpan.textContent = item.message;
      row.append(timeSpan, msgSpan);
      list.appendChild(row);
    }
    actContainer.replaceChildren(list);
  }
}

async function refresh() {
  const [res, tabInfo] = await Promise.all([sendMessage('GET_STATE'), getActiveTabInfo()]);
  if (res.ok) {
    renderDashboard(res.state, res.activeDynamicRuleCount, tabInfo);
  } else {
    showBanner(dashAlert, res.error || 'Failed to load dashboard state.', 'error');
  }
}

initSidebar('dashboard', () => {
  showBanner(dashAlert, 'Emergency Disable executed: all dynamic rules removed.', 'warning');
  refresh();
});

globalToggle.addEventListener('change', async () => {
  const res = await sendMessage('SET_GLOBAL_ENABLED', { enabled: globalToggle.checked });
  if (!res.ok) showBanner(dashAlert, res.error, 'error');
  refresh();
});

document.getElementById('qa-disable-all-btn').addEventListener('click', async () => {
  const res = await sendMessage('EMERGENCY_DISABLE');
  if (res.ok) {
    showBanner(dashAlert, 'All custom header rules disabled and removed.', 'warning');
    refresh();
  }
});

document.getElementById('qa-analyze-btn').addEventListener('click', async () => {
  const tabInfo = await getActiveTabInfo();
  if (!tabInfo.url || (!tabInfo.url.startsWith('http://') && !tabInfo.url.startsWith('https://'))) {
    window.location.href = '../pages/analyzer.html';
    return;
  }
  const res = await sendMessage('ANALYZE_TAB', { tabId: tabInfo.tabId, url: tabInfo.url });
  if (res.ok) {
    window.location.href = '../pages/analyzer.html';
  } else {
    showBanner(dashAlert, res.error || 'Unable to analyze current tab.', 'warning');
  }
});

refresh();
