/**
 * The app's real root layout and /welcome under Expo Router's test renderer, with home and
 * /sources as placeholders (they belong to other screens' tests). Used by the first-run gate tests.
 *
 * The /sources placeholder records every render and every effect it runs in `protectedLog`, the
 * moment it happens, so a test can prove a protected screen never mounted, even for one frame.
 */
import { useEffect } from 'react';
import { Text } from 'react-native';
import { act, renderRouter } from 'expo-router/testing-library';

import RootLayout from '../src/app/_layout';
import WelcomeRoute from '../src/app/welcome';

export { ACKNOWLEDGED_KEY as ACK_KEY } from '../src/onboarding';

export const protectedLog: string[] = [];

function ProtectedSources() {
  protectedLog.push('render');
  useEffect(() => {
    protectedLog.push('effect');
  }, []);
  return <Text>Sources screen</Text>;
}

export async function renderApp(initialUrl: string) {
  const app = renderRouter(
    {
      _layout: RootLayout,
      welcome: WelcomeRoute,
      index: () => <Text>Home screen</Text>,
      sources: ProtectedSources,
    },
    { initialUrl },
  );
  // With @testing-library/react-native 14 render is async: renderRouter returns the render's promise with the path helpers attached.
  const rendered = await app;
  // Let the layout's redirect effect run.
  await act(async () => {});
  return { getPathname: () => app.getPathname(), unmount: () => rendered.unmount() };
}
