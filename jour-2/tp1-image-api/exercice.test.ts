import assert from "node:assert/strict";
import { appendFile, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, processUids, runContainer, stopContainer, temporaryCopy, tryDocker, waitForOk, type Container } from "../../outils/docker.ts";

const dir = import.meta.dirname;
const image = `exercice-2-1-${process.pid}`;
const containers: string[] = [];

async function start(): Promise<Container> {
  const container = await runContainer(image, 3000);
  containers.push(container.id);
  await waitForOk(container, "/sante");
  return container;
}

describe("TP 2.1 · Image de l'API", () => {
  before(() => docker(["build", "-t", image, dir]));
  after(async () => {
    if (containers.length > 0) await tryDocker(["rm", "-f", ...containers]);
    await tryDocker(["image", "rm", "-f", image]);
  });

  it("l'image démarre et GET /sante répond 200", async () => {
    await start();
  });

  it("le contexte de construction ne contient ni node_modules, ni .git, ni .env", async () => {
    const copy = await temporaryCopy(dir);
    const out = await mkdtemp(join(tmpdir(), "contexte-"));
    try {
      await mkdir(join(copy.dir, "node_modules/inutile"), { recursive: true });
      await writeFile(join(copy.dir, "node_modules/inutile/index.js"), "");
      await mkdir(join(copy.dir, ".git"), { recursive: true });
      await writeFile(join(copy.dir, ".git/HEAD"), "");
      await writeFile(join(copy.dir, ".env"), "MOT_DE_PASSE=factice");
      // Une image qui ne contient que le contexte, écrite dans un dossier : on voit ce que Docker reçoit.
      await writeFile(join(copy.dir, "Dockerfile"), "FROM scratch\nCOPY . /\n");
      await docker(["build", "--output", `type=local,dest=${out}`, copy.dir]);
      const received = await readdir(out);
      for (const name of ["node_modules", ".git", ".env"]) assert.ok(!received.includes(name), `« ${name} » est envoyé à Docker : ajoutez-le au fichier .dockerignore.`);
      for (const name of ["package.json", "package-lock.json", "src"]) assert.ok(received.includes(name), `« ${name} » manque au contexte : le fichier .dockerignore est trop large.`);
    } finally {
      await copy.remove();
      await rm(out, { recursive: true, force: true });
    }
  });

  it("modifier le code source ne réinstalle pas les dépendances", async () => {
    const copy = await temporaryCopy(dir);
    try {
      await appendFile(join(copy.dir, "src/serveur.ts"), `\n// modification ${Date.now()}\n`);
      const { code, output } = await tryDocker(["build", "--progress=plain", "--output", "type=cacheonly", copy.dir]);
      assert.equal(code, 0, `La construction échoue après une modification du code :\n${output}`);
      // Sortie de BuildKit : « #12 [build 4/6] RUN npm ci », puis « #12 CACHED » si l'étape est reprise du cache.
      const installs = [...output.matchAll(/^#(\d+) \[.*\] RUN .*npm (?:ci|install|i)\b.*$/gm)].map((match) => match[1]!);
      assert.ok(installs.length > 0, "Aucune étape « RUN npm ci » trouvée dans le Dockerfile (les tests reconnaissent « npm ci » et « npm install »).");
      for (const step of new Set(installs)) assert.match(output, new RegExp(`^#${step} CACHED`, "m"), "« npm ci » est relancé à chaque modification du code. Dans quel ordre faut-il copier les fichiers ?");
    } finally {
      await copy.remove();
    }
  });

  it("l'image pèse moins de 500 Mo", async () => {
    // Selon son magasin d'images, Docker compte ou non les couches compressées en plus des autres : le seuil en tient compte.
    const megabytes = Math.round(Number(await docker(["image", "inspect", image, "--format", "{{.Size}}"])) / 1e6);
    assert.ok(megabytes < 500, `L'image pèse ${megabytes} Mo. Quelle variante de l'image « node » est plus légère ?`);
  });

  it("l'image ne contient pas les dépendances de développement", async () => {
    const { id } = await start();
    const { stdout } = await tryDocker(["exec", id, "node", "-p", "['typescript', 'redis'].filter((name) => require('node:fs').existsSync('node_modules/' + name)).join()"]);
    assert.equal(stdout, "redis", "L'image finale doit contenir la dépendance « redis », mais pas « typescript ».");
  });

  it("le service ne tourne pas en root", async () => {
    const { id } = await start();
    assert.ok((await processUids(id)).every((uid) => uid !== "0" && uid !== "root"), "Un processus du conteneur tourne en root (UID 0).");
  });

  it("docker stop l'arrête proprement, en moins de 5 secondes", async () => {
    const { id } = await start();
    const { seconds, exitCode } = await stopContainer(id);
    assert.ok(seconds < 5, `L'arrêt a pris ${seconds.toFixed(1)} s : le service ne reçoit pas SIGTERM. Quel est le processus numéro 1 ?`);
    assert.equal(exitCode, 0, `Le code de sortie est ${exitCode} au lieu de 0 : le service ne s'est pas arrêté de lui-même.`);
  });
});
