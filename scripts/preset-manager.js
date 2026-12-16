/**
 * HeaderForge Testing Preset Manager
 * Provides predefined security-testing profiles (Presets A-E) and custom preset CRUD.
 * Presets never apply globally without explicit user activation and domain scope.
 */

export const DEFAULT_PRESETS = [
  {
    id: 'preset-proxy-testing',
    name: 'Proxy Header Testing',
    code: 'PRESET A',
    builtin: true,
    description: 'Tests how authorized applications handle proxy-related forwarding metadata.',
    headers: [
      { name: 'X-Forwarded-For', value: '127.0.0.1', operation: 'set', priority: 2 },
      { name: 'X-Real-IP', value: '127.0.0.1', operation: 'set', priority: 2 },
      { name: 'X-Forwarded-Host', value: 'example.com', operation: 'set', priority: 2 },
      { name: 'X-Forwarded-Proto', value: 'https', operation: 'set', priority: 2 },
      { name: 'Forwarded', value: 'for=127.0.0.1;proto=https', operation: 'set', priority: 2 }
    ]
  },
  {
    id: 'preset-host-testing',
    name: 'Host Header Testing',
    code: 'PRESET B',
    builtin: true,
    description: 'Assesses application handling of alternate host-related metadata. Does not override the actual HTTP Host header.',
    headers: [
      { name: 'X-Forwarded-Host', value: 'test.example.com', operation: 'set', priority: 2 },
      { name: 'X-Host', value: 'test.example.com', operation: 'set', priority: 2 },
      { name: 'X-Original-Host', value: 'test.example.com', operation: 'set', priority: 2 }
    ]
  },
  {
    id: 'preset-client-metadata',
    name: 'Client Metadata Testing',
    code: 'PRESET C',
    builtin: true,
    description: 'Tests server behavior with client-originating and testing-mode metadata headers.',
    headers: [
      { name: 'X-Requested-With', value: 'XMLHttpRequest', operation: 'set', priority: 2 },
      { name: 'X-Custom-Header', value: 'HeaderForge-Test', operation: 'set', priority: 2 },
      { name: 'X-Testing-Mode', value: 'enabled', operation: 'set', priority: 2 }
    ]
  },
  {
    id: 'preset-custom-auth',
    name: 'Custom Authentication Header Testing',
    code: 'PRESET D',
    builtin: true,
    description: 'Template for authorized application-specific auth headers. Never store real credentials in default presets.',
    headers: [
      { name: 'X-Test-Auth-Context', value: 'authorized-qa-session', operation: 'set', priority: 2 }
    ]
  },
  {
    id: 'preset-security-analysis',
    name: 'Security Header Analysis',
    code: 'PRESET E',
    builtin: true,
    description: 'Passive response security-header analysis mode. Injects zero request headers.',
    headers: []
  }
];

export function createCustomPreset({ name, description = '', headers = [] }) {
  if (!name || typeof name !== 'string' || !name.trim()) {
    throw new Error('Preset name is required.');
  }
  return {
    id: `preset-custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim(),
    code: 'CUSTOM',
    builtin: false,
    description: description.trim(),
    headers: headers.map((h) => ({
      name: String(h.name || '').trim(),
      value: String(h.value ?? ''),
      operation: h.operation || 'set',
      priority: Number(h.priority || 2)
    }))
  };
}

export function clonePreset(sourcePreset, newName) {
  return {
    id: `preset-custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: (newName && newName.trim()) || `${sourcePreset.name} (Copy)`,
    code: 'CUSTOM',
    builtin: false,
    description: sourcePreset.description || '',
    headers: (sourcePreset.headers || []).map((h) => ({ ...h }))
  };
}
