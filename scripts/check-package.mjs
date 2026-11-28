import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const npm = process.env.npm_execpath;
assert.ok(npm, 'Run this check with npm run test:package');
const [packed] = JSON.parse(execFileSync(
  process.execPath,
  [npm, 'pack', '--dry-run', '--json', '--ignore-scripts'],
  { encoding: 'utf8' },
));
const paths = new Set(packed.files.map(({ path }) => path));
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
const missing = required.filter((path) => !paths.has(path));
assert.deepEqual(missing, [], 'npm package is missing runtime files or README link targets');
console.log('npm package contains the CLI, library, sample config, and documentation');
