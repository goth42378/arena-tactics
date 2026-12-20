import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

export default defineConfig({
  root: __dirname,
  plugins: [react()],
  resolve: {
    alias: {
      '@arena/shared': path.resolve(repoRoot, 'packages/shared/src/index.ts'),
      '@arena/content': path.resolve(repoRoot, 'packages/content/src/index.ts'),
      '@arena/combat-engine': path.resolve(repoRoot, 'packages/combat-engine/src/index.ts'),
      '@arena/economy-engine': path.resolve(repoRoot, 'packages/economy-engine/src/index.ts'),
      '@arena/game-core': path.resolve(repoRoot, 'packages/game-core/src/index.ts'),
      '@arena/ai-sdk': path.resolve(repoRoot, 'packages/ai-sdk/src/index.ts'),
      '@arena/bots': path.resolve(repoRoot, 'packages/bots/src/index.ts'),
      '@arena/replay': path.resolve(repoRoot, 'packages/replay/src/index.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: path.resolve(__dirname, 'dist'),
    emptyOutDir: true,
    sourcemap: false,
  },
});
