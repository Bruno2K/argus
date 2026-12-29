import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 18128,
    strictPort: true,
    proxy: { '/api': 'http://127.0.0.1:3100' },
  },
  build: {
    rollupOptions: mode === 'preview' ? { output: { inlineDynamicImports: true } } : {},
    assetsInlineLimit: mode === 'preview' ? 1000000 : 4096,
    outDir: mode === 'preview' ? 'dist-preview' : 'dist',
  },
}))
