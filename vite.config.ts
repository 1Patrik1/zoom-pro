import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Catalog UI is shared with apps/frontend; keep one React runtime per app.
  resolve: { dedupe: ['react', 'react-dom', 'three'] },
  server: {
    host: '0.0.0.0',
    port: 3000,
  },
});
