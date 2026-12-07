import { expect, test } from 'vitest';
import { placeOnEmptyCell } from './site/placement';

test('a free cell accepts a placement and awards points', () => {
  const expectedPoints = process.env.BLOCK_BLOOM_EXPECT_FAILURE === 'unit' ? 11 : 10;
  expect(placeOnEmptyCell(false)).toEqual({ placed: true, points: expectedPoints });
});

test('an occupied cell rejects a placement', () => {
  expect(placeOnEmptyCell(true)).toEqual({ placed: false, points: 0 });
});
