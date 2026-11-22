import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '../theme';

type Props = {
  /** The screen's title, announced as a header. */
  title: string;
  /** Small actions on the title row (design.md: Sources and Settings in the home header). */
  actions?: ReactNode;
  children?: ReactNode;
};

/**
 * Every screen's frame: safe area, theme background, 16 dp gutters, scrolling content, and on the
 * web a centred 480 px column (design.md).
 */
export function Screen({ title, actions, children }: Props) {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      {/* "handled": a tap on a suggestion under an open keyboard selects it instead of only closing the keyboard. */}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, { padding: theme.space.m }]}
      >
        <View style={[styles.column, { maxWidth: theme.webColumnWidth, gap: theme.space.m }]}>
          <View style={[styles.titleRow, { gap: theme.space.s }]}>
            <Text
              accessibilityRole="header"
              style={[
                styles.title,
                { color: theme.colors.text, fontSize: theme.type.title.size, lineHeight: theme.type.title.lineHeight },
              ]}
            >
              {title}
            </Text>
            {actions}
          </View>
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center' },
  column: { width: '100%' },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontWeight: '700' },
});
