import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { freePort, launch, sleep, waitForPort, type Service } from "../../outils/service.ts";

const TOKEN = "jeton-tres-secret";
let service: Service;
let clicks: Server;
let api = "";
const received: (string | undefined)[] = [];

interface Entry {
  niveau?: string;
  route?: string;
  statut?: number;
  duree_ms?: number;
  trace?: string;
}
/** Les lignes de journal écrites pendant `action`. */
async function logsOf(action: () => Promise<unknown>): Promise<{ text: string; entries: Entry[] }> {
  await sleep(100);
  const from = service.stdout().length;
  const fromErrors = service.stderr().length;
  await action();
  await sleep(150);
  const text = service.stdout().slice(from) + service.stderr().slice(fromErrors);
  const entries = text.split("\n").filter(Boolean).map((line) => {
    try {
      return Object(JSON.parse(line)) as Entry;
    } catch {
      return assert.fail(`Cette ligne de journal n'est pas du JSON : ${line}`);
    }
  });
  return { text, entries };
}
const get = async (path: string, headers: Record<string, string> = {}) => {
  const res = await fetch(`${api}${path}`, { redirect: "manual", headers });
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text() };
};
interface Sample {
  name: string;
  labels: Record<string, string>;
  value: number;
}
async function metrics(): Promise<Sample[]> {
  const { status, type, body } = await get("/metrics");
  assert.equal(status, 200, "GET /metrics doit répondre 200.");
  assert.match(type, /^text\/plain/, "GET /metrics doit avoir le type « text/plain » : Prometheus refuse les autres.");
  return body.split("\n").filter((line) => line && !line.startsWith("#")).map((line) => {
    const [, name = "", labels = "", value] = line.match(/^(\w+)(?:\{(.*)\})? (\S+)$/) ?? assert.fail(`Ligne de mesure illisible : ${line}`);
    return { name, labels: Object.fromEntries([...labels.matchAll(/(\w+)="([^"]*)"/g)].map(([, key, text]) => [key!, text!])), value: Number(value) };
  });
}
const total = (samples: Sample[], name: string, labels: Record<string, string>) =>
  samples.filter((sample) => sample.name === name && Object.entries(labels).every(([key, value]) => sample.labels[key] === value)).reduce((sum, { value }) => sum + value, 0);

describe("TP 8.1 · Un service qui raconte ce qu'il fait", () => {
  before(async () => {
    clicks = createServer((req, res) => {
      received.push(req.headers.traceparent as string | undefined);
      const broken = req.url?.endsWith("/casse");
      // 20 ms, comme le vrai : assez pour distinguer des secondes et des millisecondes.
      setTimeout(() => res.writeHead(broken ? 500 : 200, { "content-type": "application/json" }).end(JSON.stringify(broken ? { erreur: "Index corrompu" } : { clics: 35 })), 20);
    });
    await new Promise<void>((resolve) => clicks.listen(0, "127.0.0.1", resolve));
    const port = await freePort();
    api = `http://127.0.0.1:${port}`;
    service = launch(join(import.meta.dirname, "serveur.ts"), { PORT: String(port), CLICS_URL: `http://127.0.0.1:${(clicks.address() as AddressInfo).port}`, JETON_ADMIN: TOKEN });
    await waitForPort(service, port);
  });
  after(async () => {
    await service?.kill();
    clicks?.close();
  });

  it("chaque requête laisse une ligne JSON, avec sa route, son statut, sa durée et sa trace", async () => {
    for (const [path, route, status] of [["/cours", "/:code", 302], ["/absent", "/:code", 404], ["/liens/cours/statistiques", "/liens/:code/statistiques", 200]] as const) {
      const { entries, text } = await logsOf(() => get(path));
      assert.equal(entries.length, 1, `GET ${path} doit écrire une seule ligne. Reçu :\n${text}`);
      const { duree_ms, trace, ...entry } = entries[0]!;
      assert.deepEqual({ niveau: entry.niveau, route: entry.route, statut: entry.statut }, { niveau: "info", route, statut: status }, "La ligne doit porter le niveau « info », le modèle de la route et le statut envoyé.");
      assert.equal(typeof duree_ms, "number", "« duree_ms » doit être un nombre.");
      assert.match(trace ?? "", /^[0-9a-f]{32}$/, "« trace » doit être l'identifiant de la trace : 32 chiffres hexadécimaux.");
    }
  });

  it("aucun secret n'arrive dans les journaux ni dans les mesures", async () => {
    const { text } = await logsOf(async () => {
      assert.equal((await get(`/admin/liens?jeton=${TOKEN}`, { authorization: `Bearer ${TOKEN}` })).status, 200, "GET /admin/liens doit toujours répondre 200 avec le bon jeton.");
    });
    assert.ok(!text.includes(TOKEN), `Le jeton de l'administrateur est écrit dans les journaux :\n${text}`);
    assert.ok(!(await get("/metrics")).body.includes(TOKEN), "Le jeton de l'administrateur apparaît dans les mesures.");
  });

  it("une erreur est expliquée dans les journaux, mais pas au client", async () => {
    const trace = "4bf92f3577b34da6a3ce929d0e0e4736";
    let answer = { status: 0, type: "", body: "" };
    const { entries, text } = await logsOf(async () => (answer = await get("/liens/casse/statistiques", { traceparent: `00-${trace}-00f067aa0ba902b7-01` })));
    assert.equal(answer.status, 502, "Quand le service des clics répond mal, le client doit recevoir un statut 502.");
    assert.ok(!answer.body.includes("Index corrompu"), "Le client reçoit un détail interne.");
    const error = entries.find((entry) => entry.niveau === "erreur");
    assert.ok(error, `Aucune ligne de niveau « erreur ». Reçu :\n${text}`);
    assert.match(JSON.stringify(error), /Index corrompu/, "La ligne d'erreur ne dit pas ce qu'a répondu le service des clics : il faudra deviner.");
    assert.equal(error.trace, trace, "La ligne d'erreur doit porter l'identifiant de la trace : c'est lui qui la relie au reste.");
  });

  it("un service des clics injoignable est aussi expliqué dans les journaux", async () => {
    const port = await freePort();
    const alone = launch(join(import.meta.dirname, "serveur.ts"), { PORT: String(port), CLICS_URL: `http://127.0.0.1:${await freePort()}`, JETON_ADMIN: TOKEN });
    try {
      await waitForPort(alone, port);
      const res = await fetch(`http://127.0.0.1:${port}/liens/cours/statistiques`);
      await res.arrayBuffer();
      assert.equal(res.status, 502, "Le service des clics ne répond pas du tout : le client doit recevoir un statut 502, comme quand il répond mal.");
      await sleep(150);
      assert.match(`${alone.stdout()}${alone.stderr()}`, /"niveau":\s*"erreur"/, "Le service des clics est injoignable, et aucune ligne de niveau « erreur » ne le dit.");
    } finally {
      await alone.kill();
    }
  });

  it("les mesures comptent les requêtes par route et par statut", async () => {
    const before = await metrics();
    for (let i = 0; i < 5; i++) await get("/cours");
    for (let i = 0; i < 3; i++) await get("/absent");
    const now = await metrics();
    const added = (labels: Record<string, string>) => total(now, "http_requetes_total", labels) - total(before, "http_requetes_total", labels);
    assert.equal(added({ route: "/:code", statut: "302" }), 5, "http_requetes_total{route=\"/:code\",statut=\"302\"} doit avoir augmenté de 5.");
    assert.equal(added({ route: "/:code", statut: "404" }), 3, "http_requetes_total{route=\"/:code\",statut=\"404\"} doit avoir augmenté de 3.");
  });

  it("la durée est mesurée par un histogramme", async () => {
    await get("/liens/cours/statistiques");
    const samples = await metrics();
    const buckets = samples.filter(({ name, labels }) => name === "http_duree_secondes_bucket" && labels.route === "/liens/:code/statistiques");
    assert.ok(buckets.length >= 4, "http_duree_secondes doit être un histogramme, avec une étiquette « route » et plusieurs bornes.");
    const fast = buckets.filter(({ labels }) => Number(labels.le) <= 1).map(({ value }) => value);
    assert.ok(Math.max(0, ...fast) > 0, "Ces statistiques arrivent en quelques dizaines de millisecondes, mais aucune requête n'est comptée sous 1. L'unité est la seconde.");
  });

  it("mille codes différents ne créent pas mille séries", async () => {
    await get("/un-code");
    const before = (await metrics()).length;
    await Promise.all(Array.from({ length: 100 }, (_, i) => get(`/code-${i}`)));
    await Promise.all(Array.from({ length: 100 }, (_, i) => get(`/pirate/${i}/index.php`)));
    const added = (await metrics()).length - before;
    assert.ok(added < 40, `200 adresses différentes ont créé ${added} séries. Chaque série coûte de la mémoire, et de l'argent.`);
  });

  it("la trace reçue est transmise au service suivant", async () => {
    const trace = "0af7651916cd43dd8448eb211c80319c";
    received.length = 0;
    const { entries } = await logsOf(() => get("/liens/cours/statistiques", { traceparent: `00-${trace}-b7ad6b7169203331-01` }));
    const [, sent, span] = received[0]?.match(/^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/) ?? [];
    assert.ok(sent, "Le service des clics n'a pas reçu d'en-tête « traceparent » valide.");
    assert.equal(sent, trace, "Le service des clics a reçu une autre trace : impossible de relier les deux services.");
    assert.notEqual(span, "b7ad6b7169203331", "Votre service est une étape de plus dans la trace : il a son propre identifiant d'étape.");
    assert.equal(entries[0]?.trace, trace, "La ligne de journal doit porter la trace reçue, et non une nouvelle.");
  });

  it("sans trace reçue, chaque requête commence la sienne", async () => {
    const { entries } = await logsOf(async () => {
      await get("/cours");
      await get("/cours");
    });
    assert.notEqual(entries[0]?.trace, entries[1]?.trace, "Deux requêtes distinctes portent la même trace.");
  });
});
