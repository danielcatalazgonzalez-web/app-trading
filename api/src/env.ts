export interface Env {
  DB: D1Database;
  SETUPS: R2Bucket;
  LIMITE_IP: RateLimit;
  LIMITE_USUARIO: RateLimit;
  FIREBASE_PROYECTO: string;
  ORIGEN_APP: string;
  TURNSTILE_SECRETO?: string;   // secreto de Cloudflare; solo en producción
}
