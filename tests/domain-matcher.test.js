import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validateDomainPattern,
  matchesDomain,
  buildDnrCondition
} from '../scripts/domain-matcher.js';

test('TEST 12: example.com must NOT match notexample.com', () => {
  assert.equal(matchesDomain('https://example.com/path', 'example.com'), true);
  assert.equal(matchesDomain('https://notexample.com/path', 'example.com'), false);
  assert.equal(matchesDomain('https://notexample.com/path', 'example.com', { includeSubdomains: true }), false);
});

test('Subdomain matching respects includeSubdomains flag', () => {
  assert.equal(matchesDomain('https://sub.example.com/', 'example.com', { includeSubdomains: false }), false);
  assert.equal(matchesDomain('https://sub.example.com/', 'example.com', { includeSubdomains: true }), true);
});

test('Supports localhost and explicit ports', () => {
  assert.equal(validateDomainPattern('localhost').valid, true);
  assert.equal(validateDomainPattern('localhost:3000').valid, true);
  assert.equal(matchesDomain('http://localhost:3000/api', 'localhost:3000'), true);
  assert.equal(matchesDomain('http://localhost:8080/api', 'localhost:3000'), false);
});

test('Disallows global wildcard patterns', () => {
  assert.equal(validateDomainPattern('*').valid, false);
  assert.equal(validateDomainPattern('*.example.com').valid, false);
});

test('Builds narrowest DNR condition', () => {
  const subCond = buildDnrCondition('example.com', { includeSubdomains: true });
  assert.deepEqual(subCond.requestDomains, ['example.com']);

  const exactCond = buildDnrCondition('example.com', { includeSubdomains: false });
  assert.ok(exactCond.regexFilter);
  const re = new RegExp(exactCond.regexFilter);
  assert.equal(re.test('https://example.com/test'), true);
  assert.equal(re.test('https://notexample.com/test'), false);
});
