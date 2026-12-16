import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResponseHeaders } from '../scripts/response-analyzer.js';
import { generateCsvReport, generateHtmlReport, generateJsonReport } from '../scripts/report-generator.js';

test('TEST 6: Context-aware analysis identifies missing CSP without false Critical/High severity', () => {
  const result = analyzeResponseHeaders('https://app.example.com/', [
    { name: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
    { name: 'X-Content-Type-Options', value: 'nosniff' }
  ]);

  assert.equal(result.summary.totalAnalyzed, 9);
  const csp = result.headers.find((h) => h.name === 'Content-Security-Policy');
  assert.equal(csp.present, false);
  assert.equal(csp.status, 'missing');
  assert.equal(csp.severity, 'Low');
  assert.match(csp.recommendation, /Content-Security-Policy/i);
});

test('X-Frame-Options missing is informational when CSP frame-ancestors is present', () => {
  const result = analyzeResponseHeaders('https://app.example.com/', [
    { name: 'Content-Security-Policy', value: "default-src 'self'; frame-ancestors 'none'" }
  ]);
  const xfo = result.headers.find((h) => h.name === 'X-Frame-Options');
  assert.equal(xfo.status, 'pass');
  assert.equal(xfo.severity, 'Informational');
});

test('Detects unsafe-inline and unsafe-eval in CSP', () => {
  const result = analyzeResponseHeaders('https://app.example.com/', [
    { name: 'Content-Security-Policy', value: "script-src 'self' 'unsafe-inline' 'unsafe-eval'" }
  ]);
  const csp = result.headers.find((h) => h.name === 'Content-Security-Policy');
  assert.equal(csp.status, 'misconfigured');
  assert.equal(csp.severity, 'Medium');
});

test('TEST 7: Generates valid HTML, JSON, and CSV reports with sensitive-value redaction', () => {
  const analysis = analyzeResponseHeaders('http://localhost:3000/', []);
  const input = {
    targetDomain: 'localhost:3000',
    activeProfile: 'Client Metadata Testing',
    configuredHeaders: [
      { name: 'X-Custom-Header', value: 'HeaderForge-Test', domain: 'localhost:3000', operation: 'set' },
      { name: 'Authorization', value: 'Bearer secret-token-123', domain: 'localhost:3000', operation: 'set' }
    ],
    analysis,
    excludeSensitiveValues: true
  };

  const jsonStr = generateJsonReport(input);
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.metadata.tool, 'HeaderForge');
  assert.equal(parsed.observations.configuredRequestHeaders[1].value, '[REDACTED]');

  const csvStr = generateCsvReport(input);
  assert.match(csvStr, /HeaderForge-Test/);
  assert.doesNotMatch(csvStr, /secret-token-123/);

  const htmlStr = generateHtmlReport(input);
  assert.match(htmlStr, /<!DOCTYPE html>/);
  assert.match(htmlStr, /1\. Executive Summary/);
  assert.doesNotMatch(htmlStr, /secret-token-123/);
});
