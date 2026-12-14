import type { compareReportDetails, ReportComparison } from './compare.js';
import type { LabReport } from './types.js';

// XML 1.0 forbids these characters even in character references.
const forbiddenXml = /[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

// CI uses case names as identifiers. Escape literal backslashes first so
// an ID containing the text "\u0001" stays distinct from the control character.
const comparisonName = (id: string): string => id
  .replaceAll('\\', '\\\\')
  .replace(forbiddenXml, (ch) => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));

// Escape allowed whitespace as references so parsers preserve it in attribute values.
const xmlAttribute = (value: string): string => value
  .replace(forbiddenXml, '\uFFFD')
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll('\t', '&#9;')
  .replaceAll('\n', '&#10;')
  .replaceAll('\r', '&#13;');

// Keep a cell on a single table row while displaying its line breaks.
const markdownCell = (value: string): string => value
  .replace(/[&<>|\\`*_\[\]~]/g, (character) => `&#${character.charCodeAt(0)};`)
  .replace(/\r\n?|\n/g, '<br>');

export const toMarkdown = (report: LabReport): string => {
  const rows = report.results.map((result) =>
    `| ${result.passed ? 'PASS' : 'FAIL'} | ${result.id} | ${markdownCell(result.reason)} | ${result.attempts.map((a) => a.status ?? 'error').join(', ')} |`,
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

export function comparisonToMarkdown(comparison: ReportComparison): string {
  const scenarioCell = (id: string) => markdownCell(comparisonName(id));
  const lines = [
    '# Kite x402 Report Comparison',
    '',
    `- New failures: ${comparison.regressions.length}`,
    `- Recovered: ${comparison.improvements.length}`,
    `- Still passing: ${comparison.unchanged.passed}`,
    `- Still failing: ${comparison.unchanged.failed}`,
    '',
  ];
  const rows = [
    ...comparison.regressions.map((id) => `| New failure | ${scenarioCell(id)} |`),
    ...(comparison.stillFailing ?? []).map((id) => `| Still failing | ${scenarioCell(id)} |`),
    ...comparison.improvements.map((id) => `| Recovered | ${scenarioCell(id)} |`),
  ];
  if (rows.length === 0) {
    lines.push('No scenario outcomes changed.');
  } else {
    lines.push('| Outcome | Scenario |', '| --- | --- |', ...rows);
  }
  return [...lines, ''].join('\n');
}

export const toJunit = (report: LabReport): string => {
  const cases = report.results.map((result) => {
    const failure = result.passed ? '' : `<failure message="${xmlAttribute(result.reason)}"/>`;
    return `<testcase classname="kite-x402-chaos" name="${xmlAttribute(result.id)}" time="${result.attempts.reduce((sum, a) => sum + a.durationMs, 0) / 1_000}">${failure}</testcase>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="kite-x402-chaos" tests="${report.results.length}" failures="${report.failed}" time="${report.durationMs / 1_000}">${cases.join('')}</testsuite>\n`;
};

export function comparisonToJunit(
  { comparison, stillPassing }: ReturnType<typeof compareReportDetails>,
  blockKnownFailures: boolean,
): string {
  const classname = 'kite-x402-comparison';
  const testcase = (id: string, body = '') =>
    `<testcase classname="${classname}" name="${xmlAttribute(comparisonName(id))}">${body}</testcase>`;
  const knownFailures = comparison.stillFailing.length;
  const knownFailureBody = blockKnownFailures
    ? '<failure message="Still failing"/>'
    : '<skipped message="Already failed in baseline"/>';
  const cases = [
    ...comparison.regressions.map((id) => testcase(id, '<failure message="New failure"/>')),
    ...comparison.stillFailing.map((id) => testcase(id, knownFailureBody)),
    ...comparison.improvements.map((id) => testcase(id, '<system-out>Recovered since baseline</system-out>')),
    ...stillPassing.map((id) => testcase(id)),
  ];
  const failures = comparison.regressions.length + (blockKnownFailures ? knownFailures : 0);
  const skipped = blockKnownFailures ? 0 : knownFailures;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="${classname}" tests="${cases.length}" failures="${failures}" skipped="${skipped}">${cases.join('')}</testsuite>\n`;
}
