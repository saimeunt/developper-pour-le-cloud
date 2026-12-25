/**
 * Fourni : applique à une base les migrations qu'elle n'a pas encore reçues, dans l'ordre des noms de fichiers.
 *
 *   node migrer.ts <base> [dossier]
 *
 * Chaque fichier est appliqué dans une transaction : en cas d'erreur, il n'en reste rien.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { run } from "./base.ts";

const [database, dir = join(import.meta.dirname, "migrations")] = process.argv.slice(2);
if (!database) {
  console.error("Usage : node migrer.ts <base> [dossier]");
  process.exit(1);
}
const psql = (sql: string) => run(["psql", "-d", database, "-v", "ON_ERROR_STOP=1", "-qAt", "--single-transaction", "-f", "-"], { input: Readable.from([sql]) });

try {
  await psql("SET client_min_messages = warning; CREATE TABLE IF NOT EXISTS migrations (nom text PRIMARY KEY, appliquee_le timestamptz NOT NULL DEFAULT now());");
  const applied = new Set((await psql("SELECT nom FROM migrations")).split("\n"));
  for (const file of readdirSync(dir).filter((name) => /^\d{3}-[\w-]+\.sql$/.test(name)).toSorted()) {
    if (applied.has(file)) continue;
    await psql(`${readFileSync(join(dir, file), "utf8")}\n;INSERT INTO migrations (nom) VALUES ('${file}');`);
    console.log(`Appliquée : ${file}`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
