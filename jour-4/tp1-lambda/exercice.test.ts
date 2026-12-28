import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, runContainer, tryDocker, type Container } from "../../outils/docker.ts";
import { sleep } from "../../outils/service.ts";
import { testContract, TRACKERS } from "../contrat.ts";
import { invoke, toEvent } from "../passerelle.ts";

const dir = join(import.meta.dirname, "../fonction");
const image = `exercice-4-1-${process.pid}`;
let container: Container | undefined;

const send = async (method: string, path: string, body?: string | Buffer, type?: string) => {
  assert.ok(container, "La fonction n'a pas démarré.");
  return invoke(container.url, toEvent(method, path, body, type));
};

describe("TP 4.1 · Une fonction", () => {
  before(async () => {
    await docker(["build", "-q", "-t", image, "-f", join(dir, "Dockerfile.lambda"), dir]);
    container = await runContainer(image, 8080, { PARAMETRES_SUIVIS: TRACKERS });
    // L'émulateur n'accepte les connexions qu'après un instant.
    for (let i = 0; i < 50; i++) {
      try {
        await fetch(container.url);
        return;
      } catch {
        await sleep(100);
      }
    }
    throw new Error(`La fonction ne répond pas. Les logs du conteneur :\n${(await tryDocker(["logs", container.id])).output.trim() || "(rien)"}`);
  });
  after(async () => {
    if (container) await tryDocker(["rm", "-f", container.id]);
    await tryDocker(["image", "rm", "-f", image]);
  });

  testContract(send, async () => ((await tryDocker(["logs", container!.id])).output.match(/Catalogue chargé/g) ?? []).length);

  it("accepte un corps encodé en base64", async () => {
    const reply = await send("POST", "/nettoyer", Buffer.from(JSON.stringify({ url: "https://exemple.fr/?fbclid=1" })), "application/octet-stream");
    assert.equal(reply.status, 200, "La passerelle encode parfois le corps en base64 : lisez le champ isBase64Encoded de l'événement.");
    assert.deepEqual(JSON.parse(reply.body), { url: "https://exemple.fr/", retires: ["fbclid"] }, "La fonction doit renvoyer la réponse du cœur, en JSON : l'adresse nettoyée et les paramètres retirés.");
  });
});
