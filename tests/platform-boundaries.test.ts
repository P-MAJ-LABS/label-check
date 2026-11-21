/**
 * The platform split (spec/architecture.md "Stack"): Android uses React Native Firebase, web the
 * Firebase JS SDK. Each service is an adapter pair `x.native.ts` / `x.web.ts` behind one import
 * name, and an SDK import may only appear on its own platform's side. A wrong-side import either
 * crashes at startup or ships a second Firebase SDK, so it fails here instead.
 */
import { existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

import { expectNone, importsOf, shown, sourceFiles, SRC } from './source-scan';

const files = [...sourceFiles(SRC)];
const isNative = (f: string) => /\.native\.tsx?$/.test(f);
const isWeb = (f: string) => /\.web\.tsx?$/.test(f);
const WEB_APP = join(SRC, 'firebase', 'webApp');

function offenders(allowed: (file: string) => boolean, matches: (spec: string, file: string) => boolean): string[] {
  return files
    .filter((file) => !allowed(file))
    .flatMap((file) =>
      importsOf(file)
        .filter(({ spec }) => matches(spec, file))
        .map(({ spec, line }) => `${shown(file)}:${line} → "${spec}"`),
    );
}

const resolvesTo = (spec: string, file: string, target: string) =>
  spec.startsWith('.') && resolve(dirname(file), spec).replace(/\.(m|c)?[jt]sx?$/, '') === target;

describe('platform adapter pairs', () => {
  it('every x.native.ts has an x.web.ts beside it, and the reverse', () => {
    const missing = files
      .filter((f) => isNative(f) || isWeb(f))
      .flatMap((f) => {
        const other = isNative(f) ? f.replace(/\.native\.(tsx?)$/, '.web.$1') : f.replace(/\.web\.(tsx?)$/, '.native.$1');
        return existsSync(other) ? [] : [`${shown(f)} has no ${basename(other)}`];
      });
    expectNone(missing, 'A platform adapter needs both sides, or one platform fails to resolve the import:');
  });
});

describe('SDKs stay on their platform', () => {
  it('React Native Firebase is imported only by *.native.ts files', () => {
    expectNone(
      offenders(isNative, (spec) => spec.startsWith('@react-native-firebase/')),
      'React Native Firebase is Android-only; import it from a *.native.ts adapter:',
    );
  });

  it('the Firebase JS SDK is imported only by *.web.ts files and src/firebase/webApp.ts', () => {
    expectNone(
      offenders(
        (f) => isWeb(f) || f.replace(/\.ts$/, '') === WEB_APP,
        (spec) => spec === 'firebase' || spec.startsWith('firebase/'),
      ),
      'The Firebase JS SDK is web-only; import it from a *.web.ts adapter:',
    );
  });

  it('getWebApp() is imported only by *.web.ts files', () => {
    expectNone(
      offenders(isWeb, (spec, file) => resolvesTo(spec, file, WEB_APP)),
      'src/firebase/webApp.ts creates the web FirebaseApp; only web adapters may import it:',
    );
  });
});
