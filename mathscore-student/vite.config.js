import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
const rawApiUrl = process.env.VITE_API_URL || '';
const cleanApiUrl = (rawApiUrl && !rawApiUrl.includes('railway.app')) ? rawApiUrl : '';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    'import.meta.env.VITE_API_URL': JSON.stringify(cleanApiUrl),
    'process.env.VITE_API_URL': JSON.stringify(cleanApiUrl)
  },
  server: {
    port: 5174
  }
})
