import { describe, expect, it } from 'vitest';
import { compareReportDetails } from '../src/compare.js';
import { comparisonToJunit, comparisonToMarkdown, toJunit, toMarkdown } from '../src/reporters.js';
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
  it('reports comparison outcomes as JUnit cases under both failure policies', () => {
    const from = (outcomes: Record<string, boolean>) => ({
      schemaVersion: 1,
      target: report.target,
      results: Object.entries(outcomes).map(([id, passed]) => ({ id, passed })),
    });
    const details = compareReportDetails(
      from({ 'new&failure': true, known: false, recovered: false, passing: true }),
      from({ 'new&failure': false, known: false, recovered: true, passing: true }),
    );
    const junit = comparisonToJunit(details, false);
    expect(junit).toContain('tests="4" failures="1" skipped="1"');
    expect(junit).toContain('name="new&amp;failure"><failure message="New failure"/>');
    expect(junit).toContain('name="known"><skipped message="Already failed in baseline"/>');
    expect(junit).toContain('name="recovered"><system-out>Recovered since baseline</system-out>');
    expect(junit).toContain('name="passing"></testcase>');
    const strict = comparisonToJunit(details, true);
    expect(strict).toContain('tests="4" failures="2" skipped="0"');
    expect(strict).toContain('name="known"><failure message="Still failing"/>');
  });

  it('keeps distinct scenario names across XML replacement and literal escape collisions', () => {
    const comparison = {
      regressions: ['pay\u0001'],
      stillFailing: ['pay\uFFFD'],
      improvements: ['pay\\u0001', '😀\uD800'],
      unchanged: { passed: 1, failed: 1 },
    };
    const details = { comparison, stillPassing: ['😀\uFFFF'] };
    for (const strict of [false, true]) {
      const junit = comparisonToJunit(details, strict);
      expect(junit).toContain(strict ? 'tests="5" failures="2" skipped="0"' : 'tests="5" failures="1" skipped="1"');
      expect(junit).toContain('name="pay\\u0001"><failure message="New failure"');
      expect(junit).toContain(strict ? 'name="pay\uFFFD"><failure' : 'name="pay\uFFFD"><skipped');
      expect(junit).toContain('name="pay\\\\u0001"><system-out>');
      expect(junit).toContain('name="😀\\ud800"><system-out>');
      expect(junit).toContain('name="😀\\uffff"></testcase>');
    }
    const markdown = comparisonToMarkdown(comparison);
    expect(markdown).toContain('| New failure | pay&#92;u0001 |');
    expect(markdown).toContain('| Still failing | pay\uFFFD |');
    expect(markdown).toContain('| Recovered | pay&#92;&#92;u0001 |');
    expect(markdown).toContain('| Recovered | 😀&#92;ud800 |');
    expect(comparison.regressions).toEqual(['pay\u0001']);
  });

  it('renders new failures and recoveries with literal scenario IDs', () => {
    const markdown = comparisonToMarkdown({
      regressions: ['A | B'],
      improvements: ['<C>\nD'],
      unchanged: { passed: 2, failed: 3 },
    });
    expect(markdown).toContain('- Still failing: 3');
    expect(markdown).toContain('| New failure | A &#124; B |');
    expect(markdown).toContain('| Recovered | &#60;C&#62;<br>D |');
  });

  it('lists persistent failures when present and accepts earlier summary objects', () => {
    const comparison = { regressions: [], improvements: [], unchanged: { passed: 1, failed: 1 } };
    expect(comparisonToMarkdown(comparison)).toContain('- Still failing: 1');
    expect(comparisonToMarkdown({ ...comparison, stillFailing: ['A | B'] }))
      .toContain('| Still failing | A &#124; B |');
  });

  it('renders a readable Markdown result', () => {
    expect(toMarkdown(report)).toContain('| FAIL | malformed-signature |');
  });

  it('keeps multiline findings and literal Markdown inside one table cell', () => {
    const first = report.results[0]!;
    const markdown = toMarkdown({
      ...report,
      results: [{ ...first, reason: 'Expected A | B\r\nGot <tag> & *text*\nUse `value`\rDone' }],
    });
    const row = markdown.split('\n').find((line) => line.startsWith('| FAIL |'));
    expect(row?.split('|')).toEqual([
      '',
      ' FAIL ',
      ' malformed-signature ',
      ' Expected A &#124; B<br>Got &#60;tag&#62; &#38; &#42;text&#42;<br>Use &#96;value&#96;<br>Done ',
      ' 200 ',
      '',
    ]);
  });

  it('escapes JUnit XML failure details', () => {
    expect(toJunit(report)).toContain('received &lt;200&gt;');
  });

  it('keeps JUnit attributes valid and preserves allowed Unicode and whitespace', () => {
    const source = report.results[0]!;
    const junit = toJunit({
      ...report,
      results: [{
        ...source,
        reason: 'line\r\n\t<>&"\u0000\u001B\uD800\uFFFE😀',
      }],
    });
    expect(junit).toContain('message="line&#13;&#10;&#9;&lt;&gt;&amp;&quot;\uFFFD\uFFFD\uFFFD\uFFFD😀"');
  });
});
