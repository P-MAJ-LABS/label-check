/**
 * Check by typing (spec/product.md done-list 3, flow 5): paste or type a label's ingredients, then
 * read them into a list (on the phone, in the cloud if allowed, or by text search) and review it.
 */
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, TextInput } from 'react-native';

import { labelDraft, readLabel } from '../../check';
import { useTheme } from '../../theme';
import { Banner, Button, Screen } from '../../ui';

export default function TypeIngredientsRoute() {
  const theme = useTheme();
  const router = useRouter();
  // Empty, or the photo's text when the person chose "Edit text first" on the photo screen.
  const [text, setText] = useState(labelDraft);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // A read that finishes after the person left this screen must not navigate or set state.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };

  const read = () => {
    setMessage(null);
    setReading(true);
    readLabel(text, 'typed').then((outcome) => {
      if (!mounted.current) return;
      setReading(false);
      if (outcome.ok === true) router.push('/check/review');
      else if (outcome.ok === false) setMessage(outcome.message);
      // 'superseded': another check started meanwhile; this reading was dropped.
    });
  };

  return (
    <Screen title="Type ingredients">
      <Text style={[body, { color: theme.colors.textMuted }]}>
        Type or paste the ingredients from the label, including &quot;Other ingredients&quot;.
      </Text>
      <TextInput
        accessibilityLabel="Label ingredients"
        placeholder="e.g. Vitamin K (as phytonadione) 120 mcg, Calcium 200 mg"
        placeholderTextColor={theme.colors.textMuted}
        multiline
        textAlignVertical="top"
        editable={!reading}
        value={text}
        onChangeText={setText}
        style={[
          body,
          {
            minHeight: theme.minTouch * 4,
            padding: theme.space.m,
            borderWidth: 1,
            borderRadius: theme.radius.control,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.background,
          },
        ]}
      />
      {message !== null ? <Banner tone="notice" text={message} /> : null}
      <Button label={reading ? 'Reading label…' : 'Read ingredients'} onPress={read} disabled={reading} />
    </Screen>
  );
}
