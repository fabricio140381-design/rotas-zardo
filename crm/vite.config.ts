import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base relativa: o build funciona em qualquer pasta (ex.: GitHub Pages em /rotas-zardo/crm/)
export default defineConfig({
  plugins: [react()],
  base: './',
});
