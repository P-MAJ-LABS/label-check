import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { IngredientEditor, tidyIngredients } from './IngredientEditor';

type State = { list: string[]; mine: string[] };

/** The editor with its list held the way the review screen holds it. */
function Harness({ initial, seen, found = [] }: { initial: string[]; seen: (s: State) => void; found?: string[] }) {
  const [state, setState] = useState<State>({ list: initial, mine: [] });
  const [addText, setAddText] = useState('');
  return (
    <IngredientEditor
      ingredients={state.list}
      addedByPerson={state.mine}
      foundByTextSearch={found}
      addText={addText}
      onAddTextChange={setAddText}
      onChange={(list, mine) => {
        seen({ list, mine });
        setState({ list, mine });
      }}
    />
  );
}

async function setup(initial: string[], found: string[] = []) {
  let latest: State = { list: initial, mine: [] };
  await render(<Harness initial={initial} found={found} seen={(s) => (latest = s)} />);
  return () => latest;
}

describe('IngredientEditor', () => {
  it('shows whether each name is recognised', async () => {
    await setup(['vitamin k', 'cellulose']);
    expect(screen.getByLabelText('Ingredient 1')).toHaveProp('value', 'vitamin k');
    expect(screen.getByText("In Label Check's list")).toBeTruthy();
    expect(screen.getByText("Not recognised — won't be checked")).toBeTruthy();
  });

  it('marks names a text search found, not the AI', async () => {
    await setup(['calcium', 'vitamin k'], ['vitamin k']);
    expect(screen.getByText("In Label Check's list · Found by text search (no AI)")).toBeTruthy();
    expect(screen.getAllByText("In Label Check's list")).toHaveLength(1);
  });

  it('re-normalises a fixed name with the rule table when the edit finishes, and marks it as yours', async () => {
    const state = await setup(['phytonadone', 'calcium']);
    const field = screen.getByLabelText('Ingredient 1');
    await fireEvent.changeText(field, 'Phytonadione 120 mcg');
    expect(state().list).toEqual(['Phytonadione 120 mcg', 'calcium']);
    await fireEvent(field, 'blur');
    expect(state()).toEqual({ list: ['vitamin k', 'calcium'], mine: ['vitamin k'] });
    expect(screen.getByLabelText('Ingredient 1')).toHaveProp('value', 'vitamin k');
    expect(screen.getByText("In Label Check's list · Added by you")).toBeTruthy();
    expect(screen.queryByText("Not recognised — won't be checked")).toBeNull();
  });

  it('drops a name made a duplicate, removes, and adds normalised as yours', async () => {
    const state = await setup(['vitamin k', 'calcium', 'gelatin']);
    await fireEvent.changeText(screen.getByLabelText('Ingredient 2'), 'Vitamin K1');
    await fireEvent(screen.getByLabelText('Ingredient 2'), 'submitEditing');
    expect(state().list).toEqual(['vitamin k', 'gelatin']);

    await fireEvent.press(screen.getByRole('button', { name: 'Remove gelatin' }));
    expect(state().list).toEqual(['vitamin k']);

    await fireEvent.changeText(screen.getByLabelText('Add an ingredient'), "St John's Wort extract (aerial parts) 300 mg");
    await fireEvent.press(screen.getByRole('button', { name: 'Add ingredient' }));
    expect(state()).toEqual({ list: ['vitamin k', "st. john's wort"], mine: ["st. john's wort"] });
    expect(screen.getByLabelText('Add an ingredient')).toHaveProp('value', '');
  });
});

describe('tidyIngredients', () => {
  it('re-normalises, drops blanks and duplicates, and includes a pending add as yours', () => {
    expect(tidyIngredients(['', '  ', 'Phytonadione', 'vitamin k', 'gelatin'], ['gelatin'], ' zinc ')).toEqual({
      ingredients: ['vitamin k', 'gelatin', 'zinc'],
      addedByPerson: ['gelatin', 'zinc'],
    });
    expect(tidyIngredients([''], [], '   ')).toEqual({ ingredients: [], addedByPerson: [] });
  });
});
