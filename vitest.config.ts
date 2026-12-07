import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['Tests/**/*.unit.test.ts'],
  },
});
