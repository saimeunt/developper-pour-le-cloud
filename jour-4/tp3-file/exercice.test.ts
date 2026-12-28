import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { launch, sleep, type Service } from "../../outils/service.ts";
import { Queue } from "./file.ts";

const dir = import.meta.dirname;
const name = `exercice-4-3-${process.pid}`;
let server = "";
let work = "";
let base = "";
let consumers: Service[] = [];

const queue = (queueName: string) => new Queue(`${server}/000000000000/${queueName}`);
const click = (code: string, id: string = randomUUID()) => JSON.stringify({ id, code, ip: `203.0.113.${Math.floor(Math.random() * 250)}` });
const sendAll = (bodies: string[]) => Promise.all(bodies.map((body) => queue("clics").send(body)));

function start(): Service {
  const consumer = launch(join(dir, "consommateur.ts"), { FILE_URL: `${server}/000000000000/clics`, BASE: base });
  consumers.push(consumer);
  return consumer;
}

/** Le nombre de clics enregistrés pour un lien. */
function count(code: string): number {
  try {
    const db = new DatabaseSync(base, { readOnly: true, timeout: 5000 });
    try {
      return Number((db.prepare("SELECT COALESCE(SUM(total), 0) AS n FROM clics WHERE code = ?").get(code) as { n: number }).n);
    } finally {
      db.close();
    }
  } catch {
    return 0;
  }
}

/** Attend que le compte atteigne `expected`, puis encore un peu : il ne doit pas le dépasser. */
async function expectCount(code: string, expected: number, seconds: number, message: string): Promise<void> {
  const deadline = Date.now() + seconds * 1000;
  while (count(code) < expected && Date.now() < deadline) await sleep(100);
  if (count(code) === expected) await sleep(3500);
  const errors = consumers.map((consumer) => consumer.stderr().trim().split("\n").find((line) => /Error/.test(line))).find(Boolean);
  assert.equal(count(code), expected, `${count(code)} clics comptés au lieu de ${expected}. ${message}${errors ? `\nUn consommateur a signalé : ${errors}` : ""}`);
}

describe("TP 4.3 · Compter les clics avec une file", () => {
  before(async () => {
    await docker(["create", "--name", name, "-p", "127.0.0.1::9324", "softwaremill/elasticmq-native:1.7.1"]);
    await docker(["cp", join(dir, "elasticmq.conf"), `${name}:/opt/elasticmq.conf`]);
    await docker(["start", name]);
    server = `http://${(await docker(["port", name, "9324"])).split("\n")[0]}`;
    for (let i = 0; ; i++) {
      try {
        await queue("clics").receive();
        return;
      } catch (error) {
        if (i > 60) throw new Error(`La file « clics » ne répond pas : elasticmq.conf est-il valide ? ${(error as Error).message}\n${(await tryDocker(["logs", name])).output.split("\n").slice(-15).join("\n")}`);
        await sleep(200);
      }
    }
  });
  after(() => tryDocker(["rm", "-f", name]));

  beforeEach(async () => {
    work = await mkdtemp(join(tmpdir(), "exercice-"));
    base = join(work, "statistiques.db");
  });
  afterEach(async () => {
    await Promise.all(consumers.map((consumer) => consumer.kill()));
    consumers = [];
    await rm(work, { recursive: true, force: true, maxRetries: 5 });
  });

  it("chaque clic est compté", async () => {
    await sendAll(Array.from({ length: 25 }, () => click("simple")));
    start();
    await expectCount("simple", 25, 10, "");
  });

  it("un clic livré deux fois ne compte qu'une fois, même après un redémarrage", async () => {
    const twice = Array.from({ length: 10 }, () => click("double"));
    await sendAll([...twice, ...twice]);
    const first = start();
    await expectCount("double", 10, 10, "Une file peut livrer deux fois le même message : à quoi le reconnaître ?");
    await first.kill();
    await sendAll(twice);
    start();
    await sleep(3000);
    await expectCount("double", 10, 5, "Après un redémarrage, le consommateur a oublié les clics déjà comptés.");
  });

  it("un arrêt brutal ne perd aucun clic, et n'en compte aucun deux fois", async () => {
    await sendAll(Array.from({ length: 40 }, () => click("panne")));
    for (let i = 0; i < 2; i++) {
      const consumer = start();
      const before = count("panne");
      const deadline = Date.now() + 8000;
      while (count("panne") < before + 5 && Date.now() < deadline) await sleep(5);
      // Entre deux clics comptés, le consommateur cherche un pays : c'est là que l'arrêt fait le plus de dégâts.
      await sleep(15);
      await consumer.kill();
    }
    start();
    await expectCount("panne", 40, 20, "Que devient un message si le consommateur s'arrête juste après l'avoir reçu ? Le délai de visibilité est-il bien de 2 secondes ?");
  });

  it("trois consommateurs en parallèle comptent juste", async () => {
    const events = Array.from({ length: 90 }, () => click("parallele"));
    // Dix clics, puis les dix mêmes : deux consommateurs reçoivent la même série au même moment.
    for (let i = 0; i < events.length; i += 10) {
      const series = events.slice(i, i + 10);
      for (const body of [...series, ...series]) await queue("clics").send(body);
    }
    for (let i = 0; i < 3; i++) start();
    await expectCount("parallele", 90, 20, "Deux consommateurs ont traité le même clic au même moment : que se passe-t-il entre « déjà compté ? » et l'écriture ?");
  });

  it("un message illisible finit dans la file « clics-rejetes », sans bloquer les autres", async () => {
    const broken = `illisible ${randomUUID()}`;
    await sendAll([broken, JSON.stringify({ code: "incomplet" }), ...Array.from({ length: 10 }, () => click("sain"))]);
    const consumer = start();
    await expectCount("sain", 10, 10, "Un message illisible ne doit pas empêcher de traiter les suivants.");
    const rejected: string[] = [];
    const deadline = Date.now() + 25_000;
    while (rejected.length < 2 && Date.now() < deadline) {
      try {
        for (const message of await queue("clics-rejetes").receive()) {
          rejected.push(message.body);
          await queue("clics-rejetes").acknowledge(message);
        }
      } catch (error) {
        assert.fail(`La file « clics-rejetes » ne répond pas : est-elle déclarée dans elasticmq.conf ? L'erreur : ${(error as Error).message}`);
      }
    }
    assert.ok(rejected.includes(broken), "Le message illisible n'est pas arrivé dans « clics-rejetes ». Après combien de livraisons « clics » doit-elle y renoncer ?");
    assert.equal(consumer.process.exitCode, null, "Le consommateur s'est arrêté.");
    assert.equal(count("incomplet"), 0, "Un événement incomplet a été compté.");
  });
});
