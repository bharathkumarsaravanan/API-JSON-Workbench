import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { crx } from '@crxjs/vite-plugin';
import manifest from './manifest.json' with { type: 'json' };

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    tailwindcss(),
    crx({
      manifest,
      contentScripts: {
        standaloneFiles: [
          'src/injected/interceptor.ts',
          'src/content/bridge.ts',
        ],
      },
    }),
  ],
  build: {
    outDir: mode === 'devbuild' ? 'dist-dev' : 'dist',
  },
}));
