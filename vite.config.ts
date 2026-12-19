import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Relative base path ('./') works seamlessly on both:
// - GitHub Pages project subpath (e.g. vishar0.github.io/dash/)
// - Custom root domain (e.g. vish-da.sh/)
export default defineConfig({
  base: './',
  plugins: [react()],
});
