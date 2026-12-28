import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { eventually, Namespace } from "../../outils/kubernetes.ts";

const manifests = join(import.meta.dirname, "../manifestes");
const ns = new Namespace("tp31");

describe("TP 3.1 · Premier déploiement", () => {
  before(async () => {
    await ns.create();
    await ns.apply(manifests);
  });
  after(() => ns.remove());

  for (const app of ["stockage", "api", "redirecteur"]) {
    it(`le Deployment « ${app} » démarre`, () => ns.rollout(app));
  }

  it("api et redirecteur ont au moins deux pods prêts", () => {
    ns.ensureStarted();
    return eventually(async () => {
      for (const app of ["api", "redirecteur"]) {
        const count = (await ns.readyPods(app)).length;
        assert.ok(count >= 2, `« ${app} » a ${count} pod(s) prêt(s) portant l'étiquette app=${app}, il en faut au moins 2.`);
      }
    }, 60_000);
  });

  it("chaque Service envoie le trafic vers ses pods", () => {
    ns.ensureStarted();
    return eventually(async () => {
      for (const app of ["api", "redirecteur"]) {
        const slices = await ns.json<{ items: { endpoints: { conditions: { ready?: boolean } }[] | null }[] }>("endpointslices", "-l", `kubernetes.io/service-name=${app}`);
        const count = slices.items.flatMap((slice) => slice.endpoints ?? []).filter((endpoint) => endpoint.conditions.ready).length;
        assert.ok(count >= 2, `Le Service « ${app} » trouve ${count} pod(s) : son « selector » correspond-il aux étiquettes des pods ?`);
      }
    }, 30_000);
  });

  it("un lien créé par l'API est suivi par le redirecteur, sur le port 80 des Services", async () => {
    ns.ensureStarted();
    const { code, lien } = await ns.createLink();
    assert.equal(lien, `http://localhost:8080/${code}`, "BASE_URL doit valoir http://localhost:8080, l'adresse du redirecteur une fois le port redirigé : la valeur par défaut du service ne convient pas.");
    const res = await ns.request(`http://redirecteur/${code}`);
    assert.equal(res.status, 302, "Le redirecteur ne trouve pas le lien : utilise-t-il le même stockage que l'API ?");
    assert.equal(res.location, "https://exemple.fr/cible", "Le redirecteur ne renvoie pas vers l'adresse d'origine.");
  });

  it("un pod supprimé est remplacé", async () => {
    ns.ensureStarted();
    const [victim] = await ns.readyPods("api");
    assert.ok(victim, "Aucun pod « api » prêt.");
    await ns.run("delete", "pod", victim.metadata.name, "--wait=false");
    await eventually(async () => {
      const names = (await ns.readyPods("api")).map((pod) => pod.metadata.name);
      assert.ok(names.length >= 2 && !names.includes(victim.metadata.name), "Le pod supprimé n'a pas été remplacé.");
    }, 60_000);
  });
});
