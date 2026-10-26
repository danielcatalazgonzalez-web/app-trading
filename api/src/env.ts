export interface Env {
  DB: D1Database;
  SETUPS: R2Bucket;
  LIMITE_IP: RateLimit;
  LIMITE_USUARIO: RateLimit;
  LIMITE_APODO: RateLimit;      // «¿está libre?» mientras se escribe el apodo: 30 por minuto y usuario
  FIREBASE_PROYECTO: string;
  ORIGEN_APP: string;
  TURNSTILE_SECRETO?: string;   // secreto de Cloudflare; solo en producción
  DIARIO_INICIO: string;        // "YYYY-MM-DD" del reto diario #1 (en local, una fecha fija; al publicar, la del lanzamiento)
  VAPID_PUBLICA?: string;       // clave pública de los avisos (punto P-256 sin comprimir, base64url)
  VAPID_PRIVADA?: string;       // su «d»; secreto: en local, api/.dev.vars (npm run claves-push); en producción, secreto del Worker
  VAPID_SUJETO: string;         // contacto para los servicios push («mailto:…»)
  SIN_CACHE_RANKINGS?: string;  // «1» en las pruebas: los rankings no pasan por la caché del Worker
}
