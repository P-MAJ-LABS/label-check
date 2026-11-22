import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { type Theme, useTheme } from '../theme';
import type { CheckFlag, RulePublisher } from '../types';

/** Publishers' full names for the attribution line (constitution 12: these two only). */
export const PUBLISHER_NAMES: Record<RulePublisher, string> = {
  ODS: 'NIH Office of Dietary Supplements',
  NCCIH: 'National Center for Complementary and Integrative Health',
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

/** "2026-11-21" → "21 November 2026"; anything else is shown as stored. */
export function retrievedDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = match ? MONTHS[Number(match[2]) - 1] : undefined;
  if (!match || month === undefined) return iso;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/**
 * A canonical supplement name as people write it: "vitamin k" → "vitamin K", "coenzyme q10" →
 * "coenzyme Q10", "st. john's wort" → "St. John's wort". Words only; nothing is added or changed.
 */
export function supplementName(name: string): string {
  return name
    .replace(/(?<!['’])\b([a-z])(\d*)\b/g, (_m, letter: string, digits: string) => letter.toUpperCase() + digits)
    .replace(/\bst\. john/, 'St. John');
}

/** The flag's heading: the app's only call to action (constitution 3). */
export function flagHeading(flag: CheckFlag): string {
  return `Ask your pharmacist about taking ${supplementName(flag.supplement)} with ${flag.medicationName}`;
}

/** An outline "i" in a circle (design.md: an info icon, never a warning triangle). */
function InfoIcon({ theme }: { theme: Theme }) {
  return (
    <View style={[styles.icon, { borderColor: theme.colors.text }]}>
      <Text style={[styles.iconText, { color: theme.colors.text }]}>i</Text>
    </View>
  );
}

/**
 * One interaction flag (spec/product.md done-list 6): the app's heading, then the source's sentence
 * verbatim inside quotation marks, set apart from the app's words, with its attribution, a link to
 * the source page and the retrieval date. Amber, dark text (design.md "Flags").
 */
export function FlagCard({ flag }: { flag: CheckFlag }) {
  const theme = useTheme();
  const { rule } = flag;
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  const caption = { fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight };
  const openSource = () => {
    Linking.openURL(rule.sourceUrl).catch((error: unknown) =>
      console.warn('[result] the source link could not be opened:', error instanceof Error ? error.name : typeof error),
    );
  };
  return (
    <View
      style={[
        styles.card,
        {
          gap: theme.space.s,
          padding: theme.space.m,
          borderRadius: theme.radius.card,
          backgroundColor: theme.colors.flagBackground,
          borderColor: theme.colors.flagBorder,
        },
      ]}
    >
      <View style={[styles.headingRow, { gap: theme.space.s }]}>
        <InfoIcon theme={theme} />
        <Text accessibilityRole="header" style={[body, styles.heading]}>
          {flagHeading(flag)}
        </Text>
      </View>
      <View
        accessibilityLabel={`From the source: ${rule.sourceQuote}`}
        style={[styles.quote, { gap: theme.space.xs, paddingLeft: theme.space.m, borderLeftColor: theme.colors.flagBorder }]}
      >
        <Text style={[body, styles.quoteText]}>{`“${rule.sourceQuote}”`}</Text>
        <Text style={[caption, { color: theme.colors.textMuted }]}>
          {`${PUBLISHER_NAMES[rule.publisher]}, ${rule.sourceTitle}`}
        </Text>
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={openSource}
        style={[styles.link, { minHeight: theme.minTouch }]}
      >
        <Text style={[body, { color: theme.colors.accent, textDecorationLine: 'underline' }]}>Read the source</Text>
      </Pressable>
      <Text style={[caption, { color: theme.colors.textMuted }]}>{`Retrieved ${retrievedDate(rule.retrieved)}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', borderWidth: 1 },
  headingRow: { flexDirection: 'row', alignItems: 'flex-start' },
  heading: { flex: 1, fontWeight: '700' },
  icon: { width: 22, height: 22, marginTop: 1, borderWidth: 1.5, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  iconText: { fontSize: 14, lineHeight: 16, fontWeight: '700' },
  quote: { borderLeftWidth: 3 },
  quoteText: { fontStyle: 'italic' },
  link: { alignSelf: 'flex-start', justifyContent: 'center' },
});
