import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves this repo at https://duksh.github.io/ficecal/
// Override with FICECAL_BASE=/ for local preview or another host.
export default defineConfig({
  base: process.env.FICECAL_BASE ?? '/ficecal/',
  plugins: [react()],
});
