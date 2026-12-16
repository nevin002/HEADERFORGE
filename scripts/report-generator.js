/**
 * HeaderForge Report Generator
 * Exports security assessment reports in HTML, JSON, and CSV formats.
 */

import { escapeHtml, isSensitiveHeader } from './validator.js';

export const HEADERFORGE_VERSION = '1.0.0';

function redactHeaders(headers = [], excludeSensitive = true) {
  return headers.map((h) => {
    const sensitive = isSensitiveHeader(h.name);
    return {
      ...h,
      value: excludeSensitive && sensitive ? '[REDACTED]' : (h.value ?? '')
    };
  });
}

function csvCell(value) {
  let str = String(value ?? '');
  if (/^[=+\-@]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function buildReportData(input) {
  const {
    targetDomain = 'N/A',
    activeProfile = 'None',
    configuredHeaders = [],
    analysis = null,
    excludeSensitiveValues = true,
    assessedAt = new Date().toISOString()
  } = input || {};

  const safeConfiguredHeaders = redactHeaders(configuredHeaders, excludeSensitiveValues);
  const responseHeaders = analysis?.headers || [];
  const findings = responseHeaders.filter((h) => h.status === 'missing' || h.status === 'misconfigured');
  const recommendations = analysis?.summary?.recommendations || [];

  return {
    metadata: {
      tool: 'HeaderForge',
      version: HEADERFORGE_VERSION,
      assessedAt,
      targetDomain,
      activeProfile,
      excludeSensitiveValues
    },
    executiveSummary: {
      overallAssessment: analysis?.summary?.overallAssessment || 'No response analysis recorded',
      totalHeadersAnalyzed: analysis?.summary?.totalAnalyzed || 0,
      presentCount: analysis?.summary?.presentCount || 0,
      missingCount: analysis?.summary?.missingCount || 0,
      misconfigurationCount: analysis?.summary?.misconfigurationCount || 0,
      configuredRequestHeaderCount: safeConfiguredHeaders.length
    },
    assessmentScope: {
      targetDomain,
      targetUrl: analysis?.url || 'N/A',
      activeProfile
    },
    methodology:
      'Authorized browser-based HTTP header inspection and passive response security-header analysis using Chrome Manifest V3 Declarative Net Request and WebRequest APIs.',
    observations: {
      configuredRequestHeaders: safeConfiguredHeaders,
      securityResponseHeaders: responseHeaders
    },
    securityFindings: findings.map((f) => ({
      header: f.name,
      status: f.status,
      severity: f.severity,
      observedValue: f.value || '(not set)',
      assessment: f.assessment,
      recommendation: f.recommendation
    })),
    recommendations,
    limitations: [
      'Chrome Manifest V3 does not expose unrestricted request/response body interception.',
      'Browser-controlled headers (e.g., Host, Content-Length, Sec-Fetch-*) cannot be overridden via Declarative Net Request.',
      'Response header analysis reflects the observed HTTP response for the inspected URL and does not replace full-scope penetration testing.'
    ]
  };
}

export function generateJsonReport(input) {
  const report = buildReportData(input);
  return JSON.stringify(report, null, 2);
}

export function generateCsvReport(input) {
  const report = buildReportData(input);
  const rows = [
    ['Section', 'Header Name', 'Status / Operation', 'Severity', 'Value', 'Assessment / Details', 'Recommendation'].map(csvCell).join(',')
  ];

  for (const h of report.observations.configuredRequestHeaders) {
    rows.push([
      'Configured Request Header',
      h.name,
      h.operation || 'set',
      'N/A',
      h.value,
      `Domain: ${h.domain || 'N/A'}`,
      ''
    ].map(csvCell).join(','));
  }

  for (const f of report.observations.securityResponseHeaders) {
    rows.push([
      'Response Security Header',
      f.name,
      f.status,
      f.severity,
      f.value || '(not set)',
      f.assessment,
      f.recommendation
    ].map(csvCell).join(','));
  }

  return rows.join('\n');
}

export function generateHtmlReport(input) {
  const report = buildReportData(input);
  const { metadata, executiveSummary, assessmentScope, methodology, observations, securityFindings, recommendations, limitations } = report;

  const requestRows = observations.configuredRequestHeaders.length
    ? observations.configuredRequestHeaders.map((h) => `
      <tr>
        <td><code>${escapeHtml(h.name)}</code></td>
        <td><code>${escapeHtml(h.value)}</code></td>
        <td>${escapeHtml(h.domain || 'N/A')}</td>
        <td>${escapeHtml(h.operation || 'set')}</td>
      </tr>`).join('')
    : '<tr><td colspan="4">No custom request headers configured for this scope.</td></tr>';

  const findingRows = securityFindings.length
    ? securityFindings.map((f) => `
      <tr>
        <td><code>${escapeHtml(f.header)}</code></td>
        <td><span class="badge sev-${escapeHtml(f.severity.toLowerCase())}">${escapeHtml(f.severity)}</span></td>
        <td>${escapeHtml(f.status)}</td>
        <td><code>${escapeHtml(f.observedValue)}</code></td>
        <td>${escapeHtml(f.assessment)}</td>
        <td>${escapeHtml(f.recommendation)}</td>
      </tr>`).join('')
    : '<tr><td colspan="6">No missing or misconfigured security headers identified.</td></tr>';

  const responseRows = observations.securityResponseHeaders.length
    ? observations.securityResponseHeaders.map((r) => `
      <tr>
        <td><code>${escapeHtml(r.name)}</code></td>
        <td>${r.present ? 'Present' : 'Missing'}</td>
        <td><span class="badge sev-${escapeHtml(r.severity.toLowerCase())}">${escapeHtml(r.severity)}</span></td>
        <td><code>${escapeHtml(r.value || '—')}</code></td>
      </tr>`).join('')
    : '<tr><td colspan="4">No response headers analyzed.</td></tr>';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>HeaderForge Security Assessment Report — ${escapeHtml(metadata.targetDomain)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f14; color: #e2e8f0; margin: 0; padding: 32px; line-height: 1.5; }
    .container { max-width: 1080px; margin: 0 auto; }
    h1, h2, h3 { color: #f8fafc; margin-top: 24px; }
    h1 { border-bottom: 1px solid #232c3b; padding-bottom: 12px; color: #38bdf8; }
    .meta-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; background: #131922; border: 1px solid #232c3b; border-radius: 8px; padding: 16px; margin-bottom: 24px; }
    .meta-item small { display: block; color: #94a3b8; font-size: 12px; }
    .meta-item strong { font-size: 14px; color: #f1f5f9; }
    .card { background: #131922; border: 1px solid #232c3b; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th, td { text-align: left; padding: 10px; border-bottom: 1px solid #232c3b; vertical-align: top; }
    th { color: #94a3b8; font-weight: 600; background: #0f141c; }
    code { background: #0b0f14; padding: 2px 6px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; word-break: break-all; }
    .badge { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600; display: inline-block; }
    .sev-critical, .sev-high { background: rgba(239, 68, 68, 0.15); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.35); }
    .sev-medium { background: rgba(245, 158, 11, 0.15); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); }
    .sev-low { background: rgba(56, 189, 248, 0.15); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.35); }
    .sev-informational { background: rgba(148, 163, 184, 0.15); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.3); }
    .disclaimer { font-size: 12px; color: #94a3b8; margin-top: 32px; border-top: 1px solid #232c3b; padding-top: 12px; }
  </style>
</head>
<body>
  <div class="container">
    <h1>HeaderForge Security Assessment Report</h1>
    <div class="meta-grid">
      <div class="meta-item"><small>Tool &amp; Version</small><strong>HeaderForge v${escapeHtml(metadata.version)}</strong></div>
      <div class="meta-item"><small>Assessment Date</small><strong>${escapeHtml(metadata.assessedAt)}</strong></div>
      <div class="meta-item"><small>Target Domain</small><strong>${escapeHtml(metadata.targetDomain)}</strong></div>
      <div class="meta-item"><small>Active Profile</small><strong>${escapeHtml(metadata.activeProfile)}</strong></div>
    </div>

    <div class="card">
      <h2>1. Executive Summary</h2>
      <p><strong>Overall Assessment:</strong> ${escapeHtml(executiveSummary.overallAssessment)}</p>
      <p>Analyzed <strong>${executiveSummary.totalHeadersAnalyzed}</strong> security response headers: <strong>${executiveSummary.presentCount}</strong> present, <strong>${executiveSummary.missingCount}</strong> missing, <strong>${executiveSummary.misconfigurationCount}</strong> misconfigured. Configured custom request headers: <strong>${executiveSummary.configuredRequestHeaderCount}</strong>.</p>
    </div>

    <div class="card">
      <h2>2. Assessment Scope</h2>
      <p><strong>Target Domain:</strong> ${escapeHtml(assessmentScope.targetDomain)}<br/>
      <strong>Inspected URL:</strong> <code>${escapeHtml(assessmentScope.targetUrl)}</code><br/>
      <strong>Active Testing Profile:</strong> ${escapeHtml(assessmentScope.activeProfile)}</p>
    </div>

    <div class="card">
      <h2>3. Methodology</h2>
      <p>${escapeHtml(methodology)}</p>
    </div>

    <div class="card">
      <h2>4. Observations</h2>
      <h3>Configured Request Headers</h3>
      <table>
        <thead><tr><th>Header Name</th><th>Value</th><th>Domain</th><th>Operation</th></tr></thead>
        <tbody>${requestRows}</tbody>
      </table>
      <h3>Observed Response Security Headers</h3>
      <table>
        <thead><tr><th>Header Name</th><th>Status</th><th>Severity</th><th>Observed Value</th></tr></thead>
        <tbody>${responseRows}</tbody>
      </table>
    </div>

    <div class="card">
      <h2>5. Security Findings</h2>
      <table>
        <thead><tr><th>Header</th><th>Severity</th><th>Status</th><th>Observed Value</th><th>Assessment</th><th>Recommendation</th></tr></thead>
        <tbody>${findingRows}</tbody>
      </table>
    </div>

    <div class="card">
      <h2>6. Recommendations</h2>
      <ul>
        ${recommendations.length
          ? recommendations.map((r) => `<li><strong>${escapeHtml(r.header)} (${escapeHtml(r.severity)}):</strong> ${escapeHtml(r.recommendation)}</li>`).join('')
          : '<li>No high-priority header hardening recommendations at this time.</li>'}
      </ul>
    </div>

    <div class="card">
      <h2>7. Limitations</h2>
      <ul>
        ${limitations.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}
      </ul>
    </div>

    <p class="disclaimer">HeaderForge is intended for authorized security testing and educational purposes. Use only on systems you own or have explicit permission to assess.</p>
  </div>
</body>
</html>`;
}
