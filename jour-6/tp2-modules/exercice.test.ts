import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker } from "../../outils/docker.ts";
import { Bench } from "../banc.ts";

const bench = new Bench(`exercice-6-2-${process.pid}`);
const dir = import.meta.dirname;

interface Change {
  address: string;
  type: string;
  change: { actions: string[]; before: { bucket?: string } | null; after: { name?: string; location?: string } | null };
}
interface StateModule {
  address?: string;
  resources?: { type: string; values: { bucket?: string; name?: string } }[];
  child_modules?: StateModule[];
}
const flatten = (module: StateModule): StateModule[] => [module, ...(module.child_modules ?? []).flatMap(flatten)];

describe("TP 6.2 · Réorganiser sans détruire", () => {
  let failure = "";
  let changes: Change[] = [];
  before(async () => {
    await bench.start();
    // La production actuelle, avec des données dedans.
    await bench.copy(join(dir, "production"), "production");
    await bench.tofu("production", "init");
    await bench.tofu("production", "apply", "-auto-approve");
    assert.equal((await bench.createBucket("liens-journaux")).status, 200, "Mise en place du test : le bucket « liens-journaux » n'a pas pu être créé.");
    for (const bucket of ["liens-apercus", "liens-sauvegardes", "liens-journaux"]) assert.equal((await bench.s3("PUT", `${bucket}/temoin.txt`, `donnée de ${bucket}`)).status, 200, `Mise en place du test : impossible d'écrire dans « ${bucket} ».`);
    // Votre version prend la suite, avec le même état.
    await bench.copy(dir, "nouvelle");
    await docker(["exec", `${bench.name}-tofu`, "cp", "production/terraform.tfstate", "nouvelle/terraform.tfstate"]);
    const last = (output: string) => output.trim().split("\n").slice(-25).join("\n");
    const init = await bench.tryTofu("nouvelle", "init");
    if (init.code !== 0) return void (failure = `« tofu init » a échoué :\n${last(init.output)}`);
    const plan = await bench.tryTofu("nouvelle", "plan", "-out=plan.bin");
    if (plan.code !== 0) return void (failure = `« tofu plan » a échoué :\n${last(plan.output)}`);
    changes = (JSON.parse(await bench.tofu("nouvelle", "show", "-json", "plan.bin")) as { resource_changes?: Change[] }).resource_changes ?? [];
    // Un plan qui détruit n'est pas appliqué : c'est aussi ce qu'il faudrait faire en vrai.
    if (changes.some(({ change }) => change.actions.includes("delete"))) return;
    // Aucun bucket d'AWS n'est nouveau : en créer un, c'est ignorer celui qui existe.
    const created = changes.filter(({ type, change }) => type === "aws_s3_bucket" && change.actions.includes("create")).map(({ address }) => address);
    if (created.length > 0) return void (failure = `Le plan veut créer un bucket qui existe déjà : OpenTofu ne le connaît pas encore. Il faut le lui faire adopter, et non le créer.\n${created.join("\n")}`);
    const apply = await bench.tryTofu("nouvelle", "apply", "plan.bin");
    if (apply.code !== 0) failure = `« tofu apply » a échoué :\n${last(apply.output)}`;
  });
  after(() => bench.stop());

  it("le plan ne détruit rien", () => {
    const destroyed = changes.filter(({ change }) => change.actions.includes("delete")).map(({ address }) => address);
    assert.deepEqual(destroyed, [], "Ces ressources seraient détruites, avec leurs données. OpenTofu ne sait pas qu'elles ont seulement changé d'adresse.");
  });

  it("le plan s'applique, et un second plan ne propose plus rien", async () => {
    assert.equal(failure, "", failure);
    const { code, output } = await bench.tryTofu("nouvelle", "plan", "-detailed-exitcode");
    assert.equal(code, 0, `Un nouveau plan propose encore des changements :\n${output}`);
  });

  it("les données sont toujours là", async () => {
    for (const bucket of ["liens-apercus", "liens-sauvegardes", "liens-journaux"]) {
      assert.deepEqual(await bench.s3("GET", `${bucket}/temoin.txt`), { status: 200, body: `donnée de ${bucket}` }, `Le contenu de « ${bucket} » a disparu ou changé.`);
    }
  });

  it("les trois buckets d'AWS viennent de modules, avec les mêmes réglages", async () => {
    const state = JSON.parse(await bench.tofu("nouvelle", "show", "-json")) as { values?: { root_module: StateModule } };
    const modules = flatten(state.values?.root_module ?? {});
    for (const bucket of ["liens-apercus", "liens-sauvegardes", "liens-journaux"]) {
      const owner = modules.find((module) => module.resources?.some(({ type, values }) => type === "aws_s3_bucket" && values.bucket === bucket));
      assert.ok(owner, `Le bucket « ${bucket} » n'est pas géré par OpenTofu.`);
      assert.ok(owner.address, `Le bucket « ${bucket} » est encore décrit hors d'un module.`);
      assert.match((await bench.s3("GET", `${bucket}?versioning`)).body, /<Status>Enabled</, `« ${bucket} » ne garde pas les anciennes versions.`);
      assert.match((await bench.s3("GET", `${bucket}?publicAccessBlock`)).body, /<RestrictPublicBuckets>true</i, `« ${bucket} » pourrait devenir public.`);
    }
  });

  it("une copie existe chez un autre fournisseur, avec la même interface", async () => {
    assert.equal(failure, "", failure);
    const { status, body } = await bench.gcs("liens-copie");
    assert.equal(status, 200, "Le bucket « liens-copie » n'existe pas dans Google Cloud.");
    assert.equal((JSON.parse(body) as { versioning?: { enabled?: boolean } }).versioning?.enabled, true, "« liens-copie » ne garde pas les anciennes versions.");
    const state = JSON.parse(await bench.tofu("nouvelle", "show", "-json")) as { values?: { root_module: StateModule } };
    const owner = flatten(state.values?.root_module ?? {}).find((module) => module.resources?.some(({ type, values }) => type === "google_storage_bucket" && values.name === "liens-copie"));
    assert.ok(owner?.address, "Le bucket « liens-copie » est décrit hors d'un module : écrivez-en un, de même interface que celui d'AWS.");
    // La région demandée se lit dans le plan : le simulateur range tout au même endroit.
    const location = changes.find(({ type, change }) => type === "google_storage_bucket" && change.after?.name === "liens-copie")?.change.after?.location;
    assert.equal(location?.toUpperCase(), "EUROPE-WEST9", "« liens-copie » n'est pas dans la région demandée.");
    const outputs = JSON.parse(await bench.tofu("nouvelle", "output", "-json")) as { buckets?: { value: unknown } };
    assert.deepEqual(outputs.buckets?.value, { apercus: "liens-apercus", sauvegardes: "liens-sauvegardes", journaux: "liens-journaux", copie: "liens-copie" }, "La sortie « buckets » doit donner le nom de chacun des quatre buckets.");
  });
});
