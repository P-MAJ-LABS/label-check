/**
 * The JS ↔ Kotlin protocol of modules/label-ai. Nothing at compile time connects the TypeScript
 * binding (modules/label-ai/index.ts) to the Kotlin module, and a mismatch only shows on a phone,
 * so this test reads both sources and checks everything a call depends on at runtime:
 * - the module name, event name, status strings, targets and error codes;
 * - the keys of the generate() and recognizeText() results and of the download event payload;
 * - each function's name and parameter list, in order;
 * - that every rejection carries a Contract error code;
 * - the registration in expo-module.config.json, and no App Check dependency in the module.
 */
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOWNLOAD_EVENT, ERROR_CODES, MODULE_NAME, STATUSES, TARGETS } from '../modules/label-ai';
import { REPO } from './source-scan';

const MODULE_DIR = join(REPO, 'modules', 'label-ai');
const KOTLIN_DIR = join(MODULE_DIR, 'android', 'src', 'main', 'java', 'app', 'labelcheck', 'labelai');
// Read with LF line endings whatever the checkout uses, so block slicing works on a CRLF checkout.
const readLf = (path: string) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
const kotlinFiles = new Map(
  readdirSync(KOTLIN_DIR)
    .filter((f) => f.endsWith('.kt'))
    .map((f) => [f, readLf(join(KOTLIN_DIR, f))] as const),
);
const kotlin = [...kotlinFiles.values()].join('\n');
const binding = readLf(join(MODULE_DIR, 'index.ts'));

/** The text from `start` to the first `end` after it; fails loudly if absent. */
function block(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  const to = from < 0 ? -1 : text.indexOf(end, from);
  if (from < 0 || to < 0) throw new Error(`Block "${start}" … "${end.trim()}" not found`);
  return text.slice(from, to);
}

const contract = block(kotlin, 'internal object Contract', '\n}\n');
const kotlinConst = (prefix: string) =>
  [...contract.matchAll(new RegExp(`const val ${prefix}\\w* = "([^"]+)"`, 'g'))]
    .flatMap((m) => (m[1] ? [m[1]] : []))
    .sort();

/** Property names of `export type <name> = { ... };` in the binding. */
const tsTypeKeys = (name: string) =>
  [...block(binding, `export type ${name} = {`, '\n};').matchAll(/^\s+(\w+)\??:/gm)]
    .flatMap((m) => (m[1] ? [m[1]] : []))
    .sort();

const kotlinFunctions = new Map(
  [...kotlin.matchAll(/AsyncFunction\("(\w+)"\) Coroutine \{([^-]*)->/g)].map((m) => [
    m[1] ?? '',
    [...(m[2] ?? '').matchAll(/(\w+):\s*\w+/g)].map((p) => p[1] ?? ''),
  ]),
);
const tsFunctions = new Map(
  [...block(binding, 'declare class LabelAiNative', '\n}\n').matchAll(/^\s+(\w+)\(([^)]*)\): Promise</gm)].map(
    (m) => [m[1] ?? '', [...(m[2] ?? '').matchAll(/(\w+):/g)].map((p) => p[1] ?? '')],
  ),
);

describe('label-ai contract', () => {
  it('declares the same strings in Kotlin and TypeScript', () => {
    const kotlinStrings = new Set(kotlinConst(''));
    const tsStrings = new Set<string>([
      MODULE_NAME,
      DOWNLOAD_EVENT,
      ...STATUSES,
      ...TARGETS,
      ...ERROR_CODES,
      ...tsTypeKeys('NativeGenerateResult'),
      ...tsTypeKeys('NativeTextResult'),
      ...tsTypeKeys('DownloadProgressEvent'),
    ]);
    expect(kotlinStrings.size).toBeGreaterThan(0);
    expect([...tsStrings].filter((s) => !kotlinStrings.has(s))).toEqual([]);
    expect([...kotlinStrings].filter((s) => !tsStrings.has(s))).toEqual([]);
  });

  it('has the same error codes on both sides', () => {
    expect(kotlinConst('ERR_')).toEqual([...ERROR_CODES].sort());
  });

  it('resolves generate() with exactly the keys NativeGenerateResult declares', () => {
    expect(kotlinConst('RESULT_')).toEqual(tsTypeKeys('NativeGenerateResult'));
  });

  it('resolves recognizeText() with exactly the keys NativeTextResult declares', () => {
    expect(kotlinConst('OCR_')).toEqual(tsTypeKeys('NativeTextResult'));
  });

  it('sends download events with exactly the keys DownloadProgressEvent declares', () => {
    expect(kotlinConst('EVENT_BYTES_')).toEqual(tsTypeKeys('DownloadProgressEvent'));
  });

  it('builds every result and event map from Contract keys, never string literals', () => {
    expect(kotlin.match(/mapOf\(\s*"/g) ?? []).toEqual([]);
  });

  it('declares the same functions, with the same parameters in the same order', () => {
    expect([...kotlinFunctions.keys()].sort()).toEqual(['download', 'generate', 'recognizeText', 'status']);
    expect(Object.fromEntries(tsFunctions)).toEqual(Object.fromEntries(kotlinFunctions));
  });

  it('rejects only with a Contract error code', () => {
    // Every LabelAiException is built with a Contract ERR_ constant, or with the `code` parameter of
    // its own declaration and of coded(), whose every call passes a Contract ERR_ constant. Every
    // throw is a LabelAiException, a mapped one (generateError), or a rethrown `e`.
    const constructions = [...kotlin.matchAll(/LabelAiException\(\s*([^,)]+)[,)]/g)].map((m) => m[1]?.trim() ?? '');
    expect(constructions.length).toBeGreaterThan(0);
    expect(constructions.filter((arg) => !/^(Contract\.ERR_\w+|code|code: String)$/.test(arg))).toEqual([]);
    const throws = [...kotlin.matchAll(/throw\s+([\w.]+)/g)].map((m) => m[1] ?? '');
    expect(throws.filter((t) => !['LabelAiException', 'generateError', 'e'].includes(t))).toEqual([]);
    expect(kotlin.match(/coded\(Contract\.ERR_\w+\)/g)?.length).toBeGreaterThan(0);
    expect(kotlin.match(/coded\((?!Contract\.ERR_|code: String)/g) ?? []).toEqual([]);
  });

  it('is registered under the class name expo-module.config.json names', () => {
    const config = JSON.parse(readLf(join(MODULE_DIR, 'expo-module.config.json'))) as {
      platforms: string[];
      android: { modules: string[] };
    };
    const main = kotlinFiles.get('LabelAiModule.kt') ?? '';
    const pkg = /^package ([\w.]+)/m.exec(main)?.[1];
    const cls = /^class (\w+) : Module\(\)/m.exec(main)?.[1];
    expect(config.platforms).toEqual(['android']);
    expect(config.android.modules).toEqual([`${pkg}.${cls}`]);
    expect(pkg).toBe('app.labelcheck.labelai');
  });

  it('keeps the Kotlin source and build file tracked (only the root android/ is generated)', () => {
    // `git check-ignore` exits 1 when no path is ignored; a broad `android/` rule once hid them all.
    const paths = ['android/build.gradle', ...[...kotlinFiles.keys()].map((f) => join('android', 'src', 'main', 'java', 'app', 'labelcheck', 'labelai', f))];
    const run = spawnSync('git', ['check-ignore', '--no-index', ...paths.map((p) => join(MODULE_DIR, p))], { encoding: 'utf8' });
    expect(run.stdout.trim()).toBe('');
    expect(run.status).toBe(1);
  });

  it('leaves App Check to React Native Firebase (no provider or dependency in the module)', () => {
    const gradle = readLf(join(MODULE_DIR, 'android', 'build.gradle'));
    expect(gradle).not.toMatch(/^\s*implementation\s+['"][^'"]*appcheck/m);
    expect(kotlin).not.toMatch(/appcheck/i);
  });
});
