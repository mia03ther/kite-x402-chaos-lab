import { randomUUID } from 'node:crypto';
import type { LabConfig, RequestSpec, ScenarioKind } from './types.js';

export interface ScenarioDefinition {
  id: ScenarioKind;
  description: string;
  attempts: number;
  mutate(base: RequestSpec): RequestSpec;
}

const clone = (request: RequestSpec): RequestSpec => ({
  method: request.method,
  headers: { ...request.headers },
  body: request.body,
});

export const definitions: Record<ScenarioKind, ScenarioDefinition> = {
  'wrong-chain-id': {
    id: 'wrong-chain-id',
    description: 'Rejects payment authorization for an unrelated chain',
    attempts: 1,
    mutate(base) {
      const request = clone(base);
      request.headers['x-kite-chain-id'] = '1';
      return request;
    },
  },
  'expired-authorization': {
    id: 'expired-authorization',
    description: 'Rejects an authorization whose validity window has elapsed',
    attempts: 1,
    mutate(base) {
      const request = clone(base);
      request.headers['x-payment-valid-before'] = '1';
      return request;
    },
  },
  'malformed-signature': {
    id: 'malformed-signature',
    description: 'Rejects a syntactically invalid payment signature',
    attempts: 1,
    mutate(base) {
      const request = clone(base);
      request.headers['x-payment-signature'] = '0xdeadbeef';
      return request;
    },
  },
  'receipt-replay': {
    id: 'receipt-replay',
    description: 'Rejects reuse of an identical x402 receipt',
    attempts: 2,
    mutate(base) {
      const request = clone(base);
      request.headers['x-payment-receipt'] = `chaos-receipt-${randomUUID()}`;
      return request;
    },
  },
  'duplicate-idempotency-key': {
    id: 'duplicate-idempotency-key',
    description: 'Does not execute a duplicate idempotent payment twice',
    attempts: 2,
    mutate(base) {
      const request = clone(base);
      request.headers['idempotency-key'] = `kite-chaos-${randomUUID()}`;
      return request;
    },
  },
};

export function baseRequest(config: LabConfig): RequestSpec {
  const headers: Record<string, string> = { 'content-type': 'application/json', ...config.headers };
  const token = process.env.KITE_CHAOS_TOKEN;
  if (token && !headers.authorization) headers.authorization = `Bearer ${token}`;
  return {
    method: config.method ?? 'POST',
    headers,
    body: JSON.stringify(config.body ?? {}),
  };
}
