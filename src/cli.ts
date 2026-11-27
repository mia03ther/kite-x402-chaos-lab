#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from './config.js';
import { toJunit, toMarkdown } from './reporters.js';
import { runLab } from './runner.js';

function usage(): never {
  console.error('Usage: kite-chaos run --config <file> [--out <directory>]');
  process.exit(2);
}

const [command, ...args] = process.argv.slice(2);
if (command !== 'run') usage();

try {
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
  process.exitCode = report.failed > 0 ? 1 : 0;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
