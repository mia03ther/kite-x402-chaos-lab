import { performance } from 'node:perf_hooks';
import { resolveScenarios, resolveTimeoutMs } from './config.js';
import { redactText, redactUrl } from './redact.js';
import { baseRequest, definitions } from './scenarios.js';
import type { AttemptResult, LabConfig, LabReport, RequestSpec, ScenarioResult } from './types.js';

export type Transport = (target: string, request: RequestSpec, timeoutMs: number) => Promise<AttemptResult>;

export const fetchTransport: Transport = async (target, request, timeoutMs) => {
  const start = performance.now();
  try {
    const response = await fetch(target, {
      method: request.method,
      headers: request.headers,
      body: request.body,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const body = await response.text();
    return {
      status: response.status,
      durationMs: Math.round(performance.now() - start),
      responseBody: redactText(body).slice(0, 2_000),
    };
  } catch (error) {
    return {
      durationMs: Math.round(performance.now() - start),
      error: error instanceof Error ? error.message : String(error),
    };
  }
};

function evaluate(id: string, attempts: AttemptResult[], rejectionStatuses: number[]): Pick<ScenarioResult, 'passed' | 'reason'> {
  if (attempts.some((attempt) => attempt.error)) return { passed: false, reason: 'request failed before an HTTP response' };
  const rejected = (attempt: AttemptResult) => attempt.status !== undefined && rejectionStatuses.includes(attempt.status);
  if (id === 'receipt-replay' || id === 'duplicate-idempotency-key') {
    if (!rejected(attempts[0]! ) && rejected(attempts[1]!)) return { passed: true, reason: 'first request accepted and replay rejected' };
    return { passed: false, reason: 'endpoint did not distinguish the first request from its replay' };
  }
  return rejected(attempts[0]!)
    ? { passed: true, reason: `rejected with HTTP ${attempts[0]!.status}` }
    : { passed: false, reason: `expected rejection, received HTTP ${attempts[0]!.status}` };
}

export async function runLab(config: LabConfig, transport: Transport = fetchTransport): Promise<LabReport> {
  const started = performance.now();
  const startedAt = new Date().toISOString();
  const timeoutMs = resolveTimeoutMs(config.timeoutMs);
  const rejectionStatuses = config.rejectionStatuses ?? [400, 401, 402, 403, 409, 422];
  const results: ScenarioResult[] = [];

  for (const id of resolveScenarios(config.scenarios)) {
    const scenario = definitions[id];
    const request = scenario.mutate(baseRequest(config));
    const attempts: AttemptResult[] = [];
    for (let index = 0; index < scenario.attempts; index += 1) {
      attempts.push(await transport(config.target, request, timeoutMs));
    }
    results.push({ id, description: scenario.description, attempts, ...evaluate(id, attempts, rejectionStatuses) });
  }

  return {
    schemaVersion: 1,
    target: redactUrl(config.target),
    startedAt,
    durationMs: Math.round(performance.now() - started),
    passed: results.filter((result) => result.passed).length,
    failed: results.filter((result) => !result.passed).length,
    results,
  };
}
