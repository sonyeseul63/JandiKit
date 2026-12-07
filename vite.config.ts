/// <reference types="vitest/config" />
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '^/__jandikit-github/[A-Za-z0-9-]{1,39}(/[0-9]{4})?$': {
        target: 'https://github.com',
        changeOrigin: true,
        rewrite: (path) => {
          const [, , login, year] = path.split('/')
          const calendar = `/users/${login}/contributions`
          return year ? `${calendar}?from=${year}-01-01&to=${year}-12-31` : calendar
        },
        headers: { 'accept-language': 'en-US,en;q=0.9' },
        configure(proxy) {
          proxy.on('proxyRes', (response) => {
            response.headers['content-type'] = 'text/plain; charset=utf-8'
            response.headers['x-content-type-options'] = 'nosniff'
          })
          proxy.on('proxyReq', (request) => {
            request.removeHeader('cookie')
            request.removeHeader('authorization')
          })
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
})
