import { readFile } from 'node:fs/promises';
import type { LabConfig, ScenarioKind } from './types.js';

const supported = new Set<ScenarioKind>([
  'wrong-chain-id',
  'expired-authorization',
  'malformed-signature',
  'receipt-replay',
  'duplicate-idempotency-key',
]);

export const defaultScenarios = [...supported];

export function resolveScenarios(scenarios: LabConfig['scenarios']): ScenarioKind[] {
  if (scenarios === undefined) return defaultScenarios;
  if (!Array.isArray(scenarios) || scenarios.length === 0) {
    throw new Error('scenarios must be a non-empty array when specified');
  }
  if (scenarios.some((item) => !supported.has(item))) throw new Error('config contains an unknown scenario');
  if (new Set(scenarios).size !== scenarios.length) {
    throw new Error('scenarios must not contain duplicate IDs');
  }
  return scenarios;
}

export async function loadConfig(path: string): Promise<LabConfig> {
  const raw: unknown = JSON.parse(await readFile(path, 'utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('config must be a JSON object');
  const config = raw as LabConfig;
  if (typeof config.target !== 'string') throw new Error('target must be a URL string');
  const url = new URL(config.target);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('target must use http or https');
  if (config.timeoutMs !== undefined && (!Number.isSafeInteger(config.timeoutMs) || config.timeoutMs <= 0)) {
    throw new Error('timeoutMs must be a positive integer');
  }
  resolveScenarios(config.scenarios);
  if (config.rejectionStatuses?.some((status) => !Number.isInteger(status) || status < 400 || status > 599)) {
    throw new Error('rejectionStatuses must contain HTTP 4xx or 5xx values');
  }
  return config;
}
