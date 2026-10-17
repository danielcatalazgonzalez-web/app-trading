export interface Env {
  DB: D1Database;
  SETUPS: R2Bucket;
  LIMITE_IP: RateLimit;
  LIMITE_USUARIO: RateLimit;
  FIREBASE_PROYECTO: string;
  ORIGEN_APP: string;
  TURNSTILE_SECRETO?: string;   // secreto de Cloudflare; solo en producción
  DIARIO_INICIO: string;        // "YYYY-MM-DD" del reto diario #1 (en local, una fecha fija; al publicar, la del lanzamiento)
}
