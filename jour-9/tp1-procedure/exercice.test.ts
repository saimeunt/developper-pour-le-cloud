import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";

const container = `exercice-9-1-${process.pid}`;
const page = readFileSync(join(import.meta.dirname, "procedure.md"), "utf8").replaceAll("\r\n", "\n");
/** Tous les blocs « sh » de la page, dans l'ordre, dans un même terminal. */
const script = [...page.matchAll(/^```sh\n([\s\S]*?)^```/gm)].map(([, block]) => block).join("\n");

interface Outcome {
  healthy: boolean;
  version: string;
  deployed: string[];
  called: string[];
  /** Ce que la personne d'astreinte aurait vu. */
  output: string;
}
/** Suit la procédure à la lettre, sur une plateforme où `versions` va de la plus récente à la plus ancienne. */
async function follow(versions: [numero: string, saine: boolean][], enService: string, base = true): Promise<Outcome> {
  const state = JSON.stringify({ versions: versions.map(([numero, saine]) => ({ numero, saine })), enService, base });
  await docker(["exec", "-e", `ETAT=${state}`, container, "sh", "-c", 'printf %s "$ETAT" > /tmp/plateforme.json; : > /tmp/actions.txt']);
  const { code: exit, output } = await tryDocker(["exec", "-e", `PROCEDURE=${script}`, container, "timeout", "20", "sh", "-c", 'printf %s "$PROCEDURE" > /tmp/procedure.sh; sh /tmp/procedure.sh']);
  const actions = (await docker(["exec", container, "cat", "/tmp/actions.txt"])).split("\n").filter(Boolean);
  const { code } = await tryDocker(["exec", container, "liens", "etat"]);
  const after = JSON.parse(await docker(["exec", container, "cat", "/tmp/plateforme.json"])) as { enService: string };
  const only = (name: string) => actions.filter((action) => action.startsWith(name)).map((action) => action.slice(name.length + 1));
  return { healthy: code === 0, version: after.enService, deployed: only("deployer"), called: only("prevenir"), output: `\nLe terminal affichait :\n${output}${exit === 124 ? "\n(la procédure a été interrompue après 20 secondes : une commande ne se termine pas)" : ""}` };
}

describe("TP 9.1 · Une procédure qui marche à 3 h du matin", () => {
  before(async () => {
    assert.ok(script.trim(), "procedure.md ne contient aucun bloc de commandes « ```sh ».");
    // Sans réseau : la procédure n'en a pas besoin, et l'on exécute ici ce que contient la page, quoi que ce soit.
    await docker(["run", "-d", "--network", "none", "--name", container, "node:24-slim", "sleep", "600"]);
    await docker(["exec", container, "mkdir", "/astreinte"]);
    await docker(["cp", "-q", join(import.meta.dirname, "liens.ts"), `${container}:/astreinte/liens.ts`]);
    await docker(["exec", container, "sh", "-c", `printf '#!/bin/sh\\nexec node /astreinte/liens.ts "$@"\\n' > /usr/local/bin/liens && chmod +x /usr/local/bin/liens`]);
  });
  after(() => tryDocker(["rm", "-f", "-v", container]));

  it("la dernière version est mauvaise : on revient à la précédente", async () => {
    const { healthy, version, output } = await follow([["1.8.0", false], ["1.7.2", true], ["1.7.1", true]], "1.8.0");
    assert.ok(healthy, `Le service est toujours en panne, en version ${version}.${output}`);
    assert.equal(version, "1.7.2", `Le service remarche, mais en version ${version} : il fallait revenir à celle qui précède juste la version en panne.${output}`);
  });

  it("dans six mois, les numéros auront changé", async () => {
    const { healthy, version, output } = await follow([["3.1.0", false], ["3.0.4", true], ["3.0.3", true]], "3.1.0");
    assert.ok(healthy, `Le service est toujours en panne, en version ${version}. La procédure vaut-elle pour toutes les versions ?${output}`);
    assert.equal(version, "3.0.4", "Il fallait revenir à la version juste avant celle qui tournait.");
  });

  it("la version en service n'est pas toujours la plus récente", async () => {
    const { version, output } = await follow([["2.5.0", false], ["2.4.0", false], ["2.3.9", true]], "2.4.0");
    assert.equal(version, "2.3.9", `La 2.5.0 avait déjà été abandonnée, et la 2.4.0 tournait. Quelle version la précède ?${output}`);
  });

  it("le service va bien : on ne touche à rien", async () => {
    const { deployed, called, output } = await follow([["1.8.0", true], ["1.7.2", true]], "1.8.0");
    assert.deepEqual(deployed, [], `Fausse alerte, et la procédure a quand même changé la version en service.${output}`);
    assert.deepEqual(called, [], `Fausse alerte, et la procédure a réveillé quelqu'un d'autre.${output}`);
  });

  it("la base est en panne : changer de version n'y ferait rien", async () => {
    const { deployed, called, output } = await follow([["1.8.0", true], ["1.7.2", true]], "1.8.0", false);
    assert.deepEqual(deployed, [], `La base ne répond pas, et la procédure a changé la version du service : deux problèmes au lieu d'un.${output}`);
    assert.ok(called.length > 0, `La base ne répond pas : il faut prévenir son responsable.${output}`);
    assert.match(called.join(" "), /base/i, "Le message au responsable doit dire que la base est en cause.");
  });

  it("la version précédente ne va pas mieux : on passe la main", async () => {
    const { deployed, called, output } = await follow([["1.8.0", false], ["1.7.2", false], ["1.7.1", true]], "1.8.0");
    assert.ok(called.length > 0, `Le service est toujours en panne, et personne n'est prévenu.${output}`);
    assert.match(called.join(" "), /1\.7\.2/, `Le message au responsable doit dire quelle version a été essayée : sinon, il recommencera.${output}`);
    assert.ok(deployed.length <= 2, `${deployed.length} déploiements de suite, en pleine nuit : mieux vaut appeler à l'aide.`);
  });

  it("une réparation réussie ne réveille personne d'autre", async () => {
    const { called, output } = await follow([["1.8.0", false], ["1.7.2", true]], "1.8.0");
    assert.deepEqual(called, [], `Le service est réparé, mais la procédure a quand même appelé.${output}`);
  });
});
