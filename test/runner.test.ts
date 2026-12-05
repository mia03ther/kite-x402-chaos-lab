import { performance } from 'node:perf_hooks';
import { describe, expect, it, vi } from 'vitest';
import { fetchTransport, runLab, type Transport } from '../src/runner.js';
import type { ScenarioKind } from '../src/types.js';

describe('fetchTransport', () => {
  it('includes body transfer time in a successful attempt', async () => {
    let elapsed = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => elapsed);
    const response = new Response('ok');
    vi.spyOn(response, 'text').mockImplementation(async () => {
      elapsed += 90;
      return 'ok';
    });
    const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      elapsed += 10;
      return response;
    });
    try {
      const result = await fetchTransport('https://example.com', { method: 'POST', headers: {}, body: '{}' }, 1000);
      expect(result.durationMs).toBe(100);
    } finally {
      fetch.mockRestore();
      clock.mockRestore();
    }
  });

  it('redacts response text before applying the evidence length limit', async () => {
    const body = JSON.stringify({
      padding: 'x'.repeat(1950),
      token: 'fixture-value'.repeat(20),
      tail: 'z'.repeat(100),
    });
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(body));
    try {
      const result = await fetchTransport('https://example.com/pay', { method: 'POST', headers: {}, body: '{}' }, 1000);
      expect(result.responseBody).toContain('[REDACTED]');
      expect(result.responseBody).not.toContain('fixture-value');
      expect(result.responseBody).toHaveLength(2000);
    } finally {
      fetch.mockRestore();
    }
  });

  it('asks Fetch to reject redirects and records the failure', async () => {
    const target = 'https://example.com/pay';
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('fetch failed'));
    try {
      const result = await fetchTransport(target, { method: 'POST', headers: {}, body: '{}' }, 1000);
      expect(fetch).toHaveBeenCalledExactlyOnceWith(target, expect.objectContaining({ redirect: 'error' }));
      expect(result).toMatchObject({ error: 'fetch failed' });
      expect(result).not.toHaveProperty('status');
    } finally {
      fetch.mockRestore();
    }
  });
});

describe('runLab', () => {
  it('validates the selected timeout before making requests', async () => {
    const transport = vi.fn<Transport>().mockResolvedValue({ durationMs: 1, status: 402 });
    const config = { target: 'https://example.com/pay', scenarios: ['wrong-chain-id' as const] };
    const limit = 2_147_483_647;
    vi.stubEnv('KITE_CHAOS_TIMEOUT_MS', String(limit + 1));
    try {
      await expect(runLab(config, transport)).rejects.toThrow('KITE_CHAOS_TIMEOUT_MS must be an integer');
      await expect(runLab({ ...config, timeoutMs: limit + 1 }, transport)).rejects
        .toThrow('timeoutMs must be an integer');
      expect(transport).not.toHaveBeenCalled();
      await runLab({ ...config, timeoutMs: limit }, transport);
      expect(transport).toHaveBeenCalledExactlyOnceWith(config.target, expect.anything(), limit);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each<{ scenarios: ScenarioKind[]; error: string }>([
    { scenarios: [], error: 'scenarios must be a non-empty array' },
    { scenarios: ['wrong-chain-id', 'wrong-chain-id'], error: 'scenarios must not contain duplicate IDs' },
  ])('rejects invalid scenario lists before invoking the transport', async ({ scenarios, error }) => {
    let calls = 0;
    const transport: Transport = async () => ({ durationMs: 0, status: ++calls });
    await expect(runLab({ target: 'https://example.com/pay', scenarios }, transport)).rejects.toThrow(error);
    expect(calls).toBe(0);
  });

  it('passes a mutation when the endpoint rejects it', async () => {
    const transport: Transport = async (_target, request) => ({
      durationMs: 2,
      status: request.headers['x-kite-chain-id'] === '1' ? 402 : 200,
    });
    const report = await runLab({
      target: 'https://example.com/pay',
      scenarios: ['wrong-chain-id'],
    }, transport);
    expect(report).toMatchObject({ passed: 1, failed: 0 });
  });

  it('detects a replay accepted twice', async () => {
    const transport: Transport = async () => ({ durationMs: 1, status: 200 });
    const report = await runLab({
      target: 'https://example.com/pay',
      scenarios: ['receipt-replay'],
    }, transport);
    expect(report.failed).toBe(1);
    expect(report.results[0]?.reason).toContain('did not distinguish');
  });

  it('passes when the original succeeds and replay is rejected', async () => {
    let calls = 0;
    const transport: Transport = async () => ({ durationMs: 1, status: ++calls === 1 ? 200 : 409 });
    const report = await runLab({
      target: 'https://example.com/pay',
      scenarios: ['duplicate-idempotency-key'],
    }, transport);
    expect(report.passed).toBe(1);
  });

  it('reports network failures without throwing away other evidence', async () => {
    const transport: Transport = async () => ({ durationMs: 3, error: 'timeout' });
    const report = await runLab({
      target: 'https://example.com/pay',
      scenarios: ['malformed-signature'],
    }, transport);
    expect(report.results[0]).toMatchObject({ passed: false, reason: 'request failed before an HTTP response' });
  });

  it('does not persist target query tokens in the report', async () => {
    const transport: Transport = async () => ({ durationMs: 1, status: 402 });
    const report = await runLab({
      target: 'https://example.com/pay?token=do-not-store&chainId=2368',
      scenarios: ['wrong-chain-id'],
    }, transport);
    expect(report.target).not.toContain('do-not-store');
    expect(report.target).toContain('chainId=2368');
  });
});
