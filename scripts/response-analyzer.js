/**
 * HeaderForge Response Security Header Analyzer
 * Context-aware analysis of HTTP security response headers.
 * Avoids false-positive Critical/High ratings for merely absent headers.
 */

export const SECURITY_HEADERS = [
  'Content-Security-Policy',
  'Strict-Transport-Security',
  'X-Content-Type-Options',
  'X-Frame-Options',
  'Referrer-Policy',
  'Permissions-Policy',
  'Cross-Origin-Opener-Policy',
  'Cross-Origin-Resource-Policy',
  'Cross-Origin-Embedder-Policy'
];

function normalizeHeaderMap(rawHeaders) {
  const map = new Map();
  if (!rawHeaders) return map;

  if (Array.isArray(rawHeaders)) {
    for (const h of rawHeaders) {
      if (!h || !h.name) continue;
      const key = h.name.trim().toLowerCase();
      const val = String(h.value ?? '');
      map.set(key, map.has(key) ? `${map.get(key)}, ${val}` : val);
    }
  } else if (typeof rawHeaders === 'object') {
    for (const [k, v] of Object.entries(rawHeaders)) {
      map.set(k.trim().toLowerCase(), String(v ?? ''));
    }
  }
  return map;
}

function analyzeCsp(value) {
  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Low',
      assessment: 'Content-Security-Policy header is not set. While not a vulnerability by itself, CSP provides defense-in-depth against XSS and data injection.',
      recommendation: 'Consider deploying a Content-Security-Policy tailored to the application\'s script, style, and framing requirements (start with Content-Security-Policy-Report-Only if needed).'
    };
  }

  const lower = value.toLowerCase();
  const issues = [];
  if (lower.includes("'unsafe-inline'")) {
    issues.push("uses 'unsafe-inline' which weakens XSS protection");
  }
  if (lower.includes("'unsafe-eval'")) {
    issues.push("uses 'unsafe-eval' which permits dynamic code evaluation");
  }
  if (/(?:default-src|script-src)[^;]*\s\*(?:\s|;|$)/.test(lower)) {
    issues.push('uses a wildcard (*) source in default-src or script-src');
  }

  if (issues.length > 0) {
    return {
      present: true,
      status: 'misconfigured',
      severity: 'Medium',
      assessment: `CSP is present but ${issues.join('; ')}.`,
      recommendation: 'Replace unsafe-inline/unsafe-eval with nonces or hashes where feasible, and restrict wildcard sources to explicit trusted origins.'
    };
  }

  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: 'Content-Security-Policy is present without common permissive directives (unsafe-inline, unsafe-eval, or broad wildcards).',
    recommendation: 'Periodically audit CSP directives and violation reports as application assets evolve.'
  };
}

function analyzeHsts(value, isHttps, isLocalhost) {
  if (!isHttps) {
    return {
      present: Boolean(value),
      status: isLocalhost ? 'pass' : 'missing',
      severity: 'Informational',
      assessment: isLocalhost
        ? 'Target is served over HTTP on localhost/local environment; HSTS is not applicable.'
        : 'Target was assessed over HTTP. Strict-Transport-Security only takes effect over HTTPS.',
      recommendation: isLocalhost
        ? 'Ensure HSTS is configured on production HTTPS deployments.'
        : 'Serve the application over HTTPS and enable Strict-Transport-Security.'
    };
  }

  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Medium',
      assessment: 'Strict-Transport-Security header is missing on an HTTPS response, leaving initial connections vulnerable to SSL-stripping if HTTP is also reachable.',
      recommendation: 'Add Strict-Transport-Security: max-age=31536000; includeSubDomains after verifying all subdomains support HTTPS.'
    };
  }

  const maxAgeMatch = value.match(/max-age\s*=\s*(\d+)/i);
  const maxAge = maxAgeMatch ? Number(maxAgeMatch[1]) : 0;
  const hasIncludeSubDomains = /includesubdomains/i.test(value);

  if (!maxAgeMatch || maxAge < 15552000) {
    return {
      present: true,
      status: 'misconfigured',
      severity: 'Low',
      assessment: `HSTS max-age (${maxAge}s) is below the commonly recommended minimum of 15552000 seconds (180 days).`,
      recommendation: 'Increase max-age to at least 31536000 (1 year) once HTTPS stability is confirmed.'
    };
  }

  if (!hasIncludeSubDomains) {
    return {
      present: true,
      status: 'pass',
      severity: 'Informational',
      assessment: `HSTS is configured with max-age=${maxAge}. includeSubDomains is not set (context-dependent).`,
      recommendation: 'Add includeSubDomains if all subdomains are served exclusively over HTTPS.'
    };
  }

  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: `Strict-Transport-Security is properly configured (max-age=${maxAge}, includeSubDomains).`,
    recommendation: 'No immediate action required.'
  };
}

function analyzeXContentTypeOptions(value) {
  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Low',
      assessment: 'X-Content-Type-Options is missing. Browsers may perform MIME-type sniffing on ambiguous responses.',
      recommendation: 'Set X-Content-Type-Options: nosniff.'
    };
  }
  if (value.trim().toLowerCase() !== 'nosniff') {
    return {
      present: true,
      status: 'misconfigured',
      severity: 'Low',
      assessment: `X-Content-Type-Options has unexpected value "${value}". Expected "nosniff".`,
      recommendation: 'Change X-Content-Type-Options value to "nosniff".'
    };
  }
  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: 'X-Content-Type-Options is set to "nosniff" as expected.',
    recommendation: 'No action required.'
  };
}

function analyzeXFrameOptions(value, cspValue) {
  const hasFrameAncestors = Boolean(cspValue && /frame-ancestors\s+/i.test(cspValue));

  if (!value) {
    if (hasFrameAncestors) {
      return {
        present: false,
        status: 'pass',
        severity: 'Informational',
        assessment: 'X-Frame-Options is absent, but clickjacking protection is provided by Content-Security-Policy frame-ancestors.',
        recommendation: 'Optionally add X-Frame-Options: DENY or SAMEORIGIN for legacy browser compatibility.'
      };
    }
    return {
      present: false,
      status: 'missing',
      severity: 'Low',
      assessment: 'Neither X-Frame-Options nor CSP frame-ancestors is set. If this page performs sensitive actions, it may be embeddable in frames.',
      recommendation: 'Configure Content-Security-Policy frame-ancestors (preferred) or X-Frame-Options: SAMEORIGIN / DENY.'
    };
  }

  const upper = value.trim().toUpperCase();
  if (upper !== 'DENY' && upper !== 'SAMEORIGIN') {
    return {
      present: true,
      status: 'misconfigured',
      severity: 'Low',
      assessment: `X-Frame-Options has non-standard or deprecated value "${value}".`,
      recommendation: 'Use DENY or SAMEORIGIN, or migrate to CSP frame-ancestors.'
    };
  }

  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: `X-Frame-Options is set to ${upper}.`,
    recommendation: 'No action required.'
  };
}

function analyzeReferrerPolicy(value) {
  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Informational',
      assessment: 'Referrer-Policy is not explicitly set. Browsers fall back to default policies (typically strict-origin-when-cross-origin).',
      recommendation: 'Explicitly set Referrer-Policy: strict-origin-when-cross-origin or no-referrer to control cross-origin referrer leakage.'
    };
  }
  const lower = value.trim().toLowerCase();
  if (lower === 'unsafe-url' || lower === 'no-referrer-when-downgrade') {
    return {
      present: true,
      status: 'misconfigured',
      severity: 'Low',
      assessment: `Referrer-Policy "${value}" may leak full URL paths or query parameters to third-party origins.`,
      recommendation: 'Use strict-origin-when-cross-origin, same-origin, or no-referrer.'
    };
  }
  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: `Referrer-Policy is explicitly set to "${value}".`,
    recommendation: 'No action required.'
  };
}

function analyzePermissionsPolicy(value) {
  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Informational',
      assessment: 'Permissions-Policy is not set. Browser features (camera, microphone, geolocation) are governed by default origin permissions.',
      recommendation: 'Consider adding Permissions-Policy to explicitly disable unused powerful browser APIs.'
    };
  }
  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: 'Permissions-Policy is present.',
    recommendation: 'Review directives periodically to ensure least-privilege feature access.'
  };
}

function analyzeCrossOriginHeader(name, value, purpose) {
  if (!value) {
    return {
      present: false,
      status: 'missing',
      severity: 'Informational',
      assessment: `${name} is not set. ${purpose}`,
      recommendation: `Evaluate whether ${name} is appropriate for your application's cross-origin isolation requirements.`
    };
  }
  return {
    present: true,
    status: 'pass',
    severity: 'Informational',
    assessment: `${name} is set to "${value}".`,
    recommendation: 'Verify compatibility with any legitimate cross-origin integrations.'
  };
}

export function analyzeResponseHeaders(targetUrl, rawHeaders) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    parsedUrl = { hostname: 'unknown', protocol: 'https:' };
  }

  const isHttps = parsedUrl.protocol === 'https:';
  const isLocalhost = parsedUrl.hostname === 'localhost' || parsedUrl.hostname === '127.0.0.1';
  const map = normalizeHeaderMap(rawHeaders);

  const cspVal = map.get('content-security-policy') || null;
  const results = [
    { name: 'Content-Security-Policy', value: cspVal, ...analyzeCsp(cspVal) },
    {
      name: 'Strict-Transport-Security',
      value: map.get('strict-transport-security') || null,
      ...analyzeHsts(map.get('strict-transport-security') || null, isHttps, isLocalhost)
    },
    {
      name: 'X-Content-Type-Options',
      value: map.get('x-content-type-options') || null,
      ...analyzeXContentTypeOptions(map.get('x-content-type-options') || null)
    },
    {
      name: 'X-Frame-Options',
      value: map.get('x-frame-options') || null,
      ...analyzeXFrameOptions(map.get('x-frame-options') || null, cspVal)
    },
    {
      name: 'Referrer-Policy',
      value: map.get('referrer-policy') || null,
      ...analyzeReferrerPolicy(map.get('referrer-policy') || null)
    },
    {
      name: 'Permissions-Policy',
      value: map.get('permissions-policy') || null,
      ...analyzePermissionsPolicy(map.get('permissions-policy') || null)
    },
    {
      name: 'Cross-Origin-Opener-Policy',
      value: map.get('cross-origin-opener-policy') || null,
      ...analyzeCrossOriginHeader(
        'Cross-Origin-Opener-Policy',
        map.get('cross-origin-opener-policy') || null,
        'COOP helps isolate browsing contexts against cross-origin window attacks (e.g., Spectre/XS-Leaks).'
      )
    },
    {
      name: 'Cross-Origin-Resource-Policy',
      value: map.get('cross-origin-resource-policy') || null,
      ...analyzeCrossOriginHeader(
        'Cross-Origin-Resource-Policy',
        map.get('cross-origin-resource-policy') || null,
        'CORP restricts which origins can load this resource.'
      )
    },
    {
      name: 'Cross-Origin-Embedder-Policy',
      value: map.get('cross-origin-embedder-policy') || null,
      ...analyzeCrossOriginHeader(
        'Cross-Origin-Embedder-Policy',
        map.get('cross-origin-embedder-policy') || null,
        'COEP is required alongside COOP to enable cross-origin isolation (SharedArrayBuffer).'
      )
    }
  ];

  const presentCount = results.filter((r) => r.present).length;
  const missingCount = results.filter((r) => !r.present).length;
  const misconfigurationCount = results.filter((r) => r.status === 'misconfigured').length;
  const actionableFindings = results.filter((r) => r.status === 'missing' || r.status === 'misconfigured');
  const recommendations = actionableFindings
    .filter((r) => r.severity !== 'Informational')
    .map((r) => ({ header: r.name, severity: r.severity, recommendation: r.recommendation }));

  let overallAssessment = 'Strong baseline';
  if (misconfigurationCount > 0 || recommendations.some((r) => r.severity === 'Medium')) {
    overallAssessment = 'Moderate — review recommended hardening headers';
  } else if (missingCount >= 5) {
    overallAssessment = 'Baseline hardening opportunities identified';
  }

  return {
    url: targetUrl,
    domain: parsedUrl.hostname,
    isHttps,
    analyzedAt: new Date().toISOString(),
    headers: results,
    summary: {
      totalAnalyzed: results.length,
      presentCount,
      missingCount,
      misconfigurationCount,
      recommendations,
      overallAssessment
    }
  };
}
