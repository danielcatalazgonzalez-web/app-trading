/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/**
 * Las tres fuentes de la primera pantalla (Instrument Serif y su cursiva, la marca y los titulares; Archivo, el texto),
 * solo latinas, precargadas desde el HTML: sin esto el navegador no las pide hasta que React ya ha pintado y el titular
 * cambia de letra a destiempo (brief de calidad, LCP en el móvil).
 */
function precargarFuentes(): Plugin {
  const PRIMERAS = /^assets\/(?:instrument-serif-latin-400-(?:normal|italic)|archivo-latin-wght-normal)-[\w-]+\.woff2$/;
  return {
    name: "precargar-fuentes",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (_html, { bundle }) => Object.keys(bundle ?? {}).filter((f) => PRIMERAS.test(f)).sort().map((f) => ({
        tag: "link", injectTo: "head-prepend" as const,
        attrs: { rel: "preload", href: `/${f}`, as: "font", type: "font/woff2", crossorigin: "" },
      })),
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    precargarFuentes(),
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
      // los iconos del manifiesto ya los recoge globPatterns: sin esto, cada uno entraba dos veces en el precache
      includeManifestIcons: false,
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,svg,png,ico,json}"],
        // de las fuentes, solo el subconjunto latino: el vietnamita y el latin-ext (≈70 kB) los pide el navegador por
        // unicode-range solo si un texto los necesita, y no hace falta bajarlos en cada instalación. Tampoco los iconos que
        // solo pide el sistema al instalar o añadir a la pantalla de inicio (nunca sin conexión).
        globIgnores: ["**/*-vietnamese-*.woff2", "**/*-latin-ext-*.woff2", "**/pwa-64x64.png", "**/apple-touch-icon-*.png"],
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
