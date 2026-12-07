export function randomStream(seed: number) {
  let state = seed >>> 0;
  return {
    get state() { return state; },
    next() {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 2 ** 32;
    },
  };
}
