import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { sleep } from "../../outils/service.ts";

const name = `exercice-5-3-${process.pid}`;
const workers: Record<"normal" | "panne", string> = { normal: "", panne: "" };

async function start(kind: keyof typeof workers, ...options: string[]): Promise<void> {
  const id = `${name}-${kind}`;
  const command = ["npx", "cf", "dev", "--ip", "0.0.0.0", "--port", "8787", "--show-interactive-dev-session=false", ...options];
  await docker(["run", "-d", "--name", id, "-p", "127.0.0.1::8787", name, ...command]);
  const url = `http://${(await docker(["port", id, "8787"])).split("\n")[0]}`;
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, { signal: AbortSignal.timeout(10_000) });
      workers[kind] = url;
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error(`Le Worker ne répond pas. Ses logs :\n${(await tryDocker(["logs", id])).output.split("\n").slice(-25).join("\n")}`);
}

const save = async (code: string, url: string, worker = workers.normal) => {
  const res = await fetch(`${worker}/liens/${code}`, { method: "PUT", body: JSON.stringify({ url }) });
  assert.equal(res.status, 200, `PUT /liens/${code} répond ${res.status} : ${await res.text()}`);
};
const visit = async (code: string, worker = workers.normal) => {
  const res = await fetch(`${worker}/${code}`, { redirect: "manual" });
  await res.arrayBuffer();
  return res.status === 302 ? res.headers.get("location") : res.status;
};
/** Combien de fois la base a été interrogée pour ce code. */
const reads = async (code: string) => {
  await sleep(300);
  return (await docker(["logs", `${name}-normal`])).split("\n").filter((line) => line.includes(`Lecture en base : ${code}`)).length;
};
const cf = (...args: string[]) => docker(["exec", `${name}-normal`, "npx", "cf", ...args, "--local"]);

describe("TP 5.3 · Un cache en périphérie", () => {
  before(async () => {
    await docker(["build", "-q", "-t", name, import.meta.dirname]);
    await Promise.all([start("normal"), start("panne", "--var", "CACHE_EN_PANNE:oui")]);
  });
  after(async () => {
    await tryDocker(["rm", "-f", `${name}-normal`, `${name}-panne`]);
    await tryDocker(["image", "rm", "-f", name]);
  });

  it("un lien visité six fois n'est lu qu'une fois en base", async () => {
    await save("populaire", "https://exemple.fr/populaire");
    for (let i = 0; i < 6; i++) assert.equal(await visit("populaire"), "https://exemple.fr/populaire", "Le lien ne mène pas à la bonne adresse.");
    const count = await reads("populaire");
    assert.ok(count <= 1, `La base a été interrogée ${count} fois pour 6 visites.`);
  });

  it("une modification ou une suppression est visible à la visite suivante", async () => {
    await save("change", "https://exemple.fr/avant");
    assert.equal(await visit("change"), "https://exemple.fr/avant", "Avant toute modification, le lien ne mène pas à la bonne adresse.");
    await save("change", "https://exemple.fr/apres");
    assert.equal(await visit("change"), "https://exemple.fr/apres", "Le cache sert encore l'ancienne adresse.");
    assert.equal((await fetch(`${workers.normal}/liens/change`, { method: "DELETE" })).status, 204, "DELETE /liens/:code doit répondre 204.");
    assert.equal(await visit("change"), 404, "Le cache sert encore un lien supprimé.");
  });

  it("un code inconnu, demandé en boucle, n'épuise pas la base", async () => {
    for (let i = 0; i < 6; i++) assert.equal(await visit("inconnu"), 404, "Un code inconnu doit toujours répondre 404, même depuis le cache.");
    const count = await reads("inconnu");
    assert.ok(count <= 1, `La base a été interrogée ${count} fois pour un code qui n'existe pas. L'absence d'un lien est aussi une information.`);
    await save("inconnu", "https://exemple.fr/enfin");
    assert.equal(await visit("inconnu"), "https://exemple.fr/enfin", "Le lien vient d'être créé, mais le cache le dit toujours inconnu.");
  });

  it("tout ce qui est en cache finit par expirer", async () => {
    const keys = JSON.parse(await cf("kv", "keys", "list", "--namespace-id", "cache")) as { name: string; expiration?: number }[];
    assert.ok(keys.length > 0, "Le cache est vide.");
    const eternal = keys.filter((key) => !key.expiration).map((key) => key.name);
    assert.deepEqual(eternal, [], "Ces clés n'expirent jamais : une seule invalidation manquée, et l'erreur dure pour toujours.");
  });

  it("cache en panne : le service continue, plus lentement", async () => {
    await save("secours", "https://exemple.fr/secours", workers.panne);
    assert.equal(await visit("secours", workers.panne), "https://exemple.fr/secours", "Sans cache, la redirection ne fonctionne plus.");
    assert.equal(await visit("absent", workers.panne), 404, "Cache en panne : un code inconnu doit toujours répondre 404.");
  });

  it("chaque nuit, tous les liens sont sauvegardés dans le stockage objet", async () => {
    await save("sauve", "https://exemple.fr/sauve");
    // 3 mars 2027 à 3 h, heure universelle.
    const res = await fetch(`${workers.normal}/cdn-cgi/handler/scheduled?cron=0+3+*+*+*&time=${Date.UTC(2027, 2, 3, 3)}`);
    assert.equal(res.status, 200, `La tâche planifiée a échoué : ${await res.text()}`);
    const { code, stdout } = await tryDocker(["exec", `${name}-normal`, "npx", "cf", "r2", "objects", "get", "liens/2027-03-03.json", "--bucket-name", "sauvegardes", "--local", "--text"]);
    assert.equal(code, 0, "L'objet « liens/2027-03-03.json » est absent du bucket : son nom contient la date prévue (scheduledTime), et non l'heure de l'ordinateur.");
    const links = JSON.parse(stdout) as { code: string; url: string }[];
    assert.ok(links.some((link) => link.code === "sauve" && link.url === "https://exemple.fr/sauve") && links.some((link) => link.code === "populaire"), "La sauvegarde ne contient pas tous les liens, sous la forme [{ code, url }].");
  });
});
