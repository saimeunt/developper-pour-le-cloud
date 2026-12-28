import assert from "node:assert/strict";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { Database } from "./base.ts";
import { load, percentile } from "./charge.ts";
import { createApp } from "./serveur.ts";

interface Page {
  liens: { code: string; url: string; clics: number }[];
  suivant: string | null;
}

describe("TP 8.3 · Tenir la charge, tenir le budget", () => {
  let db: Database;
  let server: Server;
  let url = "";
  beforeEach(async () => {
    db = new Database();
    server = createApp(db);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(() => {
    server.closeAllConnections();
    server.close();
  });
  const page = async (client: string, after = "") => (await (await fetch(`${url}/clients/${client}/liens?apres=${after}`)).json()) as Page;

  it("les pages sont exactes, de la première à la dernière", async () => {
    const all: Page["liens"] = [];
    const sizes: number[] = [];
    let after: string | null = "";
    while (after !== null && sizes.length < 5) {
      const { liens, suivant }: Page = await page("client-7", after);
      all.push(...liens);
      sizes.push(liens.length);
      after = suivant;
    }
    assert.deepEqual(sizes, [20, 20, 10], "50 liens : deux pages de 20, puis une de 10, et « suivant » vaut null à la fin.");
    const expected = Array.from({ length: 50 }, (_, i) => i * 200 + 7).map((i) => ({ code: `lien-${String(i).padStart(5, "0")}`, url: `https://example.com/${i}`, clics: (i * 7919) % 1000 }));
    assert.deepEqual(all, expected, "Les liens doivent rester les mêmes, dans le même ordre, avec les mêmes nombres de clics.");
    assert.deepEqual(await page("client-inconnu"), { liens: [], suivant: null }, "Un client sans lien reçoit une page vide, et « suivant » vaut null.");
  });

  it("une page coûte moins de 100 unités", async () => {
    await page("client-3");
    assert.ok(db.cost <= 100, `Une page coûte ${db.cost} unités, en ${db.queries} requêtes : 10 par requête, plus 1 par ligne lue.`);
  });

  it("avec 40 utilisateurs, 95 % des pages arrivent en moins de 250 ms", async () => {
    // Un garde-fou, volontairement large : une solution qui respecte le prix d'une page y arrive. Ne pas durcir le seuil.
    // Trois essais au plus : un poste occupé à autre chose peut fausser une mesure.
    let failure = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      const queries = db.queries;
      const report = await load(url, 40, 2, 100);
      const p95 = Math.round(percentile(report, 95));
      if (Object.keys(report.statuses).join() !== "200") failure = `À cette charge, aucune requête ne doit échouer. Statuts : ${JSON.stringify(report.statuses)}.`;
      else if (p95 >= 250) failure = `Le p95 est de ${p95} ms, avec ${((db.queries - queries) / report.durations.length).toFixed(1)} requêtes en base par page.`;
      else return;
    }
    assert.fail(failure);
  });

  it("quand la base ralentit, chacun reçoit une réponse en moins d'une seconde", async () => {
    db.latencyMs = 5000;
    const start = performance.now();
    const answers = await Promise.all(Array.from({ length: 50 }, () => fetch(`${url}/clients/client-1/liens`, { signal: AbortSignal.timeout(1000) }).catch(() => undefined)));
    assert.ok(answers.every(Boolean), "La base met 5 secondes à répondre, et les utilisateurs attendent avec elle. Mieux vaut un refus rapide.");
    assert.ok(performance.now() - start < 1200, "Chaque utilisateur doit recevoir une réponse en moins d'une seconde.");
    assert.ok(answers.every((res) => res?.status === 503 && res.headers.has("retry-after")), "Le statut attendu est 503, avec un en-tête « Retry-After » : le problème est passager.");
  });

  it("quand la base va mieux, le service aussi, aussitôt", async () => {
    db.latencyMs = 3000;
    await Promise.all(Array.from({ length: 200 }, () => fetch(`${url}/clients/client-1/liens`, { signal: AbortSignal.timeout(4000) }).catch(() => undefined)));
    db.latencyMs = 10;
    await sleep(100);
    const start = performance.now();
    const res = await fetch(`${url}/clients/client-1/liens`, { signal: AbortSignal.timeout(4000) }).catch(() => undefined);
    assert.equal(res?.status, 200, "La base répond de nouveau en 10 ms, mais le service refuse encore : à quoi ses connexions sont-elles occupées ?");
    assert.ok(performance.now() - start < 1000, "La base répond de nouveau en 10 ms, mais le service reste lent.");
  });
});
