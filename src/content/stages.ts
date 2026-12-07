import type { Point } from './shapes';

export type Rule = 'normal' | 'obstacles' | 'limited' | 'combo';

const fourObstacles: readonly Point[] = [[2, 2], [5, 2], [2, 5], [5, 5]];
const sixObstacles: readonly Point[] = [...fourObstacles, [3, 3], [4, 4]];

export const stages = [
  { goal: 1000, rules: ['normal'] },
  { goal: 1600, rules: ['normal'] },
  { goal: 2200, rules: ['normal', 'obstacles'] },
  { goal: 3000, rules: ['normal'] },
  { goal: 3800, rules: ['obstacles'] },
  { goal: 4600, rules: ['normal'] },
  { goal: 5600, rules: ['limited', 'combo'] },
  { goal: 6600, rules: ['normal'] },
  { goal: 7800, rules: ['normal'] },
  { goal: 9500, rules: ['combo'] },
] as const satisfies readonly { goal: number; rules: readonly Rule[] }[];

export const ruleNames: Record<Rule, string> = {
  normal: '通常', obstacles: '障害物', limited: '45手制限', combo: 'コンボ特化',
};

export function obstaclesFor(stage: number, rule: Rule): readonly Point[] {
  return rule === 'obstacles' ? (stage === 5 ? sixObstacles : fourObstacles) : [];
}

export const difficulties = [
  { name: 'Normal', rate: 100, shift: 0 },
  { name: 'Challenge 1', rate: 120, shift: 5 },
  { name: 'Challenge 2', rate: 145, shift: 10 },
  { name: 'Challenge 3', rate: 175, shift: 15 },
] as const;
