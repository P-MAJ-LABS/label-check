/**
 * Module boundaries, two kinds (from the new-project kit's template, adapted to Jest):
 *
 * SEALS: code outside a sealed module imports it only through its public entry points, so a module
 * can be learned from its index file alone. Platform-split modules are sealed from the start:
 * importing a `.native` or `.web` file directly would ship the wrong SDK to one platform. If a
 * symbol is missing from a module's public surface, export it from the entry; don't loosen the seal.
 *
 * FORBIDDEN: a module whose files must never import another module DIRECTLY. The layering rules
 * in spec/architecture.md become failing tests. A rule may name a module that does not exist yet;
 * it applies from the moment the module is created. The map's "Module dependencies" table shows
 * the current edges.
 */
import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';

import { expectNone, importsOf, shown, sourceFiles, SRC } from './source-scan';

interface Seal {
  /** Module directory, relative to SRC. */
  dir: string;
  /** Allowed paths inside the module, relative to it, without extension. "index" = the front door. */
  publicEntries: string[];
}

const SEALS: Seal[] = [
  // webApp: the one web-only door; later web adapters (src/ai, chunk 4) need the web FirebaseApp.
  { dir: 'firebase', publicEntries: ['index', 'webApp'] },
  { dir: 'net', publicEntries: ['index'] },
  { dir: 'theme', publicEntries: ['index'] },
  { dir: 'ui', publicEntries: ['index'] },
  { dir: 'onboarding', publicEntries: ['index'] },
  { dir: 'meds', publicEntries: ['index'] },
  // Platform pair ai.native.ts / ai.web.ts: only index picks the backend.
  { dir: 'ai', publicEntries: ['index'] },
  { dir: 'extract', publicEntries: ['index'] },
  { dir: 'ingredients', publicEntries: ['index'] },
  { dir: 'check', publicEntries: ['index'] },
  // Platform pair ocr.native.ts / ocr.web.ts: callers get whichever side their bundle resolves.
  { dir: 'ocr', publicEntries: ['index'] },
  // Platform pair scanner.native.tsx / scanner.web.tsx: only index picks the side.
  { dir: 'dsld', publicEntries: ['index'] },
  // The camera permission flow, shared by the photo route and src/dsld's scanner.
  { dir: 'camera', publicEntries: ['index'] },
];

interface Boundary {
  /** Module directory, relative to SRC, whose files may not import `to`. */
  from: string;
  to: string;
  /** The rule, in words: it is the failure message. */
  why: string;
}

const PURE_MATCHING = 'matching is pure code on the phone: no AI, no network (spec/architecture.md "Pipeline" step 3)';
const MEDS_STAY = 'the medication list never reaches Firebase or an AI prompt (constitution 1)';
const FEATURES = ['meds', 'rules', 'ai', 'extract', 'check', 'dsld', 'ocr', 'camera', 'ui', 'app'];

const FORBIDDEN: Boundary[] = [
  ...['net', 'ai', 'firebase', 'dsld', 'ocr', 'extract'].map((to) => ({ from: 'rules', to, why: PURE_MATCHING })),
  ...['ai', 'firebase', 'extract', 'dsld', 'ocr'].map((to) => ({ from: 'meds', to, why: MEDS_STAY })),
  ...['net', 'ai', 'firebase', 'extract', 'meds'].map((to) => ({
    from: 'ingredients',
    to,
    why: 'the splitter is the no-AI path: pure text code on the phone (constitution 6)',
  })),
  ...['meds', 'extract'].map((to) => ({
    from: 'ai',
    to,
    why: 'the AI adapter sends label text only and never sees the medication list (constitution 1, 5)',
  })),
  ...['ai', 'net', 'firebase'].map((to) => ({
    from: 'check',
    to,
    why: 'the check flow sends nothing itself: label text reaches AI only through src/extract (constitution 1, 5)',
  })),
  ...['net', 'ai', 'firebase', 'meds', 'extract', 'check'].map((to) => ({
    from: 'ocr',
    to,
    why: 'a label photo is read on the phone and its text goes back to the caller only; it reaches src/extract through the check flow (constitution 1, 5)',
  })),
  ...['meds', 'ai', 'extract'].map((to) => ({
    from: 'dsld',
    to,
    why: 'the barcode lookup sends the barcode digits only and never sees the medication list (constitution 1, 5)',
  })),
  ...['meds', 'net', 'ai', 'firebase', 'extract', 'check', 'dsld', 'ocr'].map((to) => ({
    from: 'camera',
    to,
    why: 'camera access knows no feature: src/dsld uses it, so it must not bring the medication list (or any sender) with it; the system-dialog pause is passed in',
  })),
  {
    from: 'extract',
    to: 'meds',
    why: 'extraction turns label text into names; medications meet ingredients only in src/rules (constitution 1)',
  },
  ...FEATURES.map((to) => ({
    from: 'net',
    to,
    why: 'net is the bottom layer: it sends requests and refuses forbidden terms; callers register terms with it',
  })),
  ...FEATURES.map((to) => ({
    from: 'firebase',
    to,
    why: 'firebase is the bottom layer: it starts Firebase, App Check, Auth and Remote Config and knows no feature',
  })),
];

function violationsFor(seal: Seal): string[] {
  const moduleDir = resolve(SRC, seal.dir);
  const allowed = new Set(seal.publicEntries.map((e) => resolve(moduleDir, e)));
  const out: string[] = [];
  for (const file of sourceFiles(SRC)) {
    if (file.startsWith(moduleDir + sep)) continue;
    for (const { spec, line } of importsOf(file)) {
      if (!spec.startsWith('.')) continue;
      const target = resolve(file, '..', spec).replace(/\.(m|c)?[jt]sx?$/, '');
      const inside = target === moduleDir || target.startsWith(moduleDir + sep);
      if (!inside) continue;
      const entry = target === moduleDir ? resolve(moduleDir, 'index') : target;
      if (allowed.has(entry)) continue;
      out.push(`${shown(file)}:${line} → "${spec}"`);
    }
  }
  return out;
}

function crossingsFor(rule: Boundary): string[] {
  const fromDir = resolve(SRC, rule.from);
  const toDir = resolve(SRC, rule.to);
  if (!existsSync(fromDir)) return [];
  const out: string[] = [];
  for (const file of sourceFiles(fromDir)) {
    for (const { spec, line } of importsOf(file)) {
      if (!spec.startsWith('.')) continue;
      const target = resolve(file, '..', spec);
      if (target !== toDir && !target.startsWith(toDir + sep)) continue;
      out.push(`${shown(file)}:${line} → "${spec}"`);
    }
  }
  return out;
}

describe('module seals', () => {
  it.each(SEALS.map((s) => [s.dir, s] as const))('%s/ is imported only through its public entries', (_dir, seal) => {
    expect(existsSync(resolve(SRC, seal.dir))).toBe(true);
    expectNone(
      violationsFor(seal),
      `Deep imports into ${seal.dir}/ — import from ${seal.publicEntries.map((e) => `${seal.dir}/${e}`).join(' or ')} ` +
        '(export the symbol there if it is missing):',
    );
  });
});

describe('forbidden dependencies', () => {
  it.each(FORBIDDEN.map((r) => [`${r.from} -> ${r.to}`, r] as const))('%s is never crossed', (_name, rule) => {
    expectNone(crossingsFor(rule), `${rule.from}/ must not import ${rule.to}/: ${rule.why}`);
  });
});
