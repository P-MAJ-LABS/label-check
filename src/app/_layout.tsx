import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { bootFirebase, startServices } from '../firebase';
import { useFirstRunGate } from '../onboarding';
import { useTheme } from '../theme';
import { Banner, Screen } from '../ui';

// Evaluated when this module loads, before anything renders: the AI mode is decided (a release
// build in twin mode refuses here) and App Check installation starts (constitution 5).
const boot = bootFirebase();

/** The composition root: startup, theme, the first-run gate, and the route stack. */
export default function RootLayout() {
  const theme = useTheme();
  const gate = useFirstRunGate();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (!boot.ok) return;
    startServices(boot).catch((error: unknown) => console.error('[boot] startup services failed:', error));
  }, []);

  useEffect(() => {
    if (boot.ok && gate === 'show-welcome' && segments[0] !== 'welcome') router.replace('/welcome');
  }, [gate, segments, router]);

  if (!boot.ok) {
    return (
      <Screen title="Label Check can't start">
        <Banner tone="notice" text={boot.message} />
      </Screen>
    );
  }
  if (gate === 'checking') return null;
  return (
    <>
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }} />
    </>
  );
}
