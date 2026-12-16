/**
 * HeaderForge Shared UI Utilities
 * Messaging, sidebar navigation, theme sync, and safe download helpers.
 */

export function sendMessage(type, payload = {}) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ type, payload }, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(response || { ok: false, error: 'No response from service worker.' });
    });
  });
}

export async function getActiveTabInfo() {
  try {
    const tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    const tab = tabs?.[0];
    if (!tab || !tab.url) return { tabId: null, url: '', domain: 'N/A' };
    try {
      const parsed = new URL(tab.url);
      return {
        tabId: tab.id,
        url: tab.url,
        domain: parsed.hostname || tab.url
      };
    } catch {
      return { tabId: tab.id, url: tab.url, domain: 'Browser Internal' };
    }
  } catch {
    return { tabId: null, url: '', domain: 'N/A' };
  }
}

export function applyTheme(theme) {
  if (theme === 'light') {
    document.body.classList.add('theme-light');
  } else {
    document.body.classList.remove('theme-light');
  }
}

export function showBanner(el, message, type = 'info') {
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.classList.remove('hidden');
}

export function clearBanner(el) {
  if (!el) return;
  el.classList.add('hidden');
  el.textContent = '';
}

export function downloadTextFile(filename, content, mimeType = 'text/plain') {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', href: '../dashboard/dashboard.html' },
  { id: 'headers', label: 'Header Manager', href: '../pages/headers.html' },
  { id: 'inspector', label: 'Request Inspector', href: '../pages/inspector.html' },
  { id: 'analyzer', label: 'Response Analyzer', href: '../pages/analyzer.html' },
  { id: 'presets', label: 'Testing Presets', href: '../pages/presets.html' },
  { id: 'domains', label: 'Domain Rules', href: '../pages/domains.html' },
  { id: 'reports', label: 'Reports', href: '../pages/reports.html' },
  { id: 'settings', label: 'Settings', href: '../pages/settings.html' }
];

export function initSidebar(activeId, onEmergencyDisable) {
  const sidebar = document.getElementById('sidebar');
  if (!sidebar) return;

  const isDashboard = activeId === 'dashboard';
  const assetPrefix = isDashboard ? '..' : '..';

  const brand = document.createElement('div');
  brand.className = 'brand';
  const img = document.createElement('img');
  img.src = `${assetPrefix}/assets/icons/icon48.png`;
  img.alt = 'HeaderForge';
  const brandText = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'brand-title';
  title.textContent = 'HeaderForge';
  const sub = document.createElement('div');
  sub.className = 'brand-sub';
  sub.textContent = 'Security Header Toolkit';
  brandText.append(title, sub);
  brand.append(img, brandText);

  const nav = document.createElement('nav');
  nav.className = 'nav-list';
  for (const item of NAV_ITEMS) {
    const a = document.createElement('a');
    a.className = `nav-link${item.id === activeId ? ' active' : ''}`;
    a.href = item.href;
    a.textContent = item.label;
    nav.appendChild(a);
  }

  const topGroup = document.createElement('div');
  topGroup.append(brand, nav);

  const footer = document.createElement('div');
  footer.className = 'sidebar-footer';

  const emergencyBtn = document.createElement('button');
  emergencyBtn.type = 'button';
  emergencyBtn.className = 'btn btn-danger';
  emergencyBtn.id = 'sidebar-emergency-btn';
  emergencyBtn.textContent = 'Emergency Disable All';
  emergencyBtn.addEventListener('click', async () => {
    const res = await sendMessage('EMERGENCY_DISABLE');
    if (typeof onEmergencyDisable === 'function') {
      onEmergencyDisable(res);
    }
  });

  const disclaimer = document.createElement('div');
  disclaimer.style.fontSize = '10.5px';
  disclaimer.style.color = 'var(--text-muted)';
  disclaimer.textContent = 'Authorized security testing only. Local storage.';

  footer.append(emergencyBtn, disclaimer);
  sidebar.replaceChildren(topGroup, footer);
}

export function formatTime(isoString) {
  if (!isoString) return '--:--:--';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return d.toTimeString().slice(0, 8);
}
