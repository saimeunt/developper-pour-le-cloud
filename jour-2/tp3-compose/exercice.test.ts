import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { freePort } from "../../outils/service.ts";

const project = `exercice-2-3-${process.pid}`;
const [apiPort, redirectPort] = [await freePort(), await freePort()];
const options = { cwd: import.meta.dirname, env: { API_PORT: String(apiPort), REDIRECTEUR_PORT: String(redirectPort) } };
const compose = (...args: string[]) => docker(["compose", "-p", project, ...args], options);
const api = `http://localhost:${apiPort}`;

interface Service {
  Service: string;
  Health: string;
  Publishers: { PublishedPort: number }[] | null;
}
const services = async () => (await compose("ps", "--format", "json")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Service);

async function create(): Promise<{ code: string; lien: string }> {
  const res = await fetch(`${api}/liens`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "https://exemple.fr/cible" }) }).catch(() =>
    assert.fail(`L'API ne répond pas sur le port ${apiPort} de la machine (API_PORT).`),
  );
  assert.equal(res.status, 201, `La création d'un lien répond ${res.status} : l'API trouve-t-elle le stockage (REDIS_URL) ?`);
  return (await res.json()) as { code: string; lien: string };
}

describe("TP 2.3 · Compose", () => {
  before(() => compose("up", "--build", "--wait", "--wait-timeout", "90"));
  after(() => tryDocker(["compose", "-p", project, "down", "--volumes", "--rmi", "local", "--timeout", "5"], options));

  it("démarre les trois services : api, redirecteur, stockage", async () => {
    assert.deepEqual((await services()).map((s) => s.Service).sort(), ["api", "redirecteur", "stockage"], "compose.yaml doit décrire exactement ces trois services.");
  });

  it("chaque service a un contrôle de santé, et il réussit", async () => {
    const running = await services();
    assert.equal(running.length, 3, "Il faut trois services démarrés.");
    for (const s of running) assert.equal(s.Health, "healthy", `Le service « ${s.Service} » n'a pas de contrôle de santé, ou il échoue.`);
  });

  it("un lien créé par l'API est suivi par le redirecteur, et le clic est compté", async () => {
    const { code, lien } = await create();
    assert.equal(lien, `http://localhost:${redirectPort}/${code}`, "Le lien renvoyé ne mène pas au redirecteur : vérifiez BASE_URL.");
    const res = await fetch(lien, { redirect: "manual" });
    assert.equal(res.status, 302, "Le redirecteur ne trouve pas le lien créé par l'API : utilisent-ils le même stockage ?");
    assert.equal(res.headers.get("location"), "https://exemple.fr/cible");
    assert.deepEqual(await (await fetch(`${api}/liens/${code}/stats`)).json(), { clics: 1 });
  });

  it("le stockage n'est pas joignable depuis votre machine", async () => {
    const store = (await services()).find((s) => s.Service === "stockage");
    assert.ok(store, "Le service « stockage » n'existe pas.");
    assert.ok((store.Publishers ?? []).every((p) => p.PublishedPort === 0), "Le stockage publie un port : n'importe qui sur votre réseau pourrait lire les données.");
  });

  it("les liens survivent à « down » puis « up »", async () => {
    const { lien } = await create();
    await compose("down", "--timeout", "10");
    await compose("up", "--wait", "--wait-timeout", "90");
    assert.equal((await fetch(lien, { redirect: "manual" })).status, 302, "Le lien a disparu avec le conteneur : où Valkey écrit-il ses données ?");
  });
});
