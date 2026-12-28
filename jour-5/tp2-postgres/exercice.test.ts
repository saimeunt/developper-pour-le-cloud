import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdir, mkdtemp, readFile, rm, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { launch, sleep } from "../../outils/service.ts";

const dir = import.meta.dirname;
const container = `exercice-5-2-${process.pid}`;
let work = "";

const sql = async (database: string, query: string) => docker(["exec", container, "psql", "-U", "postgres", "-d", database, "-v", "ON_ERROR_STOP=1", "-qAt", "-c", query]);
const tryScript = async (file: string, ...args: string[]) => {
  // Les arguments passent par le script lui-même : `launch` ne transmet que des variables.
  const wrapper = join(work, `lancer-${file}-${Math.random()}.mjs`);
  await writeFile(wrapper, `process.argv.splice(2, 9, ...${JSON.stringify(args)}); await import(${JSON.stringify(new URL(file, import.meta.url).href)});`);
  const service = launch(wrapper, { CONTENEUR: container });
  const code = await service.exited;
  return { code, output: `${service.stdout()}${service.stderr()}`.trim() };
};
async function script(file: string, ...args: string[]): Promise<void> {
  const { code, output } = await tryScript(file, ...args);
  assert.equal(code, 0, `« node ${file} ${args.join(" ")} » a échoué :\n${output}`);
}
/** Une empreinte du contenu, pour comparer deux bases. */
const content = (database: string) =>
  sql(database, "SELECT (SELECT count(*) || md5(string_agg(l::text, '' ORDER BY code)) FROM liens l), (SELECT count(*) || md5(string_agg(c::text, '' ORDER BY id)) FROM clics c)");

describe("TP 5.2 · Faire évoluer, sauvegarder, restaurer", () => {
  before(async () => {
    work = await mkdtemp(join(tmpdir(), "exercice-"));
    await docker(["run", "-d", "--name", container, "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:18-alpine", "-c", "fsync=off"]);
    for (let i = 0; (await tryDocker(["exec", container, "pg_isready", "-h", "127.0.0.1"])).code !== 0; i++) {
      if (i > 100) throw new Error("PostgreSQL ne démarre pas.");
      await sleep(300);
    }
    // La production : la première migration, puis des données, dont quelques événements comptés deux fois.
    await mkdir(join(work, "migrations"));
    await cp(join(dir, "migrations/001-initiale.sql"), join(work, "migrations/001-initiale.sql"));
    await sql("postgres", "CREATE DATABASE production");
    await script("migrer.ts", "production", join(work, "migrations"));
    await sql("production", `
      INSERT INTO liens (code, url) SELECT 'lien-' || i, 'https://exemple.fr/' || i FROM generate_series(1, 2000) i;
      INSERT INTO clics (evenement, code, pays, instant)
        SELECT 'evt-' || i, 'lien-' || (i % 2000 + 1), 'FR', now() - (i % 86400) * interval '1 minute' FROM generate_series(1, 200000) i;
      INSERT INTO clics (evenement, code, pays, instant) SELECT evenement, code, pays, instant FROM clics WHERE id <= 40;
      INSERT INTO clics (evenement, code, pays, instant) SELECT evenement, code, pays, instant FROM clics WHERE id <= 10;
      ANALYZE;`);
    await script("migrer.ts", "production");
    await sql("production", "ANALYZE");
  });
  after(async () => {
    await tryDocker(["rm", "-f", "-v", container]);
    await rm(work, { recursive: true, force: true });
  });

  it("la requête des statistiques ne lit plus que les clics utiles", async () => {
    const plan = await sql("production", `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) ${await readFile(join(dir, "statistiques.sql"), "utf8")}`);
    assert.doesNotMatch(plan, /Seq Scan on clics/, `PostgreSQL parcourt encore toute la table « clics » :\n${plan}`);
    assert.doesNotMatch(plan, /Rows Removed by Filter: [1-9]/, `PostgreSQL lit des clics, puis en écarte une partie (« Rows Removed by Filter ») : l'index ne connaît pas toutes les conditions de la requête.\n${plan}`);
    // La première ligne « Buffers » compte tout ce que la requête a lu, en pages de 8 Ko. Il suffit d'une page par clic, au pire.
    const pages = [...(plan.match(/Buffers: shared (.*)/)?.[1] ?? "").matchAll(/(?:hit|read)=(\d+)/g)].reduce((sum, match) => sum + Number(match[1]), 0);
    assert.ok(pages < 200, `La requête lit ${pages} pages pour quelques dizaines de clics : dans quel ordre l'index range-t-il ses colonnes ?\n${plan}`);
  });

  it("les doublons ont disparu, et ne peuvent plus revenir", async () => {
    assert.equal(await sql("production", "SELECT count(DISTINCT evenement) FROM clics"), "200000", "Des événements ont été perdus : il faut garder un exemplaire de chacun.");
    assert.equal(await sql("production", "SELECT count(*) FROM clics"), "200000", "Il reste des événements en double.");
    const insert = "INSERT INTO clics (evenement, code, pays, instant) VALUES ('evt-1', 'lien-2', 'FR', now()) ON CONFLICT (evenement) DO NOTHING";
    const { code, output } = await tryDocker(["exec", container, "psql", "-U", "postgres", "-d", "production", "-v", "ON_ERROR_STOP=1", "-qAt", "-c", insert]);
    assert.equal(code, 0, `La base doit garantir elle-même l'unicité d'un événement :\n${output}`);
    assert.equal(await sql("production", "SELECT count(*) FROM clics"), "200000", "Un événement déjà enregistré a été ajouté une seconde fois.");
  });

  it("chaque lien a un propriétaire, et l'ancienne version de l'API fonctionne encore", async () => {
    assert.equal(await sql("production", "SELECT count(*) FROM liens WHERE proprietaire = 'inconnu'"), "2000", "Les liens existants doivent recevoir le propriétaire « inconnu ».");
    // Pendant une mise à jour progressive, l'ancienne version écrit et lit encore, sans connaître la colonne.
    await sql("production", "INSERT INTO liens (code, url) VALUES ('ancien', 'https://exemple.fr/ancien')");
    assert.equal(await sql("production", "SELECT url FROM liens WHERE code = 'ancien'"), "https://exemple.fr/ancien", "L'ancienne version de l'API ne relit plus le lien qu'elle vient de créer.");
    const { code } = await tryDocker(["exec", container, "psql", "-U", "postgres", "-d", "production", "-v", "ON_ERROR_STOP=1", "-c", "INSERT INTO liens (code, url, proprietaire) VALUES ('vide', 'https://exemple.fr', NULL)"]);
    assert.notEqual(code, 0, "La base accepte un lien dont le propriétaire est NULL.");
  });

  it("une sauvegarde restaurée redonne toute la base, règles comprises", async () => {
    const file = join(work, "complete.dump");
    await script("sauvegarder.ts", "production", file);
    const before = await content("production");
    await script("restaurer.ts", file, "copie");
    assert.equal(await content("copie"), before, "Les données restaurées diffèrent de l'original.");
    const objects = "SELECT string_agg(indexdef, ';' ORDER BY indexname) FROM pg_indexes WHERE schemaname = 'public'";
    assert.equal(await sql("copie", objects), await sql("production", objects), "Il manque des index ou des contraintes dans la base restaurée.");
    assert.equal(await content("production"), before, "La restauration a modifié la base d'origine.");
  });

  it("une sauvegarde qui échoue le dit, et ne détruit pas la précédente", async () => {
    const file = join(work, "precedente.dump");
    await script("sauvegarder.ts", "production", file);
    const good = await readFile(file);
    const { code } = await tryScript("sauvegarder.ts", "base_absente", file);
    assert.notEqual(code, 0, "La sauvegarde a échoué, mais le script se termine avec le code 0 : personne ne sera prévenu.");
    assert.ok(existsSync(file) && good.equals(await readFile(file)), "La sauvegarde ratée a remplacé la bonne. À quel moment donner au fichier son nom définitif ?");
  });

  it("une restauration n'écrase jamais une base existante, et signale un fichier abîmé", async () => {
    const file = join(work, "abimee.dump");
    await script("sauvegarder.ts", "production", file);
    const before = await content("production");
    assert.notEqual((await tryScript("restaurer.ts", file, "production")).code, 0, "Restaurer sur une base existante doit échouer.");
    assert.equal(await content("production"), before, "La base de production a été modifiée.");
    await truncate(file, Math.floor((await stat(file)).size / 2));
    assert.notEqual((await tryScript("restaurer.ts", file, "abimee")).code, 0, "Le fichier est incomplet, mais le script se termine avec le code 0.");
  });
});
