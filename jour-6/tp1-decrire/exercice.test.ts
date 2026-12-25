import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { Bench } from "../banc.ts";

const bench = new Bench(`exercice-6-1-${process.pid}`);
const env = (name: string) => ["-var", `environnement=${name}`];
const table = async (name: string) => {
  const { status, body } = await bench.aws("dynamodb", "DynamoDB_20120810.DescribeTable", { TableName: name });
  assert.equal(status, 200, `La table « ${name} » n'existe pas.`);
  return (JSON.parse(body) as { Table: { KeySchema: unknown; AttributeDefinitions: { AttributeName: string; AttributeType: string }[]; BillingModeSummary?: { BillingMode: string }; DeletionProtectionEnabled?: boolean } }).Table;
};

describe("TP 6.1 · Décrire une infrastructure", () => {
  let failure = "";
  before(async () => {
    await bench.start();
    // Deux environnements, deux dossiers : chacun a son état.
    await Promise.all(["dev", "prod"].map((name) => bench.copy(import.meta.dirname, name)));
    await Promise.all(["dev", "prod"].map(async (name) => {
      await bench.tofu(name, "init");
      const { code, output } = await bench.tryTofu(name, "apply", "-auto-approve", ...env(name));
      if (code !== 0) failure ||= `« tofu apply -var environnement=${name} » a échoué :\n${output.trim().split("\n").slice(-25).join("\n")}`;
    }));
  });
  after(() => bench.stop());

  it("les deux environnements se créent et coexistent", async () => {
    assert.equal(failure, "", failure);
    for (const name of ["dev", "prod"]) {
      assert.equal((await bench.s3("GET", `liens-${name}`)).status, 200, `Le bucket « liens-${name} » n'existe pas.`);
      await table(`clics-${name}`);
      const outputs = JSON.parse(await bench.tofu(name, "output", "-json")) as Record<string, { value: unknown } | undefined>;
      assert.deepEqual([outputs.bucket?.value, outputs.table?.value], [`liens-${name}`, `clics-${name}`], "Les sorties « bucket » et « table » doivent donner les noms créés.");
    }
  });

  it("le bucket garde les anciennes versions, et ne peut pas devenir public", async () => {
    assert.match((await bench.s3("GET", "liens-dev?versioning")).body, /<Status>Enabled</, "Les anciennes versions des objets ne sont pas gardées.");
    const { body } = await bench.s3("GET", "liens-dev?publicAccessBlock");
    for (const rule of ["BlockPublicAcls", "IgnorePublicAcls", "BlockPublicPolicy", "RestrictPublicBuckets"]) {
      assert.match(body, new RegExp(`<${rule}>true<`, "i"), `L'accès public n'est pas entièrement bloqué : ${rule}.`);
    }
  });

  it("la table range les clics par lien, puis par instant, et se paie à l'usage", async () => {
    const { KeySchema, AttributeDefinitions, BillingModeSummary } = await table("clics-dev");
    assert.deepEqual(KeySchema, [{ AttributeName: "lien", KeyType: "HASH" }, { AttributeName: "instant", KeyType: "RANGE" }]);
    assert.ok(AttributeDefinitions.every((attribute) => attribute.AttributeType === "S"), "Les deux clés sont des textes.");
    assert.equal(BillingModeSummary?.BillingMode, "PAY_PER_REQUEST");
  });

  it("appliquer deux fois ne change rien", async () => {
    assert.equal(failure, "", failure);
    const { code, output } = await bench.tryTofu("dev", "plan", "-detailed-exitcode", ...env("dev"));
    assert.equal(code, 0, `Un nouveau plan propose encore des changements :\n${output}`);
  });

  it("une modification faite à la main est corrigée", async () => {
    await bench.s3("PUT", "liens-dev?versioning", '<VersioningConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><Status>Suspended</Status></VersioningConfiguration>');
    assert.match((await bench.s3("GET", "liens-dev?versioning")).body, /<Status>Suspended</, "Le bucket « liens-dev » n'existe pas encore : commencez par lui.");
    await bench.tofu("dev", "apply", "-auto-approve", ...env("dev"));
    assert.match((await bench.s3("GET", "liens-dev?versioning")).body, /<Status>Enabled</, "Quelqu'un a suspendu les versions dans la console, et « apply » ne les a pas rétablies.");
  });

  it("un environnement inconnu est refusé avant toute création", async () => {
    const { code, output } = await bench.tryTofu("dev", "plan", ...env("prdo"));
    assert.notEqual(code, 0, "« prdo » est une faute de frappe : le plan devrait la refuser.");
    assert.doesNotMatch(output, /undeclared variable/, "La variable « environnement » n'est pas déclarée.");
  });

  it("« destroy » efface tout en dev, mais la table de prod résiste", async () => {
    assert.equal(failure, "", failure);
    await bench.tofu("dev", "destroy", "-auto-approve", ...env("dev"));
    assert.equal((await bench.s3("GET", "liens-dev")).status, 404, "Le bucket de dev existe encore.");
    assert.equal((await table("clics-prod")).DeletionProtectionEnabled, true, "La table de prod doit être protégée contre la suppression.");
    await bench.aws("dynamodb", "DynamoDB_20120810.DeleteTable", { TableName: "clics-prod" });
    await table("clics-prod");
  });
});
