/**
 * The first-run gate (spec/product.md done-list 1, flow 1): until the disclaimer is acknowledged
 * once, the root layout sends every route to /welcome.
 *
 * - `checking`: the acknowledgement is being read from storage; the layout renders nothing yet.
 * - `show-welcome`: not acknowledged; the layout redirects to /welcome.
 * - `done`: acknowledged; the app opens normally.
 */
export type FirstRunGate = 'checking' | 'show-welcome' | 'done';

// TODO(chunk 10): read the stored acknowledgement (and let welcome.tsx record it). Until then the
// gate is open, so the stub routes are reachable.
export function useFirstRunGate(): FirstRunGate {
  return 'done';
}
