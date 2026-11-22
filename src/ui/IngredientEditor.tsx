import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { displayText, withoutControlsOrEmoji } from '../ingredients';
import { normaliseLabelIngredient } from '../rules';
import { type Theme, useTheme } from '../theme';
import { Button } from './Button';

/** One row of the list: its name, and whether the person typed it (added it, or changed what was read). */
type Row = { name: string; byPerson: boolean };

type Props = {
  ingredients: readonly string[];
  /** Names in `ingredients` the person added or changed: tagged "Added by you". */
  addedByPerson: readonly string[];
  /**
   * The whole new list after an edit, and which names the person added or changed. While a name is
   * being typed it is passed as typed; when the edit finishes (or a name is added) the list is
   * tidied with `tidyIngredients`.
   */
  onChange: (next: string[], addedByPerson: string[]) => void;
  /** Names a text search found where the AI read the rest; their rows say so (constitution 4). */
  foundByTextSearch?: readonly string[];
  /** The "Add an ingredient" field, held by the screen so Check can include what was typed there. */
  addText: string;
  onAddTextChange: (text: string) => void;
};

export const FOUND_BY_TEXT_SEARCH = 'Found by text search (no AI)';
export const ADDED_BY_YOU = 'Added by you';

/** A typed name as the list keeps it: the rule table's canonical name when it has one, else as typed. */
function normalised(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  return trimmed === '' ? '' : (normaliseLabelIngredient(trimmed) ?? trimmed);
}

/** Re-normalises every row, drops blank names and later duplicates (case-insensitive), keeping order. */
function tidyRows(rows: readonly Row[]): Row[] {
  const seen = new Set<string>();
  const out: Row[] = [];
  for (const row of rows) {
    const name = normalised(row.name);
    const key = name.toLowerCase();
    if (name === '' || seen.has(key)) continue;
    seen.add(key);
    out.push({ name, byPerson: row.byPerson });
  }
  return out;
}

/**
 * The list as it should be checked: every name re-normalised with src/rules, blanks dropped,
 * duplicates removed; a name still in the add field (`pendingAdd`) is included as added by the
 * person. Review runs this when Check is tapped, so an edit that never lost focus still counts.
 */
export function tidyIngredients(
  ingredients: readonly string[],
  addedByPerson: readonly string[],
  pendingAdd = '',
): { ingredients: string[]; addedByPerson: string[] } {
  const mine = new Set(addedByPerson);
  const rows = tidyRows([...ingredients.map((name) => ({ name, byPerson: mine.has(name) })), { name: pendingAdd, byPerson: true }]);
  return { ingredients: rows.map((r) => r.name), addedByPerson: rows.filter((r) => r.byPerson).map((r) => r.name) };
}

function bodyText(theme: Theme) {
  return { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
}

function RowTag({ recognised, origin, theme }: { recognised: boolean; origin: string | null; theme: Theme }) {
  const words = recognised ? "In Label Check's list" : "Not recognised — won't be checked";
  return (
    <Text style={{ color: theme.colors.textMuted, fontSize: theme.type.caption.size, lineHeight: theme.type.caption.lineHeight }}>
      {origin === null ? words : `${words} · ${origin}`}
    </Text>
  );
}

/**
 * One ingredient: its editable name, whether it is recognised, where it came from when that is not
 * the list's badge, and Remove. Controlled: every key updates the list as typed; finishing the
 * edit tidies it (`onFinish`).
 */
function IngredientRow(props: { row: Row; position: number; origin: string | null; onType: (text: string) => void; onFinish: () => void; onRemove: () => void }) {
  const { row, position, origin, onType, onFinish, onRemove } = props;
  const theme = useTheme();
  const recognised = normaliseLabelIngredient(row.name.trim()) !== null;
  return (
    <View style={[styles.row, { gap: theme.space.s, padding: theme.space.s, borderRadius: theme.radius.card, backgroundColor: theme.colors.surface }]}>
      <View style={[styles.grow, { gap: theme.space.xs }]}>
        <TextInput
          accessibilityLabel={`Ingredient ${position}`}
          // Shown without bidi controls or emoji (they could make the name read as other words); the
          // name itself is unchanged until the person edits it.
          value={withoutControlsOrEmoji(row.name)}
          onChangeText={onType}
          onBlur={onFinish}
          onSubmitEditing={onFinish}
          style={[bodyText(theme), { minHeight: theme.minTouch, paddingHorizontal: theme.space.s, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border, backgroundColor: theme.colors.background }]}
        />
        <RowTag recognised={recognised} origin={origin} theme={theme} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Remove ${displayText(row.name)}`}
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
 * whether the name is in the rule table's vocabulary, and rows the person added or changed say
 * "Added by you" (constitution 4: they were not read by the AI). Edited or added names are
 * re-normalised with src/rules, so "phytonadione" becomes "vitamin k". Nothing is guessed.
 */
export function IngredientEditor(props: Props) {
  const { ingredients, addedByPerson, onChange, foundByTextSearch = [], addText, onAddTextChange } = props;
  const theme = useTheme();
  const mine = new Set(addedByPerson);
  const rows: Row[] = ingredients.map((name) => ({ name, byPerson: mine.has(name) }));
  const emit = (next: readonly Row[]) =>
    onChange(
      next.map((r) => r.name),
      next.filter((r) => r.byPerson).map((r) => r.name),
    );
  const type = (index: number, text: string) => emit(rows.map((r, i) => (i === index ? { name: text, byPerson: true } : r)));
  const finish = () => emit(tidyRows(rows));
  const remove = (index: number) => emit(rows.filter((_, i) => i !== index));
  const add = () => {
    if (addText.trim() === '') return;
    emit(tidyRows([...rows, { name: addText, byPerson: true }]));
    onAddTextChange('');
  };
  const originOf = (row: Row) => (row.byPerson ? ADDED_BY_YOU : foundByTextSearch.includes(row.name) ? FOUND_BY_TEXT_SEARCH : null);
  return (
    <View style={{ gap: theme.space.s }}>
      {rows.map((row, index) => (
        // Keyed by position: the row keeps focus while its text changes.
        <IngredientRow
          key={index}
          row={row}
          position={index + 1}
          origin={originOf(row)}
          onType={(text) => type(index, text)}
          onFinish={finish}
          onRemove={() => remove(index)}
        />
      ))}
      <TextInput
        accessibilityLabel="Add an ingredient"
        placeholder="Add an ingredient"
        placeholderTextColor={theme.colors.textMuted}
        value={addText}
        onChangeText={onAddTextChange}
        onSubmitEditing={add}
        style={[bodyText(theme), { minHeight: theme.minTouch, paddingHorizontal: theme.space.m, borderRadius: theme.radius.control, borderWidth: 1, borderColor: theme.colors.border }]}
      />
      <Button label="Add ingredient" variant="secondary" onPress={add} disabled={addText.trim() === ''} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  grow: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
