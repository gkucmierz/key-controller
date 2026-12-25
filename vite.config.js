import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const resolveOptionalSiblingAliases = () => {
  const candidates = [
    ['@gkucmierz/analytics', '../dice-roll-app/node_modules/@gkucmierz/analytics/dist/analytics.js']
  ];
  const aliases = [];
  for (const [find, relPath] of candidates) {
    const target = path.resolve(__dirname, relPath);
    if (fs.existsSync(target)) {
      aliases.push({ find, replacement: target });
    }
  }
  return aliases;
};

export default defineConfig({
  root: __dirname,
  publicDir: path.resolve(__dirname, 'public'),
  resolve: {
    alias: resolveOptionalSiblingAliases()
  },
  build: {
    outDir: path.resolve(__dirname, 'dist-app'),
    emptyOutDir: true,
    sourcemap: false
  },
  server: {
    host: '127.0.0.1',
    port: 39390,
    strictPort: true
  },
  preview: {
    host: '127.0.0.1',
    port: 39390,
    strictPort: true
  }
});
