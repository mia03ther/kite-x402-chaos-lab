import type { LabReport } from './types.js';

const xml = (value: string): string => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

export const toMarkdown = (report: LabReport): string => {
  const rows = report.results.map((result) =>
    `| ${result.passed ? 'PASS' : 'FAIL'} | ${result.id} | ${result.reason} | ${result.attempts.map((a) => a.status ?? 'error').join(', ')} |`,
  );
  return [
    '# Kite x402 Chaos Report',
    '',
    `- Target: \`${report.target}\``,
    `- Started: ${report.startedAt}`,
    `- Result: ${report.passed} passed, ${report.failed} failed`,
    '',
    '| Result | Scenario | Finding | HTTP |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
};

export const toJunit = (report: LabReport): string => {
  const cases = report.results.map((result) => {
    const failure = result.passed ? '' : `<failure message="${xml(result.reason)}"/>`;
    return `<testcase classname="kite-x402-chaos" name="${xml(result.id)}" time="${result.attempts.reduce((sum, a) => sum + a.durationMs, 0) / 1_000}">${failure}</testcase>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="kite-x402-chaos" tests="${report.results.length}" failures="${report.failed}" time="${report.durationMs / 1_000}">${cases.join('')}</testsuite>\n`;
};
