import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { MedSearch, SEARCH_DEBOUNCE_MS } from './MedSearch';

async function typeName(text: string) {
  await fireEvent.changeText(screen.getByLabelText('Medication name'), text);
  await act(async () => {
    jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
  });
}

describe('MedSearch', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('suggests from the bundled list once typing settles, and picks a generic', async () => {
    const onPick = jest.fn();
    await render(<MedSearch onPick={onPick} />);
    await fireEvent.changeText(screen.getByLabelText('Medication name'), 'warf');
    expect(screen.queryByRole('button', { name: 'warfarin' })).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
    });
    await fireEvent.press(screen.getByRole('button', { name: 'warfarin' }));
    expect(onPick).toHaveBeenCalledWith({ displayName: 'warfarin', rxcui: expect.any(String), ingredients: ['warfarin'] });
    expect(screen.getByLabelText('Medication name')).toHaveProp('value', '');
  });

  it('shows a brand as "Brand (generic)" and picks it with its ingredients', async () => {
    const onPick = jest.fn();
    await render(<MedSearch onPick={onPick} />);
    await typeName('Lanox');
    await fireEvent.press(screen.getByRole('button', { name: 'Lanoxin (digoxin)' }));
    expect(onPick).toHaveBeenCalledWith({ displayName: 'Lanoxin (digoxin)', rxcui: expect.any(String), ingredients: ['digoxin'] });
  });

  it('offers to save a name that is not in the list, with no rxcui and no ingredients', async () => {
    const onPick = jest.fn();
    await render(<MedSearch onPick={onPick} />);
    await typeName('  zzqx ');
    expect(screen.getByText(/can't be checked/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Save as not recognised' }));
    expect(onPick).toHaveBeenCalledWith({ displayName: 'zzqx', rxcui: null, ingredients: [] });
  });

  it('asks for at least 3 letters before offering to save an unrecognised name', async () => {
    const onPick = jest.fn();
    await render(<MedSearch onPick={onPick} />);
    await typeName('zq');
    expect(screen.getByText(/at least 3 letters/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save as not recognised' })).toBeNull();
    await typeName('zq-9');
    expect(screen.queryByRole('button', { name: 'Save as not recognised' })).toBeNull();
    await typeName('zqx');
    expect(screen.getByRole('button', { name: 'Save as not recognised' })).toBeTruthy();
  });

  it('does not offer "not recognised" while there are suggestions or nothing typed', async () => {
    await render(<MedSearch onPick={jest.fn()} />);
    expect(screen.queryByRole('button', { name: 'Save as not recognised' })).toBeNull();
    await typeName('warf');
    expect(screen.queryByRole('button', { name: 'Save as not recognised' })).toBeNull();
  });

  it('in quick check offers to use, not save, a name that is not in the list', async () => {
    const onPick = jest.fn();
    await render(<MedSearch onPick={onPick} unrecognised="use" />);
    await typeName('zq');
    expect(screen.getByText("Type at least 3 letters to use a name that isn't in the list.")).toBeTruthy();
    await typeName('zzqx');
    expect(
      screen.getByText(`"zzqx" is not in Label Check's medication list. You can still use it for this check, but it can't be checked against the list.`),
    ).toBeTruthy();
    expect(screen.queryByText(/save/i)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Use it anyway' }));
    expect(onPick).toHaveBeenCalledWith({ displayName: 'zzqx', rxcui: null, ingredients: [] });
  });
});
