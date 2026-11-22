/**
 * scripts/check-secrets.mjs against planted fakes (constitution 8). Each case builds a throwaway
 * git repository in the OS temp directory, tracks one file, and runs the real script there. The
 * fake values are assembled from parts at run time, so this file never holds one and the repo's own
 * scan stays clean. Nothing planted here is committed.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { REPO } from './source-scan';

const SCRIPT = join(REPO, 'scripts', 'check-secrets.mjs');
const join2 = (...parts: string[]) => parts.join('');
const ALNUM_36 = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8';

/** Tracks `files` in a fresh git repository and runs the scan there. */
function scan(files: Record<string, string>): { code: number | null; output: string } {
  const dir = mkdtempSync(join(tmpdir(), 'check-secrets-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: dir });
    for (const [name, text] of Object.entries(files)) {
      const path = join(dir, name);
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
    execFileSync('git', ['-c', 'core.autocrlf=false', 'add', '-f', '--', ...Object.keys(files)], { cwd: dir });
    const run = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: 'utf8' });
    return { code: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const PLANTED: [string, string][] = [
  ['GitHub token', join2('gh', 'p_', ALNUM_36)],
  ['GitHub token', join2('gh', 'o_', ALNUM_36)],
  ['GitHub token', join2('gh', 's_', ALNUM_36)],
  ['OpenAI API key', join2('s', 'k-', ALNUM_36)],
  ['OpenAI API key', join2('s', 'k-proj-', ALNUM_36)],
  ['Google OAuth client secret', join2('GOC', 'SPX-', ALNUM_36.slice(0, 28))],
  ['Google OAuth access token', join2('ya', '29.', ALNUM_36)],
  ['AWS access key id', join2('AK', 'IA', 'ABCDEFGHIJ234567')],
  ['Slack token', join2('xo', 'xb-', '1234567890-abcdefghij')],
  ['private key block', join2('-----BEGIN RSA ', 'PRIVATE KEY-----')],
];

describe('check-secrets', () => {
  it('passes a repository with nothing secret in it', () => {
    const result = scan({ 'README.md': '# Hello\nNo secrets here.\n', 'src/a.ts': 'export const task = "disk-usage";\n' });
    expect(result.output).toContain('check-secrets: OK');
    expect(result.code).toBe(0);
  });

  it.each(PLANTED)('fails on a planted %s in an unnamed position', (what, value) => {
    // In prose, not assigned to a secret-sounding name: the shape alone must be enough.
    const result = scan({ 'notes/readme.md': `See ${value} for details.\n` });
    expect(result.code).toBe(1);
    expect(result.output).toContain(`notes/readme.md:1: ${what}`);
  });

  it.each([
    'google-services.json',
    'android/app/google-services.json',
    'google-services (1).json',
    'google-services-prod.json',
    'GoogleService-Info.plist',
    'ios/GoogleService-Info-dev.plist',
  ])('fails when %s is tracked, whatever it holds', (name) => {
    const result = scan({ [name]: '{}\n' });
    expect(result.code).toBe(1);
    expect(result.output).toContain(`${name}: tracked Firebase`);
  });

  it('does not take ordinary words for tokens', () => {
    const result = scan({
      'src/b.ts': [
        'const risk = "risk-assessment-for-every-label-check";',
        'const ask = "ask-your-pharmacist-about-this-supplement";',
        'const id = "XAKIAABCDEFGHIJ2345678";',
      ].join('\n'),
    });
    expect(result.output).toContain('check-secrets: OK');
    expect(result.code).toBe(0);
  });
});
