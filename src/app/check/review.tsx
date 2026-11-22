/**
 * Review the ingredient list, whichever input produced it (spec/product.md done-list 4, flow 3 step
 * 3, flow 5): how it was obtained, why the reading fell back if it did, the editable list, then
 * Check. Check uses the list as it stands on screen: an edit that never lost focus and a name
 * still in the add field both count, and blank names are dropped.
 */
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { NOTHING_TO_CHECK, setIngredients, useCheckFlow } from '../../check';
import { useTheme } from '../../theme';
import { Button, IngredientEditor, RanOnBadge, Screen, tidyIngredients } from '../../ui';

export default function ReviewIngredientsRoute() {
  const theme = useTheme();
  const router = useRouter();
  const { reading } = useCheckFlow();
  const [addText, setAddText] = useState('');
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

  const final = tidyIngredients(reading.ingredients, reading.addedByPerson, addText);
  const empty = final.ingredients.length === 0;
  const check = () => {
    setIngredients(final.ingredients, final.addedByPerson);
    setAddText('');
    router.push('/result');
  };
  return (
    <Screen title="Check these ingredients">
      {reading.productName !== null ? <Text style={[body, { fontWeight: '600' }]}>{reading.productName}</Text> : null}
      <RanOnBadge ranOn={reading.ranOn} />
      {reading.fallbackReason !== null ? <Text style={muted}>{reading.fallbackReason}</Text> : null}
      <Text style={muted}>
        Fix any name that was read wrongly, remove anything that isn&apos;t on the label, or add what&apos;s missing.
      </Text>
      <IngredientEditor
        ingredients={reading.ingredients}
        addedByPerson={reading.addedByPerson}
        onChange={setIngredients}
        foundByTextSearch={reading.ranOn === 'text-search' ? [] : reading.foundByTextSearch}
        addText={addText}
        onAddTextChange={setAddText}
      />
      {empty ? <Text style={body}>{NOTHING_TO_CHECK}</Text> : null}
      <Button label="Check" onPress={check} disabled={empty} />
    </Screen>
  );
}
