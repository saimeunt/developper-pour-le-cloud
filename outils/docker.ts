/** Outils des tests : piloter Docker depuis la ligne de commande, comme vous le feriez à la main. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { sleep } from "./service.ts";

export interface Result {
  code: number | null;
  stdout: string;
  /** Tout ce que la commande a écrit, erreurs comprises. */
  output: string;
}

interface Options {
  cwd?: string;
  env?: Record<string, string>;
  /** Interrompt la commande dès que sa sortie contient ce motif. */
  stopOn?: RegExp;
}

/** Aucune commande du cours ne dure aussi longtemps, même une première construction d'image. */
const MAX_MS = 15 * 60_000;
/** Un moteur qui fonctionne donne sa version en moins d'une seconde. */
const CHECK_MS = 30_000;
const FROZEN = "Docker ne répond pas : est-il démarré ? Essayez « docker version » dans un terminal ; si rien ne s'affiche, redémarrez Docker.";

/** Un seul contrôle par programme, avant la première commande. */
let available: Promise<void> | undefined;
/** Une commande n'a jamais fini : inutile d'attendre autant pour les suivantes. */
let frozen = false;

async function checkEngine(): Promise<void> {
  const { code, output } = await run(["version", "--format", "{{.Server.Version}}"], {}, CHECK_MS);
  if (code !== 0) throw new Error(`${FROZEN}\n${output.trim()}`);
}

/** Lance `docker …` et attend la fin, sans lever d'erreur si la commande échoue. Échoue si Docker ne répond pas. */
export async function tryDocker(args: string[], options: Options = {}): Promise<Result> {
  await (available ??= checkEngine());
  if (frozen) throw new Error(FROZEN);
  return run(args, options, MAX_MS);
}

function run(args: string[], options: Options, maxMs: number): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = spawn("docker", args, { cwd: options.cwd, env: { ...process.env, ...options.env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let output = "";
    const receive = (chunk: string) => {
      output += chunk;
      if (options.stopOn?.test(output)) child.kill();
    };
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      receive(chunk);
    });
    child.stderr.setEncoding("utf8").on("data", receive);
    const timer = setTimeout(() => {
      frozen = true;
      child.kill("SIGKILL");
      // Sans attendre « close » : un programme lancé par docker peut garder ces sorties ouvertes.
      child.stdout.destroy();
      child.stderr.destroy();
      reject(new Error(`${FROZEN}\nCommande abandonnée après ${maxMs / 1000} secondes : docker ${args.join(" ")}\n${output.trim()}`));
    }, maxMs);
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("La commande « docker » est introuvable. Docker est-il installé ?"));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), output });
    });
  });
}

/** Lance `docker …` ; en cas d'échec, l'erreur montre la commande et la fin de sa sortie. */
export async function docker(args: string[], options: Options = {}): Promise<string> {
  const { code, stdout, output } = await tryDocker(args, options);
  if (code !== 0) throw new Error(`« docker ${args.join(" ")} » a échoué :\n${output.trim().split("\n").slice(-25).join("\n")}`);
  return stdout;
}

/**
 * Construit une image fournie, sauf si elle existe déjà et que `files` n'a pas changé : `docker build` interroge les
 * registres même quand il n'a rien à faire. `args` : les options de `docker build`, dossier compris.
 */
export async function buildOnce(tag: string, files: string[], args: string[]): Promise<void> {
  const hash = createHash("sha256");
  // Sans les retours chariot que git ajoute parfois sous Windows.
  for (const file of files) hash.update((await readFile(file, "utf8")).replaceAll("\r\n", "\n")).update("\0");
  const label = `cours.empreinte=${hash.digest("hex")}`;
  const existing = await tryDocker(["image", "inspect", tag, "--format", '{{range $nom, $valeur := .Config.Labels}}{{$nom}}={{$valeur}}{{"\\n"}}{{end}}']);
  if (existing.code === 0 && existing.stdout.split("\n").includes(label)) return;
  const { code, output } = await tryDocker(["build", "-q", "-t", tag, "--label", label, ...args]);
  if (code === 0) return;
  const reason = output.trim().split("\n").slice(-25).join("\n");
  if (existing.code !== 0) throw new Error(`L'image « ${tag} » ne se construit pas :\n${reason}`);
  console.warn(`L'image « ${tag} » ne se reconstruit pas (réseau absent ?) : on garde celle de votre poste.\n${reason}`);
}

/** Une copie jetable du dossier `dir`, pour y ajouter ou y modifier des fichiers sans toucher à votre travail. */
export async function temporaryCopy(dir: string): Promise<{ dir: string; remove: () => Promise<void> }> {
  const copy = await mkdtemp(join(tmpdir(), "exercice-"));
  await cp(dir, copy, { recursive: true, filter: (path) => !["node_modules", "dist", "target"].includes(basename(path)) });
  return { dir: copy, remove: () => rm(copy, { recursive: true, force: true }) };
}

export interface Container {
  id: string;
  /** L'adresse, sur votre machine, du port du conteneur. */
  url: string;
}

/** Démarre un conteneur en publiant `port` sur un port libre de votre machine. */
export async function runContainer(image: string, port: number, env: Record<string, string> = {}): Promise<Container> {
  const variables = Object.entries(env).flatMap(([name, value]) => ["-e", `${name}=${value}`]);
  // Créer, puis démarrer : si le démarrage échoue, « docker run » laisserait un conteneur sans nom.
  const id = await docker(["create", "-p", `127.0.0.1::${port}`, ...variables, image]);
  const started = await tryDocker(["start", id]);
  if (started.code !== 0) {
    await tryDocker(["rm", "-f", id]);
    throw new Error(`Le conteneur ne démarre pas :\n${started.output.trim()}`);
  }
  const published = await tryDocker(["port", id, String(port)]);
  if (published.code !== 0) {
    const logs = (await tryDocker(["logs", id])).output.trim();
    await tryDocker(["rm", "-f", id]);
    throw new Error(`Le conteneur s'est arrêté dès son démarrage. Ses logs :\n${logs || "(rien)"}`);
  }
  return { id, url: `http://${published.stdout.split("\n")[0]}` };
}

/** Attend que `url` réponde 200 ; sinon, échoue avec les logs du conteneur. */
export async function waitForOk(container: Container, path: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let last = "aucune réponse";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${container.url}${path}`, { signal: AbortSignal.timeout(1000) });
      if (res.status === 200) return;
      last = `statut ${res.status}`;
    } catch {
      last = "aucune réponse";
    }
    await sleep(100);
  }
  const logs = (await tryDocker(["logs", container.id])).output.trim();
  throw new Error(`GET ${path} ne répond pas 200 (${last}). Les logs du conteneur :\n${logs || "(rien)"}`);
}

/** Les utilisateurs (UID) des processus du conteneur, vus depuis la machine hôte. */
export async function processUids(id: string): Promise<string[]> {
  return (await docker(["top", id, "-eo", "uid,pid"])).split("\n").slice(1).map((line) => line.trim().split(/\s+/)[0]!);
}

/** Arrête le conteneur comme le ferait une plateforme (SIGTERM, puis SIGKILL après 10 secondes). */
export async function stopContainer(id: string): Promise<{ seconds: number; exitCode: number }> {
  const start = Date.now();
  await docker(["stop", "-t", "10", id]);
  const seconds = (Date.now() - start) / 1000;
  return { seconds, exitCode: Number(await docker(["inspect", id, "--format", "{{.State.ExitCode}}"])) };
}
