import { applyD1Migrations } from "cloudflare:test";
import { env } from "cloudflare:workers";

// Solo aplica las migraciones que falten, así que puede ejecutarse varias veces.
await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
