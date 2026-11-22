import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { normaliseLabelIngredient } from '../rules';
import { type Theme, useTheme } from '../theme';
import { Button } from './Button';

type Props = {
  ingredients: readonly string[];
  /**
   * The whole new list after an edit. While a name is being typed it is passed as typed; when the
   * edit finishes (or a name is added) every name is re-normalised, empties dropped, duplicates removed.
   */
  onChange: (next: string[]) => void;
  /** Names a text search found where the AI read the rest; their rows say so (constitution 4). */
  foundByTextSearch?: readonly string[];
};

/** A typed name as the list keeps it: the rule table's canonical name when it has one, else as typed. */
function normalised(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed === '' ? '' : (normaliseLabelIngredient(trimmed) ?? trimmed);
}

/** Drops empty names and later duplicates (case-insensitive), keeping order. */
function tidy(names: readonly string[]): string[] {
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function bodyText(theme: Theme) {
  return { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
}

export const FOUND_BY_TEXT_SEARCH = 'Found by text search (no AI)';

function RecognisedTag({ recognised, byTextSearch, theme }: { recognised: boolean; byTextSearch: boolean; theme: Theme }) {
  const words = recognised ? "In Label Check's list" : "Not recognised — won't be checked";
  return (
    <Text style={{ color: theme.colors.textMuted, fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight }}>
      {byTextSearch ? `${words} · ${FOUND_BY_TEXT_SEARCH}` : words}
    </Text>
  );
}

/**
 * One ingredient: its editable name, whether it is recognised, and Remove. Controlled: every key
 * updates the list as typed (so a tap on Check never loses an edit); finishing the edit
 * re-normalises it (`onFinish`).
 */
function Row(props: { name: string; position: number; byTextSearch: boolean; onType: (text: string) => void; onFinish: () => void; onRemove: () => void }) {
  const { name, position, byTextSearch, onType, onFinish, onRemove } = props;
  const theme = useTheme();
  const recognised = normaliseLabelIngredient(name.trim()) !== null;
  return (
    <View style={[styles.row, { gap: theme.space.s, padding: theme.space.s, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface }]}>
      <View style={[styles.grow, { gap: theme.space.xs }]}>
        <TextInput
          accessibilityLabel={`Ingredient ${position}`}
          value={name}
          onChangeText={onType}
          onBlur={onFinish}
          onSubmitEditing={onFinish}
          style={[bodyText(theme), { minHeight: theme.minTouch, paddingHorizontal: theme.space.s, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
        />
        <RecognisedTag recognised={recognised} byTextSearch={byTextSearch} theme={theme} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${name}`}
        onPress={onRemove}
        style={[styles.center, { minHeight: theme.minTouch, minWidth: theme.minTouch, paddingHorizontal: theme.space.s }]}
      >
        <Text style={[bodyText(theme), { color: theme.colors.accent }]}>Remove</Text>
      </Pressable>
    </View>
  );
}

/**
 * The reviewed ingredient list (spec/product.md done-list 4: add, remove, fix a name). Each row says
 * whether the name is in the rule table's vocabulary; an edited or added name is re-normalised
 * with src/rules, so "phytonadione" becomes "vitamin k". Nothing is guessed.
 */
export function IngredientEditor({ ingredients, onChange, foundByTextSearch = [] }: Props) {
  const theme = useTheme();
  const [adding, setAdding] = useState('');
  const type = (index: number, text: string) => onChange(ingredients.map((name, i) => (i === index ? text : name)));
  const finish = () => onChange(tidy(ingredients.map(normalised)));
  const remove = (index: number) => onChange(ingredients.filter((_, i) => i !== index));
  const add = () => {
    if (adding.trim() === '') return;
    onChange(tidy([...ingredients, adding].map(normalised)));
    setAdding('');
  };
  return (
    <View style={{ gap: theme.space.s }}>
      {ingredients.map((name, index) => (
        // Keyed by position: the row keeps focus while its text changes.
        <Row
          key={index}
          name={name}
          position={index + 1}
          byTextSearch={foundByTextSearch.includes(name)}
          onType={(text) => type(index, text)}
          onFinish={finish}
          onRemove={() => remove(index)}
        />
      ))}
      <TextInput
        accessibilityLabel="Add an ingredient"
        placeholder="Add an ingredient"
        placeholderTextColor={theme.colors.textMuted}
        value={adding}
        onChangeText={setAdding}
        onSubmitEditing={add}
        style={[bodyText(theme), { minHeight: theme.minTouch, paddingHorizontal: theme.space.m, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border }]}
      />
      <Button label="Add ingredient" variant="secondary" onPress={add} disabled={adding.trim() === ''} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  grow: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
