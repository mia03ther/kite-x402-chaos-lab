import { describe, expect, it } from 'vitest';
import { toJunit, toMarkdown } from '../src/reporters.js';
import type { LabReport } from '../src/types.js';

const report: LabReport = {
  schemaVersion: 1,
  target: 'https://example.com?a=1&b=2',
  startedAt: '2026-11-23T00:00:00.000Z',
  durationMs: 10,
  passed: 0,
  failed: 1,
  results: [{
    id: 'malformed-signature',
    description: 'invalid signature',
    passed: false,
    reason: 'received <200>',
    attempts: [{ status: 200, durationMs: 10 }],
  }],
};

describe('reporters', () => {
  it('renders a readable Markdown result', () => {
    expect(toMarkdown(report)).toContain('| FAIL | malformed-signature |');
  });

  it('escapes JUnit XML failure details', () => {
    expect(toJunit(report)).toContain('received &lt;200&gt;');
  });
});
