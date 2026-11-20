/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",       // la app avisa «Hay una versión nueva» y el usuario decide
      injectRegister: false,        // se registra desde React (sin script en línea: CSP)
      manifest: {
        name: "¿Le ganas al azar?",
        short_name: "Le ganas al azar",
        description: "Entrena tu criterio de trader con setups reales y compáralo con el azar.",
        lang: "es",
        theme_color: "#0d0c0a",      // el suelo oscuro de DESIGN.md
        background_color: "#0d0c0a",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,json}"],
        // de las fuentes, solo el subconjunto latino: el vietnamita y el latin-ext (≈70 kB) los pide el navegador por
        // unicode-range solo si un texto los necesita, y no hace falta bajarlos en cada instalación
        globIgnores: ["**/*-vietnamese-*.woff2", "**/*-latin-ext-*.woff2"],
        navigateFallback: "/index.html",
        // La API y el acceso de Firebase (/__/auth/*, reenviado por el Worker) nunca pasan por el service worker.
        navigateFallbackDenylist: [/^\/api\//, /^\/__\//],
        // los avisos del reto diario (hito 6): sus manejadores «push» y «notificationclick», en public/sw-push.js
        importScripts: ["sw-push.js"],
      },
    }),
  ],
  // Las fuentes nunca se incrustan como data: (la CSP solo permite font-src 'self'); lo demás, como Vite decida.
  build: { assetsInlineLimit: (archivo) => (/\.woff2?$/.test(archivo) ? false : undefined) },
  server: { port: 5173, proxy: { "/api": "http://localhost:8787" } },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/preparar.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
