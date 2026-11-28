import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('CLI option validation', () => {
  const run = (...args: string[]) => spawnSync(
    process.execPath,
    ['--import', 'tsx', 'src/cli.ts', 'run', '--config', 'nonexistent-args-probe.json', ...args],
    { encoding: 'utf8' },
  );

  it.each([
    { args: ['--out'], message: 'argument missing' },
    { args: ['--otu', 'custom'], message: 'Unknown option' },
    { args: ['--out='], message: 'Usage:' },
  ])('rejects $args before loading config', ({ args, message }) => {
    const result = run(...args);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(message);
  });

  it('accepts an explicit output path and proceeds to load config', () => {
    const result = run('--out', 'custom');
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('ENOENT');
  });
});

describe('CLI report comparison', () => {
  it('emits JSON and distinguishes new failures, existing failures and invalid files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-compare-'));
    const baseline = join(dir, 'baseline.json');
    const current = join(dir, 'current.json');
    const run = (...args: string[]) => spawnSync(process.execPath, [
      '--import', 'tsx', 'src/cli.ts', 'compare', '--baseline', baseline, '--current', current, ...args,
    ], { encoding: 'utf8' });
    const save = (path: string, passed: boolean) => writeFileSync(path, JSON.stringify({
      schemaVersion: 1,
      target: 'https://example.com/pay',
      results: [{ id: 'wrong-chain-id', passed }],
    }));

    try {
      save(baseline, true);
      save(current, false);
      const regressed = run();
      expect(regressed.status).toBe(1);
      expect(JSON.parse(regressed.stdout)).toMatchObject({ regressions: ['wrong-chain-id'] });

      const markdown = run('--format', 'markdown');
      expect(markdown.status).toBe(1);
      expect(markdown.stdout).toContain('| New failure | wrong-chain-id |');

      save(baseline, false);
      const unchanged = run();
      expect(unchanged.status).toBe(0);
      expect(JSON.parse(unchanged.stdout)).toMatchObject({ regressions: [], unchanged: { failed: 1 } });

      const unchangedMarkdown = run('--format', 'markdown');
      expect(unchangedMarkdown.status).toBe(0);
      expect(unchangedMarkdown.stdout).toContain('No scenario outcomes changed.');

      const unsupported = run('--format', 'html');
      expect(unsupported.status).toBe(2);
      expect(unsupported.stderr).toContain('Compare format must be json or markdown');

      writeFileSync(current, 'invalid fixture contents');
      const invalid = run();
      expect(invalid.status).toBe(2);
      expect(invalid.stderr.trim()).toBe('Current report is not valid JSON');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
