import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { eventually, Namespace } from "../../outils/kubernetes.ts";
import { sleep } from "../../outils/service.ts";

const manifests = join(import.meta.dirname, "../manifestes");
const ns = new Namespace("tp32");
const apps = ["stockage", "api", "redirecteur"];

describe("TP 3.2 · Prêt pour la production", () => {
  before(async () => {
    // Le cluster refuse ici tout pod qui ne respecte pas le profil de sécurité « restricted ».
    await ns.create({ "pod-security.kubernetes.io/enforce": "restricted" });
    await ns.apply(manifests);
  });
  after(() => ns.remove());

  it("les pods respectent le profil de sécurité « restricted »", async () => {
    const results = await Promise.allSettled(apps.map((app) => ns.rollout(app)));
    for (const result of results) if (result.status === "rejected") throw result.reason;
  });

  it("le stockage exige le mot de passe du Secret « acces-stockage »", async () => {
    ns.ensureStarted();
    const reply = await ns.inside<string>(
      `const socket = require("node:net").connect(6379, "stockage"); socket.setTimeout(5000, () => socket.destroy(new Error("délai dépassé"))); socket.write("GET cle\\r\\n"); const reply = await new Promise((ok, ko) => { socket.once("data", (d) => ok(String(d))); socket.once("error", ko); }); socket.destroy(); print(reply);`,
    );
    assert.match(reply, /NOAUTH/, "Le stockage répond à un client sans mot de passe.");
    await ns.createLink();
  });

  it("aucun mot de passe n'est écrit dans les manifestes", async () => {
    const secrets = await ns.json<{ items: { metadata: { name: string } }[] }>("secrets");
    assert.deepEqual(secrets.items.map((s) => s.metadata.name), ["acces-stockage"], "Vos manifestes ne doivent pas créer de Secret : il finirait dans le dépôt git.");
    const { data } = await ns.json<{ data?: Record<string, string> }>("secret", "acces-stockage");
    const current = Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [key, Buffer.from(value, "base64").toString()]));
    // Sans montrer les valeurs : un mot de passe n'a rien à faire dans la sortie d'un test.
    assert.ok(Object.entries(ns.secret).every(([key, value]) => current[key] === value), "Vos manifestes redéfinissent le Secret « acces-stockage » : il ne doit pas figurer dans vos fichiers.");
    for (const app of ["api", "redirecteur"]) {
      const spec = await ns.run("get", "deployment", app, "-o", "jsonpath={.spec.template.spec}");
      assert.match(spec, /acces-stockage/, `« ${app} » doit lire REDIS_URL dans le Secret « acces-stockage ».`);
    }
  });

  it("chaque conteneur réserve du processeur et de la mémoire, et limite sa mémoire", async () => {
    for (const app of apps) {
      const pods = await ns.pods(app);
      assert.ok(pods.length > 0, `Aucun pod « ${app} ».`);
      for (const { resources } of pods[0]!.spec.containers) {
        assert.ok(resources?.requests?.cpu, `« ${app} » : il manque resources.requests.cpu.`);
        assert.ok(resources?.requests?.memory, `« ${app} » : il manque resources.requests.memory.`);
        assert.ok(resources?.limits?.memory, `« ${app} » : il manque resources.limits.memory.`);
      }
    }
  });

  it("api et redirecteur ont une livenessProbe et une readinessProbe", async () => {
    for (const app of ["api", "redirecteur"]) {
      for (const probe of ["livenessProbe", "readinessProbe"]) {
        assert.ok(await ns.run("get", "deployment", app, "-o", `jsonpath={.spec.template.spec.containers[0].${probe}}`), `« ${app} » n'a pas de ${probe}.`);
      }
    }
  });

  it("stockage en panne : l'API ne reçoit plus de trafic, mais n'est pas redémarrée", async () => {
    ns.ensureStarted();
    await eventually(async () => assert.ok((await ns.readyPods("api")).length >= 2, "Il faut d'abord deux pods « api » prêts."), 20_000);
    const [pod] = await ns.pods("api");
    const container = pod?.spec.containers[0];
    assert.ok(container?.readinessProbe, "« api » n'a pas de readinessProbe : Kubernetes ne peut pas savoir qu'elle a perdu son stockage.");
    await ns.run("scale", "deployment/stockage", "--replicas=0");
    await eventually(async () => assert.equal((await ns.readyPods("api")).length, 0, "Sans stockage, les pods « api » se déclarent toujours prêts : quelle route interroge leur readinessProbe ?"), 60_000);
    // La sonde peut être trop lente pour redémarrer les pods pendant ce test : on l'interroge aussi nous-mêmes.
    const probe = container.livenessProbe?.httpGet;
    if (probe) {
      const port = container.ports?.find(({ name }) => name === probe.port)?.containerPort ?? probe.port;
      const { status } = await ns.request(`http://${pod?.status.podIP}:${port}${probe.path ?? "/"}`);
      assert.ok(status < 400, "Stockage en panne, la livenessProbe de l'API échoue : Kubernetes finira par la redémarrer, ce qui ne répare rien. Quelle route la sonde interroge-t-elle ?");
    }
    // Une livenessProbe branchée sur le stockage redémarrerait les pods pendant ce délai.
    await sleep(35_000);
    const restarts = (await ns.pods("api")).flatMap((pod) => pod.status.containerStatuses ?? []).reduce((sum, status) => sum + status.restartCount, 0);
    assert.equal(restarts, 0, "Kubernetes a redémarré l'API parce que le stockage est en panne : cela ne répare rien. Quelle route interroge la livenessProbe ?");
    await ns.run("scale", "deployment/stockage", "--replicas=1");
    await eventually(async () => assert.ok((await ns.readyPods("api")).length >= 2, "L'API ne redevient pas prête au retour du stockage."), 90_000);
  });

});
