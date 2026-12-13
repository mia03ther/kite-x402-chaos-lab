#!/usr/bin/env node
import { constants, type BigIntStats } from 'node:fs';
import { access, mkdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compareReportDetails } from './compare.js';
import { loadConfig } from './config.js';
import { readJson } from './read-json.js';
import { comparisonToJunit, comparisonToMarkdown, toJunit, toMarkdown } from './reporters.js';
import { runLab } from './runner.js';

const usageText = [
  'Usage: kite-chaos run --config <file> [--out <directory>]',
  '       kite-chaos compare --baseline <report.json> --current <report.json>',
  '           [--format json|markdown|junit] [--fail-on regression|any-failure] [--output <file>]',
  '       kite-chaos --help | --version',
].join('\n');

function usage(): never {
  console.error(usageText);
  process.exit(2);
}

async function run(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: { config: { type: 'string' }, out: { type: 'string' } },
  });
  if (!values.config || values.out === '') usage();
  const output = resolve(values.out ?? 'reports');
  const configPath = await realpath(resolve(values.config));
  const config = await loadConfig(configPath);
  const configIdentity = await fileIdentity(configPath, await stat(configPath, { bigint: true }));
  const reports = {
    json: resolve(output, 'report.json'),
    markdown: resolve(output, 'report.md'),
    junit: resolve(output, 'junit.xml'),
  };
  await mkdir(output, { recursive: true });
  await access(output, constants.W_OK);
  const reportIdentities = new Set<string>();
  for (const path of Object.values(reports)) {
    const identity = await checkReportDestination(path, configIdentity);
    if (identity === undefined) continue;
    if (reportIdentities.has(identity)) throw new Error(`Report destinations must point to different files. Check ${path}`);
    reportIdentities.add(identity);
  }

  const report = await runLab(config);
  await Promise.all([
    writeFile(reports.json, `${JSON.stringify(report, null, 2)}\n`),
    writeFile(reports.markdown, toMarkdown(report)),
    writeFile(reports.junit, toJunit(report)),
  ]);
  console.log(`Kite x402 chaos: ${report.passed} passed, ${report.failed} failed`);
  console.log(`Reports: ${output}`);
  return report.failed > 0 ? 1 : 0;
}

// A device and inode pair identifies the same file even through hard links.
async function fileIdentity(path: string, entry: BigIntStats): Promise<string> {
  return entry.ino === 0n ? `path:${await realpath(path)}` : `inode:${entry.dev}:${entry.ino}`;
}

async function checkReportDestination(path: string, configIdentity: string): Promise<string | undefined> {
  const entry = await stat(path, { bigint: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined; // A new file can be created in the checked output directory.
  });
  if (!entry) return;
  if (!entry.isFile()) throw new Error(`Report destination is not a regular file: ${path}`);
  const identity = await fileIdentity(path, entry);
  if (identity === configIdentity) throw new Error(`Report destination would overwrite the input config: ${path}`);
  await access(path, constants.W_OK);
  return identity;
}

async function compare(args: string[]): Promise<number> {
  const { values } = parseArgs({
    args,
    options: {
      baseline: { type: 'string' },
      current: { type: 'string' },
      output: { type: 'string' },
      format: { type: 'string', default: 'json' },
      'fail-on': { type: 'string', default: 'regression' },
    },
  });
  if (!values.baseline || !values.current || values.output === '') usage();
  if (values.format !== 'json' && values.format !== 'markdown' && values.format !== 'junit') {
    throw new Error('Compare format must be json, markdown, or junit');
  }
  const failOn = values['fail-on'];
  if (failOn !== 'regression' && failOn !== 'any-failure') {
    throw new Error('Compare fail-on policy must be regression or any-failure');
  }
  const [baseline, current] = await Promise.all([
    readJson(values.baseline, 'Baseline report'),
    readJson(values.current, 'Current report'),
  ]);
  const details = compareReportDetails(baseline, current);
  const { comparison } = details;
  const blockKnownFailures = failOn === 'any-failure';
  let output: string;
  if (values.format === 'markdown') output = comparisonToMarkdown(comparison);
  else if (values.format === 'junit') output = comparisonToJunit(details, blockKnownFailures);
  else output = `${JSON.stringify(comparison, null, 2)}\n`;

  if (values.output === undefined) process.stdout.write(output);
  else await writeFile(values.output, output, { encoding: 'utf8', flag: 'wx' });
  const hasBlockingFailure = comparison.regressions.length > 0
    || (blockKnownFailures && comparison.unchanged.failed > 0);
  return hasBlockingFailure ? 1 : 0;
}

const [command, ...args] = process.argv.slice(2);
const helpRequested = ['--help', '-h'].includes(command ?? '') && args.length === 0;
const commandHelpRequested = (command === 'run' || command === 'compare')
  && args.length === 1 && ['--help', '-h'].includes(args[0] ?? '');
const versionRequested = ['--version', '-v'].includes(command ?? '') && args.length === 0;
try {
  if (helpRequested || commandHelpRequested) console.log(usageText);
  else if (versionRequested) {
    const manifest = new URL('../package.json', import.meta.url);
    const { version } = JSON.parse(await readFile(manifest, 'utf8')) as { version: string };
    console.log(version);
  } else if (command === 'run') process.exitCode = await run(args);
  else if (command === 'compare') process.exitCode = await compare(args);
  else usage();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 2;
}
