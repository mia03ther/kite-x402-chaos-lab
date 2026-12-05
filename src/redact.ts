const sensitiveKey = /api[-_]?key|authorization|password|private[-_]?key|secret|signature|token|(?:access|refresh|id)[-_]?token|client[-_]?secret/;
const sensitiveQueryKey = new RegExp(`^(?:${sensitiveKey.source})$`, 'i');
const bearer = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const jsonSecret = new RegExp(String.raw`("(?:${sensitiveKey.source})"\s*:\s*")(?:\\[\s\S]|[^"\\])*(")`, 'gi');
const longHex = /\b0x[a-fA-F0-9]{64,}\b/g;

export function redactText(value: string): string {
  return value
    .replace(bearer, 'Bearer [REDACTED]')
    .replace(jsonSecret, '$1[REDACTED]$2')
    .replace(longHex, '0x[REDACTED]');
}

export function redactUrl(value: string): string {
  const url = new URL(value);
  url.hash = '';
  if (url.username) url.username = '[REDACTED]';
  if (url.password) url.password = '[REDACTED]';
  for (const key of [...url.searchParams.keys()]) {
    if (sensitiveQueryKey.test(key)) url.searchParams.set(key, '[REDACTED]');
  }
  return url.toString();
}
