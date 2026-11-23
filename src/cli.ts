#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { loadConfig } from './config.js';
import { toJunit, toMarkdown } from './reporters.js';
import { runLab } from './runner.js';

function usage(): never {
  console.error('Usage: kite-chaos run --config <file> [--out <directory>]');
  process.exit(2);
}

const args = process.argv.slice(2);
if (args[0] !== 'run') usage();
const configIndex = args.indexOf('--config');
if (configIndex < 0 || !args[configIndex + 1]) usage();
const outIndex = args.indexOf('--out');
const output = resolve(outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1]! : 'reports');

try {
  const config = await loadConfig(resolve(args[configIndex + 1]!));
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
