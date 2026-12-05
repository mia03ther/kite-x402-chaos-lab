import { describe, expect, it } from 'vitest';
import { redactText, redactUrl } from '../src/redact.js';

describe('evidence redaction', () => {
  it('masks OAuth credentials in nested JSON while preserving similarly named metadata', () => {
    const fields = { access_token: 'alpha', 'REFRESH-TOKEN': 'beta', idToken: 'gamma', client_secret: 'delta' };
    const evidence = JSON.stringify({ fields, access_token_expires_in: 300 });
    const result = JSON.parse(redactText(evidence));
    expect(result.fields).toEqual(Object.fromEntries(Object.keys(fields).map(key => [key, '[REDACTED]'])));
    expect(result.access_token_expires_in).toBe(300);
  });

  it('redacts common secrets from response text', () => {
    const signature = `0x${'ab'.repeat(65)}`;
    const body = JSON.stringify({ token: 'session-token', nested: 'Bearer jwt.value', signature });
    const result = redactText(body);
    expect(result).not.toContain('session-token');
    expect(result).not.toContain('jwt.value');
    expect(result).not.toContain(signature);
    expect(result).toContain('[REDACTED]');
  });

  it('redacts an entire JSON value containing escape sequences', () => {
    const evidence = JSON.stringify({
      token: 'sample"with\\escapes\nand a tail',
      nested: { password: 'test\\path"suffix', note: 'keep this' },
    });
    expect(JSON.parse(redactText(evidence))).toEqual({
      token: '[REDACTED]',
      nested: { password: '[REDACTED]', note: 'keep this' },
    });
  });

  it('redacts credentials and sensitive query parameters without hiding routing data', () => {
    const result = redactUrl('https://alice:password@example.com/pay?token=abc&chainId=2368&api_key=xyz');
    expect(result).not.toContain('password');
    expect(result).not.toContain('abc');
    expect(result).not.toContain('xyz');
    expect(result).toContain('chainId=2368');
  });

  it('removes fragments and masks OAuth query credentials while preserving routing', () => {
    const result = new URL(redactUrl(
      'https://example.com/pay?access_token=alpha&access_token=beta&REFRESH-TOKEN=gamma'
      + '&idToken=delta&client_secret=epsilon&chainId=2368#access_token=fixture',
    ));
    expect(result.pathname).toBe('/pay');
    expect(result.hash).toBe('');
    for (const key of ['access_token', 'REFRESH-TOKEN', 'idToken', 'client_secret']) {
      expect(result.searchParams.get(key)).toBe('[REDACTED]');
    }
    expect(result.searchParams.getAll('access_token')).not.toContain('beta');
    expect(result.searchParams.get('chainId')).toBe('2368');
  });
});
