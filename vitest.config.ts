import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC (not esbuild) so decorator metadata is emitted, as in the build.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    globals: true,
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: ['src/main.ts', 'src/telemetry.ts', 'src/**/*.module.ts'],
      reporter: ['text', 'lcov', 'html'],
      thresholds: {
        'src/modules/boards/domain/**/*.ts': { lines: 90, branches: 85 },
        'src/modules/boards/infrastructure/http/**/*.ts': { lines: 90, branches: 85 },
      },
    },
    projects: [
      {
        extends: true,
        test: { name: 'unit', include: ['test/unit/**/*.spec.ts'] },
      },
      {
        extends: true,
        test: {
          name: 'e2e',
          include: ['test/e2e/**/*.e2e-spec.ts'],
          // Downloads mongod once before the files run in parallel (F-receta-34).
          globalSetup: ['test/e2e/support/mongod-binary.ts'],
          testTimeout: 60_000,
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
