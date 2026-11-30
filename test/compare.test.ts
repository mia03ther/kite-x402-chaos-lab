import { describe, expect, it } from 'vitest';
import { compareReports } from '../src/index.js';

const report = (results: Record<string, boolean>, target = 'https://example.com/pay') => ({
  schemaVersion: 1,
  target,
  results: Object.entries(results).map(([id, passed]) => ({ id, passed })),
});

describe('compareReports', () => {
  it('compares by scenario ID, independent of result order', () => {
    const baseline = report({ 'wrong-chain-id': true, 'expired-authorization': false, 'malformed-signature': true, 'receipt-replay': false });
    const current = report({ 'receipt-replay': false, 'malformed-signature': true, 'expired-authorization': true, 'wrong-chain-id': false });
    expect(compareReports(baseline, current)).toEqual({
      regressions: ['wrong-chain-id'],
      improvements: ['expired-authorization'],
      stillFailing: ['receipt-replay'],
      unchanged: { passed: 1, failed: 1 },
    });
  });

  it('rejects changes in the target or the scenario set', () => {
    const baseline = report({ 'wrong-chain-id': true });
    expect(() => compareReports(baseline, report({ 'wrong-chain-id': true }, 'https://example.net/pay')))
      .toThrow('same target');
    expect(() => compareReports(baseline, report({ 'expired-authorization': true })))
      .toThrow('same scenario IDs');
  });

  it('rejects incompatible versions, empty reports, malformed outcomes and duplicates', () => {
    const baseline = report({ 'wrong-chain-id': true });
    expect(() => compareReports({ ...baseline, schemaVersion: 2 }, baseline)).toThrow('version 1 report');
    expect(() => compareReports(baseline, report({}))).toThrow('at least one result');
    expect(() => compareReports(baseline, { ...baseline, results: [{ id: 'wrong-chain-id', passed: 'true' }] }))
      .toThrow('invalid scenario result');
    expect(() => compareReports(baseline, { ...baseline, results: [...baseline.results, ...baseline.results] }))
      .toThrow('duplicate scenario IDs');
  });
});
