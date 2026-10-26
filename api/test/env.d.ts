declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    SETUPS: R2Bucket;
    LIMITE_IP: RateLimit;
    LIMITE_USUARIO: RateLimit;
    LIMITE_APODO: RateLimit;
    FIREBASE_PROYECTO: string;
    ORIGEN_APP: string;
    TURNSTILE_SECRETO?: string;
    DIARIO_INICIO: string;
    VAPID_PUBLICA?: string;
    VAPID_PRIVADA?: string;
    VAPID_SUJETO: string;
    TEST_MIGRATIONS: import("cloudflare:test").D1Migration[];
    MUESTRA_REAL: {
      filas: import("../src/catalogo").FilaSetup[];
      antes: Record<string, import("@app/nucleo").SetupAntes>;
      despues: Record<string, import("@app/nucleo").SetupDespues>;
    };
  }
}
