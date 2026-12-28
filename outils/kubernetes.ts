/** Outils des tests : un espace de noms jetable dans le cluster « cours », et un pod client pour interroger les services. */
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { sleep } from "./service.ts";

// Toujours ce contexte : les tests ne touchent jamais un autre cluster.
const CONTEXT = "kind-cours";

export interface Result {
  code: number | null;
  stdout: string;
  output: string;
}

/** Au-delà, la commande est abandonnée : les attentes des tests durent deux minutes au plus. */
const MAX_MS = 5 * 60_000;
const FROZEN = "Le cluster ne répond plus : Docker tourne-t-il ? Relancez « node jour-3/preparer.ts ».";

/** Lance `kubectl …` dans le cluster du cours, sans lever d'erreur si la commande échoue. Échoue si le cluster ne répond plus. */
export function tryKubectl(args: string[], input = ""): Promise<Result> {
  // `rollout`, `wait` et `exec` attendent volontiers, et ont leur propre délai.
  const waits = args.some((arg) => ["rollout", "wait", "exec"].includes(arg));
  return new Promise((resolve, reject) => {
    const child = spawn("kubectl", ["--context", CONTEXT, ...(waits ? [] : ["--request-timeout=30s"]), ...args]);
    let stdout = "";
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      reject(new Error(`${FROZEN}\nCommande abandonnée après ${MAX_MS / 60_000} minutes : kubectl ${args.join(" ")}`));
    }, MAX_MS);
    child.once("error", () => {
      clearTimeout(timer);
      reject(new Error("La commande « kubectl » est introuvable. Voir l'installation dans jour-3/README.md."));
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stdout: stdout.trim(), output: output.trim() });
    });
    // Si kubectl s'arrête avant d'avoir lu son entrée, son code de sortie suffit.
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

export async function kubectl(args: string[], input = ""): Promise<string> {
  const { code, stdout, output } = await tryKubectl(args, input);
  if (code !== 0) throw new Error(`« kubectl ${args.join(" ")} » a échoué :\n${output.split("\n").slice(-20).join("\n")}`);
  return stdout;
}

/** Recommence `check` jusqu'à ce qu'il n'échoue plus ; au bout du délai, relance sa dernière erreur. */
export async function eventually<T>(check: () => Promise<T>, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await sleep(1000);
    }
  }
}

export interface Pod {
  metadata: { name: string; deletionTimestamp?: string };
  spec: { containers: Container[] };
  status: { podIP?: string;  containerStatuses?: { ready: boolean; restartCount: number }[] };
}
export interface Container {
  name: string;
  image: string;
  ports?: { name?: string; containerPort: number }[];
  livenessProbe?: { httpGet?: { path?: string; port: number | string; scheme?: string } };
  readinessProbe?: object;
  resources?: { requests?: Record<string, string>; limits?: Record<string, string> };
}

const CLIENT = "client-des-tests";

/** Un espace de noms jetable, où les tests appliquent vos manifestes. */
export class Namespace {
  readonly name: string;
  /** Le contenu du Secret « acces-stockage » : vos manifestes ne doivent pas le remplacer. */
  readonly secret: Record<string, string>;
  /** Les déploiements qui n'ont pas démarré : inutile de faire attendre les tests suivants. */
  readonly #failed = new Set<string>();
  constructor(prefix: string) {
    this.name = `${prefix}-${randomBytes(3).toString("hex")}`;
    const password = randomBytes(12).toString("hex");
    this.secret = { "mot-de-passe": password, url: `redis://:${password}@stockage:6379` };
  }

  /** Crée l'espace de noms, le Secret « acces-stockage » (mot de passe tiré au hasard) et le pod client. */
  async create(labels: Record<string, string> = {}): Promise<void> {
    const { code, output } = await tryKubectl(["get", "nodes"]);
    if (code !== 0) throw new Error(`Le cluster du cours ne répond pas. Lancez « node jour-3/preparer.ts ».\n${output}`);
    const restricted = { allowPrivilegeEscalation: false, runAsNonRoot: true, runAsUser: 1000, capabilities: { drop: ["ALL"] }, seccompProfile: { type: "RuntimeDefault" } };
    const objects = [
      { apiVersion: "v1", kind: "Namespace", metadata: { name: this.name, labels } },
      { apiVersion: "v1", kind: "Secret", metadata: { name: "acces-stockage", namespace: this.name }, stringData: this.secret },
      {
        apiVersion: "v1",
        kind: "Pod",
        metadata: { name: CLIENT, namespace: this.name },
        // L'image de l'API contient Node.js : elle sert aussi de client.
        spec: { terminationGracePeriodSeconds: 0, containers: [{ name: "client", image: "api-liens:1.0", command: ["node", "-e", "setInterval(() => {}, 1e6)"], securityContext: restricted }] },
      },
    ];
    await kubectl(["apply", "-f", "-"], objects.map((object) => JSON.stringify(object)).join("\n---\n"));
    await this.run("wait", "--for=condition=Ready", `pod/${CLIENT}`, "--timeout=90s");
  }

  /** `kubectl …` dans cet espace de noms. */
  run(...args: string[]): Promise<string> {
    return kubectl(["-n", this.name, ...args]);
  }

  apply(dir: string): Promise<string> {
    return this.run("apply", "-f", dir);
  }

  /** Attend la fin du déploiement ; en cas d'échec, montre l'état des pods et les derniers événements. */
  async rollout(deployment: string, seconds = 60): Promise<void> {
    const { code, output } = await tryKubectl(["-n", this.name, "rollout", "status", `deployment/${deployment}`, `--timeout=${seconds}s`]);
    if (code === 0) return;
    this.#failed.add(deployment);
    if (output.includes("NotFound")) throw new Error(`Le Deployment « ${deployment} » n'existe pas : est-il décrit dans jour-3/manifestes ?`);
    const pods = await tryKubectl(["-n", this.name, "get", "pods"]);
    const events = await tryKubectl(["-n", this.name, "get", "events", "--field-selector=type=Warning", "--sort-by=.lastTimestamp", "-o", "custom-columns=OBJET:.involvedObject.name,RAISON:.reason,MESSAGE:.message"]);
    throw new Error(`Le déploiement « ${deployment} » n'aboutit pas :\n${output}\n\n${pods.output}\n\n${events.output.split("\n").slice(-8).join("\n")}`);
  }

  /** Échoue tout de suite si un déploiement n'a pas démarré. */
  ensureStarted(): void {
    if (this.#failed.size > 0) throw new Error(`Corrigez d'abord le démarrage de : ${[...this.#failed].join(", ")}.`);
  }

  async json<T>(...args: string[]): Promise<T> {
    return JSON.parse(await this.run("get", ...args, "-o", "json")) as T;
  }

  /** Les pods d'une application (étiquette `app`), hors pods en cours d'arrêt. */
  async pods(app: string): Promise<Pod[]> {
    const { items } = await this.json<{ items: Pod[] }>("pods", "-l", `app=${app}`);
    return items.filter((pod) => !pod.metadata.deletionTimestamp);
  }

  async readyPods(app: string): Promise<Pod[]> {
    return (await this.pods(app)).filter((pod) => pod.status.containerStatuses?.every((status) => status.ready));
  }

  /** Exécute un programme JavaScript dans le pod client ; renvoie ce qu'il passe à `print`. */
  async inside<T>(script: string): Promise<T> {
    const program = `const print = (value) => console.log(JSON.stringify(value)); (async () => { ${script} })().catch((error) => { console.error(error.cause?.message ?? error.message); process.exit(1); });`;
    const { code, stdout, output } = await tryKubectl(["-n", this.name, "exec", CLIENT, "--", "node", "-e", program]);
    if (code !== 0) throw new Error(`Requête impossible depuis l'intérieur du cluster : ${output.split("\n")[0]}`);
    return JSON.parse(stdout) as T;
  }

  /** Une requête HTTP depuis l'intérieur du cluster. */
  request(url: string, options: { method?: string; body?: unknown } = {}): Promise<{ status: number; location: string | null; body: string }> {
    const init = { method: options.method ?? "GET", redirect: "manual", ...(options.body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(options.body) } : {}) };
    return this.inside(`const r = await fetch(${JSON.stringify(url)}, { ...${JSON.stringify(init)}, signal: AbortSignal.timeout(5000) }); print({ status: r.status, location: r.headers.get("location"), body: await r.text() });`);
  }

  async createLink(): Promise<{ code: string; lien: string }> {
    // Un Service met un instant à connaître ses nouveaux pods : on insiste si la connexion est refusée.
    const { status, body } = await eventually(() => this.request("http://api/liens", { method: "POST", body: { url: "https://exemple.fr/cible" } }), 20_000);
    if (status !== 201) throw new Error(`POST http://api/liens répond ${status} au lieu de 201 : l'API joint-elle le stockage (REDIS_URL) ?`);
    return JSON.parse(body) as { code: string; lien: string };
  }

  async remove(): Promise<void> {
    await tryKubectl(["delete", "namespace", this.name, "--wait=false"]);
  }
}
