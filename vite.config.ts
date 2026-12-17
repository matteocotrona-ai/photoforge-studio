import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // percorsi relativi: la build funziona anche servita da una sottocartella (es. la pagina pubblicata)
  base: './',
  plugins: [react(), tailwindcss()],
  server: { port: 5173, open: false },
  optimizeDeps: {
    exclude: ['@imgly/background-removal'],
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
        },
      },
    },
  },
  worker: { format: 'es' },
});
