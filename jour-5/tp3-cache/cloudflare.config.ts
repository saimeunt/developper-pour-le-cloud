// Fourni : la configuration du Worker et de ses données.
import { bindings, defineConfig, triggers } from "cf/config";

/** Identifiant de la base en local : aucun compte Cloudflare n'est utilisé. */
export const BASE_LOCALE = "00000000-0000-4000-8000-000000000000";

export default defineConfig({
  worker: {
    name: "liens-peripherie",
    compatibilityDate: "2026-12-01",
    entrypoint: "worker.ts",
    // Chaque nuit à 3 h (UTC), la plateforme appelle « scheduled ».
    triggers: [triggers.scheduled({ schedule: "0 3 * * *" })],
    env: {
      CACHE_EN_PANNE: bindings.text("non"),
      DB: bindings.d1({ name: "liens", id: BASE_LOCALE }),
      KV: bindings.kv({ id: "cache" }),
      SAUVEGARDES: bindings.r2({ name: "sauvegardes" }),
    },
  },
});
