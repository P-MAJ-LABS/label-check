import { fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';

import { IngredientEditor } from './IngredientEditor';

/** The editor with its list held the way the review screen holds it. */
function Harness({ initial, seen }: { initial: string[]; seen: (list: string[]) => void }) {
  const [list, setList] = useState(initial);
  return (
    <IngredientEditor
      ingredients={list}
      onChange={(next) => {
        seen(next);
        setList(next);
      }}
    />
  );
}

async function setup(initial: string[]) {
  let latest = initial;
  await render(<Harness initial={initial} seen={(l) => (latest = l)} />);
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
    await render(<IngredientEditor ingredients={['calcium', 'vitamin k']} onChange={jest.fn()} foundByTextSearch={['vitamin k']} />);
    expect(screen.getByText("In Label Check's list · Found by text search (no AI)")).toBeTruthy();
    expect(screen.getAllByText("In Label Check's list")).toHaveLength(1);
  });

  it('re-normalises a fixed name with the rule table when the edit finishes', async () => {
    const list = await setup(['phytonadone', 'calcium']);
    expect(screen.getAllByText("Not recognised — won't be checked")).toHaveLength(1);
    const field = screen.getByLabelText('Ingredient 1');
    await fireEvent.changeText(field, 'Phytonadione 120 mcg');
    expect(list()).toEqual(['Phytonadione 120 mcg', 'calcium']);
    await fireEvent(field, 'blur');
    expect(list()).toEqual(['vitamin k', 'calcium']);
    expect(screen.getByLabelText('Ingredient 1')).toHaveProp('value', 'vitamin k');
    expect(screen.queryByText("Not recognised — won't be checked")).toBeNull();
  });

  it('drops a name emptied or made a duplicate, removes, and adds normalised', async () => {
    const list = await setup(['vitamin k', 'calcium', 'gelatin']);
    await fireEvent.changeText(screen.getByLabelText('Ingredient 2'), 'Vitamin K1');
    await fireEvent(screen.getByLabelText('Ingredient 2'), 'submitEditing');
    expect(list()).toEqual(['vitamin k', 'gelatin']);

    await fireEvent.press(screen.getByRole('button', { name: 'Remove gelatin' }));
    expect(list()).toEqual(['vitamin k']);

    await fireEvent.changeText(screen.getByLabelText('Add an ingredient'), "St John's Wort extract (aerial parts) 300 mg");
    await fireEvent.press(screen.getByRole('button', { name: 'Add ingredient' }));
    expect(list()).toEqual(['vitamin k', "st. john's wort"]);
    expect(screen.getByLabelText('Add an ingredient')).toHaveProp('value', '');
  });
});
