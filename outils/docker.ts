/** Outils des tests : piloter Docker depuis la ligne de commande, comme vous le feriez à la main. */
import { spawn } from "node:child_process";
import { cp, mkdtemp, rm } from "node:fs/promises";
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

/** Lance `docker …` et attend la fin, sans lever d'erreur si la commande échoue. */
export function tryDocker(args: string[], options: Options = {}): Promise<Result> {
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
    child.once("error", () => reject(new Error("La commande « docker » est introuvable. Docker est-il installé ?")));
    child.once("close", (code) => resolve({ code, stdout: stdout.trim(), output }));
  });
}

/** Lance `docker …` ; en cas d'échec, l'erreur montre la commande et la fin de sa sortie. */
export async function docker(args: string[], options: Options = {}): Promise<string> {
  const { code, stdout, output } = await tryDocker(args, options);
  if (code !== 0) throw new Error(`« docker ${args.join(" ")} » a échoué :\n${output.trim().split("\n").slice(-25).join("\n")}`);
  return stdout;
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
  const id = await docker(["run", "-d", "-p", `127.0.0.1::${port}`, ...variables, image]);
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
