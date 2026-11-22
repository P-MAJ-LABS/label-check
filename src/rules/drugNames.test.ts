import { drugKey } from './index';

describe('drugKey', () => {
  it.each([
    ['lithium carbonate', 'lithium'],
    ['Lithium Citrate', 'lithium'],
    ['dabigatran etexilate', 'dabigatran'],
    ['esomeprazole magnesium', 'esomeprazole'],
    ['levothyroxine sodium', 'levothyroxine'],
    ['metoprolol succinate', 'metoprolol'],
    ['doxycycline hyclate', 'doxycycline'],
    ['warfarin', 'warfarin'],
    ['insulin, regular, human', 'insulin, regular, human'],
  ])('%s → %s', (name, key) => expect(drugKey(name)).toBe(key));

  it('never strips the first word, so a salt-named ingredient keeps its identity', () => {
    expect(drugKey('potassium')).toBe('potassium');
    expect(drugKey('potassium chloride')).toBe('potassium');
    expect(drugKey('sodium')).toBe('sodium');
  });
});
