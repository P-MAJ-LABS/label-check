/**
 * Review the ingredient list, whichever input produced it (spec/product.md done-list 4, flow 3 step
 * 3, flow 5): how it was obtained, why the reading fell back if it did, the editable list, then
 * Check.
 */
import { useRouter } from 'expo-router';
import { Text } from 'react-native';

import { setIngredients, useCheckFlow } from '../../check';
import { useTheme } from '../../theme';
import { Button, IngredientEditor, RanOnBadge, Screen } from '../../ui';

export default function ReviewIngredientsRoute() {
  const theme = useTheme();
  const router = useRouter();
  const { reading } = useCheckFlow();
  const body = { color: theme.colors.text, fontSize: theme.type.body.size, lineHeight: theme.type.body.lineHeight };
  const muted = { ...body, color: theme.colors.textMuted };

  if (reading === null) {
    return (
      <Screen title="Check these ingredients">
        <Text style={body}>There&apos;s no ingredient list to review yet. Start a check from the home screen.</Text>
        <Button label="Go to home" onPress={() => router.replace('/')} />
      </Screen>
    );
  }

  const empty = reading.ingredients.length === 0;
  return (
    <Screen title="Check these ingredients">
      {reading.productName !== null ? (
        <Text style={[body, { fontWeight: '600' }]}>{reading.productName}</Text>
      ) : null}
      <RanOnBadge ranOn={reading.ranOn} />
      {reading.fallbackReason !== null ? <Text style={muted}>{reading.fallbackReason}</Text> : null}
      <Text style={muted}>Fix any name that was read wrongly, remove anything that isn&apos;t on the label, or add what&apos;s missing.</Text>
      <IngredientEditor
        ingredients={reading.ingredients}
        onChange={setIngredients}
        foundByTextSearch={reading.ranOn === 'text-search' ? [] : reading.foundByTextSearch}
      />
      {empty ? <Text style={body}>No ingredients to check. Add at least one from the label.</Text> : null}
      <Button label="Check" onPress={() => router.push('/result')} disabled={empty} />
    </Screen>
  );
}
