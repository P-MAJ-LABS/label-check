import { Link } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme';

export const DISCLAIMER_LINE = 'Not medical advice. The list is not complete. Ask your pharmacist.';

/**
 * The one-line disclaimer under every result (design.md), always visible, with a link to the full
 * disclaimer.
 */
export function DisclaimerFooter() {
  const theme = useTheme();
  const caption = { fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight };
  return (
    <View
      style={[
        styles.bar,
        {
          gap: theme.space.s,
          paddingHorizontal: theme.space.m,
          paddingVertical: theme.space.s,
          borderTopColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
        },
      ]}
    >
      <Text style={[caption, styles.line, { color: theme.colors.text }]}>{DISCLAIMER_LINE}</Text>
      <Link href="/settings" accessibilityRole="link" style={[caption, { color: theme.colors.accent, textDecorationLine: 'underline' }]}>
        Full disclaimer
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { width: '100%', flexDirection: 'row', alignItems: 'center', borderTopWidth: 1 },
  line: { flex: 1 },
});
