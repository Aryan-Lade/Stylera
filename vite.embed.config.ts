import { defineConfig } from 'vite';
import { resolve } from 'path';

export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    outDir: 'public',
    lib: {
      entry: resolve(__dirname, 'src/business/stylera-embed.ts'),
      name: 'StyleraEmbed',
      formats: ['iife'],
      fileName: () => 'stylera-embed.js',
    },
  },
});
