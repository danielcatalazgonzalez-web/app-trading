import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig(async () => {
  const migraciones = await readD1Migrations(path.join(import.meta.dirname, "migraciones"));
  return {
    plugins: [
      cloudflareTest({
        wrangler: { configPath: "./wrangler.jsonc" },
        miniflare: {
          bindings: {
            TEST_MIGRATIONS: migraciones,
            // un par VAPID SOLO PARA LAS PRUEBAS (generado una vez; nunca se usa fuera de ellas)
            VAPID_PUBLICA: "BDhaN2qY4Ut7Tdx_BKiCENYz9BD9xELsLtYZA-xD1uPufUyIfTHGFklbeh1-XvRuptYfqO9H16J8fPY_ZJEWfls",
            VAPID_PRIVADA: "kZOOr_lAW48Q321y9QaLaJS0hzZxYcyqyOpGmdKmJgo",
            SIN_CACHE_RANKINGS: "1",   // cada prueba ve las listas recién leídas (la caché tiene su propia prueba)
          },
        },
      }),
    ],
    test: {
      include: ["test/**/*.test.ts"],
      setupFiles: ["./test/aplicar-migraciones.ts"],
      // las pruebas que mueven muchas filas (mantenimiento, carreras, integridad) pasan de 5 s con la máquina cargada
      testTimeout: 30_000,
    },
  };
});
