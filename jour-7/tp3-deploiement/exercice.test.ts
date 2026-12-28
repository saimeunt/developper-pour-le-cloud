import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { within } from "../../outils/service.ts";
import { deploy } from "./deployer.ts";
import { Platform } from "./plateforme.ts";

interface Observation {
  outcome: string;
  /** Les réponses reçues par les utilisateurs. */
  total: number;
  errors: number;
  /** Les réponses données par la nouvelle version pendant le déploiement, et leurs erreurs. */
  candidate: number;
  candidateErrors: number;
  running: string[];
  stable: string;
  /** La plus grande part de trafic donnée à la candidate avant de la garder. */
  maxShare: number;
  /** Les requêtes terminées par la candidate au moment de la garder ou de lui retirer le trafic. */
  decidedAfter: number | undefined;
}

/** Déploie `version` à la place de « v1 », pendant que des utilisateurs envoient des requêtes. */
async function observe(version: string, { quietMs = 0 } = {}): Promise<Observation> {
  const platform = new Platform();
  try {
    await platform.open("v1");
    let active = true;
    let decided = false;
    const seen = { total: 0, errors: 0, candidate: 0, candidateErrors: 0 };
    const user = async () => {
      while (active) {
        const res = await fetch(platform.url).catch(() => undefined);
        await res?.arrayBuffer();
        seen.total++;
        const failed = !res?.ok;
        if (failed) seen.errors++;
        if (res?.headers.get("x-version") === version && !decided) {
          seen.candidate++;
          if (failed) seen.candidateErrors++;
        }
        await sleep(2);
      }
    };
    const start = async () => void (await Promise.all(Array.from({ length: 20 }, user)));
    let users = quietMs ? Promise.resolve() : start();
    await sleep(100);
    const deployment = deploy(platform, version).finally(() => (decided = true));
    if (quietMs) {
      // La nuit : aucun utilisateur, donc aucune information sur la nouvelle version.
      await sleep(quietMs);
      assert.ok(!decided, "Personne n'a encore utilisé la nouvelle version, et la décision est déjà prise.");
      users = start();
    }
    const outcome = await within(deployment, 15_000);
    assert.ok(outcome, "Le déploiement n'est toujours pas terminé après 15 secondes.");
    await sleep(200);
    active = false;
    await users;
    const before = platform.history.slice(0, platform.history.findLastIndex(({ percent }) => percent === 100) >>> 0);
    const exposed = platform.history.findIndex(({ percent }) => percent > 0);
    const decidedAfter = platform.history.slice(exposed + 1).find(({ percent }) => percent === 0 || percent === 100)?.requests;
    return { outcome, ...seen, running: platform.running.map((instance) => instance.version), stable: platform.stable.version, maxShare: Math.max(0, ...before.map(({ percent }) => percent)), decidedAfter };
  } finally {
    await platform.close();
  }
}

function assertEnoughRequests({ decidedAfter }: Observation) {
  if (decidedAfter !== undefined) assert.ok(decidedAfter >= 50, `La décision a été prise après ${decidedAfter} requêtes seulement : il en faut 50 au moins, quel que soit le temps que cela prend.`);
}

function assertCancelled(result: Observation) {
  assert.equal(result.outcome, "annulée", "Cette version ne devait pas être gardée.");
  assert.equal(result.stable, "v1", "La version stable doit rester v1.");
  assert.deepEqual(result.running, ["v1"], "Après une annulation, il ne doit rester que l'ancienne version.");
}

// Un déploiement qui attend sans fin garderait ce programme ouvert, et votre terminal avec.
after(() => void setTimeout(() => process.exit(1), 3000).unref());

describe("TP 7.3 · Déployer sans que cela se voie", { concurrency: 4 }, () => {
  it("une bonne version remplace l'ancienne, sans une seule erreur", async () => {
    const result = await observe("v2");
    assert.equal(result.outcome, "déployée", "Cette version est saine : elle devait être gardée.");
    assert.equal(result.stable, "v2", "La nouvelle version doit devenir la version stable.");
    assert.deepEqual(result.running, ["v2"], "L'ancienne version doit être arrêtée.");
    assert.equal(result.errors, 0, `${result.errors} requêtes sur ${result.total} ont échoué pendant le déploiement. Que deviennent celles qui étaient en cours ?`);
    assert.ok(result.maxShare > 0 && result.maxShare <= 10, "La nouvelle version doit d'abord recevoir un peu de trafic, 10 % au plus.");
    assertEnoughRequests(result);
  });

  it("une version lente à démarrer ne reçoit rien avant d'être prête", async () => {
    const result = await observe("v2-lente-a-demarrer");
    assert.equal(result.outcome, "déployée", "Cette version met 1,5 seconde à démarrer, puis fonctionne.");
    assert.equal(result.errors, 0, `${result.errors} requêtes ont échoué : la version a reçu du trafic avant d'être prête, ou des requêtes en cours ont été coupées.`);
  });

  it("une version qui ne démarre pas est abandonnée, sans aucun effet", async () => {
    for (const result of await Promise.all(["v2-plante", "v2-jamais-prete"].map((version) => observe(version)))) {
      assertCancelled(result);
      assert.equal(result.errors, 0, "Les utilisateurs ne devaient rien remarquer.");
    }
  });

  it("une version qui se dégrade est annulée, avant de toucher tout le monde", async () => {
    const result = await observe("v2-degradee");
    assertCancelled(result);
    assertEnoughRequests(result);
    assert.ok(result.maxShare <= 10, "La version défectueuse a reçu plus de 10 % du trafic.");
    assert.equal(result.errors, result.candidateErrors, "Des requêtes en cours ont été coupées pendant l'annulation.");
  });

  it("une erreur isolée ne suffit pas pour annuler", async () => {
    assert.equal((await observe("v2-premiere-erreur")).outcome, "déployée", "Une seule erreur, à la toute première requête : 2 % sur 50 requêtes.");
  });

  it("sans trafic, pas de décision", async () => {
    const result = await observe("v2", { quietMs: 1500 });
    assert.equal(result.outcome, "déployée", "Cette version est saine : une fois le trafic revenu, elle devait être gardée.");
    assertEnoughRequests(result);
  });
});
