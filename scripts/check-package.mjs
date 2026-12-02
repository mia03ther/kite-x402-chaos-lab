import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const npm = process.env.npm_execpath;
assert.ok(npm, 'Run this check with npm run test:package');
const required = [
  'dist/cli.js',
  'dist/compare.js',
  'dist/compare.d.ts',
  'dist/index.js',
  'dist/index.d.ts',
  'examples/kite-testnet.json',
  'docs/ARCHITECTURE.md',
  'docs/TESTING.md',
  'CONTRIBUTING.md',
  'CHANGELOG.md',
  'README.md',
  'LICENSE',
];

const workspace = mkdtempSync(join(tmpdir(), 'kite-package-'));
const options = { cwd: workspace, encoding: 'utf8', timeout: 45_000 };
try {
  const [packed] = JSON.parse(execFileSync(process.execPath, [
    npm, 'pack', '--json', '--ignore-scripts', '--offline', '--pack-destination', workspace,
  ], { encoding: 'utf8', timeout: options.timeout }));
  const paths = new Set(packed.files.map(({ path }) => path));
  const missing = required.filter((path) => !paths.has(path));
  assert.deepEqual(missing, [], 'npm package is missing runtime files or README link targets');

  execFileSync(process.execPath, [
    npm, 'install', '--offline', '--ignore-scripts', '--no-audit', '--no-fund',
    join(workspace, packed.filename),
  ], options);

  const installedCli = [npm, 'exec', '--offline', '--', 'kite-chaos'];
  const help = execFileSync(process.execPath, [...installedCli, '--help'], options);
  assert.match(help, /kite-chaos run --config/);
  assert.match(help, /kite-chaos compare --baseline/);
  const compareHelp = execFileSync(process.execPath, [...installedCli, 'compare', '--help'], options);
  assert.match(compareHelp, /--fail-on regression\|any-failure/);
  const version = execFileSync(process.execPath, [...installedCli, '--version'], options);
  assert.equal(version.trim(), packed.version);

  const baseline = {
    schemaVersion: 1,
    target: 'https://example.com/pay',
    results: [{ id: 'wrong-chain-id', passed: true }],
  };
  const current = { ...baseline, results: [{ id: 'wrong-chain-id', passed: false }] };
  writeFileSync(join(workspace, 'baseline.json'), JSON.stringify(baseline));
  writeFileSync(join(workspace, 'current.json'), JSON.stringify(current));

  execFileSync(process.execPath, ['--input-type=module', '--eval', `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { compareReports } from 'kite-x402-chaos-lab';
    const report = JSON.parse(readFileSync('baseline.json', 'utf8'));
    assert.deepEqual(compareReports(report, report).unchanged, { passed: 1, failed: 0 });
  `], options);

  const regression = spawnSync(process.execPath, [
    ...installedCli,
    'compare', '--baseline', 'baseline.json', '--current', 'current.json',
  ], options);
  if (regression.error) throw regression.error;
  assert.equal(regression.status, 1, regression.stderr || 'Installed CLI must return 1 for a new regression');
  assert.deepEqual(JSON.parse(regression.stdout).regressions, ['wrong-chain-id']);

  const junit = spawnSync(process.execPath, [
    ...installedCli,
    'compare', '--baseline', 'current.json', '--current', 'current.json',
    '--format', 'junit', '--fail-on', 'any-failure',
  ], options);
  if (junit.error) throw junit.error;
  assert.equal(junit.status, 1, junit.stderr || 'Installed CLI must block persistent failures in strict mode');
  assert.match(junit.stdout, /tests="1" failures="1" skipped="0"/);
  assert.match(junit.stdout, /name="wrong-chain-id"><failure message="Still failing"/);
  console.log('Installed npm package passes the public import and CLI smoke checks');
} finally {
  rmSync(workspace, { recursive: true, force: true });
}
