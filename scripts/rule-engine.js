/**
 * HeaderForge Rule Engine
 * Translates validated HeaderForge rules, domain profiles, and activated presets
 * into Chrome Declarative Net Request dynamic rules.
 */

import {
  validateHeaderName,
  validateHeaderValue,
  validateOperation,
  validatePriority
} from './validator.js';
import { buildDnrCondition, validateDomainPattern } from './domain-matcher.js';

export const RULE_ID_BASE = 1000;

/**
 * Converts a single HeaderForge rule into a Chrome DNR rule object.
 */
export function compileHeaderRule(rule, ruleId) {
  const nameCheck = validateHeaderName(rule.name);
  if (!nameCheck.valid) {
    return { valid: false, error: nameCheck.error };
  }

  const opCheck = validateOperation(rule.operation || 'set');
  if (!opCheck.valid) {
    return { valid: false, error: opCheck.error };
  }

  const valCheck = validateHeaderValue(rule.value ?? '', opCheck.normalized);
  if (!valCheck.valid) {
    return { valid: false, error: valCheck.error };
  }

  const domCheck = validateDomainPattern(rule.domain);
  if (!domCheck.valid) {
    return { valid: false, error: domCheck.error };
  }

  const prioCheck = validatePriority(rule.priority ?? 1);
  if (!prioCheck.valid) {
    return { valid: false, error: prioCheck.error };
  }

  const headerAction = {
    header: nameCheck.normalized,
    operation: opCheck.normalized
  };
  if (opCheck.normalized !== 'remove') {
    headerAction.value = valCheck.normalized;
  }

  const condition = buildDnrCondition(rule.domain, {
    includeSubdomains: Boolean(rule.includeSubdomains)
  });

  return {
    valid: true,
    dnrRule: {
      id: ruleId,
      priority: prioCheck.normalized,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [headerAction]
      },
      condition
    }
  };
}

/**
 * Collects all effective header rules from custom headers, domain-assigned profiles,
 * and an explicitly scoped active preset.
 */
export function collectEffectiveRules(state) {
  if (!state || !state.globalEnabled || state.emergencyDisabled) {
    return [];
  }

  const effective = [];
  const disabledDomains = new Set(
    (state.domains || [])
      .filter((d) => !d.enabled)
      .map((d) => d.domain.trim().toLowerCase())
  );

  // 1. Individual custom header rules
  for (const h of state.headers || []) {
    if (!h.enabled) continue;
    const domLower = (h.domain || '').trim().toLowerCase();
    if (disabledDomains.has(domLower)) continue;
    effective.push({
      ...h,
      source: 'custom'
    });
  }

  // 2. Domain rules with assigned testing profiles
  const presetMap = new Map((state.presets || []).map((p) => [p.id, p]));
  for (const dom of state.domains || []) {
    if (!dom.enabled || !dom.profileId) continue;
    const preset = presetMap.get(dom.profileId);
    if (!preset || !Array.isArray(preset.headers) || preset.headers.length === 0) continue;

    for (const ph of preset.headers) {
      effective.push({
        name: ph.name,
        value: ph.value ?? '',
        operation: ph.operation || 'set',
        domain: dom.domain,
        includeSubdomains: Boolean(dom.includeSubdomains),
        priority: ph.priority || 2,
        enabled: true,
        source: `domain:${dom.domain}:${preset.id}`
      });
    }
  }

  // 3. Globally active preset (ONLY when explicitly scoped to a domain by the user)
  if (state.activeProfileId && state.activeProfileDomain) {
    const activePreset = presetMap.get(state.activeProfileId);
    if (activePreset && Array.isArray(activePreset.headers) && activePreset.headers.length > 0) {
      const domLower = state.activeProfileDomain.trim().toLowerCase();
      if (!disabledDomains.has(domLower)) {
        for (const ph of activePreset.headers) {
          effective.push({
            name: ph.name,
            value: ph.value ?? '',
            operation: ph.operation || 'set',
            domain: state.activeProfileDomain,
            includeSubdomains: Boolean(state.activeProfileIncludeSubdomains),
            priority: ph.priority || 3,
            enabled: true,
            source: `preset:${activePreset.id}`
          });
        }
      }
    }
  }

  return effective;
}

/**
 * Compiles and reconciles Chrome Declarative Net Request dynamic rules.
 */
export async function reconcileDynamicRules(state, dnrApi = globalThis.chrome?.declarativeNetRequest) {
  if (!dnrApi) {
    return { appliedCount: 0, skippedRules: [], errors: ['declarativeNetRequest API unavailable.'] };
  }

  const effectiveRules = collectEffectiveRules(state);
  const addRules = [];
  const skippedRules = [];

  let nextId = RULE_ID_BASE;
  for (const rule of effectiveRules) {
    const compiled = compileHeaderRule(rule, nextId);
    if (compiled.valid) {
      addRules.push(compiled.dnrRule);
      nextId += 1;
    } else {
      skippedRules.push({ rule, error: compiled.error });
    }
  }

  const existing = await dnrApi.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);

  await dnrApi.updateDynamicRules({
    removeRuleIds,
    addRules
  });

  return {
    appliedCount: addRules.length,
    skippedRules,
    errors: []
  };
}

/**
 * Immediately removes all dynamic rules (Emergency Disable).
 */
export async function clearAllDynamicRules(dnrApi = globalThis.chrome?.declarativeNetRequest) {
  if (!dnrApi) return { removedCount: 0 };
  const existing = await dnrApi.getDynamicRules();
  const removeRuleIds = existing.map((r) => r.id);
  if (removeRuleIds.length > 0) {
    await dnrApi.updateDynamicRules({ removeRuleIds, addRules: [] });
  }
  return { removedCount: removeRuleIds.length };
}
