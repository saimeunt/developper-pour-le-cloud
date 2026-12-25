/** Lance les tests d'un exercice : `node verifier.ts 1.2` pour le TP 2 du jour 1. */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = import.meta.dirname;

/** Tous les exercices : numéro (« 1.2 ») et dossier. */
const exercises = readdirSync(root)
  .filter((name) => /^jour-\d+$/.test(name))
  .flatMap((day) =>
    readdirSync(join(root, day))
      .filter((name) => /^tp\d+-/.test(name))
      .map((name) => ({ id: `${day.slice(5)}.${name.match(/^tp(\d+)/)![1]}`, dir: join(day, name) })),
  )
  .sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true }));

const id = process.argv[2];
const exercise = exercises.find((e) => e.id === id);
if (!exercise) {
  console.log(`Usage : node verifier.ts <numéro>\n\nExercices disponibles :`);
  for (const e of exercises) console.log(`  ${e.id}  ${e.dir}`);
  process.exit(id ? 1 : 0);
}

const test = join(root, exercise.dir, "exercice.test.ts");
if (!existsSync(test)) throw new Error(`Fichier de tests introuvable : ${test}`);
const child = spawn(process.execPath, ["--test", "--test-reporter=spec", test], { stdio: "inherit" });
child.on("exit", (code) => {
  console.log(code === 0 ? `\n✅ Exercice ${id} résolu !` : `\n❌ Exercice ${id} : il reste des tests à faire passer. Commencez par le premier échec.`);
  process.exit(code ?? 1);
});
