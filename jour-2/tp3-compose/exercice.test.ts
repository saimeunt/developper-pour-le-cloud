import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { freePort, sleep } from "../../outils/service.ts";

const project = `exercice-2-3-${process.pid}`;
const [apiPort, redirectPort] = [await freePort(), await freePort()];
const options = { cwd: import.meta.dirname, env: { API_PORT: String(apiPort), REDIRECTEUR_PORT: String(redirectPort) } };
const compose = (...args: string[]) => docker(["compose", "-p", project, ...args], options);
const api = `http://localhost:${apiPort}`;

interface Service {
  ID: string;
  Service: string;
  State: string;
  Health: string;
  Publishers: { PublishedPort: number }[] | null;
}
const services = async (...args: string[]) => (await compose("ps", ...args, "--format", "json")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as Service);

async function create(): Promise<{ code: string; lien: string }> {
  const res = await fetch(`${api}/liens`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "https://exemple.fr/cible" }) }).catch(() =>
    assert.fail(`L'API ne répond pas sur le port ${apiPort} de la machine (API_PORT).`),
  );
  assert.equal(res.status, 201, `La création d'un lien répond ${res.status} : l'API trouve-t-elle le stockage (REDIS_URL) ?`);
  return (await res.json()) as { code: string; lien: string };
}

describe("TP 2.3 · Compose", () => {
  before(async () => {
    try {
      await compose("up", "--build", "--wait", "--wait-timeout", "90");
    } catch (error) {
      throw new Error(`Un service au moins n'a pas démarré, ou n'est pas en bonne santé. Lancez-les à la main, puis regardez « docker compose ps » et « docker compose logs ».\n${(error as Error).message}`);
    }
  });
  after(async () => {
    await tryDocker(["compose", "-p", project, "down", "--volumes", "--rmi", "local", "--timeout", "5"], options);
    // Sans conteneur à arrêter, « down » laisse les images construites.
    await tryDocker(["image", "rm", `${project}-api`, `${project}-redirecteur`]);
  });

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
    assert.equal(res.headers.get("location"), "https://exemple.fr/cible", "Le redirecteur ne renvoie pas vers l'adresse d'origine.");
    assert.deepEqual(await (await fetch(`${api}/liens/${code}/stats`)).json(), { clics: 1 }, "Le clic n'a pas été compté : les deux services partagent-ils le même stockage ?");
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

  it("le contrôle de santé de l'API signale un stockage arrêté", async () => {
    const before = (await services()).find((s) => s.Service === "api");
    assert.ok(before, "Le service « api » ne tourne pas.");
    await compose("stop", "--timeout", "10", "stockage");
    const stopped = Date.now();
    // Le dernier contrôle suffit : inutile d'attendre toutes les répétitions (« retries ») de votre fichier.
    const last = async () => {
      const state = JSON.parse(await docker(["inspect", before.ID, "--format", "{{json .State}}"])) as { Health?: { Log: { Start: string; ExitCode: number }[] | null } };
      assert.ok(state.Health, "L'API n'a pas de contrôle de santé.");
      return state.Health.Log?.filter(({ Start }) => Date.parse(Start) > stopped).at(-1);
    };
    let check = await last();
    while (!check?.ExitCode && Date.now() < stopped + 75_000) {
      await sleep(1000);
      check = await last();
    }
    assert.ok(check, "Aucun contrôle de santé de l'API en 75 secondes : l'intervalle est trop long.");
    assert.notEqual(check.ExitCode, 0, "Le stockage est arrêté, et le contrôle de santé de l'API réussit toujours. Quelle route de l'API interroge le stockage ?");
    await compose("up", "--wait", "--wait-timeout", "90");
  });

  it("les applications attendent que le stockage soit prêt", async () => {
    // Un stockage qui démarre, mais ne répond jamais : son contrôle de santé doit échouer, et rien ne doit démarrer après lui.
    const dir = await mkdtemp(join(tmpdir(), "exercice-"));
    const silent = join(dir, "stockage-muet.yaml");
    await writeFile(silent, `services:
  stockage:
    entrypoint: ["sh", "-c", "sleep 600"]
    healthcheck:
      interval: 1s
      timeout: 2s
      retries: 2
      start_period: 0s
`);
    try {
      await compose("down", "--timeout", "5");
      await tryDocker(["compose", "-p", project, "-f", "compose.yaml", "-f", silent, "up", "-d"], options);
      const applications = (await services("--all")).filter(({ Service }) => Service !== "stockage");
      assert.ok(applications.length > 0, "Aucune application à observer : le service « stockage » existe-t-il ?");
      for (const { Service, State } of applications) {
        assert.equal(State, "created", `« ${Service} » a démarré alors que le stockage ne répond pas encore. Que doit attendre « depends_on », et que vérifie le contrôle de santé du stockage ?`);
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
