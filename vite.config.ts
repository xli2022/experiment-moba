import { defineConfig } from 'vitest/config';

// Pages supplies "/repo" for a project site and "" for a root or custom domain.
// Local preview serves the build under the same prefix as the published site.
const pagesPath = process.env.BASE_PATH ?? '/experiment-moba';
const base = pagesPath.endsWith('/') ? pagesPath : `${pagesPath}/`;

export default defineConfig(({ command, isPreview }) => ({
  base: command === 'build' || isPreview ? base : '/',
  server: { host: '127.0.0.1', port: 5174 },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 850,
    license: { fileName: 'third-party-licenses.md' },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 30000,
    tags: [{ name: 'simulation', description: 'Multi-minute match simulations' }],
  },
}));
