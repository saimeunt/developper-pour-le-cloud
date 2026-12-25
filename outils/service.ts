/** Outils des tests : lancer un service comme le ferait une plateforme cloud (un processus, des variables d'environnement). */
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";

/**
 * Un port libre de la machine, tiré au hasard entre 20000 et 32000 : au-delà, le système attribue lui-même des
 * ports aux connexions sortantes, et pourrait reprendre celui-ci avant que le service ne démarre.
 */
export async function freePort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const port = 20_000 + Math.floor(Math.random() * 12_000);
    const free = await new Promise<boolean>((resolve) => {
      const server = createServer();
      server.once("error", () => resolve(false));
      server.listen(port, () => server.close(() => resolve(true)));
    });
    if (free) return port;
  }
  throw new Error("Aucun port libre trouvé entre 20000 et 32000.");
}

export interface Service {
  process: ChildProcess;
  /** Ce que le service a écrit sur sa sortie standard, puis sur sa sortie d'erreur. */
  stdout: () => string;
  stderr: () => string;
  /** Le code de sortie, une fois le processus terminé (`null` s'il a été tué par un signal). */
  exited: Promise<number | null>;
  /** Arrêt brutal, pour le nettoyage après un test. */
  kill: () => Promise<void>;
}

/** Lance `file` avec exactement les variables `env` (plus PATH) : rien d'autre n'est hérité de votre terminal. */
export function launch(file: string, env: Record<string, string>): Service {
  const inherited = Object.fromEntries(["PATH", "SystemRoot", "HOME", "TMPDIR"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
  const child = spawn(process.execPath, [file], { env: { ...inherited, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  let err = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => (out += chunk));
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (err += chunk));
  const exited = new Promise<number | null>((resolve) => child.once("close", (code) => resolve(code)));
  return {
    process: child,
    stdout: () => out,
    stderr: () => err,
    exited,
    kill: async () => {
      child.kill("SIGKILL");
      await exited;
    },
  };
}

/** Attend que le port réponde ; échoue avec la sortie du service s'il s'arrête ou ne répond pas. */
export async function waitForPort(service: Service, port: number, timeoutMs = 3000): Promise<void> {
  let stopped = false;
  void service.exited.then(() => (stopped = true));
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline && !stopped) {
    try {
      await fetch(`http://127.0.0.1:${port}/`, { redirect: "manual" });
      return;
    } catch {
      await sleep(50);
    }
  }
  const output = `${service.stdout()}${service.stderr()}`.trim() || "(rien)";
  throw new Error(`Le service ${stopped ? "s'est arrêté" : `n'écoute pas sur le port ${port}`}. A-t-il bien lu la variable PORT ? Sa sortie :\n${output}`);
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `promise`, ou `undefined` si elle n'aboutit pas à temps. */
export function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<undefined>((resolve) => (timer = setTimeout(() => resolve(undefined), ms)));
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
