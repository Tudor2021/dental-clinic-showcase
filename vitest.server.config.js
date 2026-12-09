import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['server/tests/**/*.test.js'],
    // Points DATABASE_URL at TEST_DATABASE_URL and refuses non-local databases
    setupFiles: ['server/tests/setup.js'],
    // Run test files sequentially: they share (and wipe) one database
    fileParallelism: false,
    coverage: {
      include: ['server/**/*.js'],
      exclude: ['server/tests/**'],
    },
  },
});
