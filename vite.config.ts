/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    // App shell is cached for offline use. Route files are never cached.
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['manifest.webmanifest', '_headers'],
      manifest: {
        name: 'ECDIS Route Converter',
        short_name: 'ECDIS Convert',
        start_url: '/',
        display: 'standalone',
        background_color: '#FAFAF7',
        theme_color: '#FAFAF7',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        runtimeCaching: [],
      },
    }),
  ],
  // node environment: src/core must stay DOM-free; worker code is node-testable.
  test: {
    environment: 'node',
    passWithNoTests: true,
    include: ['src/**/*.test.ts'],
  },
  worker: {
    format: 'es',
  },
});
