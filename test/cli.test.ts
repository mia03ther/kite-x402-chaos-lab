import { spawnSync } from 'node:child_process';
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
