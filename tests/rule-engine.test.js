import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcileDynamicRules, clearAllDynamicRules } from '../scripts/rule-engine.js';
import { createCustomPreset, DEFAULT_PRESETS } from '../scripts/preset-manager.js';

function createMockDnr() {
  let rules = [];
  return {
    async getDynamicRules() {
      return rules.map((r) => ({ ...r }));
    },
    async updateDynamicRules({ removeRuleIds = [], addRules = [] }) {
      const removeSet = new Set(removeRuleIds);
      rules = rules.filter((r) => !removeSet.has(r.id)).concat(addRules);
    }
  };
}

test('TEST 2 & 3: Applies custom header for localhost and removes when disabled', async () => {
  const mockDnr = createMockDnr();
  const state = {
    globalEnabled: true,
    emergencyDisabled: false,
    headers: [
      {
        id: 'h1',
        name: 'X-Custom-Header',
        value: 'HeaderForge-Test',
        operation: 'set',
        domain: 'localhost',
        priority: 1,
        enabled: true
      }
    ],
    domains: [],
    presets: DEFAULT_PRESETS
  };

  const res1 = await reconcileDynamicRules(state, mockDnr);
  assert.equal(res1.appliedCount, 1);
  let active = await mockDnr.getDynamicRules();
  assert.equal(active.length, 1);
  assert.equal(active[0].action.requestHeaders[0].header, 'X-Custom-Header');
  assert.equal(active[0].action.requestHeaders[0].value, 'HeaderForge-Test');

  // Disable header
  state.headers[0].enabled = false;
  const res2 = await reconcileDynamicRules(state, mockDnr);
  assert.equal(res2.appliedCount, 0);
  active = await mockDnr.getDynamicRules();
  assert.equal(active.length, 0);
});

test('TEST 4: Two different domain configurations stay strictly isolated', async () => {
  const mockDnr = createMockDnr();
  const state = {
    globalEnabled: true,
    emergencyDisabled: false,
    headers: [
      { id: 'h1', name: 'X-Forwarded-For', value: '127.0.0.1', operation: 'set', domain: 'example.com', priority: 1, enabled: true },
      { id: 'h2', name: 'X-Testing-Mode', value: 'enabled', operation: 'set', domain: 'test.example.org', priority: 1, enabled: true }
    ],
    domains: [],
    presets: DEFAULT_PRESETS
  };

  await reconcileDynamicRules(state, mockDnr);
  const active = await mockDnr.getDynamicRules();
  assert.equal(active.length, 2);
  assert.match(active[0].condition.regexFilter, /example\\\.com/);
  assert.match(active[1].condition.regexFilter, /test\\\.example\\\.org/);
});

test('TEST 5: Custom preset creation', () => {
  const custom = createCustomPreset({
    name: 'QA Audit',
    description: 'Testing custom preset',
    headers: [{ name: 'X-QA-Run', value: 'true' }]
  });
  assert.equal(custom.builtin, false);
  assert.equal(custom.headers.length, 1);
  assert.equal(custom.headers[0].name, 'X-QA-Run');
});

test('TEST 11: Emergency disable removes all dynamic rules immediately', async () => {
  const mockDnr = createMockDnr();
  await mockDnr.updateDynamicRules({
    removeRuleIds: [],
    addRules: [{ id: 1000, priority: 1, action: { type: 'modifyHeaders', requestHeaders: [] }, condition: {} }]
  });
  assert.equal((await mockDnr.getDynamicRules()).length, 1);
  const res = await clearAllDynamicRules(mockDnr);
  assert.equal(res.removedCount, 1);
  assert.equal((await mockDnr.getDynamicRules()).length, 0);
});
