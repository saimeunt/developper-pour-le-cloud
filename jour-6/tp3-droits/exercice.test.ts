import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { Bench, type Identity } from "../banc.ts";

const bench = new Bench(`exercice-6-3-${process.pid}`);
const passwords = [1, 2].map(() => `mdp-${randomBytes(8).toString("hex")}`);
const apply = (version: 1 | 2) => bench.tofu("tp", "apply", "-auto-approve", "-var", `mot_de_passe=${passwords[version - 1]}`, "-var", `version_mot_de_passe=${version}`);
const secret = async () => (JSON.parse((await bench.aws("secretsmanager", "secretsmanager.GetSecretValue", { SecretId: "base-prod" })).body) as { SecretString?: string }).SecretString;

const OTHER = "autre-service";
const API = "apercus/a.png";
const BACKUP = "sauvegardes/base.dump";
type Attempt = [method: string, path: string, what: string];
const WRITE_IMAGE: Attempt = ["PUT", API, "écrire un aperçu"];
const READ_IMAGE: Attempt = ["GET", API, "lire un aperçu"];
const DELETE_IMAGE: Attempt = ["DELETE", API, "effacer un aperçu"];
const WRITE_BACKUP: Attempt = ["PUT", BACKUP, "écrire une sauvegarde"];
const READ_BACKUP: Attempt = ["GET", BACKUP, "lire une sauvegarde"];
const DELETE_BACKUP: Attempt = ["DELETE", BACKUP, "effacer une sauvegarde"];
const LIST: Attempt = ["GET", "", "lister le bucket"];

describe("TP 6.3 · Droits et secrets", () => {
  const users: Record<string, Identity> = {};
  before(async () => {
    await bench.start();
    await bench.copy(import.meta.dirname, "tp");
    await bench.tofu("tp", "init");
    await apply(1);
    for (const key of [API, BACKUP]) assert.equal((await bench.s3("PUT", `liens-prod/${key}`, "contenu")).status, 200, `Mise en place du test : impossible d'écrire « ${key} » dans « liens-prod ».`);
    // Un autre bucket de l'entreprise, rangé de la même façon : aucun de ces services n'a à y toucher.
    assert.equal((await bench.createBucket(OTHER)).status, 200, `Mise en place du test : le bucket « ${OTHER} » n'a pas pu être créé.`);
    for (const key of [API, BACKUP]) assert.equal((await bench.s3("PUT", `${OTHER}/${key}`, "contenu")).status, 200, `Mise en place du test : impossible d'écrire « ${key} » dans « ${OTHER} ».`);
    for (const name of ["api", "sauvegarde", "restauration"]) users[name] = await bench.accessKey(name);
  });
  after(() => bench.stop());

  /** Essaie chaque action avec l'identité de ce service, pendant que le simulateur contrôle les droits. */
  async function check(user: string, allowed: Attempt[], refused: Attempt[]): Promise<void> {
    await bench.enforcePermissions(true);
    try {
      const attempt = async ([method, path]: Attempt, bucket = "liens-prod") => (await bench.s3(method, `${bucket}${path && `/${path}`}`, method === "PUT" ? "contenu" : undefined, users[user])).status;
      for (const action of allowed) assert.ok((await attempt(action)) < 300, `« ${user} » doit pouvoir ${action[2]}.`);
      for (const action of refused) assert.equal(await attempt(action), 403, `« ${user} » n'a pas besoin de pouvoir ${action[2]}.`);
      for (const action of [...allowed, ...refused]) assert.equal(await attempt(action, OTHER), 403, `« ${user} » peut ${action[2]} dans un autre bucket que « liens-prod » : sur quelles ressources portent ses droits ?`);
    } finally {
      await bench.enforcePermissions(false);
    }
  }

  it("api : lit et écrit les aperçus, et rien d'autre", () => check("api", [WRITE_IMAGE, READ_IMAGE], [DELETE_IMAGE, WRITE_BACKUP, READ_BACKUP, DELETE_BACKUP, LIST]));
  it("sauvegarde : écrit des sauvegardes, sans pouvoir les lire ni les effacer", () => check("sauvegarde", [WRITE_BACKUP], [READ_BACKUP, DELETE_BACKUP, WRITE_IMAGE, READ_IMAGE, LIST]));
  it("restauration : liste le bucket et lit les sauvegardes, sans rien modifier", () => check("restauration", [LIST, READ_BACKUP], [WRITE_BACKUP, DELETE_BACKUP, READ_IMAGE, WRITE_IMAGE]));

  it("le mot de passe arrive dans le coffre, mais n'est écrit nulle part ailleurs", async () => {
    assert.equal(await secret(), passwords[0], "Le secret « base-prod » ne contient pas le mot de passe.");
    const state = await bench.read("tp/terraform.tfstate");
    assert.ok(!state.includes(passwords[0]!), "Le mot de passe est en clair dans terraform.tfstate. Le masquer à l'écran ne suffit pas.");
  });

  it("un nouveau mot de passe est transmis quand sa version augmente", async () => {
    await apply(2);
    assert.equal(await secret(), passwords[1], "La version est passée à 2, mais le coffre contient encore l'ancien mot de passe.");
    assert.ok(!(await bench.read("tp/terraform.tfstate")).includes(passwords[1]!), "Le nouveau mot de passe est en clair dans terraform.tfstate.");
  });
});
