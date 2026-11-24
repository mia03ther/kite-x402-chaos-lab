import { describe, expect, it } from 'vitest';
import { redactText, redactUrl } from '../src/redact.js';

describe('evidence redaction', () => {
  it('redacts common secrets from response text', () => {
    const signature = `0x${'ab'.repeat(65)}`;
    const body = JSON.stringify({ token: 'session-token', nested: 'Bearer jwt.value', signature });
    const result = redactText(body);
    expect(result).not.toContain('session-token');
    expect(result).not.toContain('jwt.value');
    expect(result).not.toContain(signature);
    expect(result).toContain('[REDACTED]');
  });

  it('redacts credentials and sensitive query parameters without hiding routing data', () => {
    const result = redactUrl('https://alice:password@example.com/pay?token=abc&chainId=2368&api_key=xyz');
    expect(result).not.toContain('password');
    expect(result).not.toContain('abc');
    expect(result).not.toContain('xyz');
    expect(result).toContain('chainId=2368');
  });
});
