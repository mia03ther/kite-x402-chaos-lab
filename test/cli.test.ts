import { spawnSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

describe('CLI report destinations', () => {
  it.each([
    'output is a file',
    'report is a directory',
    'report is the config',
    'report is linked to the config',
    'two reports share a file',
    'reports are writable',
  ])(
    'checks destinations before starting a run when %s',
    (fixture) => {
      const dir = mkdtempSync(join(tmpdir(), 'kite-output-'));
      const output = join(dir, 'reports');
      const report = join(output, 'report.json');
      const config = fixture === 'report is the config' ? report : join(dir, 'config.json');
      const configContents = JSON.stringify({
        target: 'https://example.com/pay',
        scenarios: ['wrong-chain-id'],
      });
      // Inject a local mock and record whether the CLI reached the request phase.
      const mockFetch = Buffer.from(
        'globalThis.fetch = async () => { console.error("transport called"); return new Response(null, { status: 400 }); };',
      ).toString('base64');
      try {
        if (fixture === 'output is a file') writeFileSync(output, 'existing file');
        else if (fixture === 'report is a directory') mkdirSync(report, { recursive: true });
        else mkdirSync(output);
        writeFileSync(config, configContents);
        if (fixture === 'report is linked to the config') linkSync(config, report);
        if (fixture === 'two reports share a file') {
          writeFileSync(report, 'previous report');
          linkSync(report, join(output, 'report.md'));
        }
        if (fixture === 'reports are writable') writeFileSync(report, 'previous report');

        const result = spawnSync(process.execPath, [
          '--import', 'tsx', '--import', `data:text/javascript;base64,${mockFetch}`,
          'src/cli.ts', 'run', '--config', config, '--out', output,
        ], { encoding: 'utf8' });
        if (fixture === 'reports are writable') {
          expect(result.status).toBe(0);
          expect(result.stderr).toContain('transport called');
          expect(JSON.parse(readFileSync(report, 'utf8'))).toMatchObject({ passed: 1, failed: 0 });
          expect(readFileSync(join(output, 'report.md'), 'utf8')).toContain('1 passed, 0 failed');
          expect(readFileSync(join(output, 'junit.xml'), 'utf8')).toContain('failures="0"');
        } else {
          expect(result.status).toBe(2);
          expect(result.stderr).not.toContain('transport called');
          if (fixture === 'report is a directory') expect(result.stderr).toContain('report.json');
          if (fixture === 'report is the config' || fixture === 'report is linked to the config') {
            expect(result.stderr).toContain('would overwrite the input config');
          }
          if (fixture === 'two reports share a file') {
            expect(result.stderr).toContain('Report destinations must point to different files');
            expect(readFileSync(report, 'utf8')).toBe('previous report');
            expect(readFileSync(join(output, 'report.md'), 'utf8')).toBe('previous report');
          }
          expect(readFileSync(config, 'utf8')).toBe(configContents);
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
  );
});

describe('CLI report comparison', () => {
  it('writes UTF-8 comparisons exclusively and preserves the regression exit code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-comparison-'));
    const baseline = join(dir, 'baseline.json');
    const current = join(dir, 'current.json');
    const report = (passed: boolean) => JSON.stringify({
      schemaVersion: 1, target: 'https://example.com', results: [{ id: '支付', passed }],
    });
    const run = (...args: string[]) => spawnSync(process.execPath, [
      '--import', 'tsx', 'src/cli.ts', 'compare', '--baseline', baseline, '--current', current, ...args,
    ], { encoding: 'utf8' });
    try {
      writeFileSync(baseline, report(true));
      writeFileSync(current, report(false));
      for (const format of ['json', 'markdown', 'junit']) {
        const path = join(dir, `比较 report.${format}`);
        const result = run('--format', format, '--output', path);
        expect(result.status).toBe(1);
        expect(result.stdout).toBe('');
        const contents = readFileSync(path, 'utf8');
        expect(contents).toContain('支付');
        expect(contents).toBe(run('--format', format).stdout);
      }
      expect(run('--output', baseline).status).toBe(2);
      expect(readFileSync(baseline, 'utf8')).toBe(report(true));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('emits JSON and distinguishes new failures, existing failures and invalid files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'kite-compare-'));
    const baseline = join(dir, 'baseline.json');
    const current = join(dir, 'current.json');
    const run = (...args: string[]) => spawnSync(process.execPath, [
      '--import', 'tsx', 'src/cli.ts', 'compare', '--baseline', baseline, '--current', current, ...args,
    ], { encoding: 'utf8' });
    const save = (path: string, passed: boolean, prefix = '', id = 'wrong-chain-id') => writeFileSync(path, prefix + JSON.stringify({
      schemaVersion: 1,
      target: 'https://example.com/pay',
      results: [{ id, passed }],
    }));

    try {
      save(baseline, true);
      save(current, false, '\uFEFF');
      const regressed = run();
      expect(regressed.status).toBe(1);
      expect(JSON.parse(regressed.stdout)).toMatchObject({ regressions: ['wrong-chain-id'] });

      const markdown = run('--format', 'markdown');
      expect(markdown.status).toBe(1);
      expect(markdown.stdout).toContain('| New failure | wrong-chain-id |');

      save(baseline, false);
      const unchanged = run();
      expect(unchanged.status).toBe(0);
      expect(JSON.parse(unchanged.stdout)).toMatchObject({
        regressions: [],
        stillFailing: ['wrong-chain-id'],
        unchanged: { failed: 1 },
      });

      const strict = run('--fail-on', 'any-failure', '--format', 'markdown');
      expect(strict.status).toBe(1);
      expect(strict.stdout).toContain('| Still failing | wrong-chain-id |');

      const unchangedMarkdown = run('--format', 'markdown');
      expect(unchangedMarkdown.status).toBe(0);
      expect(unchangedMarkdown.stdout).toContain('| Still failing | wrong-chain-id |');

      const unsupported = run('--format', 'html');
      expect(unsupported.status).toBe(2);
      expect(unsupported.stderr).toContain('Compare format must be json, markdown, or junit');

      save(current, true);
      const recovered = run('--fail-on', 'any-failure');
      expect(recovered.status).toBe(0);
      expect(JSON.parse(recovered.stdout)).toMatchObject({ improvements: ['wrong-chain-id'] });

      const unknownPolicy = run('--fail-on', 'unknown');
      expect(unknownPolicy.status).toBe(2);
      expect(unknownPolicy.stderr).toContain('Compare fail-on policy must be regression or any-failure');

      save(current, true, '', 'expired-authorization');
      const mismatch = run();
      expect(mismatch.status).toBe(2);
      expect(mismatch.stdout).toBe('');
      expect(mismatch.stderr).toContain('Missing from current report: "wrong-chain-id"');
      expect(mismatch.stderr).toContain('Only in current report: "expired-authorization"');

      writeFileSync(current, 'invalid fixture contents');
      const invalid = run();
      expect(invalid.status).toBe(2);
      expect(invalid.stderr.trim()).toBe('Current report is not valid JSON');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
