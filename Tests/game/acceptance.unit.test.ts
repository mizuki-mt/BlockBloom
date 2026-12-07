import { expect, test } from 'vitest';
import { abilityIds, lockedIds, rarityOf } from '../../src/content/abilities';
import { characterIds, characters } from '../../src/content/characters';
import { shapes } from '../../src/content/shapes';
import { drawRewards } from '../../src/game/abilities';
import { startRun } from '../../src/game/run';
import { checkpoint, newProfile } from '../../src/persistence/save';

test('all characters start with their fixed innate and exactly one level-one shared-pool ability', () => {
  expect(characterIds).toHaveLength(5);
  for (const character of characterIds) {
    const run = startRun(2026, character);
    expect(run.levels).toEqual({ [characters[character].initial]: 1 });
    expect(abilityIds).toContain(characters[character].initial);
  }
});

test('new profiles unlock difficulty only after winning and never grant persistent stat bonuses', () => {
  const profile = newProfile();
  expect(startRun(1, 'CH01', profile.highest).difficulty).toBe(0);
  const loss = checkpoint(profile, { ...startRun(1), phase: 'lost', stage: 4 });
  expect(loss.highest).toBe(0);
  const win = checkpoint(profile, { ...startRun(1), phase: 'won', stage: 10 });
  expect(win.highest).toBe(1);
  expect(win).not.toHaveProperty('attack');
  expect(win).not.toHaveProperty('power');
});

test('reward offers contain three distinct legal ids, favor upgrades, and respect rarity bands', () => {
  const levels = { SC01: 1, CB01: 3 } as const;
  for (let seed = 0; seed < 250; seed++) {
    const result = drawRewards(levels, seed * 101, 'CH01', 8, true, []);
    expect(result.choices).toHaveLength(3);
    expect(new Set(result.choices).size).toBe(3);
    expect(result.choices.every(id => abilityIds.includes(id))).toBe(true);
    expect(result.choices).not.toContain('CB01');
    expect(result.choices.some(id => id === 'SC01')).toBe(true);
    expect(result.choices.every(id => !lockedIds.includes(id))).toBe(true);
    expect(result.choices.every(id => ['C', 'R', 'E'].includes(rarityOf(id)))).toBe(true);
  }
});

test('catalog shapes all have legal placements and piece ids are unique', () => {
  expect(new Set(shapes.map(shape => shape.id)).size).toBe(shapes.length);
  for (const shape of shapes) {
    expect(shape.moves.length).toBeGreaterThan(0);
    expect(shape.cells.length).toBeGreaterThan(0);
  }
});
