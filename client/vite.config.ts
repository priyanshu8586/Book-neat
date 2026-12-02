import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Third-party code changes rarely, so keeping it in its own files lets browsers cache it across releases.
        // The PDF and EPUB readers stay lazy-loaded (only fetched when someone opens a book).
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) return 'vendor-react'
          if (/node_modules\/@supabase\//.test(id)) return 'vendor-supabase'
          return undefined
        },
      },
    },
  },
})
