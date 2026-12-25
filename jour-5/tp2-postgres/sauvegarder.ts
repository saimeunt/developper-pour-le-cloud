/**
 * TP 5.2 : sauvegarde une base dans un fichier.
 *
 *   node sauvegarder.ts <base> <fichier>
 *
 * Version de départ : elle « marche », tant qu'on n'a pas besoin de la sauvegarde.
 */
import { createWriteStream } from "node:fs";
import { run } from "./base.ts";

const [database, file] = process.argv.slice(2);
if (!database || !file) {
  console.error("Usage : node sauvegarder.ts <base> <fichier>");
  process.exit(1);
}

try {
  await run(["pg_dump", "-d", database, "--format=custom", "--data-only"], { output: createWriteStream(file) });
} catch (error) {
  console.error((error as Error).message);
}
console.log("Sauvegarde terminée");
