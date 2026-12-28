import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";

const container = `exercice-8-2-${process.pid}`;
let work = "";

/** `[série, valeurs]` : les valeurs, une par minute, dans la notation de promtool (« 0+60x30 » : +60 par minute, 30 fois). */
type Series = [series: string, values: string];

/** Combien d'alertes `name` sont déclenchées à la minute `minute`, d'après le moteur de Prometheus. `severity` : seulement celles de cette gravité. */
async function firing(name: string, minute: number, series: Series[], severity?: string): Promise<number> {
  const labels = `alertname="${name}", alertstate="firing"${severity ? `, gravite="${severity}"` : ""}`;
  for (const expected of [0, 1, 2, 3]) {
    const test = {
      rule_files: ["/regles/alertes.yml"],
      evaluation_interval: "30s",
      tests: [
        {
          interval: "1m",
          input_series: series.map(([name, values]) => ({ series: name, values })),
          promql_expr_test: [{ expr: `count(ALERTS{${labels}}) or vector(0)`, eval_time: `${minute}m`, exp_samples: [{ labels: "{}", value: expected }] }],
        },
      ],
    };
    const file = `test-${Math.random().toString(36).slice(2)}.yml`;
    // Le JSON est aussi du YAML.
    await writeFile(join(work, file), JSON.stringify(test));
    await docker(["cp", "-q", join(work, file), `${container}:/regles/${file}`]);
    const { code, output } = await tryDocker(["exec", container, "promtool", "test", "rules", `/regles/${file}`]);
    if (code === 0) return expected;
    if (!/exp:/.test(output)) throw new Error(`Prometheus refuse vos règles :\n${output}`);
  }
  return 4;
}

const requests = (instance: string, status: number, perMinute: string, route = "/:code"): Series => [`http_requetes_total{job="liens", instance="${instance}", route="${route}", statut="${status}"}`, perMinute];
/** Un histogramme : `fast` requêtes par minute sous 0,1 s, et `slow` entre 1 et 2,5 s. */
function durations(instance: string, fast: number, slow: number, route = "/:code"): Series[] {
  const bucket = (le: string, perMinute: number): Series => [`http_duree_secondes_bucket{job="liens", instance="${instance}", route="${route}", le="${le}"}`, `0+${perMinute}x60`];
  const all = fast + slow;
  return [
    ...["0.1", "0.25", "0.5", "1"].map((le) => bucket(le, fast)),
    bucket("2.5", all),
    bucket("+Inf", all),
    [`http_duree_secondes_sum{job="liens", instance="${instance}", route="${route}"}`, `0+${fast * 0.05 + slow * 2}x60`],
    [`http_duree_secondes_count{job="liens", instance="${instance}", route="${route}"}`, `0+${all}x60`],
  ];
}

describe("TP 8.2 · Des alertes qui réveillent à bon escient", { concurrency: 4 }, () => {
  before(async () => {
    work = await mkdtemp(join(tmpdir(), "exercice-"));
    await docker(["run", "-d", "--name", container, "--user", "root", "--entrypoint", "sleep", "prom/prometheus:v3.17.0", "600"]);
    await docker(["exec", container, "mkdir", "/regles"]);
    await docker(["cp", "-q", join(import.meta.dirname, "alertes.yml"), `${container}:/regles/alertes.yml`]);
    const { code, output } = await tryDocker(["exec", container, "promtool", "check", "rules", "/regles/alertes.yml"]);
    if (code !== 0) throw new Error(`alertes.yml n'est pas valide :\n${output}`);
  });
  after(async () => {
    await tryDocker(["rm", "-f", "-v", container]);
    await rm(work, { recursive: true, force: true });
  });

  it("TauxErreurEleve : 10 % d'erreurs pendant un quart d'heure", async () => {
    const series = [requests("a", 302, "0+540x60"), requests("a", 500, "0+60x60")];
    assert.equal(await firing("TauxErreurEleve", 20, series), 1, "10 % des requêtes échouent depuis 20 minutes, et personne n'est prévenu.");
    const night = [requests("a", 302, "0+9x60"), requests("a", 500, "0+1x60")];
    assert.equal(await firing("TauxErreurEleve", 30, night), 1, "La nuit, avec 10 requêtes par minute, 10 % d'erreurs doivent alerter aussi.");
  });

  it("TauxErreurEleve : beaucoup de trafic et peu d'erreurs, tout va bien", async () => {
    assert.equal(await firing("TauxErreurEleve", 30, [requests("a", 302, "0+59400x60"), requests("a", 500, "0+600x60")]), 0, "1 % d'erreurs, sur 60 000 requêtes par minute : le seuil est de 5 %.");
  });

  it("TauxErreurEleve : un incident de deux minutes ne réveille personne", async () => {
    // Des erreurs seulement pendant les minutes 11 et 12.
    const series = [requests("a", 302, "0+600x60"), requests("a", 500, "0x10 300 600x47")];
    for (const minute of [11, 12, 13, 14, 16, 25]) assert.equal(await firing("TauxErreurEleve", minute, series), 0, `L'incident a duré deux minutes, mais l'alerte se déclenche à la minute ${minute}.`);
  });

  it("TauxErreurEleve : sans trafic, ou sans aucune erreur, pas d'alerte", async () => {
    assert.equal(await firing("TauxErreurEleve", 30, [requests("a", 302, "100x60"), requests("a", 500, "5x60")]), 0, "Il n'y a plus de trafic : aucune requête n'échoue.");
    assert.equal(await firing("TauxErreurEleve", 30, [requests("a", 302, "0+600x60")]), 0, "Aucune requête n'échoue, et l'alerte se déclenche quand même.");
  });

  it("un problème sur trois instances donne une alerte, et non trois", async () => {
    const instances = ["a", "b", "c"];
    assert.equal(await firing("TauxErreurEleve", 20, instances.flatMap((name) => [requests(name, 302, "0+80x60"), requests(name, 500, "0+20x60")])), 1, "Le même incident doit donner une seule alerte TauxErreurEleve.");
    assert.equal(await firing("ReponsesLentes", 30, instances.flatMap((name) => durations(name, 80, 20))), 1, "Le même incident doit donner une seule alerte ReponsesLentes.");
  });

  it("un problème sur deux routes donne une alerte, et non deux", async () => {
    const routes = ["/:code", "/liens"];
    assert.equal(await firing("TauxErreurEleve", 20, routes.flatMap((route) => [requests("a", 302, "0+80x60", route), requests("a", 500, "0+20x60", route)])), 1, "Le même incident touche deux routes : il doit donner une seule alerte TauxErreurEleve.");
    assert.equal(await firing("ReponsesLentes", 30, routes.flatMap((route) => durations("a", 80, 20, route))), 1, "Le même incident touche deux routes : il doit donner une seule alerte ReponsesLentes.");
  });

  it("ReponsesLentes : une requête sur dix prend plus d'une seconde", async () => {
    assert.equal(await firing("ReponsesLentes", 30, durations("a", 540, 60)), 1, "10 % des utilisateurs attendent plus d'une seconde. La durée moyenne, elle, reste bonne.");
  });

  it("ReponsesLentes : une requête sur cent, ce n'est pas assez pour alerter", async () => {
    assert.equal(await firing("ReponsesLentes", 30, durations("a", 594, 6)), 0, "95 % des requêtes répondent en moins de 0,1 seconde.");
    assert.equal(await firing("ReponsesLentes", 7, durations("a", 540, 60)), 0, "La lenteur ne dure que depuis 7 minutes : il faut attendre 10 minutes.");
  });

  it("ServiceAbsent : toutes les instances sont tombées, ou ont disparu", async () => {
    const up = (instance: string, values: string): Series => [`up{job="liens", instance="${instance}"}`, values];
    assert.equal(await firing("ServiceAbsent", 15, [up("a", "1x5 0x30"), up("b", "1x5 0x30")]), 1, "Les deux instances sont arrêtées depuis près de 10 minutes.");
    assert.equal(await firing("ServiceAbsent", 30, [up("a", "1x5 _x30"), requests("autre", 200, "0+1x60")]), 1, "Le service a disparu : la mesure « up » n'existe même plus. Que vaut une comparaison avec rien ?");
    assert.equal(await firing("ServiceAbsent", 15, [up("a", "1x40"), up("b", "0x40")]), 0, "Une instance sur deux répond : le service fonctionne.");
    assert.equal(await firing("ServiceAbsent", 7, [up("a", "1x5 0 1x30")]), 0, "Une seule mesure manquée ne suffit pas.");
  });

  it("chaque alerte dit si elle est urgente", async () => {
    const incidents: [name: string, severity: string, series: Series[]][] = [
      ["TauxErreurEleve", "urgent", [requests("a", 302, "0+80x60"), requests("a", 500, "0+20x60")]],
      ["ReponsesLentes", "a_traiter", durations("a", 80, 20)],
      ["ServiceAbsent", "urgent", [['up{job="liens", instance="a"}', "0x60"]]],
    ];
    for (const [name, severity, series] of incidents) assert.equal(await firing(name, 30, series, severity), 1, `Pendant un incident, aucune alerte « ${name} » de gravité « ${severity} » : se déclenche-t-elle, et avec la bonne étiquette « gravite » ?`);
  });
});
