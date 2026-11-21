/** Source-file and import scanning shared by the structure tests in this folder. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

export const REPO = resolve(__dirname, '..');
export const SRC = join(REPO, 'src');

const SPECIFIER = /(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)["'`]([^"'`]+)["'`]/g;

export function* sourceFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.(ts|tsx|mts|cts|js|jsx|mjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) yield full;
  }
}

export type Import = { spec: string; line: number };

export function importsOf(file: string): Import[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(SPECIFIER)].flatMap((m) =>
    m[1] === undefined ? [] : [{ spec: m[1], line: text.slice(0, m.index).split('\n').length }],
  );
}

/** Repo-relative, forward slashes: how failures name a file. */
export const shown = (file: string) => relative(REPO, file).split(sep).join('/');

/** Jest's expect() takes no message, so a non-empty list throws with the rule as the message. */
export function expectNone(found: string[], message: string): void {
  if (found.length > 0) throw new Error(`${message}\n  ${found.join('\n  ')}`);
}
