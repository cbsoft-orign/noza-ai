import path from 'node:path'
import { createRequire } from 'node:module'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv } from 'vite'

const require = createRequire(import.meta.url)
const reactDir = path.dirname(require.resolve('react/package.json'))
const reactDomDir = path.dirname(require.resolve('react-dom/package.json'))
const routerDir = path.dirname(require.resolve('react-router-dom/package.json'))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  const backendUrl = env.NEXT_PUBLIC_BACKEND_URL || env.VITE_API_URL || 'http://127.0.0.1:3001'

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom', 'react-router-dom'],
      alias: {
        react: reactDir,
        'react-dom': reactDomDir,
        'react-router-dom': routerDir,
      },
    },
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'react-router-dom', 'jspdf'],
    },
    define: {
      'process.env.NEXT_PUBLIC_BACKEND_URL': JSON.stringify(
        env.NEXT_PUBLIC_BACKEND_URL || env.VITE_API_URL || ''
      ),
    },
    server: {
      host: '0.0.0.0',
      port: 3000,
      allowedHosts: true,
      hmr: false,
      headers: {
        'Cache-Control': 'no-store',
      },
      proxy: {
        '/api': {
          target: backendUrl,
          changeOrigin: true,
        },
      },
    },
  }
})
