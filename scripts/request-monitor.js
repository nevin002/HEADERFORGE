/**
 * HeaderForge Request Monitor
 * Processes webRequest metadata locally with optional sensitive-header redaction.
 */

import { isSensitiveHeader } from './validator.js';

export function sanitizeHeadersForStorage(headers = [], redactSensitive = true) {
  if (!Array.isArray(headers)) return [];
  return headers.map((h) => {
    const name = String(h.name || '');
    const redact = redactSensitive && isSensitiveHeader(name);
    return {
      name,
      value: redact ? '[REDACTED]' : String(h.value ?? ''),
      redacted: redact
    };
  });
}

export function filterRequests(requests = [], filters = {}) {
  const { search = '', domain = '', method = '', status = '' } = filters;
  const q = search.trim().toLowerCase();
  const dom = domain.trim().toLowerCase();
  const meth = method.trim().toUpperCase();
  const stat = status.trim();

  return requests.filter((req) => {
    if (dom && !(req.domain || '').toLowerCase().includes(dom)) return false;
    if (meth && (req.method || '').toUpperCase() !== meth) return false;
    if (stat) {
      if (stat.endsWith('xx')) {
        const prefix = stat[0];
        if (!String(req.statusCode || '').startsWith(prefix)) return false;
      } else if (String(req.statusCode || '') !== stat) {
        return false;
      }
    }
    if (q) {
      const hay = `${req.url || ''} ${req.domain || ''} ${req.method || ''} ${req.type || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
