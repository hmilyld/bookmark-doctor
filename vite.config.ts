import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import manifest from './manifest.json' with { type: 'json' };
import pkg from './package.json' with { type: 'json' };

/**
 * manifest 放在项目根目录，由插件写进 dist，版本号取自 package.json。
 * 这样版本只有一个来源，也不依赖 public 目录的复制时机。
 */
function emitManifest(): Plugin {
  return {
    name: 'emit-manifest',
    generateBundle() {
      const { manifest_version, name, ...rest } = manifest;
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: `${JSON.stringify({ manifest_version, name, version: pkg.version, ...rest }, null, 2)}\n`,
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), emitManifest()],
  build: {
    target: 'es2022',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        app: 'app.html',
        background: 'src/background.ts',
      },
      output: {
        entryFileNames: '[name].js',
        chunkFileNames: 'chunks/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash][extname]',
      },
    },
  },
});
