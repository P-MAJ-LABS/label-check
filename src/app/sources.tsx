/**
 * Sources (spec/product.md done-list 10; constitution 2, 3, 12): every rule in the bundled table,
 * grouped by supplement, with the medicines it covers, the source's sentence verbatim in quotation
 * marks, publisher, title, a link and the date it was retrieved; the table version; a notice until a
 * pharmacist has reviewed the table (Remote Config `rules_reviewed`); and credits with reuse terms.
 *
 * A SectionList, not the Screen's ScrollView: the table has ~80 rules and only what is on screen
 * is rendered. The frame (safe area, gutters, centred web column) matches src/ui's Screen.
 */
import { useState } from 'react';
import { Linking, Pressable, SectionList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getConfig } from '../firebase';
import { getRuleTable } from '../rules';
import { type Theme, useTheme } from '../theme';
import type { InteractionRule } from '../types';
import { Banner } from '../ui';

const NOT_REVIEWED = 'This list has not yet been reviewed by a pharmacist.';
const LINK_FAILED = "That link couldn't be opened. Its address is shown under the source's title.";

const PUBLISHERS: Record<InteractionRule['publisher'], string> = {
  ODS: 'NIH Office of Dietary Supplements',
  NCCIH: 'National Center for Complementary and Integrative Health',
};

const CREDITS = [
  {
    name: 'NIH Office of Dietary Supplements (ODS)',
    terms:
      'Fact sheet text is in the public domain; quoted sentences are reproduced unchanged, and their use does not imply endorsement by ODS or NIH.',
  },
  { name: 'National Center for Complementary and Integrative Health (NCCIH)', terms: 'Herb pages are U.S. government works in the public domain.' },
  { name: 'NIH Dietary Supplement Label Database (DSLD)', terms: 'Used to look up a product by its barcode. Its public use policy makes the label information available for unrestricted public use: it may be freely downloaded and reproduced.' },
  {
    name: 'RxNorm Current Prescribable Content (National Library of Medicine)',
    terms: 'Medication names come from this subset of RxNorm, which NLM provides with no licence required.',
  },
] as const;

type Section = { title: string; data: InteractionRule[] };

/** "st. john's wort" -> "St. John's Wort". */
function titleCase(name: string): string {
  return name.replace(/(^|\s)(\S)/g, (_m, space: string, first: string) => space + first.toUpperCase());
}

/** The rules grouped by supplement, supplements in alphabetical order, rules in table order. */
function sectionsOf(rules: readonly InteractionRule[]): Section[] {
  const groups = new Map<string, InteractionRule[]>();
  for (const rule of rules) groups.set(rule.supplement, [...(groups.get(rule.supplement) ?? []), rule]);
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([supplement, data]) => ({ title: titleCase(supplement), data }));
}

export default function SourcesRoute() {
  const theme = useTheme();
  const table = getRuleTable();
  const [linkError, setLinkError] = useState(false);

  const open = (url: string) => {
    setLinkError(false);
    Linking.openURL(url).catch((error: unknown) => {
      console.warn('[sources] could not open a source link:', error);
      setLinkError(true);
    });
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: theme.colors.background }]}>
      <SectionList
        testID="sources-list"
        sections={sectionsOf(table.rules)}
        keyExtractor={(rule) => rule.id}
        initialNumToRender={8}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.column, { maxWidth: theme.webColumnWidth, padding: theme.space.m }]}
        ListHeaderComponent={
          <View style={{ gap: theme.space.m, marginBottom: theme.space.s }}>
            <Text accessibilityRole="header" style={[text(theme, 'title'), styles.bold]}>
              Sources
            </Text>
            {getConfig().rules_reviewed ? null : <Banner tone="notice" text={NOT_REVIEWED} />}
            {linkError ? <Banner tone="notice" text={LINK_FAILED} /> : null}
            <Text style={text(theme, 'body')}>
              Label Check flags an interaction only when one of these sentences describes it. The list is not complete.
            </Text>
            <Text style={text(theme, 'muted')}>{`Rule table version ${table.version}, ${table.rules.length} rules.`}</Text>
          </View>
        }
        renderSectionHeader={({ section }) => (
          <Text accessibilityRole="header" style={[text(theme, 'heading'), styles.bold, { paddingTop: theme.space.s }]}>
            {section.title}
          </Text>
        )}
        renderItem={({ item }) => <RuleCard rule={item} onOpen={open} />}
        ListFooterComponent={<Credits />}
      />
    </SafeAreaView>
  );
}

/** One rule: the medicines it covers, the quote, its source and link, the retrieval date. */
function RuleCard({ rule, onOpen }: { rule: InteractionRule; onOpen: (url: string) => void }) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: theme.space.s,
        padding: theme.space.m,
        borderRadius: theme.radius.card,
        backgroundColor: theme.colors.surface,
        marginBottom: theme.space.s,
      }}
    >
      <Text style={[text(theme, 'body'), styles.bold]}>{`Medicines: ${rule.drugClassLabel}`}</Text>
      <Text style={text(theme, 'caption')}>{`Ingredients covered: ${rule.drugIngredients.join(', ')}`}</Text>
      <Text style={[text(theme, 'body'), { borderLeftWidth: 3, borderLeftColor: theme.colors.border, paddingLeft: theme.space.s }]}>
        {`\u201C${rule.sourceQuote}\u201D`}
      </Text>
      <Text style={text(theme, 'caption')}>{`${PUBLISHERS[rule.publisher]}, \u201C${rule.sourceTitle}\u201D`}</Text>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${rule.sourceTitle}`}
        onPress={() => onOpen(rule.sourceUrl)}
        style={{ minHeight: theme.minTouch, justifyContent: 'center' }}
      >
        <Text style={[text(theme, 'caption'), { color: theme.colors.accent, textDecorationLine: 'underline' }]}>
          {rule.sourceUrl}
        </Text>
      </Pressable>
      <Text style={text(theme, 'muted')}>{`Retrieved ${rule.retrieved}`}</Text>
    </View>
  );
}

function Credits() {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space.s, paddingTop: theme.space.m }}>
      <Text accessibilityRole="header" style={[text(theme, 'heading'), styles.bold]}>
        Credits
      </Text>
      {CREDITS.map((credit) => (
        <View key={credit.name} style={{ gap: theme.space.xs }}>
          <Text style={[text(theme, 'body'), styles.bold]}>{credit.name}</Text>
          <Text style={text(theme, 'body')}>{credit.terms}</Text>
        </View>
      ))}
    </View>
  );
}

function text(theme: Theme, kind: 'title' | 'heading' | 'body' | 'caption' | 'muted') {
  const size =
    kind === 'title' ? theme.type.title : kind === 'heading' ? theme.type.heading : kind === 'body' ? theme.type.body : theme.type.caption;
  return {
    color: kind === 'muted' || kind === 'caption' ? theme.colors.textMuted : theme.colors.text,
    fontSize: size.size,
    lineHeight: size.lineHeight,
  };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  column: { width: '100%', alignSelf: 'center' },
  bold: { fontWeight: '700' },
});
