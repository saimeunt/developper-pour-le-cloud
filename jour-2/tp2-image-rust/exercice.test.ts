import assert from "node:assert/strict";
import { appendFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, processUids, runContainer, stopContainer, temporaryCopy, tryDocker, waitForOk, type Container } from "../../outils/docker.ts";

const dir = import.meta.dirname;
const image = `exercice-2-2-${process.pid}`;
const containers: string[] = [];

async function start(env: Record<string, string> = {}, port = 3001): Promise<Container> {
  const container = await runContainer(image, port, env);
  containers.push(container.id);
  await waitForOk(container, "/sante");
  return container;
}

describe("TP 2.2 · Image du service Rust", () => {
  before(() => docker(["build", "-t", image, dir]));
  after(async () => {
    if (containers.length > 0) await tryDocker(["rm", "-f", ...containers]);
    await tryDocker(["image", "rm", "-f", image]);
  });

  it("l'image démarre, lit PORT et répond", async () => {
    const container = await start({ PORT: "4000" }, 4000);
    const res = await fetch(`${container.url}/abc`, { redirect: "manual" });
    assert.equal(res.status, 503, "Sans stockage, une redirection doit répondre 503. Le code du service a-t-il été modifié ?");
  });

  it("l'image pèse moins de 25 Mo", async () => {
    const megabytes = Math.round(Number(await docker(["image", "inspect", image, "--format", "{{.Size}}"])) / 1e6);
    assert.ok(megabytes < 25, `L'image pèse ${megabytes} Mo. De quoi le binaire a-t-il besoin pour s'exécuter, une fois compilé ?`);
  });

  it("le service ne tourne pas en root", async () => {
    const { id } = await start();
    assert.ok((await processUids(id)).every((uid) => uid !== "0" && uid !== "root"), "Un processus du conteneur tourne en root (UID 0).");
  });

  it("docker stop l'arrête proprement, en moins de 5 secondes", async () => {
    const { id } = await start();
    const { seconds, exitCode } = await stopContainer(id);
    assert.ok(seconds < 5, `L'arrêt a pris ${seconds.toFixed(1)} s : le service ne reçoit pas SIGTERM.`);
    assert.equal(exitCode, 0, `Le code de sortie est ${exitCode} au lieu de 0.`);
  });

  it("modifier src/main.rs ne recompile pas les dépendances", async () => {
    const copy = await temporaryCopy(dir);
    try {
      await appendFile(join(copy.dir, "src/main.rs"), `\n// modification ${Date.now()}\n`);
      const recompiled = /Compiling (?:tokio|axum|redis) v/;
      const { code, output } = await tryDocker(["build", "--progress=plain", "--output", "type=cacheonly", copy.dir], { stopOn: recompiled });
      assert.doesNotMatch(output, recompiled, "Les dépendances sont recompilées à chaque modification du code. Compilez-les dans une couche à part, avant de copier src.");
      assert.equal(code, 0, `La construction échoue après une modification de src/main.rs :\n${output}`);
    } finally {
      await copy.remove();
    }
  });
});
