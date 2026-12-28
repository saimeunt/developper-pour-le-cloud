import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { freePort, launch, waitForPort, within, type Service } from "../../outils/service.ts";

const file = join(import.meta.dirname, "serveur.ts");
const services: Service[] = [];
afterEach(() => Promise.all(services.splice(0).map((s) => s.kill())));

const TOKEN = "jeton-du-test-7f3a";

async function start(env: Record<string, string> = {}) {
  const port = await freePort();
  const service = launch(file, { PORT: String(port), ADMIN_TOKEN: TOKEN, ...env });
  services.push(service);
  await waitForPort(service, port);
  return { service, url: `http://127.0.0.1:${port}`, port };
}

const create = (url: string, target = "https://exemple.fr/page") =>
  fetch(`${url}/liens`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: target }) });

async function refusesToStart(env: Record<string, string>, variable: string) {
  const service = launch(file, env);
  services.push(service);
  const code = await within(service.exited, 2000);
  assert.notEqual(code, undefined, `Le service a démarré alors que ${variable} est absente ou invalide : il devrait s'arrêter tout de suite.`);
  assert.notEqual(code, 0, "Le code de sortie doit être différent de 0, pour que la plateforme voie l'échec.");
  assert.match(service.stderr(), new RegExp(`(?<![A-Z_])${variable}(?![A-Z_])`), `Le message sur la sortie d'erreur doit nommer ${variable}.`);
}

describe("TP 1.1 · Configuration", () => {
  it("écoute sur le port donné par PORT", async () => {
    const { url } = await start();
    assert.equal((await create(url)).status, 201, "POST /liens doit répondre 201 sur le port demandé.");
  });

  it("construit les liens courts avec BASE_URL", async () => {
    const { url } = await start({ BASE_URL: "https://go.exemple.fr" });
    const { code, lien } = (await (await create(url)).json()) as { code: string; lien: string };
    assert.equal(lien, `https://go.exemple.fr/${code}`, "Le lien renvoyé doit commencer par la valeur de BASE_URL.");
  });

  it("sans BASE_URL, utilise http://localhost et le port", async () => {
    const { url, port } = await start();
    const { code, lien } = (await (await create(url)).json()) as { code: string; lien: string };
    assert.equal(lien, `http://localhost:${port}/${code}`, "Sans BASE_URL, le lien commence par http://localhost, suivi du port donné par PORT.");
  });

  it("exige le jeton donné par ADMIN_TOKEN pour supprimer un lien", async () => {
    const { url } = await start();
    const { code } = (await (await create(url)).json()) as { code: string };
    const remove = (token: string) => fetch(`${url}/liens/${code}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
    assert.equal((await remove("s3cret-admin")).status, 401, "L'ancien jeton écrit dans le code fonctionne encore.");
    assert.equal((await remove(TOKEN)).status, 204, "Le jeton donné par ADMIN_TOKEN est refusé.");
    assert.equal((await fetch(`${url}/${code}`, { redirect: "manual" })).status, 404, "Le lien supprimé répond encore.");
  });

  it("refuse de démarrer sans ADMIN_TOKEN", async () => {
    await refusesToStart({ PORT: String(await freePort()) }, "ADMIN_TOKEN");
    // Déclarée mais vide : « Authorization: Bearer » suivi de rien ouvrirait la suppression à tous.
    await refusesToStart({ PORT: String(await freePort()), ADMIN_TOKEN: "" }, "ADMIN_TOKEN");
  });

  it("refuse de démarrer si PORT n'est pas un port valide", async () => {
    for (const port of ["abc", "70000", "0"]) await refusesToStart({ PORT: port, ADMIN_TOKEN: TOKEN }, "PORT");
  });

  it("refuse de démarrer si BASE_URL n'est pas une adresse complète", async () => {
    for (const base of ["pas une adresse", "go.exemple.fr"]) await refusesToStart({ PORT: String(await freePort()), ADMIN_TOKEN: TOKEN, BASE_URL: base }, "BASE_URL");
  });

  it("n'écrit jamais le jeton dans les logs", async () => {
    const { service, url } = await start();
    await create(url);
    assert.ok(!`${service.stdout()}${service.stderr()}`.includes(TOKEN), "Le jeton d'administration apparaît dans la sortie du service.");
  });
});
