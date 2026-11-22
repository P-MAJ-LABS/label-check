/**
 * The disclaimer (spec/product.md done-list 1, flow 1). On first run every route lands here until
 * the person taps "I understand"; that is recorded on the phone and they go home. Afterwards the
 * same text stays reachable from Settings, with a Back button instead.
 *
 * The text is Remote Config `disclaimer_text` (bundled default in src/firebase/config.ts).
 */
import { useRouter } from 'expo-router';
import { Text } from 'react-native';

import { getConfig } from '../firebase';
import { acknowledgementStore, useFirstRunGate } from '../onboarding';
import { useTheme } from '../theme';
import { Button, Screen } from '../ui';

/** Paragraphs are separated by blank lines in the Remote Config text. */
function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p !== '');
}

export default function WelcomeRoute() {
  const theme = useTheme();
  const router = useRouter();
  const firstRun = useFirstRunGate() !== 'done';

  const understand = () => {
    acknowledgementStore().acknowledge();
    router.replace('/');
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen title={firstRun ? 'Before you start' : 'Disclaimer'}>
      {paragraphs(getConfig().disclaimer_text).map((p, i) => (
        <Text
          key={i}
          style={{ color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight }}
        >
          {p}
        </Text>
      ))}
      {firstRun ? <Button label="I understand" onPress={understand} /> : <Button label="Back" onPress={back} />}
    </Screen>
  );
}
