import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { eventually, Namespace } from "../../outils/kubernetes.ts";
import { sleep } from "../../outils/service.ts";

const manifests = join(import.meta.dirname, "../manifestes");
const ns = new Namespace("tp33");

/** Au-delà, la mise à jour a échoué de toute façon (voir `rollout`). */
const MAX_LOAD_MS = 150_000;

/**
 * Envoie des requêtes sans interruption jusqu'à `stopLoad(name)`, une connexion par requête ; compte les échecs.
 * Quelques centaines par seconde au plus : au-delà, on remplit la table des connexions de Linux, qui jette alors des
 * paquets, et l'on ne teste plus la mise à jour.
 */
const load = (name: string, url: string, expected: number) =>
  ns.inside<{ total: number; failures: number; example: string }>(`
    const http = require("node:http");
    const { existsSync } = require("node:fs");
    const end = Date.now() + ${MAX_LOAD_MS};
    const going = () => Date.now() < end && !existsSync("/tmp/fin-${name}");
    let total = 0, failures = 0, example = "";
    const once = () => new Promise((done) => {
      const fail = (reason) => { failures++; example ||= reason; done(); };
      const req = http.get(${JSON.stringify(url)}, { agent: false, timeout: 3000 }, (res) => { res.resume(); res.once("end", () => res.statusCode === ${expected} ? done() : fail("statut " + res.statusCode)); });
      req.once("timeout", () => req.destroy(new Error("délai dépassé")));
      req.once("error", (error) => fail(error.message));
    });
    await Promise.all(Array.from({ length: 5 }, async () => { while (going()) { total++; await once(); await new Promise((r) => setTimeout(r, 20)); } }));
    print({ total, failures, example });`);
const stopLoad = (name: string) => ns.inside(`require("node:fs").writeFileSync("/tmp/fin-${name}", ""); print(true);`);

describe("TP 3.3 · Livrer sans coupure", () => {
  before(async () => {
    await ns.create();
    await ns.apply(manifests);
    for (const app of ["stockage", "api", "redirecteur"]) await ns.rollout(app);
  });
  after(() => ns.remove());

  it("un HorizontalPodAutoscaler garde de 3 à 6 redirecteurs, selon le processeur", async () => {
    interface Hpa {
      spec: { minReplicas: number; maxReplicas: number; scaleTargetRef: { kind: string; name: string }; metrics?: { resource?: { name: string; target: { averageUtilization?: number } } }[] };
      status: { conditions?: { type: string; status: string; message: string }[] };
    }
    const { items } = await ns.json<{ items: Hpa[] }>("hpa");
    const hpa = items.find((item) => item.spec.scaleTargetRef.kind === "Deployment" && item.spec.scaleTargetRef.name === "redirecteur");
    assert.ok(hpa, "Aucun HorizontalPodAutoscaler ne vise le Deployment « redirecteur ».");
    assert.equal(hpa.spec.minReplicas, 3, "minReplicas doit valoir 3.");
    assert.equal(hpa.spec.maxReplicas, 6, "maxReplicas doit valoir 6.");
    const cpu = hpa.spec.metrics?.find((metric) => metric.resource?.name === "cpu")?.resource;
    assert.ok(cpu?.target.averageUtilization, "Le HorizontalPodAutoscaler doit viser une utilisation moyenne du processeur (averageUtilization).");
    await eventually(async () => assert.ok((await ns.readyPods("redirecteur")).length >= 3, "Il n'y a pas 3 redirecteurs prêts."), 60_000);
    await eventually(async () => {
      const current = (await ns.json<{ items: Hpa[] }>("hpa")).items.find((item) => item.spec.scaleTargetRef.name === "redirecteur");
      const active = current?.status.conditions?.find((condition) => condition.type === "ScalingActive");
      assert.equal(active?.status, "True", `Le HorizontalPodAutoscaler ne sait pas mesurer le processeur : ${active?.message ?? "pas encore d'état"}`);
    }, 120_000);
  });

  it("appliquer de nouveau les manifestes ne change pas le nombre de redirecteurs", async () => {
    const replicas = () => ns.run("get", "deployment", "redirecteur", "-o", "jsonpath={.spec.replicas}");
    // On imite une montée en charge. Plusieurs essais : le HorizontalPodAutoscaler peut corriger ce nombre entre-temps.
    await eventually(async () => {
      await ns.run("scale", "deployment/redirecteur", "--replicas=4");
      await ns.apply(manifests);
      assert.equal(await replicas(), "4", "« kubectl apply » défait le travail du HorizontalPodAutoscaler. Quel champ du Deployment faut-il lui laisser ?");
    }, 5000);
  });

  it("une mise à jour ne fait échouer aucune requête", async () => {
    const { code } = await ns.createLink();
    const update = async (app: string, url: string, expected: number) => {
      await ns.rollout(app);
      const running = load(app, url, expected);
      // Une erreur sera relue plus bas : ne pas la laisser interrompre le test avant.
      running.catch(() => {});
      try {
        await sleep(2000);
        await ns.run("rollout", "restart", `deployment/${app}`);
        await ns.rollout(app, 120);
        // Les nouveaux pods sont là, mais les derniers anciens finissent de s'arrêter.
        await sleep(10_000);
      } finally {
        await stopLoad(app);
      }
      const { total, failures, example } = await running;
      assert.ok(total > 500, `Seulement ${total} requêtes envoyées : le service répond-il ?`);
      assert.equal(failures, 0, `${failures} requêtes sur ${total} ont échoué pendant la mise à jour de « ${app} » (${example}).`);
    };
    // L'une après l'autre : deux mises à jour en même temps se disputeraient le processeur du poste.
    await update("redirecteur", `http://redirecteur/${code}`, 302);
    await update("api", "http://api/sante", 200);
  });
});
