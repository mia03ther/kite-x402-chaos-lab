import { readJson } from './read-json.js';
import type { LabConfig, ScenarioKind } from './types.js';

const supported = new Set<ScenarioKind>([
  'wrong-chain-id',
  'expired-authorization',
  'malformed-signature',
  'receipt-replay',
  'duplicate-idempotency-key',
]);

export const defaultScenarios = [...supported];

// Node timers above this limit fire after 1 ms instead of the requested delay.
const maxTimeoutMs = 2_147_483_647;

export function resolveTimeoutMs(configured: number | undefined): number {
  const fromEnvironment = configured === undefined ? process.env.KITE_CHAOS_TIMEOUT_MS : undefined;
  const timeoutMs = configured === undefined ? Number(fromEnvironment ?? 5_000) : configured;
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > maxTimeoutMs) {
    const source = fromEnvironment === undefined ? 'timeoutMs' : 'KITE_CHAOS_TIMEOUT_MS';
    throw new Error(`${source} must be an integer from 1 to ${maxTimeoutMs} milliseconds`);
  }
  return timeoutMs;
}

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
  const raw = await readJson(path, 'Config file');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('config must be a JSON object');
  const config = raw as LabConfig;
  if (typeof config.target !== 'string') throw new Error('target must be a URL string');
  const url = new URL(config.target);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('target must use http or https');
  resolveTimeoutMs(config.timeoutMs);
  resolveScenarios(config.scenarios);
  if (config.rejectionStatuses?.some((status) => !Number.isInteger(status) || status < 400 || status > 599)) {
    throw new Error('rejectionStatuses must contain HTTP 4xx or 5xx values');
  }
  return config;
}
