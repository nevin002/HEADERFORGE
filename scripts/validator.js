/**
 * HeaderForge Input & Security Validator
 * Validates HTTP header names, values, CRLF injection, restricted headers,
 * rule conflicts, and imported configurations.
 */

const HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
// Reject CR (\r), LF (\n), NUL (\0), and ASCII control characters (except horizontal tab \t)
const INVALID_VALUE_CTRL_REGEX = /[\r\n\0\x01-\x08\x0B-\x1F\x7F]/;

export const SUPPORTED_OPERATIONS = ['set', 'remove', 'append'];

/**
 * Headers controlled by Chromium's network stack or Fetch specification
 * that cannot be reliably or safely modified via Declarative Net Request.
 */
export const RESTRICTED_HEADERS = new Map([
  ['host', 'Controlled by the browser network stack for routing and TLS SNI. Cannot be overridden via Declarative Net Request.'],
  ['content-length', 'Framing header managed automatically by the browser network stack.'],
  ['transfer-encoding', 'Hop-by-hop framing header managed by the browser network stack.'],
  ['connection', 'Hop-by-hop connection header managed by the browser.'],
  ['keep-alive', 'Hop-by-hop connection header managed by the browser.'],
  ['upgrade', 'Protocol upgrade header managed by the browser.'],
  ['te', 'Hop-by-hop transfer-encoding header managed by the browser.'],
  ['trailer', 'Hop-by-hop trailer header managed by the browser.'],
  ['proxy-connection', 'Proxy connection header managed by the browser.'],
  ['expect', 'Protocol expectation header managed by the browser.']
]);

export const CAUTIONARY_HEADERS = new Map([
  ['cookie', 'Sensitive session header. Avoid storing real session cookies in persistent rules.'],
  ['authorization', 'Sensitive credential header. Never save real credentials in shared presets or reports.'],
  ['proxy-authorization', 'Sensitive proxy credential header.'],
  ['origin', 'CORS security header. Modifying Origin may be restricted or cause unexpected CORS failures.'],
  ['referer', 'Browser-managed navigation header; some contexts restrict modification.']
]);

export const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
  'x-xsrf-token',
  'x-session-id',
  'api-key'
]);

export function isSensitiveHeader(name) {
  if (typeof name !== 'string') return false;
  const lower = name.trim().toLowerCase();
  if (SENSITIVE_HEADER_NAMES.has(lower)) return true;
  return lower.includes('token') || lower.includes('secret') || lower.includes('password') || lower.includes('api-key');
}

export function checkRestrictedHeader(name) {
  if (typeof name !== 'string') {
    return { restricted: false, cautionary: false, reason: null };
  }
  const lower = name.trim().toLowerCase();

  if (RESTRICTED_HEADERS.has(lower)) {
    return {
      restricted: true,
      cautionary: false,
      reason: RESTRICTED_HEADERS.get(lower)
    };
  }

  if (lower.startsWith('sec-fetch-') || lower.startsWith('sec-ch-')) {
    return {
      restricted: true,
      cautionary: false,
      reason: `Browser-controlled "${name}" header (Sec-* family) is forbidden from extension modification.`
    };
  }

  if (CAUTIONARY_HEADERS.has(lower)) {
    return {
      restricted: false,
      cautionary: true,
      reason: CAUTIONARY_HEADERS.get(lower)
    };
  }

  return { restricted: false, cautionary: false, reason: null };
}

export function validateHeaderName(name) {
  if (typeof name !== 'string') {
    return { valid: false, error: 'Header name must be a string.' };
  }
  const trimmed = name.trim();
  if (!trimmed) {
    return { valid: false, error: 'Header name is required.' };
  }
  if (trimmed.length > 256) {
    return { valid: false, error: 'Header name exceeds maximum length of 256 characters.' };
  }
  if (!HEADER_NAME_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Invalid header name. Only RFC 7230 token characters (letters, digits, and !#$%&\'*+-.^_`|~) are allowed.'
    };
  }

  const restriction = checkRestrictedHeader(trimmed);
  if (restriction.restricted) {
    return {
      valid: false,
      restricted: true,
      error: `Restricted browser header "${trimmed}": ${restriction.reason}`
    };
  }

  return {
    valid: true,
    normalized: trimmed,
    cautionary: restriction.cautionary,
    warning: restriction.cautionary ? restriction.reason : null
  };
}

export function validateHeaderValue(value, operation = 'set') {
  if (operation === 'remove') {
    return { valid: true, normalized: '' };
  }
  if (typeof value !== 'string') {
    return { valid: false, error: 'Header value must be a string.' };
  }
  if (/[\r\n]/.test(value)) {
    return {
      valid: false,
      error: 'CRLF injection detected: header values cannot contain CR (\\r) or LF (\\n) characters.'
    };
  }
  if (INVALID_VALUE_CTRL_REGEX.test(value)) {
    return {
      valid: false,
      error: 'Header value contains invalid control characters or NUL bytes.'
    };
  }
  if (value.length > 8192) {
    return { valid: false, error: 'Header value exceeds maximum length of 8192 characters.' };
  }
  return { valid: true, normalized: value };
}

export function validateOperation(operation) {
  if (!SUPPORTED_OPERATIONS.includes(operation)) {
    return {
      valid: false,
      error: `Unsupported operation "${operation}". Must be one of: ${SUPPORTED_OPERATIONS.join(', ')}.`
    };
  }
  return { valid: true, normalized: operation };
}

export function validatePriority(priority) {
  const num = Number(priority);
  if (!Number.isInteger(num) || num < 1 || num > 100000) {
    return { valid: false, error: 'Rule priority must be an integer between 1 and 100000.' };
  }
  return { valid: true, normalized: num };
}

export function detectRuleConflict(candidate, existingRules = []) {
  const candName = (candidate.name || '').trim().toLowerCase();
  const candDomain = (candidate.domain || '').trim().toLowerCase();
  const candPriority = Number(candidate.priority || 1);

  for (const rule of existingRules) {
    if (candidate.id && rule.id === candidate.id) continue;
    if (!rule.enabled) continue;

    const ruleName = (rule.name || '').trim().toLowerCase();
    const ruleDomain = (rule.domain || '').trim().toLowerCase();
    const rulePriority = Number(rule.priority || 1);

    if (ruleName === candName && ruleDomain === candDomain) {
      if (rule.operation !== candidate.operation && rulePriority === candPriority) {
        return {
          conflict: true,
          message: `Priority conflict: an active "${rule.operation}" rule for "${rule.name}" on "${rule.domain}" already uses priority ${rulePriority}.`
        };
      }
      if (rule.operation === candidate.operation) {
        return {
          conflict: true,
          message: `Duplicate rule: an active "${rule.operation}" rule for "${rule.name}" on "${rule.domain}" already exists.`
        };
      }
    }
  }
  return { conflict: false, message: null };
}

export function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function hasPrototypePollution(obj) {
  if (!obj || typeof obj !== 'object') return false;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.has(key)) return true;
    if (typeof obj[key] === 'object' && obj[key] !== null) {
      if (hasPrototypePollution(obj[key])) return true;
    }
  }
  return false;
}

export function validateConfigImport(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { valid: false, error: 'Configuration must be a valid JSON object.' };
  }
  if (hasPrototypePollution(data)) {
    return { valid: false, error: 'Configuration contains forbidden prototype keys.' };
  }
  if (data.headers !== undefined && !Array.isArray(data.headers)) {
    return { valid: false, error: '"headers" must be an array.' };
  }
  if (data.domains !== undefined && !Array.isArray(data.domains)) {
    return { valid: false, error: '"domains" must be an array.' };
  }
  if (data.presets !== undefined && !Array.isArray(data.presets)) {
    return { valid: false, error: '"presets" must be an array.' };
  }
  if (data.settings !== undefined && (typeof data.settings !== 'object' || Array.isArray(data.settings))) {
    return { valid: false, error: '"settings" must be an object.' };
  }
  return { valid: true };
}
