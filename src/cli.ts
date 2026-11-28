#!/usr/bin/env node
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compareReports } from './compare.js';
import { loadConfig } from './config.js';
import { comparisonToMarkdown, toJunit, toMarkdown } from './reporters.js';
import { runLab } from './runner.js';

function usage(): never {
  console.error('Usage: kite-chaos run --config <file> [--out <directory>]');
  console.error('       kite-chaos compare --baseline <report.json> --current <report.json> [--format json|markdown]');
  process.exit(2);
}

async function run(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { config: { type: 'string' }, out: { type: 'string' } },
  });
  if (!values.config || values.out === '') usage();
  const output = resolve(values.out ?? 'reports');
  const config = await loadConfig(resolve(values.config));
  const report = await runLab(config);
  await mkdir(output, { recursive: true });
  await Promise.all([
    writeFile(resolve(output, 'report.json'), `${JSON.stringify(report, null, 2)}\n`),
    writeFile(resolve(output, 'report.md'), toMarkdown(report)),
    writeFile(resolve(output, 'junit.xml'), toJunit(report)),
  ]);
  console.log(`Kite x402 chaos: ${report.passed} passed, ${report.failed} failed`);
  console.log(`Reports: ${output}`);
  return report.failed > 0 ? 1 : 0;
}

async function compare(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      baseline: { type: 'string' },
      current: { type: 'string' },
      format: { type: 'string', default: 'json' },
    },
  });
  if (!values.baseline || !values.current) usage();
  if (values.format !== 'json' && values.format !== 'markdown') {
    throw new Error('Compare format must be json or markdown');
  }
  const [baseline, current] = await Promise.all([
    readReport(values.baseline, 'Baseline'),
    readReport(values.current, 'Current'),
  ]);
  const comparison = compareReports(baseline, current);
  process.stdout.write(values.format === 'markdown'
    ? comparisonToMarkdown(comparison)
    : `${JSON.stringify(comparison, null, 2)}\n`);
  return comparison.regressions.length > 0 ? 1 : 0;
}

async function readReport(path: string, label: string): Promise<unknown> {
  const contents = await readFile(path, 'utf8');
  try {
    return JSON.parse(contents);
  } catch {
    throw new Error(`${label} report is not valid JSON`);
  }
}

const [command, ...args] = process.argv.slice(2);
try {
  if (command === 'run') process.exitCode = await run(args);
  else if (command === 'compare') process.exitCode = await compare(args);
  else usage();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
