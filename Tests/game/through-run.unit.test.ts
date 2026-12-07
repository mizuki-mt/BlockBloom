import { expect, test } from 'vitest';
import { occupancy } from '../../src/game/board';
import { activeIds, activeTargets, advance, configureAbility, declineRescue, nextRules, place,
  selectReward, startRun, useActive, type Run } from '../../src/game/run';

function rank(state: Run) {
  const cells = state.board;
  let edge = 0;
  let isolated = 0;
  for (let i = 0; i < 64; i++) {
    const col = i % 8;
    const beside = [col > 0 ? cells[i - 1] : 2, col < 7 ? cells[i + 1] : 2, cells[i - 8] ?? 2, cells[i + 8] ?? 2];
    if (!cells[i]) {
      edge += beside.filter(Boolean).length;
      if (beside.every(Boolean)) isolated++;
    }
  }
  const phaseBonus = state.phase === 'won' || state.phase === 'reward' || state.phase === 'stage-clear' ? 100_000
    : state.phase === 'lost' || state.phase === 'unproved' ? -100_000 : state.phase === 'rescue' ? -10_000 : 0;
  return phaseBonus + state.score + state.combo * 10 - cells.filter(Boolean).length * 5 - 8 * edge - 30 * isolated;
}

function nextMove(state: Run) {
  let best = state;
  let bestRank = -Infinity;
  const bits = occupancy(state.board);
  for (const [slot, piece] of state.pieces.entries()) {
    if (!piece) continue;
    for (const move of piece.moves) {
      if (bits & move.mask) continue;
      const next = place(state, slot, move.x, move.y);
      if (next === state) continue;
      const value = rank(next);
      if (value > bestRank) {
        best = next;
        bestRank = value;
      }
    }
  }
  return best;
}

test.each([
  { seed: 5, character: 'CH01', routes: ['obstacles', 'combo'] },
  { seed: 9, character: 'CH02', routes: ['normal', 'limited'] },
] as const)('plays ten stages at the real targets ($character, seed $seed)', ({ seed, character, routes }) => {
  let state = startRun(seed, character);
  let hands = 0;
  const stamps: { stage: number; score: number; rule: string }[] = [];
  const chosen = [];
  while (hands < 1200) {
    if (state.phase === 'playing') {
      const next = nextMove(state);
      expect(next, `Stage ${state.stage}: no move after ${hands} placements`).not.toBe(state);
      state = next;
      hands++;
    } else if (state.phase === 'configure') {
      const choice = activeIds.find(id => id !== 'iris' && state.levels[id] && !state.recharge.includes(id));
      if (!choice || choice === 'iris') throw new Error('No recharge choice');
      state = configureAbility(state, choice);
    } else if (state.phase === 'rescue') {
      const next = activeIds.flatMap(id => activeTargets(id, id === 'iris' ? 1 : state.levels[id] ?? 0)
        .map(target => useActive(state, id, target))).find(candidate => candidate.phase === 'playing');
      state = next ?? declineRescue(state);
    } else if (state.phase === 'reward' || state.phase === 'stage-clear' || state.phase === 'won') {
      expect(state.score).toBeGreaterThanOrEqual(state.goal);
      if (stamps.at(-1)?.stage !== state.stage) stamps.push({ stage: state.stage, score: state.score, rule: state.rule });
      if (state.phase === 'won') break;
      if (state.phase === 'reward') {
        const priorities = ['SC01', 'SC03', 'CB01', 'SC02', 'SV03', 'OP03', 'DS04', 'CB03'] as const;
        const selected = priorities.find(id => state.rewards.includes(id)) ?? state.rewards[0];
        chosen.push(selected);
        state = selectReward(state, selected);
      } else {
        const route = state.stage === 2 ? routes[0] : state.stage === 6 ? routes[1] : nextRules(state)[0];
        state = advance(state, route);
      }
    } else break;
  }
  expect(state.phase, `Stage ${state.stage}, score ${state.score}, hands ${hands}`).toBe('won');
  expect(stamps.map(stamp => stamp.stage)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(stamps[2].rule).toBe(routes[0]);
  expect(stamps[6].rule).toBe(routes[1]);
  expect(chosen).toHaveLength(9);
  expect(state.banked + state.score).toBe(stamps.reduce((sum, stamp) => sum + stamp.score, 0));
  console.log(JSON.stringify({ seed, character: state.character, hands, collected: chosen, stages: stamps }));
}, 25_000);
