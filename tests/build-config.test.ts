/**
 * Build configuration that must agree across files with no import between them.
 * - eas.json has the preview profile only (constitution 11), and it never builds twin mode.
 * - Android backup is off (constitution 1).
 * - google-services.json is never committed (constitution 8), and the app config works without it.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import appConfig from '../app.config';
import { REPO } from './source-scan';

const read = (path: string) => readFileSync(join(REPO, path), 'utf8');

type Eas = { build: Record<string, { env?: Record<string, string> }> };

describe('build configuration', () => {
  it('eas.json defines the preview build profile and nothing else', () => {
    const eas = JSON.parse(read('eas.json')) as Eas;
    expect(Object.keys(eas.build)).toEqual(['preview']);
  });

  // The owner accepts the App Check debug provider in the preview APK (ADR 0005). The preview APK is
  // a release build, so it must not be in AI twin mode (it would refuse to start).
  it('the preview profile runs App Check in debug mode and never sets twin mode', () => {
    const eas = JSON.parse(read('eas.json')) as Eas;
    expect(eas.build.preview?.env).toEqual({ EXPO_PUBLIC_APP_CHECK_MODE: 'debug' });
  });

  it('app.config.ts turns Android backup off', () => {
    expect(appConfig.android?.allowBackup).toBe(false);
  });

  it('app.config.ts has the package, scheme and name the spec names, and no EAS project id yet', () => {
    expect(appConfig.android?.package).toBe('app.labelcheck');
    expect(appConfig.scheme).toBe('labelcheck');
    expect(appConfig.name).toBe('Label Check');
    expect(appConfig.extra?.eas).toBeUndefined();
  });

  // Both ways, whatever this checkout holds: app.config.ts reads GOOGLE_SERVICES_JSON when it loads.
  describe('app.config.ts names google-services.json only when the file exists', () => {
    const saved = process.env.GOOGLE_SERVICES_JSON;
    let dir = '';
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'label-check-build-config-'));
    });
    afterAll(() => rmSync(dir, { recursive: true, force: true }));
    afterEach(() => {
      if (saved === undefined) delete process.env.GOOGLE_SERVICES_JSON;
      else process.env.GOOGLE_SERVICES_JSON = saved;
    });

    function configWith(path: string): typeof appConfig {
      process.env.GOOGLE_SERVICES_JSON = path;
      let loaded: typeof appConfig | undefined;
      jest.isolateModules(() => {
        loaded = jest.requireActual<typeof import('../app.config')>('../app.config').default;
      });
      if (loaded === undefined) throw new Error('app.config.ts did not load');
      return loaded;
    }

    it('present: the path is passed to the Android build', () => {
      const file = join(dir, 'google-services.json');
      writeFileSync(file, '{}');
      expect(configWith(file).android?.googleServicesFile).toBe(file);
    });

    it('missing: no path at all, so the config still loads without Firebase', () => {
      const config = configWith(join(dir, 'absent', 'google-services.json'));
      expect(config.android).toBeDefined();
      expect(config.android?.googleServicesFile).toBeUndefined();
      expect(config.android && 'googleServicesFile' in config.android).toBe(false);
    });
  });

  it('google-services.json is ignored by git', () => {
    const out = execFileSync('git', ['check-ignore', 'google-services.json'], { cwd: REPO, encoding: 'utf8' });
    expect(out.trim()).toBe('google-services.json');
  });
});
