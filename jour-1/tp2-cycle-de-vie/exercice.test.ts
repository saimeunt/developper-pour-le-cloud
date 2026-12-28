import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { freePort, launch, sleep, waitForPort, within, type Service } from "../../outils/service.ts";

const file = join(import.meta.dirname, "serveur.ts");
const services: Service[] = [];
afterEach(() => Promise.all(services.splice(0).map((s) => s.kill())));

async function start() {
  const port = await freePort();
  const service = launch(file, { PORT: String(port) });
  services.push(service);
  await waitForPort(service, port);
  return { service, url: `http://127.0.0.1:${port}` };
}

describe("TP 1.2 · Cycle de vie", () => {
  it("GET /sante répond 200 et { statut: \"ok\" }", async () => {
    const { url } = await start();
    const res = await fetch(`${url}/sante`);
    assert.equal(res.status, 200, "GET /sante doit répondre 200.");
    assert.deepEqual(await res.json(), { statut: "ok" }, "Le corps de la réponse doit être { \"statut\": \"ok\" }.");
  });

  it("écrit une ligne de log JSON par requête, et rien d'autre", async () => {
    const { service, url } = await start();
    await (await fetch(`${url}/inconnu-du-test`)).text();
    await (await fetch(`${url}/rapport`)).text();
    // La ligne peut arriver un instant après la réponse.
    for (let i = 0; i < 20 && !service.stdout().includes("/rapport"); i++) await sleep(100);
    const entries = service.stdout().split("\n").filter(Boolean).map((line) => {
      try {
        return JSON.parse(line) as Record<string, unknown>;
      } catch {
        assert.fail(`Cette ligne de log n'est pas du JSON : ${line}`);
      }
    });
    const find = (path: string) => {
      const found = entries.filter((e) => e.chemin === path);
      assert.equal(found.length, 1, `Il faut exactement une ligne de log avec « chemin » égal à ${path}, il y en a ${found.length}.`);
      return found[0]!;
    };
    const missing = find("/inconnu-du-test");
    assert.equal(missing.methode, "GET", "« methode » doit être la méthode HTTP de la requête.");
    assert.equal(missing.statut, 404, "« statut » doit être le code HTTP envoyé, sous forme de nombre.");
    const report = find("/rapport");
    assert.equal(report.statut, 200, "« statut » doit être le code HTTP envoyé, sous forme de nombre.");
    assert.equal(typeof report.duree_ms, "number", "« duree_ms » doit être un nombre.");
    assert.ok((report.duree_ms as number) >= 900, `/rapport dure environ une seconde, or duree_ms vaut ${report.duree_ms}.`);
  });

  it("à la réception de SIGTERM, termine la requête en cours puis quitte avec le code 0", async () => {
    const { service, url } = await start();
    const inFlight = fetch(`${url}/rapport`, { headers: { connection: "close" } }).then(
      async (res) => ({ status: res.status, body: await res.json() }),
      () => undefined,
    );
    await sleep(300);
    service.process.kill("SIGTERM");
    await sleep(200);
    const refused = await fetch(`${url}/rapport`, { headers: { connection: "close" }, signal: AbortSignal.timeout(3000) }).then(
      () => false,
      () => true,
    );
    assert.deepEqual(await inFlight, { status: 200, body: { liens: 42 } }, "La requête en cours a été coupée par l'arrêt.");
    assert.ok(refused, "Après SIGTERM, le service accepte encore de nouvelles connexions.");
    const code = await within(service.exited, 4000);
    assert.notEqual(code, undefined, "Le service ne s'est pas arrêté dans les 4 secondes après la fin de la requête.");
    assert.equal(code, 0, "Le code de sortie doit être 0 : c'est un arrêt normal.");
  });

  it("à la réception de SIGTERM sans requête en cours, s'arrête rapidement", async () => {
    const { service } = await start();
    service.process.kill("SIGTERM");
    assert.equal(await within(service.exited, 2000), 0, "Le service doit s'arrêter en moins de 2 secondes, avec le code de sortie 0.");
  });
});
