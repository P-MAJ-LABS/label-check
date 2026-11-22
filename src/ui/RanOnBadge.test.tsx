import { render, screen } from '@testing-library/react-native';

import type { RanOn } from '../types';
import { RanOnBadge } from './RanOnBadge';

describe('RanOnBadge', () => {
  it.each<[RanOn, string]>([
    ['on-device', 'Read on this phone'],
    ['cloud', "Read in Google's cloud"],
    ['text-search', 'Matched by text search (no AI)'],
    ['label-database', 'From NIH label database'],
  ])('says where %s ran: "%s"', async (ranOn, words) => {
    await render(<RanOnBadge ranOn={ranOn} />);
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByLabelText(words)).toBeTruthy();
  });
});
