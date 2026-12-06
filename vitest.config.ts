import { configDefaults, defineConfig } from 'vitest/config';
import { resolve } from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(__dirname, 'shared'),
    },
  },
  test: {
    environment: 'node',
    // the data-wide checks compose every degree with every college
    testTimeout: 120000,
    include: ['src/**/*.test.ts', 'shared/**/*.test.ts', 'scripts/**/*.test.ts'],
    // the old build is kept for reference until the final cleanup; never test it
    exclude: [...configDefaults.exclude, 'backup/**', 'legacy/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      include: ['src/lib/**/*.ts', 'shared/*.ts'],
      exclude: ['**/*.test.ts', '**/*.d.ts', 'backup/**', 'legacy/**'],
    },
  },
});
