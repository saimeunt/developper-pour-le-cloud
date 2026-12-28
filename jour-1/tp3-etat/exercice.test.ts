import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { freePort, launch, waitForPort, type Service } from "../../outils/service.ts";

const file = join(import.meta.dirname, "serveur.ts");
const storeFile = join(import.meta.dirname, "stockage.ts");
const services: Service[] = [];
afterEach(() => Promise.all(services.splice(0).map((s) => s.kill())));

async function run(script: string, env: Record<string, string> = {}, port?: number) {
  port ??= await freePort();
  const service = launch(script, { PORT: String(port), ...env });
  services.push(service);
  await waitForPort(service, port);
  return { service, port, url: `http://127.0.0.1:${port}` };
}

const get = (url: string) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5000) });

async function create(url: string) {
  const res = await fetch(`${url}/liens`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: "https://exemple.fr/cible" }) });
  assert.equal(res.status, 201, "POST /liens doit répondre 201 : le service joint-il le stockage à l'adresse STORE_URL ?");
  return ((await res.json()) as { code: string }).code;
}

async function clicks(url: string, code: string) {
  const res = await get(`${url}/liens/${code}/stats`);
  assert.equal(res.status, 200, "GET /liens/:code/stats doit répondre 200 pour un lien existant.");
  return ((await res.json()) as { clics: number }).clics;
}

describe("TP 1.3 · État", () => {
  it("un lien créé sur une instance fonctionne sur l'autre", async () => {
    const store = await run(storeFile);
    const [a, b] = await Promise.all([run(file, { STORE_URL: store.url }), run(file, { STORE_URL: store.url })]);
    const code = await create(a.url);
    const res = await get(`${b.url}/${code}`);
    assert.equal(res.status, 302, "L'instance B ne connaît pas le lien créé sur l'instance A.");
    assert.equal(res.headers.get("location"), "https://exemple.fr/cible", "L'instance B ne redirige pas vers l'adresse d'origine.");
    assert.equal((await get(`${b.url}/codeinconnu`)).status, 404, "Un code inconnu doit toujours répondre 404.");
    assert.equal((await get(`${b.url}/liens/codeinconnu/stats`)).status, 404, "Les statistiques d'un code inconnu doivent répondre 404.");
  });

  it("les liens et les clics survivent au redémarrage du service", async () => {
    const store = await run(storeFile);
    const before = await run(file, { STORE_URL: store.url });
    const code = await create(before.url);
    await get(`${before.url}/${code}`);
    await before.service.kill();
    const restarted = await run(file, { STORE_URL: store.url });
    assert.equal((await get(`${restarted.url}/${code}`)).status, 302, "Le lien a disparu au redémarrage.");
    assert.equal(await clicks(restarted.url, code), 2, "Des clics ont disparu au redémarrage.");
  });

  it("aucun clic ne se perd avec 60 requêtes simultanées sur deux instances", async () => {
    const store = await run(storeFile);
    const [a, b] = await Promise.all([run(file, { STORE_URL: store.url }), run(file, { STORE_URL: store.url })]);
    const code = await create(a.url);
    const responses = await Promise.all(Array.from({ length: 60 }, (_, i) => get(`${i % 2 ? a.url : b.url}/${code}`)));
    assert.ok(responses.every((res) => res.status === 302), "Certaines redirections ont échoué.");
    assert.equal(await clicks(a.url, code), 60, "Des clics se sont perdus : deux requêtes ont lu la même valeur avant de l'écrire.");
  });

  it("répond 503 quand le stockage est injoignable, puis refonctionne", async () => {
    const store = await run(storeFile);
    const app = await run(file, { STORE_URL: store.url });
    await store.service.kill();
    const res = await get(`${app.url}/nimporte`);
    assert.equal(res.status, 503, "503 signifie « service momentanément indisponible » : c'est le stockage qui manque, pas une erreur du client.");
    await run(storeFile, {}, store.port);
    const code = await create(app.url);
    assert.equal((await get(`${app.url}/${code}`)).status, 302, "Le service ne s'est pas remis du retour du stockage.");
  });
});
