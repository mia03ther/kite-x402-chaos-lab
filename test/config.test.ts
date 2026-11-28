import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig, resolveScenarios } from '../src/config.js';

describe('loadConfig', () => {
  it('rejects an explicit empty scenario list and keeps defaults for an omitted list', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kite-chaos-'));
    const path = join(dir, 'config.json');
    await writeFile(path, JSON.stringify({ target: 'https://example.com/pay', scenarios: [] }));
    await expect(loadConfig(path)).rejects.toThrow('scenarios must be a non-empty array');
    expect(resolveScenarios(undefined).length).toBeGreaterThan(0);
  });

  it('loads a valid target', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kite-chaos-'));
    const path = join(dir, 'config.json');
    await writeFile(path, JSON.stringify({ target: 'https://example.com/pay', timeoutMs: 1000 }));
    await expect(loadConfig(path)).resolves.toMatchObject({ target: 'https://example.com/pay' });
  });

  it('rejects duplicate scenario IDs and preserves the order of unique IDs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kite-chaos-'));
    const path = join(dir, 'config.json');
    const target = 'https://example.com/pay';
    const scenarios = ['expired-authorization', 'wrong-chain-id'];
    await writeFile(path, JSON.stringify({ target, scenarios: [...scenarios, scenarios[0]] }));
    await expect(loadConfig(path)).rejects.toThrow('scenarios must not contain duplicate IDs');
    await writeFile(path, JSON.stringify({ target, scenarios }));
    await expect(loadConfig(path)).resolves.toMatchObject({ scenarios });
  });

  it('rejects unsafe protocols and unknown scenarios', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kite-chaos-'));
    const path = join(dir, 'config.json');
    await writeFile(path, JSON.stringify({ target: 'file:///etc/passwd' }));
    await expect(loadConfig(path)).rejects.toThrow('http or https');
    await writeFile(path, JSON.stringify({ target: 'https://example.com', scenarios: ['not-real'] }));
    await expect(loadConfig(path)).rejects.toThrow('unknown scenario');
  });
});
