import { defineConfig } from 'vite'

// Relative asset paths keep reloads working on GitHub Pages under /<repository>/.
export default defineConfig({
  base: './',
  server: {
    port: 5173,
    strictPort: true
  },
  preview: {
    port: 4173,
    strictPort: true
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    minify: false,
    cssMinify: false,
    rollupOptions: {
      output: {
        entryFileNames: 'assets/app.js',
        chunkFileNames: 'assets/[name].js',
        assetFileNames: (asset) => {
          if (asset.names.some((name) => name.endsWith('.css'))) {
            return 'assets/app.css'
          }

          return 'assets/[name][extname]'
        }
      }
    }
  }
})
