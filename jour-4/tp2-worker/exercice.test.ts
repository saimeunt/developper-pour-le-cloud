import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker, type Container } from "../../outils/docker.ts";
import { sleep } from "../../outils/service.ts";
import { testContract, TRACKERS } from "../contrat.ts";
import type { HttpReply } from "../passerelle.ts";

const dir = join(import.meta.dirname, "../fonction");
const name = `exercice-4-2-${process.pid}`;
let worker: Container | undefined;
let journalUrl = "";

/** Un journal lent : il ne garde un message que si l'expéditeur attend sa réponse, 1,5 seconde plus tard. */
const JOURNAL = `
const entries = [];
require("node:http").createServer((req, res) => {
  if (req.method === "GET") return res.end(JSON.stringify(entries));
  let body = "", gone = false;
  res.on("close", () => (gone = !res.writableFinished));
  req.on("data", (d) => (body += d)).on("end", () => setTimeout(() => { if (!gone) { entries.push(body); res.end(); } }, 1500));
}).listen(4000);`;

const publishedUrl = async (container: string, port: number) => `http://${(await docker(["port", container, String(port)])).split("\n")[0]}`;

/** Lance un Worker, et attend qu'il réponde. */
async function startWorker(suffix: string, ...options: string[]): Promise<Container> {
  const id = `${name}-${suffix}`;
  await docker(["run", "-d", "--name", id, "--network", name, "-p", "127.0.0.1::8787", name, "--var", `PARAMETRES_SUIVIS:${TRACKERS}`, ...options]);
  const url = await publishedUrl(id, 8787);
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(10_000) });
      return { id, url };
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`Le Worker ne répond pas. Ses logs :\n${(await tryDocker(["logs", id])).output.split("\n").slice(-25).join("\n")}`);
}

async function send(method: string, path: string, body?: string): Promise<HttpReply> {
  assert.ok(worker, "Le Worker n'a pas démarré.");
  const res = await fetch(`${worker.url}${path}`, { method, ...(body === undefined ? {} : { body }), signal: AbortSignal.timeout(20_000) });
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text() };
}

describe("TP 4.2 · Le même code sur Cloudflare Workers", () => {
  before(async () => {
    await docker(["build", "-q", "-t", name, "-f", join(dir, "Dockerfile.worker"), dir]);
    await docker(["network", "create", name]);
    await docker(["run", "-d", "--name", `${name}-journal`, "--network", name, "-p", "127.0.0.1::4000", "node:24-slim", "node", "-e", JOURNAL]);
    journalUrl = await publishedUrl(`${name}-journal`, 4000);
    worker = await startWorker("worker", "--var", `JOURNAL_URL:http://${name}-journal:4000/`);
  });
  after(async () => {
    await tryDocker(["rm", "-f", `${name}-worker`, `${name}-sans-journal`, `${name}-journal`]);
    await tryDocker(["network", "rm", name]);
    await tryDocker(["image", "rm", "-f", name]);
  });

  testContract(send, async () => ((await tryDocker(["logs", worker!.id])).output.match(/Catalogue chargé/g) ?? []).length);

  it("prévient le journal, sans faire attendre l'utilisateur", async () => {
    const marker = `marque-${Date.now()}`;
    const start = Date.now();
    const reply = await send("POST", "/nettoyer", JSON.stringify({ url: `https://exemple.fr/${marker}?fbclid=1` }));
    const elapsed = Date.now() - start;
    assert.equal(reply.status, 200, "POST /nettoyer doit répondre 200, journal ou pas.");
    assert.ok(elapsed < 1200, `La réponse a pris ${elapsed} ms : elle attend celle du journal, qui met 1,5 seconde.`);
    await sleep(3000);
    const entries = (await (await fetch(journalUrl)).json()) as string[];
    const entry = entries.find((text) => text.includes(marker));
    assert.ok(entry, "Le journal n'a pas reçu l'adresse nettoyée. Que devient une requête encore en cours quand la réponse est partie ?");
    assert.deepEqual(JSON.parse(entry), { url: `https://exemple.fr/${marker}`, retires: ["fbclid"] }, "Le journal attend la réponse du cœur, en JSON.");
  });

  it("ne prévient pas le journal d'une demande refusée", async () => {
    const received = async () => ((await (await fetch(journalUrl)).json()) as string[]).length;
    const before = await received();
    assert.equal((await send("POST", "/nettoyer", JSON.stringify({ url: "pas une adresse" }))).status, 400, "Adresse invalide.");
    assert.equal((await send("GET", "/nettoyer")).status, 404, "Mauvaise méthode.");
    await sleep(3000);
    assert.equal(await received(), before, "Le journal a reçu une demande refusée : seuls les nettoyages réussis (statut 200) l'intéressent.");
  });

  // Un garde-fou : le test « prévient le journal, sans faire attendre l'utilisateur » refuse déjà les solutions qui attendent le journal.
  it("répond même si le journal est en panne", async () => {
    await docker(["stop", "-t", "0", `${name}-journal`]);
    const reply = await send("POST", "/nettoyer", JSON.stringify({ url: "https://exemple.fr/" }));
    assert.equal(reply.status, 200, "Une panne du journal ne doit pas gêner l'utilisateur.");
  });

  it("sans adresse de journal, n'essaie pas de le prévenir", async () => {
    const quiet = await startWorker("sans-journal");
    const res = await fetch(`${quiet.url}/nettoyer`, { method: "POST", body: JSON.stringify({ url: "https://exemple.fr/" }), signal: AbortSignal.timeout(20_000) });
    assert.equal(res.status, 200, "Quand JOURNAL_URL est vide, POST /nettoyer doit répondre 200.");
    await sleep(1000);
    const { output } = await tryDocker(["logs", quiet.id]);
    assert.doesNotMatch(output, /Invalid URL|Uncaught/i, "JOURNAL_URL est vide, et le Worker essaie quand même de joindre le journal.");
  });
});
