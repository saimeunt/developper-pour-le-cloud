import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { Bench, PASSWORD, tail } from "../banc.ts";

const bench = new Bench(`exercice-7-2-${process.pid}`);
const workflows = join(import.meta.dirname, "workflows");

/** Publie le commit actuel par le pipeline, et renvoie son identifiant. */
async function publish(): Promise<string> {
  const sha = await bench.sh("git rev-parse HEAD");
  if (await bench.digest(sha)) return sha;
  const run = await bench.run("pipeline.yml", "push");
  assert.ok(run.ok, `Le pipeline échoue sur main :\n${tail(run)}`);
  assert.ok(await bench.digest(sha), `Le registre ne contient pas « liens:${sha} ». Étiquettes présentes : ${(await bench.tags()).join(", ") || "aucune"}.`);
  return sha;
}
const deliver = (commit: string, version: string) => bench.run("livrer.yml", "workflow_dispatch", { commit, version });

describe("TP 7.2 · Une image, une seule fois", () => {
  before(() => bench.start(workflows, { withRegistry: true }));
  after(() => bench.stop());

  it("une demande de fusion construit l'image, mais ne publie rien", async () => {
    const run = await bench.run("pipeline.yml", "pull_request");
    assert.ok(run.ok, `Le pipeline échoue :\n${tail(run)}`);
    assert.deepEqual(await bench.tags(), [], "Une demande de fusion a publié une image : n'importe quel contributeur pourrait le faire.");
  });

  it("sur main, l'image est publiée sous l'identifiant du commit, et connaît sa version", async () => {
    const sha = await publish();
    assert.equal(await bench.version(sha), sha, "GET /version doit renvoyer l'identifiant du commit. Comment le Dockerfile reçoit-il la version ?");
  });

  it("une image qui ne démarre pas n'est ni acceptée, ni publiée", async () => {
    // Les tests passent : seule l'image est cassée.
    await bench.withChange("sed -i 's/^COPY src src/COPY src sources/' Dockerfile", async (sha) => {
      assert.ok(!(await bench.run("pipeline.yml", "pull_request")).ok, "L'image ne démarre pas, mais la demande de fusion est verte.");
      assert.ok(!(await bench.run("pipeline.yml", "push")).ok, "L'image ne démarre pas, mais le pipeline est vert.");
      assert.equal(await bench.digest(sha), undefined, "Une image qui ne démarre pas a été publiée.");
    });
  });

  it("un test en échec empêche la publication", () =>
    bench.withChange("sed -i 's/{3,20}/{1,20}/' src/liens.ts", async (sha) => {
      assert.ok(!(await bench.run("pipeline.yml", "push")).ok, "Un test échoue, mais le pipeline est vert.");
      assert.equal(await bench.digest(sha), undefined, "Un test échoue, mais l'image a été publiée quand même.");
    }));

  it("livrer donne un nom de plus à la même image, sans la reconstruire", async () => {
    const sha = await publish();
    // Entre-temps, main a avancé.
    await bench.withChange("echo '// suite' >> src/serveur.ts", async () => {
      const run = await deliver(sha, "1.4.0");
      assert.ok(run.ok, `La livraison échoue :\n${tail(run)}`);
    });
    assert.equal(await bench.digest("1.4.0"), await bench.digest(sha), "« liens:1.4.0 » n'est pas l'image qui a été testée : son empreinte est différente.");
  });

  it("une version livrée ne change plus jamais", async () => {
    const first = await publish();
    if (!(await bench.digest("2.0.0"))) assert.ok((await deliver(first, "2.0.0")).ok, "La livraison échoue.");
    await bench.withChange("echo '// autre version' >> src/serveur.ts", async () => {
      const second = await publish();
      assert.notEqual(await bench.digest(second), await bench.digest(first), "Deux commits différents ont donné la même image : chacun doit publier la sienne.");
      assert.ok(!(await deliver(second, "2.0.0")).ok, "La version 2.0.0 existait déjà : la livrer de nouveau doit échouer.");
    });
    assert.equal(await bench.digest("2.0.0"), await bench.digest(first), "La version 2.0.0 désigne maintenant une autre image.");
  });

  it("livrer un commit sans image échoue", async () => {
    assert.ok(!(await deliver("0".repeat(40), "3.0.0")).ok, "Aucune image n'existe pour ce commit : la livraison doit échouer.");
  });

  it("une version saisie est une donnée, jamais une commande", async () => {
    const sha = await publish();
    // Exécutée, cette commande donnerait une version valide : INJ.
    const run = await deliver(sha, "$(printf I-N-J | tr -d -)");
    assert.ok(!run.output.includes("INJ") && (await bench.digest("INJ")) === undefined, "La version saisie contenait une commande, et le workflow l'a exécutée. Par où une entrée doit-elle passer pour rester une donnée ?");
    assert.ok(!run.ok, "Ce numéro de version n'est pas valide : la livraison doit échouer.");
  });

  it("aucun mot de passe n'est écrit dans les fichiers", () => {
    for (const file of readdirSync(workflows)) assert.ok(!readFileSync(join(workflows, file), "utf8").includes(PASSWORD), `Le mot de passe du registre est écrit dans ${file}.`);
  });
});
