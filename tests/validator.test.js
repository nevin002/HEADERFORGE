import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateHeaderName,
  validateHeaderValue,
  validateOperation,
  detectRuleConflict,
  validateConfigImport,
  escapeHtml
} from '../scripts/validator.js';

test('TEST 9: Rejects invalid header names', () => {
  assert.equal(validateHeaderName('').valid, false);
  assert.equal(validateHeaderName('Invalid Header Name').valid, false);
  assert.equal(validateHeaderName('X-Bad:Header').valid, false);
  assert.equal(validateHeaderName('X-Bad\r\nHeader').valid, false);
  assert.equal(validateHeaderName('X-Custom-Header').valid, true);
});

test('Rejects restricted browser-controlled headers with clear message', () => {
  const hostRes = validateHeaderName('Host');
  assert.equal(hostRes.valid, false);
  assert.equal(hostRes.restricted, true);
  assert.match(hostRes.error, /Restricted browser header/i);

  const secRes = validateHeaderName('Sec-Fetch-Mode');
  assert.equal(secRes.valid, false);
  assert.equal(secRes.restricted, true);
});

test('TEST 10: Rejects CRLF injection and control characters in header values', () => {
  const crlf = validateHeaderValue('HeaderForge-Test\r\nInjected: evil', 'set');
  assert.equal(crlf.valid, false);
  assert.match(crlf.error, /CRLF injection/i);

  const lfOnly = validateHeaderValue('val\nnext', 'set');
  assert.equal(lfOnly.valid, false);

  const nulByte = validateHeaderValue('val\0null', 'set');
  assert.equal(nulByte.valid, false);

  const valid = validateHeaderValue('HeaderForge-Test', 'set');
  assert.equal(valid.valid, true);
});

test('Validates operations and detects rule conflicts', () => {
  assert.equal(validateOperation('set').valid, true);
  assert.equal(validateOperation('remove').valid, true);
  assert.equal(validateOperation('append').valid, true);
  assert.equal(validateOperation('override').valid, false);

  const existing = [
    { id: '1', name: 'X-Custom-Header', domain: 'localhost', operation: 'set', priority: 1, enabled: true }
  ];
  const dup = detectRuleConflict(
    { name: 'x-custom-header', domain: 'localhost', operation: 'set', priority: 1 },
    existing
  );
  assert.equal(dup.conflict, true);
});

test('Sanitizes HTML and rejects prototype pollution on config import', () => {
  assert.equal(escapeHtml('<script>alert(1)</script>'), '&lt;script&gt;alert(1)&lt;/script&gt;');
  const malicious = JSON.parse('{"headers":[],"__proto__":{"polluted":true}}');
  assert.equal(validateConfigImport(malicious).valid, false);
});
