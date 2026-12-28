// Fourni : la configuration du Worker.
import { bindings, defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "nettoyeur",
    compatibilityDate: "2026-12-01",
    entrypoint: "worker.ts",
    env: {
      PARAMETRES_SUIVIS: bindings.text("utm_source,utm_medium,utm_campaign,fbclid,gclid"),
      JOURNAL_URL: bindings.text(""),
    },
  },
});
