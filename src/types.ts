export type ScenarioKind =
  | 'wrong-chain-id'
  | 'expired-authorization'
  | 'malformed-signature'
  | 'receipt-replay'
  | 'duplicate-idempotency-key';

export interface LabConfig {
  target: string;
  method?: 'POST' | 'PUT' | 'PATCH';
  headers?: Record<string, string>;
  body?: Record<string, unknown>;
  timeoutMs?: number;
  scenarios?: ScenarioKind[];
  rejectionStatuses?: number[];
}

export interface RequestSpec {
  method: string;
  headers: Record<string, string>;
  body: string;
}

export interface AttemptResult {
  status?: number;
  durationMs: number;
  responseBody?: string;
  error?: string;
}

export interface ScenarioResult {
  id: ScenarioKind;
  description: string;
  passed: boolean;
  reason: string;
  attempts: AttemptResult[];
}

export interface LabReport {
  schemaVersion: 1;
  target: string;
  startedAt: string;
  durationMs: number;
  passed: number;
  failed: number;
  results: ScenarioResult[];
}
