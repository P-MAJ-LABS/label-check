import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { bootFirebase, startServices } from '../firebase';
import { medicationStore } from '../meds';
import { useFirstRunGate } from '../onboarding';
import { useTheme } from '../theme';
import { Banner, Screen } from '../ui';

// Evaluated when this module loads, before anything renders: the AI mode is decided (a release
// build in twin mode refuses here) and App Check installation starts (constitution 5).
const boot = bootFirebase();

// Opened at load so every saved medication name is a forbidden network term before any screen can
// send a request (constitution 1). A storage failure is held in the store and shown on My medications.
medicationStore();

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
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.background } }}
        // Until the disclaimer is acknowledged no other screen mounts, not even for the one frame
        // before the redirect effect above runs: the navigator stays, the screen's content does not.
        screenLayout={({ children, route }) => (gate === 'show-welcome' && route.name !== 'welcome' ? <></> : children)}
      />
    </>
  );
}
