/**
 * The disclaimer (spec/product.md done-list 1, flow 1). On first run every route lands here until
 * the person taps "I understand"; that is recorded on the phone and they go home. Afterwards the
 * same text stays reachable from Settings, with a Back button instead.
 *
 * The text is Remote Config `disclaimer_text` (bundled default in src/firebase/config.ts). The
 * acknowledgement records the version of the text on screen; when the owner changes the text, the
 * gate sends the person here once more.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { acknowledgementStore, useDisclaimerText, useFirstRunGate } from '../onboarding';
import { useTheme } from '../theme';
import { Banner, Button, Screen } from '../ui';

const NOT_SAVED = "Label Check couldn't save that you've read this, so it may show again next time.";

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
  const [notSaved, setNotSaved] = useState(false);
  const text = useDisclaimerText();

  // When saving fails the app still opens, but the person is told here and continues themselves.
  const understand = () => {
    if (acknowledgementStore().acknowledge(text)) router.replace('/');
    else setNotSaved(true);
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <Screen title={firstRun || notSaved ? 'Before you start' : 'Disclaimer'}>
      {paragraphs(text).map((p, i) => (
        <Text
          key={i}
          style={{ color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight }}
        >
          {p}
        </Text>
      ))}
      {notSaved ? <Banner tone="notice" text={NOT_SAVED} /> : null}
      {notSaved ? (
        <Button label="Continue" onPress={() => router.replace('/')} />
      ) : firstRun ? (
        <Button label="I understand" onPress={understand} />
      ) : (
        <Button label="Back" onPress={back} />
      )}
    </Screen>
  );
}
