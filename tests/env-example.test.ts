/**
 * Every environment variable the app reads is documented in .env.example, and .env.example lists
 * nothing the app does not read (config keys looked up by name). Real values live in the
 * git-ignored .env and EAS environments (constitution 8).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { REPO, SRC, sourceFiles } from './source-scan';

const read = (path: string) => readFileSync(path, 'utf8');

/**
 * Documented now, read by the chunk named. When that chunk reads the variable, it removes the name
 * here (the last test fails until it does).
 */
const PLANNED: Record<string, string> = {
  EXPO_PUBLIC_AI_TWIN_ON_DEVICE: 'chunk 4 (src/ai twin)',
  EXPO_PUBLIC_AI_TWIN_CLOUD: 'chunk 4 (src/ai twin)',
  EXPO_PUBLIC_DSLD_MODE: 'chunk 7 (src/dsld)',
};

/** Mode switches with harmless development defaults; everything else in .env.example stays empty. */
const MAY_HOLD_A_VALUE = ['EXPO_PUBLIC_AI_MODE', 'EXPO_PUBLIC_AI_TWIN_ON_DEVICE', 'EXPO_PUBLIC_AI_TWIN_CLOUD'];

/** Everything that ends up in a bundle or the native build config. */
const appFiles = [...sourceFiles(SRC), ...sourceFiles(join(REPO, 'plugins')), join(REPO, 'app.config.ts')];
const reads = appFiles.flatMap((file) =>
  [...read(file).matchAll(/process\.env\.([A-Z][A-Z0-9_]*[A-Z0-9])\b|process\.env\[/g)].map((m) => ({
    file,
    name: m[1] ?? 'process.env[…] (dynamic)',
  })),
);
const used = new Set(reads.map((r) => r.name));
const example = read(join(REPO, '.env.example'));
const documented = new Set([...example.matchAll(/^#?\s*([A-Z0-9_]+)=/gm)].flatMap((m) => (m[1] ? [m[1]] : [])));

describe('environment reads', () => {
  // EXPO_PUBLIC_ values are inlined into every bundle, production included, so a token or secret
  // read from the environment would ship to every user. App Check debug tokens are made by the
  // SDK at run time instead (ADR 0005).
  it('never read a token, secret, password or private key from the environment', () => {
    const risky = reads
      .filter((r) => /TOKEN|SECRET|PASSWORD|PRIVATE|DEBUG_KEY|dynamic/.test(r.name))
      .map((r) => `${r.file.slice(REPO.length + 1)} reads ${r.name}`);
    expect(risky).toEqual([]);
  });
});

describe('.env.example', () => {
  it('documents every variable the code reads', () => {
    expect([...used].filter((name) => !documented.has(name)).sort()).toEqual([]);
  });

  it('lists no variable the code does not read, except those a named chunk will read', () => {
    expect([...documented].filter((name) => !used.has(name) && !(name in PLANNED)).sort()).toEqual([]);
  });

  it('gives a value only to the development mode switches', () => {
    const assigned = [...example.matchAll(/^#?\s*([A-Z0-9_]+)=(.+)$/gm)].flatMap((m) => (m[1] ? [m[1]] : []));
    expect(assigned.filter((name) => !MAY_HOLD_A_VALUE.includes(name))).toEqual([]);
  });

  it('plans only variables the code does not read yet', () => {
    expect(Object.keys(PLANNED).filter((name) => used.has(name))).toEqual([]);
  });
});
