import { expect, test } from 'vitest';
import { abilityIds, lockedIds, rarityOf } from '../../src/content/abilities';
import { characterIds, characters } from '../../src/content/characters';
import { drawRewards } from '../../src/game/abilities';
import { configureAbility, advance, startRun, useActive, place } from '../../src/game/run';
import { checkpoint, newProfile } from '../../src/persistence/save';
import { shapes } from '../../src/content/shapes';

test('matches the production catalog and keeps achievement abilities out of a new reward pool', () => {
  expect(characterIds).toHaveLength(5);
  expect(abilityIds).toHaveLength(30);
  expect(['C', 'R', 'E'].map(rarity => abilityIds.filter(id => rarityOf(id) === rarity).length)).toEqual([14, 10, 6]);
  for (const character of characterIds) {
    expect(startRun(19, character).levels).toEqual({ [characters[character].initial]: 1 });
    for (let seed = 0; seed < 100; seed++) {
      const result = drawRewards({}, seed * 997, character, 5, true, []);
      expect(result.choices.every(id => !lockedIds.some(locked => locked === id))).toBe(true);
    }
  }
});

test('recharge uses two distinct manual abilities and keeps the Iris charge separate', () => {
  const initial = { ...startRun(5, 'CH04'), phase: 'stage-clear',
    levels: { OP01: 1, SV02: 1, OP05: 3 } } as const;
  const next = advance(initial, 'normal');
  expect(next.phase).toBe('configure');
  const picked = configureAbility(next, 'OP01');
  expect(configureAbility(picked, 'OP01')).toBe(picked);
  const ready = configureAbility(picked, 'SV02');
  expect(ready.phase).toBe('playing');
  expect(ready.active).toMatchObject({ OP01: 4, SV02: 2, iris: 1 });
});

test('rewinds the actual placement exactly once without restoring its consumed charge', () => {
  const initial = { ...startRun(5), pieces: [shapes[0], shapes[0], shapes[0]], levels: { SV04: 3 },
    active: { SV04: 1, freeRotate: false } };
  const placed = place(initial, 0, 0, 0);
  expect(placed.score).toBe(10);
  const rewound = useActive(placed, 'SV04', -1);
  expect(rewound.board).toEqual(initial.board);
  expect(rewound.pieces).toEqual(initial.pieces);
  expect(rewound.score).toBe(0);
  expect(rewound.rewindPending).toBe(true);
  expect(rewound.active.SV04).toBe(0);
  expect(useActive(rewound, 'SV04', -1)).toBe(rewound);
});

test('commits unlocks and records a result once, after a stage checkpoint', () => {
  const profile = newProfile();
  const run = { ...startRun(4), phase: 'stage-clear', largePlaced: 20, clearedCross: true } as const;
  const first = checkpoint(profile, run);
  expect(first.unlocked).toEqual(['DS03', 'OP04']);
  expect(checkpoint(first, run).large).toBe(20);
  const won = { ...run, phase: 'won', stage: 10 } as const;
  const result = checkpoint(first, won);
  expect(result.history).toHaveLength(1);
  expect(result.highest).toBe(1);
  expect(checkpoint(result, won)).toBe(result);
  expect(startRun(5, 'CH01', 1).goal).toBe(1200);
});
