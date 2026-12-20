import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@arena/shared': path.resolve(__dirname, 'packages/shared/src/index.ts'),
      '@arena/content': path.resolve(__dirname, 'packages/content/src/index.ts'),
      '@arena/combat-engine': path.resolve(__dirname, 'packages/combat-engine/src/index.ts'),
      '@arena/economy-engine': path.resolve(__dirname, 'packages/economy-engine/src/index.ts'),
      '@arena/game-core': path.resolve(__dirname, 'packages/game-core/src/index.ts'),
      '@arena/ai-sdk': path.resolve(__dirname, 'packages/ai-sdk/src/index.ts'),
      '@arena/bots': path.resolve(__dirname, 'packages/bots/src/index.ts'),
      '@arena/replay': path.resolve(__dirname, 'packages/replay/src/index.ts'),
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 60000,
  },
});
