/**
 * HeaderForge Header Manager
 * Validates and manages custom HTTP request header rules.
 */

import {
  detectRuleConflict,
  validateHeaderName,
  validateHeaderValue,
  validateOperation,
  validatePriority
} from './validator.js';
import { validateDomainPattern } from './domain-matcher.js';

export function validateAndBuildHeaderRule(input, existingRules = [], existingId = null) {
  const nameCheck = validateHeaderName(input.name);
  if (!nameCheck.valid) {
    return { valid: false, error: nameCheck.error, restricted: Boolean(nameCheck.restricted) };
  }

  const opCheck = validateOperation(input.operation || 'set');
  if (!opCheck.valid) {
    return { valid: false, error: opCheck.error };
  }

  const valCheck = validateHeaderValue(input.value ?? '', opCheck.normalized);
  if (!valCheck.valid) {
    return { valid: false, error: valCheck.error };
  }

  const domCheck = validateDomainPattern(input.domain);
  if (!domCheck.valid) {
    return { valid: false, error: domCheck.error };
  }

  const prioCheck = validatePriority(input.priority ?? 1);
  if (!prioCheck.valid) {
    return { valid: false, error: prioCheck.error };
  }

  const rule = {
    id: existingId || `hdr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: nameCheck.normalized,
    value: valCheck.normalized,
    domain: domCheck.normalized,
    includeSubdomains: Boolean(input.includeSubdomains),
    operation: opCheck.normalized,
    priority: prioCheck.normalized,
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : true,
    description: String(input.description || '').trim(),
    createdAt: input.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  if (rule.enabled) {
    const conflict = detectRuleConflict(rule, existingRules);
    if (conflict.conflict) {
      return { valid: false, error: conflict.message };
    }
  }

  return {
    valid: true,
    rule,
    warning: nameCheck.warning || null
  };
}
