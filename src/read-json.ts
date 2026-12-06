import { readFile } from 'node:fs/promises';

export async function readJson(path: string, label: string): Promise<unknown> {
  const contents = await readFile(path);
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(contents));
  } catch {
    // Parser diagnostics may quote source text, including configuration values.
    throw new SyntaxError(`${label} is not valid JSON`);
  }
}
