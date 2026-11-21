import { StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../theme';

type Props = {
  text: string;
  /**
   * `quick`: the light blue quick-check banner (design.md "Quick check").
   * `notice`: amber, for something the person must act on (a startup refusal, an unavailable step).
   * Never green, never a safety color (constitution 3).
   */
  tone: 'quick' | 'notice';
};

/** A full-width message strip with dark text on a tinted background. */
export function Banner({ text, tone }: Props) {
  const theme = useTheme();
  const quick = tone === 'quick';
  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: quick ? theme.colors.quickBackground : theme.colors.flagBackground,
          borderColor: quick ? theme.colors.quickBorder : theme.colors.flagBorder,
          borderRadius: theme.radius.card,
          padding: theme.space.m,
        },
      ]}
    >
      <Text style={{ color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight }}>
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { width: '100%', borderWidth: 1 },
});
