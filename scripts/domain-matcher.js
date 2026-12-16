/**
 * HeaderForge Safe Domain Matcher & DNR Condition Builder
 * Enforces strict domain-boundary matching so "example.com" never matches "notexample.com".
 */

const HOSTNAME_REGEX = /^(localhost|(\d{1,3}\.){3}\d{1,3}|([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i;

export const DEFAULT_RESOURCE_TYPES = [
  'main_frame',
  'sub_frame',
  'stylesheet',
  'script',
  'image',
  'font',
  'xmlhttprequest',
  'ping',
  'other'
];

export function parseDomainInput(input) {
  if (typeof input !== 'string') {
    return { valid: false, error: 'Domain pattern must be a string.' };
  }
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, error: 'Domain pattern is required. Global wildcard rules are not permitted.' };
  }
  if (trimmed === '*' || trimmed.includes('*')) {
    return { valid: false, error: 'Wildcard domain patterns are disallowed. Specify an explicit domain (e.g., example.com or localhost).' };
  }
  if (/\s/.test(trimmed)) {
    return { valid: false, error: 'Domain pattern cannot contain whitespace.' };
  }

  let candidateUrl = trimmed;
  if (!/^https?:\/\//i.test(candidateUrl)) {
    candidateUrl = `https://${candidateUrl}`;
  }

  let parsed;
  try {
    parsed = new URL(candidateUrl);
  } catch {
    return { valid: false, error: `Invalid domain or URL pattern: "${input}".` };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { valid: false, error: 'Only http and https schemes are supported.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!HOSTNAME_REGEX.test(hostname)) {
    return { valid: false, error: `Invalid hostname "${hostname}".` };
  }

  // Validate IPv4 octets if IPv4
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    const octets = hostname.split('.').map(Number);
    if (octets.some((o) => o < 0 || o > 255)) {
      return { valid: false, error: `Invalid IPv4 address "${hostname}".` };
    }
  }

  const port = parsed.port || '';
  const pathPrefix = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
  const hasExplicitScheme = /^https?:\/\//i.test(trimmed);

  return {
    valid: true,
    hostname,
    port,
    pathPrefix,
    scheme: hasExplicitScheme ? parsed.protocol.replace(':', '') : null,
    normalized: port ? `${hostname}:${port}${pathPrefix}` : `${hostname}${pathPrefix}`
  };
}

export function validateDomainPattern(input) {
  return parseDomainInput(input);
}

/**
 * Strict domain-boundary matcher.
 * "example.com" matches "example.com" (and "sub.example.com" ONLY if includeSubdomains=true).
 * "example.com" NEVER matches "notexample.com".
 */
export function matchesDomain(targetUrl, domainPattern, options = {}) {
  const { includeSubdomains = false } = options;
  const parsedDomain = parseDomainInput(domainPattern);
  if (!parsedDomain.valid) return false;

  let target;
  try {
    target = new URL(targetUrl);
  } catch {
    return false;
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') {
    return false;
  }

  if (parsedDomain.scheme && target.protocol !== `${parsedDomain.scheme}:`) {
    return false;
  }

  const targetHost = target.hostname.toLowerCase();
  const expectedHost = parsedDomain.hostname;

  let hostMatches = false;
  if (targetHost === expectedHost) {
    hostMatches = true;
  } else if (includeSubdomains && targetHost.endsWith(`.${expectedHost}`)) {
    hostMatches = true;
  }

  if (!hostMatches) return false;

  if (parsedDomain.port && target.port !== parsedDomain.port) {
    return false;
  }

  if (parsedDomain.pathPrefix && !target.pathname.startsWith(parsedDomain.pathPrefix)) {
    return false;
  }

  return true;
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds the narrowest Chrome Declarative Net Request condition for a domain pattern.
 */
export function buildDnrCondition(domainPattern, options = {}) {
  const { includeSubdomains = false, resourceTypes = DEFAULT_RESOURCE_TYPES } = options;
  const parsed = parseDomainInput(domainPattern);
  if (!parsed.valid) {
    throw new Error(parsed.error);
  }

  // When matching domain + subdomains with no port/path/scheme restriction,
  // Chrome's requestDomains performs native domain-boundary matching.
  if (includeSubdomains && !parsed.port && !parsed.pathPrefix && !parsed.scheme) {
    return {
      requestDomains: [parsed.hostname],
      resourceTypes
    };
  }

  const schemePattern = parsed.scheme ? `${parsed.scheme}` : 'https?';
  const hostPattern = includeSubdomains
    ? `(?:[a-z0-9-]+\\.)*${escapeRegex(parsed.hostname)}`
    : escapeRegex(parsed.hostname);
  const portPattern = parsed.port ? `:${escapeRegex(parsed.port)}` : '(?::[0-9]+)?';
  const pathPattern = parsed.pathPrefix ? escapeRegex(parsed.pathPrefix) : '(?:/|$)';

  return {
    regexFilter: `^${schemePattern}://${hostPattern}${portPattern}${pathPattern}`,
    resourceTypes
  };
}
