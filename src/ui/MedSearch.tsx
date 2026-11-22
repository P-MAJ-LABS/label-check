import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { canSaveUnrecognised, type LexiconSuggestion, searchLexicon } from '../meds';
import { useTheme } from '../theme';
import type { MedicationChoice } from '../types';
import { Button } from './Button';

/** Short enough that suggestions appear well within 300 ms of the last key (spec/product.md flow 2). */
export const SEARCH_DEBOUNCE_MS = 120;

type Props = {
  /**
   * Called with what the person chose: a lexicon entry (a brand brings its ingredients), or the typed
   * name as not recognised (`rxcui` null, no ingredients). The caller decides where it is kept: the
   * saved list, or quick check's memory. The field clears after a pick.
   */
  onPick: (choice: MedicationChoice) => void;
  /** Focus the field when it appears (the person just asked to add a medication). */
  autoFocus?: boolean;
  /**
   * How a name not in the list is offered. `save` (default): My medications keeps it. `use`: quick
   * check, where nothing is saved, uses it for this check only.
   */
  unrecognised?: 'save' | 'use';
};

/** The words for a name not in the list, by what the caller does with it. */
const UNRECOGNISED_WORDS = {
  save: {
    tooShort: "Type at least 3 letters to save a name that isn't in the list.",
    offer: (name: string) => `"${name}" is not in Label Check's medication list. You can still save it, but it can't be checked.`,
    button: 'Save as not recognised',
  },
  use: {
    tooShort: "Type at least 3 letters to use a name that isn't in the list.",
    offer: (name: string) =>
      `"${name}" is not in Label Check's medication list. You can still use it for this check, but it can't be checked against the list.`,
    button: 'Use it anyway',
  },
};

function fromSuggestion(s: LexiconSuggestion): MedicationChoice {
  return { displayName: s.label, rxcui: s.rxcui, ingredients: s.ingredients };
}

/**
 * Medication name field with suggestions from the lexicon bundled in the app, searched on the phone
 * (no network, no AI: constitution 1). When nothing matches, the typed name can be saved as not
 * recognised.
 */
export function MedSearch({ onPick, autoFocus = false, unrecognised = 'save' }: Props) {
  const theme = useTheme();
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setQuery(text.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [text]);

  // Only the settled query is shown, so a stale list never sits under newer text.
  const settled = query === text.trim() ? query : '';
  const suggestions = settled === '' ? [] : searchLexicon(settled);

  const pick = (choice: MedicationChoice) => {
    setText('');
    setQuery('');
    onPick(choice);
  };

  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };

  return (
    <View style={{ gap: theme.space.s }}>
      <TextInput
        accessibilityLabel="Medication name"
        placeholder="Type a medication name"
        placeholderTextColor={theme.colors.textMuted}
        value={text}
        onChangeText={setText}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus}
        style={[
          body,
          {
            minHeight: theme.minTouch,
            paddingHorizontal: theme.space.m,
            borderWidth: 1,
            borderColor: theme.colors.border,
            borderRadius: theme.radius.control,
            backgroundColor: theme.colors.background,
          },
        ]}
      />
      {suggestions.map((s) => (
        <Pressable
          key={s.rxcui}
          accessibilityRole="button"
          accessibilityLabel={s.label}
          onPress={() => pick(fromSuggestion(s))}
          style={({ pressed }) => [
            styles.suggestion,
            {
              minHeight: theme.minTouch,
              paddingHorizontal: theme.space.m,
              borderRadius: theme.radius.control,
              backgroundColor: theme.colors.surface,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Text style={body}>{s.label}</Text>
        </Pressable>
      ))}
      {settled !== '' && suggestions.length === 0 ? (
        <NotRecognised
          name={settled}
          words={UNRECOGNISED_WORDS[unrecognised]}
          onSave={() => pick({ displayName: settled, rxcui: null, ingredients: [] })}
        />
      ) : null}
    </View>
  );
}

/** Offered when nothing matches: keep the typed name as not recognised, if it has at least 3 letters. */
function NotRecognised({
  name,
  words,
  onSave,
}: {
  name: string;
  words: (typeof UNRECOGNISED_WORDS)['save'];
  onSave: () => void;
}) {
  const theme = useTheme();
  const muted = { color: theme.colors.textMuted, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  if (!canSaveUnrecognised(name)) {
    return <Text style={muted}>{words.tooShort}</Text>;
  }
  return (
    <View style={{ gap: theme.space.s }}>
      <Text style={muted}>
        {words.offer(name)}
      </Text>
      <Button label={words.button} variant="secondary" onPress={onSave} />
    </View>
  );
}

const styles = StyleSheet.create({
  suggestion: { justifyContent: 'center' },
});
