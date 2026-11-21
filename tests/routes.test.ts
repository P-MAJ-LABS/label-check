/**
 * Every route spec/architecture.md "Components" lists exists as a file under src/app, and no
 * other route does, so later chunks fill a stub instead of inventing a path.
 */
import { join, relative, sep } from 'node:path';

import { SRC, sourceFiles } from './source-scan';

const ROUTES = [
  'index',
  'welcome',
  'meds',
  'quick',
  'check/type',
  'check/photo',
  'check/barcode',
  'check/review',
  'result',
  'sources',
  'settings',
];

describe('routes', () => {
  it('match spec/architecture.md exactly', () => {
    const appDir = join(SRC, 'app');
    const found = [...sourceFiles(appDir)]
      .map((file) => relative(appDir, file).split(sep).join('/').replace(/\.tsx?$/, ''))
      .filter((route) => !route.split('/').some((part) => part.startsWith('_')));
    expect(found.sort()).toEqual([...ROUTES].sort());
  });
});
