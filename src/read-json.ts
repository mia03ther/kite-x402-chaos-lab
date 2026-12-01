import { readFile } from 'node:fs/promises';

export async function readJson(path: string, label: string): Promise<unknown> {
  const contents = await readFile(path, 'utf8');
  const json = contents.charCodeAt(0) === 0xFEFF ? contents.slice(1) : contents;
  try {
    return JSON.parse(json);
  } catch {
    // Parser diagnostics may quote source text, including configuration values.
    throw new SyntaxError(`${label} is not valid JSON`);
  }
}
