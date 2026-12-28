/**
 * Pour exécuter un workflow à la main, depuis le dossier des exercices :
 *
 *   node jour-7/atelier.ts tp1-integration ci.yml pull_request
 *   node jour-7/atelier.ts tp2-publication pipeline.yml push
 *   node jour-7/atelier.ts tp2-publication livrer.yml workflow_dispatch commit=… version=1.0.0
 *   node jour-7/atelier.ts preparer     construit la machine d'intégration, avant la journée
 *   node jour-7/atelier.ts arreter
 *
 * Le projet et vos workflows sont recopiés à chaque appel ; le registre garde ses images jusqu'à « arreter ».
 */
import { join } from "node:path";
import { docker, tryDocker } from "../outils/docker.ts";
import { Bench, buildImage } from "./banc.ts";

const [dir, file, event, ...inputs] = process.argv.slice(2);
const registry = "atelier-jour-7-registre";

if (dir === "arreter") {
  const bench = new Bench("atelier-jour-7");
  const port = await tryDocker(["port", registry, "5000"]);
  if (port.code === 0) bench.registry = port.stdout.split("\n")[0]!.replace("127.0.0.1", "localhost");
  await bench.stop();
  console.log("Atelier supprimé.");
} else if (dir === "preparer") {
  await buildImage();
  console.log("Image « cours-ci » prête.");
} else if (dir && file && (event === "pull_request" || event === "push" || event === "workflow_dispatch")) {
  const bench = new Bench("atelier-jour-7");
  await tryDocker(["rm", "-f", "-v", "atelier-jour-7-ci"]);
  const existing = await tryDocker(["port", registry, "5000"]);
  if (existing.code === 0) bench.registry = existing.stdout.split("\n")[0]!.replace("127.0.0.1", "localhost");
  await bench.start(join(import.meta.dirname, dir, "workflows"), { withRegistry: existing.code !== 0 });
  console.log(`Commit : ${await bench.sh("git rev-parse HEAD")}`);
  const { ok, output } = await bench.run(file, event, Object.fromEntries(inputs.map((input) => input.split("=", 2))));
  console.log(output);
  console.log(`${ok ? "✅ Réussi" : "❌ Échec"}. Images dans le registre : ${(await bench.tags()).join(", ") || "aucune"}`);
  await docker(["rm", "-f", "atelier-jour-7-ci"]);
  await bench.clean();
  process.exitCode = ok ? 0 : 1;
} else console.log("Usage : node jour-7/atelier.ts <dossier du TP> <workflow> pull_request|push|workflow_dispatch [nom=valeur…] | preparer | arreter");
