import { defineConfig } from 'vitest/config';

// Start tests with `npm test` (scripts/vitest.mjs), which also works when a tool launches it
// from a lowercase Windows drive letter.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Half the cores: with one worker per core, the battle-heavy property tests starved each other
    // on a laptop also running the IDE and a browser (134 s and a timeout, against 49 s with half; Dec 3).
    maxWorkers: '50%',
  },
});
