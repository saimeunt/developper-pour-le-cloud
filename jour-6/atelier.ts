/**
 * Pour essayer vos fichiers à la main, depuis le dossier des exercices :
 *
 *   node jour-6/atelier.ts tp1-decrire init                      lance « tofu init » dans jour-6/tp1-decrire
 *   node jour-6/atelier.ts tp1-decrire plan -var environnement=dev
 *   node jour-6/atelier.ts bucket liens-journaux                 crée un bucket « à la main », hors d'OpenTofu
 *   node jour-6/atelier.ts arreter                               supprime les clouds simulés et leur contenu
 *
 * Les clouds simulés démarrent au premier appel. L'état d'OpenTofu reste dans votre dossier : après « arreter »,
 * supprimez les fichiers terraform.tfstate, qui décrivent des ressources disparues.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tryDocker } from "../outils/docker.ts";
import { Bench } from "./banc.ts";

const [first, ...rest] = process.argv.slice(2);
const bench = new Bench("atelier-jour-6");

if (first === "arreter") {
  await bench.stop();
  console.log("Clouds simulés supprimés.");
} else if (first && rest.length > 0) {
  if ((await tryDocker(["container", "inspect", `${bench.name}-tofu`])).code !== 0) {
    console.log("Démarrage des clouds simulés…");
    await bench.stop();
    const user = process.getuid ? ["--user", `${process.getuid()}:${process.getgid!()}`] : [];
    await bench.start(["-v", `${import.meta.dirname}:/travail`, ...user]);
  }
  if (first === "bucket") {
    const { status, body } = await bench.createBucket(rest[0]!);
    console.log(status === 200 ? `Bucket « ${rest[0]} » créé.` : body);
  } else {
    if (!existsSync(join(import.meta.dirname, first))) throw new Error(`Dossier introuvable : jour-6/${first}`);
    const terminal = process.stdin.isTTY ? ["-it"] : ["-i"];
    process.exitCode = spawnSync("docker", ["exec", ...terminal, "-w", `/travail/${first}`, `${bench.name}-tofu`, "tofu", ...rest], { stdio: "inherit" }).status ?? 1;
  }
} else console.log("Usage : node jour-6/atelier.ts <dossier> <commande tofu…> | bucket <nom> | arreter");
