import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { Bench, tail } from "../banc.ts";

const bench = new Bench(`exercice-7-1-${process.pid}`);
const breakTests = "sed -i 's/{3,20}/{1,20}/' src/liens.ts";
const breakTypes = "echo 'export const taille: number = \"grande\";' >> src/liens.ts";

describe("TP 7.1 · Un pipeline qui protège main", () => {
  before(() => bench.start(join(import.meta.dirname, "workflows")));
  after(() => bench.stop());

  it("un projet sain passe, sur une demande de fusion comme sur main", async () => {
    for (const event of ["pull_request", "push"] as const) {
      const run = await bench.run("ci.yml", event);
      assert.ok(run.ok, `Le projet est sain, mais le pipeline échoue (${event}) :\n${tail(run)}`);
    }
  });

  it("un test en échec bloque la demande de fusion", () =>
    bench.withChange(breakTests, async () => {
      assert.ok(!(await bench.run("ci.yml", "pull_request")).ok, "Un test échoue, mais le pipeline est vert : personne ne sera prévenu.");
    }));

  it("une erreur de types bloque aussi", () =>
    bench.withChange(breakTypes, async () => {
      assert.ok(!(await bench.run("ci.yml", "pull_request")).ok, "Le code contient une erreur de types, mais le pipeline est vert. Les tests ne la voient pas : Node.js ignore les types.");
    }));

  it("deux problèmes sont signalés en une seule fois", () =>
    bench.withChange(`${breakTests}; ${breakTypes}`, async () => {
      const { output } = await bench.run("ci.yml", "pull_request");
      assert.match(output, /TS2322/, "L'erreur de types n'apparaît pas dans la sortie.");
      assert.match(output, /refuse un code trop court/, "Le test en échec n'apparaît pas dans la sortie : l'erreur de types l'a caché.");
    }));

  it("les dépendances installées sont exactement celles du fichier de verrouillage", () =>
    // Quelqu'un a ajouté une dépendance dans package.json, sans mettre à jour package-lock.json.
    bench.withChange("sed -i 's/\"devDependencies\": {/\"devDependencies\": { \"ms\": \"2.1.3\",/' package.json", async () => {
      assert.ok(!(await bench.run("ci.yml", "pull_request")).ok, "package.json et package-lock.json se contredisent, mais le pipeline est vert : il a choisi lui-même ce qu'il installe.");
    }));
});
