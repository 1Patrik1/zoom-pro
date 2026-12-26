import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const frontendRoot = fileURLToPath(new URL('.', import.meta.url));

function resolvePackage(pkgSubpath) {
  const local = path.join(frontendRoot, 'node_modules', pkgSubpath);
  if (fs.existsSync(local)) return local;
  const rootDir = path.resolve(frontendRoot, '../..');
  const hoisted = path.join(rootDir, 'node_modules', pkgSubpath);
  if (fs.existsSync(hoisted)) return hoisted;
  return local;
}

export default defineConfig({
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      { find: /^react$/, replacement: resolvePackage('react/index.js') },
      { find: /^react\/jsx-runtime$/, replacement: resolvePackage('react/jsx-runtime.js') },
      { find: /^react\/jsx-dev-runtime$/, replacement: resolvePackage('react/jsx-dev-runtime.js') },
      { find: /^react-dom$/, replacement: resolvePackage('react-dom/index.js') },
      { find: /^react-dom\/client$/, replacement: resolvePackage('react-dom/client.js') },
      { find: /^three$/, replacement: resolvePackage('three/build/three.module.js') },
      { find: /^lucide-react$/, replacement: resolvePackage('lucide-react/dist/esm/lucide-react.mjs') },
      { find: '@zoom-pro-root/Vzt3DViewer', replacement: fileURLToPath(new URL('../../src/components/Vzt3DViewer.tsx', import.meta.url)) },
      { find: '@zoom-pro-root/Collision3DViewer', replacement: fileURLToPath(new URL('../../src/components/Collision3DViewer.tsx', import.meta.url)) },
    ],
  },
  test: {
    environment: "jsdom",
    globals: true,
    fileParallelism: false
  },
  plugins: [react(), tailwindcss()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:5000',
        changeOrigin: true
      }
    }
  },
  preview: {
    host: '0.0.0.0',
    port: 4173
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    rollupOptions: {
      output: {
        // A function is accepted by both Rollup (Vite 5) and Rolldown (Vite 8).
        // Keep React and Lucide in stable chunks without the object form rejected by Rolldown.
        manualChunks(id) {
          if (/[\\/]node_modules[\\/]react(?:-dom)?(?:[\\/]|$)/.test(id)) return 'react';
          if (/[\\/]node_modules[\\/]lucide-react(?:[\\/]|$)/.test(id)) return 'lucide';
          if (/[\\/]node_modules[\\/](?:three|@react-three)(?:[\\/]|$)/.test(id)) return 'three';
          if (/[\\/]node_modules[\\/]pdfjs-dist(?:[\\/]|$)/.test(id)) return 'pdf';
          if (/[\\/]node_modules[\\/]dxf-parser(?:[\\/]|$)/.test(id)) return 'dxf';
          return undefined;
        }
      }
    }
  }
});
