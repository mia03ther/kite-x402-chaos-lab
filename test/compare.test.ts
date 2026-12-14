import { describe, expect, it } from 'vitest';
import { compareReports } from '../src/index.js';
import { redactUrl } from '../src/redact.js';

const report = (results: Record<string, boolean>, target = 'https://example.com/pay') => ({
  schemaVersion: 1,
  target,
  results: Object.entries(results).map(([id, passed]) => ({ id, passed })),
});

describe('compareReports', () => {
  it('rejects inconsistent saved totals before classifying outcomes', () => {
    const valid = { ...report({ a: true, b: false }), passed: 1, failed: 1 };
    expect(compareReports(valid, valid).stillFailing).toEqual(['b']);
    expect(() => compareReports({ ...valid, passed: 2 }, valid)).toThrow('Baseline report totals');
    expect(() => compareReports(valid, { ...valid, results: valid.results.slice(0, 1) }))
      .toThrow('Current report totals');
  });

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

  it.each(['   ', 'https://', '/pay', 'file:///tmp/report', 'ftp://example.com/pay'])(
    'rejects invalid report target %j even when both reports agree',
    (target) => {
      const invalid = report({ a: true }, target);
      expect(() => compareReports(invalid, invalid)).toThrow('Baseline report target must be an HTTP or HTTPS URL');
      expect(() => compareReports(report({ a: true }), invalid)).toThrow('Current report target must be an HTTP or HTTPS URL');
    },
  );

  it('accepts local HTTP targets with redacted credentials and IPv6 hosts', () => {
    const legacy = report({ a: true }, 'HTTP://alice:fixture@[::1]:8080/pay?token=fixture');
    const current = report({ a: false }, 'http://%5BREDACTED%5D:%5BREDACTED%5D@[::1]:8080/pay?token=%5BREDACTED%5D');
    expect(compareReports(legacy, current).regressions).toEqual(['a']);
  });

  it('compares legacy target URLs with redacted ones while checking routing', () => {
    const legacyTarget = 'https://example.com/pay?access_token=fixture&chainId=2368#old-fragment';
    const baseline = report({ 'wrong-chain-id': true }, legacyTarget);
    const updatedTarget = redactUrl(legacyTarget);
    const current = report({ 'wrong-chain-id': false }, updatedTarget);
    expect(compareReports(baseline, current).regressions).toEqual(['wrong-chain-id']);
    expect(() => compareReports(baseline, { ...current, target: updatedTarget.replace('2368', '2369') }))
      .toThrow('same target');
  });

  it('identifies the missing and extra IDs in a stable order', () => {
    const baseline = report({ z: true, a: true, shared: false });
    const current = report({ y: true, b: true, shared: false });
    expect(() => compareReports(baseline, current)).toThrow(
      'Missing from current report: "a", "z". Only in current report: "b", "y"',
    );
  });

  it('bounds the mismatch preview and quotes IDs containing newlines', () => {
    const extra = { shared: false, 'a\nb': true, ...Object.fromEntries(
      Array.from({ length: 11 }, (_, index) => [`z-${String(index).padStart(2, '0')}`, true]),
    ) };
    expect(() => compareReports(report({ shared: false }), report(extra)))
      .toThrow(/Only in current report: "a\\nb".*\(\+2 more\)/);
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
