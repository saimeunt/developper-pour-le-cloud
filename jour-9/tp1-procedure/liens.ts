/**
 * Fourni, ne pas modifier : l'outil d'astreinte du raccourcisseur, sur une plateforme simulée.
 *
 *   liens etat                  « ok » et code 0, ou la panne constatée et code 1
 *   liens base                  code 0 si la base répond, 1 sinon
 *   liens versions              les versions, de la plus récente à la plus ancienne ; « * » devant celle qui tourne
 *   liens deployer <version>    met une version en service
 *   liens prevenir "<message>"  appelle le responsable de la base et de la plateforme
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

interface State {
  versions: { numero: string; saine: boolean }[];
  enService: string;
  base: boolean;
}
const FILE = "/tmp/plateforme.json";
const scenarios: Record<string, State> = {
  version: { versions: [{ numero: "1.8.0", saine: false }, { numero: "1.7.2", saine: true }, { numero: "1.7.1", saine: true }], enService: "1.8.0", base: true },
  ancienne: { versions: [{ numero: "2.5.0", saine: false }, { numero: "2.4.0", saine: false }, { numero: "2.3.9", saine: true }], enService: "2.4.0", base: true },
  double: { versions: [{ numero: "1.8.0", saine: false }, { numero: "1.7.2", saine: false }, { numero: "1.7.1", saine: true }], enService: "1.8.0", base: true },
  base: { versions: [{ numero: "1.8.0", saine: true }, { numero: "1.7.2", saine: true }], enService: "1.8.0", base: false },
  aucune: { versions: [{ numero: "1.8.0", saine: true }, { numero: "1.7.2", saine: true }], enService: "1.8.0", base: true },
};
if (!existsSync(FILE)) {
  const scenario = scenarios[process.env.PANNE || "version"];
  if (!scenario) {
    console.error(`PANNE=${process.env.PANNE} n'existe pas. Au choix : ${Object.keys(scenarios).join(", ")}.`);
    process.exit(2);
  }
  writeFileSync(FILE, JSON.stringify(scenario));
}
const state = JSON.parse(readFileSync(FILE, "utf8")) as State;
const [command, argument = ""] = process.argv.slice(2);

function finish(code: number, message: string): never {
  console.log(message);
  process.exit(code);
}
const record = () => appendFileSync("/tmp/actions.txt", `${command} ${argument}\n`);

if (command === "etat") {
  if (!state.base) finish(1, "en panne : 503, base de données injoignable");
  const healthy = state.versions.find(({ numero }) => numero === state.enService)?.saine;
  finish(healthy ? 0 : 1, healthy ? "ok" : "en panne : 500 sur toutes les redirections");
}
if (command === "base") finish(state.base ? 0 : 1, state.base ? "la base répond" : "la base ne répond pas");
if (command === "versions") finish(0, state.versions.map(({ numero }) => `${numero === state.enService ? "*" : " "} ${numero}`).join("\n"));
if (command === "deployer") {
  if (!state.versions.some(({ numero }) => numero === argument)) finish(1, `version inconnue : « ${argument} »`);
  record();
  writeFileSync(FILE, JSON.stringify({ ...state, enService: argument }));
  finish(0, `version ${argument} en service`);
}
if (command === "prevenir") {
  if (!argument) finish(1, "le message est vide");
  record();
  finish(0, "le responsable est prévenu");
}
finish(2, "commandes : etat, base, versions, deployer <version>, prevenir <message>");
