/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

interface ImportMetaEnv {
  readonly VITE_ACCESO?: "local";
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_TURNSTILE_CLAVE?: string;
  // cookies y medición (spec del hito 11, §6.1): sin los píxeles no hay aviso de cookies
  readonly VITE_PIXEL_META?: string;
  readonly VITE_PIXEL_TIKTOK?: string;
  readonly VITE_CF_ANALYTICS?: string;
}
