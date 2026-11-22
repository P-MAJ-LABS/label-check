/**
 * The app's real root layout and /welcome under Expo Router's test renderer, with home and
 * /sources as placeholders (they belong to other screens' tests). Used by the first-run gate tests.
 */
import { Text } from 'react-native';
import { act, renderRouter } from 'expo-router/testing-library';

import RootLayout from '../src/app/_layout';
import WelcomeRoute from '../src/app/welcome';

export { ACKNOWLEDGED_KEY as ACK_KEY } from '../src/onboarding';

export async function renderApp(initialUrl: string) {
  const app = renderRouter(
    {
      _layout: RootLayout,
      welcome: WelcomeRoute,
      index: () => <Text>Home screen</Text>,
      sources: () => <Text>Sources screen</Text>,
    },
    { initialUrl },
  );
  // With @testing-library/react-native 14 render is async: renderRouter returns the render's promise with the path helpers attached.
  const rendered = await app;
  // Let the layout's redirect effect run.
  await act(async () => {});
  return { getPathname: () => app.getPathname(), unmount: () => rendered.unmount() };
}
