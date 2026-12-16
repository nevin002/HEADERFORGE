/**
 * HeaderForge Background Service Worker (Manifest V3)
 * Manages rule reconciliation, webRequest inspection, and UI message handling.
 */

import { appendActivity, createDefaultState, loadState, saveState } from '../scripts/storage-manager.js';
import { reconcileDynamicRules, clearAllDynamicRules } from '../scripts/rule-engine.js';
import { validateAndBuildHeaderRule } from '../scripts/header-manager.js';
import { validateDomainPattern } from '../scripts/domain-matcher.js';
import { clonePreset, createCustomPreset } from '../scripts/preset-manager.js';
import { sanitizeHeadersForStorage } from '../scripts/request-monitor.js';
import { analyzeResponseHeaders } from '../scripts/response-analyzer.js';
import { validateConfigImport, validateHeaderName, validateHeaderValue, validateOperation } from '../scripts/validator.js';

let opQueue = Promise.resolve();
function enqueue(fn) {
  opQueue = opQueue.then(fn, fn);
  return opQueue;
}

const pendingRequests = new Map();
const latestTabResponses = new Map();

async function reconcileAndSave(state) {
  const result = await reconcileDynamicRules(state);
  await saveState(state);
  return result;
}

async function initServiceWorker() {
  return enqueue(async () => {
    const state = await loadState();
    const res = await reconcileDynamicRules(state);
    if (res.errors.length > 0) {
      appendActivity(state, `Rule reconciliation warning: ${res.errors.join('; ')}`, 'warning');
      await saveState(state);
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  enqueue(async () => {
    const state = await loadState();
    if (state.activityLog.length === 0) {
      appendActivity(state, 'HeaderForge initialized (v1.0.0).', 'info');
    }
    await reconcileAndSave(state);
  });
});

chrome.runtime.onStartup.addListener(() => {
  initServiceWorker();
});

// Ensure reconciliation on worker wake-up
initServiceWorker();

// WebRequest Listeners for Request Inspector & Response Analyzer
function isInspectableUrl(url) {
  return typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'));
}

chrome.webRequest.onBeforeSendHeaders.addListener(
  (details) => {
    if (!isInspectableUrl(details.url)) return;
    let domain = '';
    try {
      domain = new URL(details.url).hostname;
    } catch {
      domain = '';
    }
    pendingRequests.set(details.requestId, {
      id: details.requestId,
      url: details.url,
      domain,
      method: details.method,
      type: details.type,
      tabId: details.tabId,
      timestamp: new Date(details.timeStamp || Date.now()).toISOString(),
      requestHeaders: details.requestHeaders || [],
      responseHeaders: [],
      statusCode: null
    });
  },
  { urls: ['http://*/*', 'https://*/*'] },
  ['requestHeaders']
);

chrome.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (!isInspectableUrl(details.url)) return;
    const entry = pendingRequests.get(details.requestId) || {
      id: details.requestId,
      url: details.url,
      domain: (() => {
        try { return new URL(details.url).hostname; } catch { return ''; }
      })(),
      method: details.method,
      type: details.type,
      tabId: details.tabId,
      timestamp: new Date(details.timeStamp || Date.now()).toISOString(),
      requestHeaders: [],
      responseHeaders: [],
      statusCode: details.statusCode
    };
    entry.statusCode = details.statusCode;
    entry.responseHeaders = details.responseHeaders || [];
    pendingRequests.set(details.requestId, entry);

    if (details.type === 'main_frame' && details.tabId >= 0) {
      latestTabResponses.set(details.tabId, {
        url: details.url,
        statusCode: details.statusCode,
        responseHeaders: details.responseHeaders || [],
        timestamp: new Date().toISOString()
      });
    }
  },
  { urls: ['http://*/*', 'https://*/*'] },
  ['responseHeaders']
);

function finalizeRequest(details, errorText = null) {
  if (!isInspectableUrl(details.url)) return;
  const entry = pendingRequests.get(details.requestId);
  pendingRequests.delete(details.requestId);
  if (!entry) return;

  if (details.statusCode) entry.statusCode = details.statusCode;
  if (errorText) entry.error = errorText;

  enqueue(async () => {
    const state = await loadState();
    const redact = state.settings?.redactSensitiveHeaders !== false;
    const retention = Math.max(20, Math.min(1000, Number(state.settings?.requestRetention || 200)));

    const sanitized = {
      id: entry.id,
      url: entry.url,
      domain: entry.domain,
      method: entry.method,
      type: entry.type,
      tabId: entry.tabId,
      timestamp: entry.timestamp,
      statusCode: entry.statusCode,
      error: entry.error || null,
      requestHeaders: sanitizeHeadersForStorage(entry.requestHeaders, redact),
      responseHeaders: sanitizeHeadersForStorage(entry.responseHeaders, redact)
    };

    state.requestHistory = [sanitized, ...(state.requestHistory || [])].slice(0, retention);
    await saveState(state);
  });
}

chrome.webRequest.onCompleted.addListener(
  (details) => finalizeRequest(details),
  { urls: ['http://*/*', 'https://*/*'] }
);

chrome.webRequest.onErrorOccurred.addListener(
  (details) => finalizeRequest(details, details.error),
  { urls: ['http://*/*', 'https://*/*'] }
);

// Message Router for Popup & Dashboard Pages
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  enqueue(async () => {
    try {
      const state = await loadState();
      const { type, payload } = message || {};

      switch (type) {
        case 'GET_STATE': {
          const dynamicRules = await chrome.declarativeNetRequest.getDynamicRules();
          sendResponse({ ok: true, state, activeDynamicRuleCount: dynamicRules.length });
          return;
        }

        case 'SET_GLOBAL_ENABLED': {
          state.globalEnabled = Boolean(payload?.enabled);
          if (state.globalEnabled) state.emergencyDisabled = false;
          appendActivity(state, `Extension ${state.globalEnabled ? 'enabled' : 'paused'}.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'EMERGENCY_DISABLE': {
          state.emergencyDisabled = true;
          state.globalEnabled = false;
          for (const h of state.headers) h.enabled = false;
          state.activeProfileId = null;
          state.activeProfileDomain = '';
          await clearAllDynamicRules();
          appendActivity(state, 'EMERGENCY DISABLE triggered: all custom header rules disabled and removed.', 'warning');
          await saveState(state);
          sendResponse({ ok: true, state });
          return;
        }

        case 'ADD_HEADER': {
          const check = validateAndBuildHeaderRule(payload, state.headers);
          if (!check.valid) {
            sendResponse({ ok: false, error: check.error, restricted: check.restricted });
            return;
          }
          state.headers.unshift(check.rule);
          if (state.emergencyDisabled && check.rule.enabled) {
            state.emergencyDisabled = false;
            state.globalEnabled = true;
          }
          appendActivity(state, `Custom header "${check.rule.name}" added for ${check.rule.domain}.`, 'success');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, rule: check.rule, warning: check.warning, state, dnrResult });
          return;
        }

        case 'UPDATE_HEADER': {
          const idx = state.headers.findIndex((h) => h.id === payload?.id);
          if (idx === -1) {
            sendResponse({ ok: false, error: 'Header rule not found.' });
            return;
          }
          const check = validateAndBuildHeaderRule(
            { ...state.headers[idx], ...payload },
            state.headers,
            payload.id
          );
          if (!check.valid) {
            sendResponse({ ok: false, error: check.error, restricted: check.restricted });
            return;
          }
          state.headers[idx] = check.rule;
          appendActivity(state, `Custom header "${check.rule.name}" updated.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, rule: check.rule, warning: check.warning, state, dnrResult });
          return;
        }

        case 'TOGGLE_HEADER': {
          const hdr = state.headers.find((h) => h.id === payload?.id);
          if (!hdr) {
            sendResponse({ ok: false, error: 'Header rule not found.' });
            return;
          }
          hdr.enabled = Boolean(payload?.enabled);
          if (hdr.enabled && state.emergencyDisabled) {
            state.emergencyDisabled = false;
            state.globalEnabled = true;
          }
          appendActivity(state, `Header "${hdr.name}" ${hdr.enabled ? 'enabled' : 'disabled'} for ${hdr.domain}.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'DELETE_HEADER': {
          const idx = state.headers.findIndex((h) => h.id === payload?.id);
          if (idx === -1) {
            sendResponse({ ok: false, error: 'Header rule not found.' });
            return;
          }
          const [removed] = state.headers.splice(idx, 1);
          appendActivity(state, `Header "${removed.name}" deleted.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'BULK_TOGGLE_HEADERS': {
          const enabled = Boolean(payload?.enabled);
          const ids = Array.isArray(payload?.ids) ? new Set(payload.ids) : null;
          for (const h of state.headers) {
            if (!ids || ids.has(h.id)) {
              h.enabled = enabled;
            }
          }
          if (enabled && state.emergencyDisabled) {
            state.emergencyDisabled = false;
            state.globalEnabled = true;
          }
          appendActivity(state, `Bulk ${enabled ? 'enabled' : 'disabled'} header rules.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'ADD_DOMAIN':
        case 'UPDATE_DOMAIN': {
          const domCheck = validateDomainPattern(payload?.domain);
          if (!domCheck.valid) {
            sendResponse({ ok: false, error: domCheck.error });
            return;
          }
          const isUpdate = type === 'UPDATE_DOMAIN' && payload?.id;
          if (isUpdate) {
            const idx = state.domains.findIndex((d) => d.id === payload.id);
            if (idx === -1) {
              sendResponse({ ok: false, error: 'Domain rule not found.' });
              return;
            }
            state.domains[idx] = {
              ...state.domains[idx],
              domain: domCheck.normalized,
              includeSubdomains: Boolean(payload.includeSubdomains),
              profileId: payload.profileId || '',
              enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : state.domains[idx].enabled,
              notes: String(payload.notes || '').trim(),
              updatedAt: new Date().toISOString()
            };
            appendActivity(state, `Domain rule updated for ${domCheck.normalized}.`, 'info');
          } else {
            if (state.domains.some((d) => d.domain.toLowerCase() === domCheck.normalized.toLowerCase())) {
              sendResponse({ ok: false, error: `Domain "${domCheck.normalized}" already exists.` });
              return;
            }
            state.domains.unshift({
              id: `dom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              domain: domCheck.normalized,
              includeSubdomains: Boolean(payload.includeSubdomains),
              profileId: payload.profileId || '',
              enabled: payload.enabled !== undefined ? Boolean(payload.enabled) : true,
              notes: String(payload.notes || '').trim(),
              createdAt: new Date().toISOString()
            });
            appendActivity(state, `Domain rule added for ${domCheck.normalized}.`, 'success');
          }
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'TOGGLE_DOMAIN': {
          const dom = state.domains.find((d) => d.id === payload?.id);
          if (!dom) {
            sendResponse({ ok: false, error: 'Domain rule not found.' });
            return;
          }
          dom.enabled = Boolean(payload?.enabled);
          appendActivity(state, `Domain "${dom.domain}" ${dom.enabled ? 'enabled' : 'disabled'}.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'DELETE_DOMAIN': {
          const idx = state.domains.findIndex((d) => d.id === payload?.id);
          if (idx === -1) {
            sendResponse({ ok: false, error: 'Domain rule not found.' });
            return;
          }
          const [removed] = state.domains.splice(idx, 1);
          appendActivity(state, `Domain "${removed.domain}" removed.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'ACTIVATE_PRESET': {
          const preset = state.presets.find((p) => p.id === payload?.presetId);
          if (!preset) {
            sendResponse({ ok: false, error: 'Preset not found.' });
            return;
          }
          // Presets that inject headers require an explicit domain scope
          if (preset.headers.length > 0) {
            const domCheck = validateDomainPattern(payload?.domain);
            if (!domCheck.valid) {
              sendResponse({ ok: false, error: `Explicit target domain required to activate "${preset.name}": ${domCheck.error}` });
              return;
            }
            state.activeProfileDomain = domCheck.normalized;
            state.activeProfileIncludeSubdomains = Boolean(payload?.includeSubdomains);
          } else {
            state.activeProfileDomain = payload?.domain ? payload.domain.trim() : '';
          }
          state.activeProfileId = preset.id;
          state.emergencyDisabled = false;
          state.globalEnabled = true;
          appendActivity(
            state,
            `Profile "${preset.name}" activated${state.activeProfileDomain ? ` for ${state.activeProfileDomain}` : ''}.`,
            'success'
          );
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'DEACTIVATE_PRESET': {
          state.activeProfileId = null;
          state.activeProfileDomain = '';
          state.activeProfileIncludeSubdomains = false;
          appendActivity(state, 'Active testing profile deactivated.', 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'SAVE_PRESET': {
          const headers = Array.isArray(payload?.headers) ? payload.headers : [];
          for (const h of headers) {
            const nc = validateHeaderName(h.name);
            if (!nc.valid) { sendResponse({ ok: false, error: nc.error }); return; }
            const oc = validateOperation(h.operation || 'set');
            if (!oc.valid) { sendResponse({ ok: false, error: oc.error }); return; }
            const vc = validateHeaderValue(h.value ?? '', oc.normalized);
            if (!vc.valid) { sendResponse({ ok: false, error: vc.error }); return; }
          }

          if (payload?.id) {
            const idx = state.presets.findIndex((p) => p.id === payload.id);
            if (idx === -1) { sendResponse({ ok: false, error: 'Preset not found.' }); return; }
            state.presets[idx] = {
              ...state.presets[idx],
              name: String(payload.name || state.presets[idx].name).trim(),
              description: String(payload.description ?? state.presets[idx].description).trim(),
              headers: headers.map((h) => ({
                name: h.name.trim(),
                value: String(h.value ?? ''),
                operation: h.operation || 'set',
                priority: Number(h.priority || 2)
              }))
            };
            appendActivity(state, `Preset "${state.presets[idx].name}" updated.`, 'info');
          } else {
            const created = createCustomPreset({
              name: payload?.name,
              description: payload?.description,
              headers
            });
            state.presets.push(created);
            appendActivity(state, `Custom preset "${created.name}" created.`, 'success');
          }
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'CLONE_PRESET': {
          const source = state.presets.find((p) => p.id === payload?.id);
          if (!source) { sendResponse({ ok: false, error: 'Source preset not found.' }); return; }
          const cloned = clonePreset(source, payload?.newName);
          state.presets.push(cloned);
          appendActivity(state, `Preset "${source.name}" cloned as "${cloned.name}".`, 'info');
          await saveState(state);
          sendResponse({ ok: true, preset: cloned, state });
          return;
        }

        case 'DELETE_PRESET': {
          const idx = state.presets.findIndex((p) => p.id === payload?.id);
          if (idx === -1) { sendResponse({ ok: false, error: 'Preset not found.' }); return; }
          if (state.presets[idx].builtin) {
            sendResponse({ ok: false, error: 'Built-in presets cannot be deleted.' });
            return;
          }
          const [removed] = state.presets.splice(idx, 1);
          if (state.activeProfileId === removed.id) {
            state.activeProfileId = null;
            state.activeProfileDomain = '';
          }
          appendActivity(state, `Custom preset "${removed.name}" deleted.`, 'info');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'ANALYZE_TAB': {
          let targetUrl = payload?.url || '';
          let rawHeaders = null;

          if (payload?.tabId && latestTabResponses.has(payload.tabId)) {
            const cached = latestTabResponses.get(payload.tabId);
            if (!targetUrl || cached.url === targetUrl) {
              targetUrl = cached.url;
              rawHeaders = cached.responseHeaders;
            }
          }

          if (!rawHeaders && targetUrl && isInspectableUrl(targetUrl)) {
            const resp = await fetch(targetUrl, { method: 'GET', cache: 'no-store' });
            rawHeaders = Array.from(resp.headers.entries()).map(([name, value]) => ({ name, value }));
          }

          if (!targetUrl || !rawHeaders) {
            sendResponse({ ok: false, error: 'No inspectable HTTP/HTTPS response found. Navigate to an http(s) page or enter a target URL.' });
            return;
          }

          const analysis = analyzeResponseHeaders(targetUrl, rawHeaders);
          state.analyses = [analysis, ...(state.analyses || [])].slice(0, 30);
          const missingCsp = analysis.headers.find((h) => h.name === 'Content-Security-Policy' && !h.present);
          if (missingCsp) {
            appendActivity(state, `Missing CSP detected on ${analysis.domain}.`, 'warning');
          } else {
            appendActivity(state, `Security header analysis completed for ${analysis.domain}.`, 'info');
          }
          await saveState(state);
          sendResponse({ ok: true, analysis, state });
          return;
        }

        case 'CLEAR_REQUESTS': {
          state.requestHistory = [];
          appendActivity(state, 'Request inspector history cleared.', 'info');
          await saveState(state);
          sendResponse({ ok: true, state });
          return;
        }

        case 'UPDATE_SETTINGS': {
          state.settings = { ...state.settings, ...(payload || {}) };
          appendActivity(state, 'Extension settings updated.', 'info');
          await saveState(state);
          sendResponse({ ok: true, state });
          return;
        }

        case 'IMPORT_CONFIG': {
          const check = validateConfigImport(payload);
          if (!check.valid) {
            sendResponse({ ok: false, error: check.error });
            return;
          }
          if (Array.isArray(payload.headers)) {
            const validatedHeaders = [];
            for (const h of payload.headers) {
              const built = validateAndBuildHeaderRule(h, validatedHeaders);
              if (!built.valid) {
                sendResponse({ ok: false, error: `Invalid header in import (${h?.name}): ${built.error}` });
                return;
              }
              validatedHeaders.push(built.rule);
            }
            state.headers = validatedHeaders;
          }
          if (Array.isArray(payload.domains)) {
            state.domains = payload.domains;
          }
          if (Array.isArray(payload.presets)) {
            state.presets = payload.presets;
          }
          if (payload.settings) {
            state.settings = { ...state.settings, ...payload.settings };
          }
          appendActivity(state, 'Configuration imported.', 'success');
          const dnrResult = await reconcileAndSave(state);
          sendResponse({ ok: true, state, dnrResult });
          return;
        }

        case 'CLEAR_DATA': {
          state.requestHistory = [];
          state.activityLog = [];
          state.analyses = [];
          await saveState(state);
          sendResponse({ ok: true, state });
          return;
        }

        case 'RESET_EXTENSION': {
          await clearAllDynamicRules();
          const fresh = createDefaultState();
          appendActivity(fresh, 'Extension reset to factory defaults.', 'info');
          await saveState(fresh);
          sendResponse({ ok: true, state: fresh });
          return;
        }

        default:
          sendResponse({ ok: false, error: `Unknown message type: ${type}` });
      }
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || 'Internal service worker error.' });
    }
  });
  return true; // Keep message channel open for async response
});
