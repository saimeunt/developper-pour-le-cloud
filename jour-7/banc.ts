/** Outils des TP 7.1 et 7.2 : un dépôt git jetable, un registre d'images privé, et de quoi exécuter vos workflows. */
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildOnce, docker, tryDocker } from "../outils/docker.ts";
import { sleep } from "../outils/service.ts";

/** Le mot de passe du registre des tests. Il n'arrive dans un workflow que par `secrets.REGISTRE_MOT_DE_PASSE`. */
export const PASSWORD = "mot-de-passe-du-tp";
const HTPASSWD = "ci:$2y$05$2sl/dhEdizmYM7Xh5dBU2O0FtQr2UJH9af4AhFgWzLKL6W04r5QSS";
const PROJECT = "/depot";

/** Construit la machine d'intégration : long la première fois, inutile ensuite. */
export const buildImage = () => {
  const [dockerfile = "", ...packages] = ["image/Dockerfile", "projet/package.json", "projet/package-lock.json"].map((file) => join(import.meta.dirname, file));
  return buildOnce("cours-ci", [dockerfile, ...packages], ["-f", dockerfile, import.meta.dirname]);
};

export interface Run {
  ok: boolean;
  output: string;
}

export class Bench {
  readonly name: string;
  /** L'adresse du registre, vue par Docker. */
  registry = "";
  constructor(name: string) {
    this.name = name;
  }

  /** Démarre la machine d'intégration, avec le projet et les workflows de `workflows` dans .github/workflows. */
  async start(workflows: string, { withRegistry = false } = {}): Promise<void> {
    await buildImage();
    await docker(["run", "-d", "--name", `${this.name}-ci`, "-v", "/var/run/docker.sock:/var/run/docker.sock", "cours-ci"]);
    if (withRegistry) {
      const command = `echo '${HTPASSWD}' > /tmp/htpasswd && exec registry serve /etc/distribution/config.yml`;
      const auth = ["REGISTRY_AUTH=htpasswd", "REGISTRY_AUTH_HTPASSWD_REALM=cours", "REGISTRY_AUTH_HTPASSWD_PATH=/tmp/htpasswd"].flatMap((variable) => ["-e", variable]);
      await docker(["run", "-d", "--name", `${this.name}-registre`, "-p", "127.0.0.1::5000", ...auth, "--entrypoint", "sh", "registry:3", "-c", command]);
      this.registry = (await docker(["port", `${this.name}-registre`, "5000"])).split("\n")[0]!.replace("127.0.0.1", "localhost");
      for (let i = 0; (await this.#registry("").catch(() => undefined))?.status !== 200; i++) {
        if (i > 50) throw new Error("Le registre ne démarre pas.");
        await sleep(100);
      }
    }
    const copy = await mkdtemp(join(tmpdir(), "exercice-"));
    try {
      await cp(join(import.meta.dirname, "projet"), copy, { recursive: true, filter: (path) => !/node_modules$/.test(path) });
      const target = join(copy, ".github/workflows");
      await cp(workflows, target, { recursive: true });
      // act nomme ses conteneurs d'après le workflow : un nom par banc d'essai évite que deux essais simultanés se gênent.
      for (const file of await readdir(target)) {
        const content = await readFile(join(target, file), "utf8");
        const name = `name: ${this.name}-${file.replace(/\.ya?ml$/, "")}`;
        await writeFile(join(target, file), /^name:.*$/m.test(content) ? content.replace(/^name:.*$/m, name) : `${name}\n${content}`);
      }
      await docker(["cp", copy, `${this.name}-ci:${PROJECT}`]);
    } finally {
      await rm(copy, { recursive: true, force: true });
    }
    // Sous Windows, git a pu convertir les fins de ligne (CRLF), que « sh » refuse.
    await this.sh("sed -i 's/\\r$//' verifier-image.sh");
    await this.sh(`chown -R root:root ${PROJECT} && git init -q -b main && git config user.name cours && git config user.email cours@example.com`);
    await this.commit();
  }

  async stop(): Promise<void> {
    await tryDocker(["rm", "-f", "-v", `${this.name}-ci`, `${this.name}-registre`]);
    await this.clean();
    await this.#forgetImages();
  }

  /** Supprime du poste les images du projet, mais pas du registre : sur GitHub, chaque workflow part d'une machine vide. */
  async #forgetImages(): Promise<void> {
    if (!this.registry) return;
    const images = (await docker(["images", "--format", "{{.Repository}}:{{.Tag}}"])).split("\n").filter((image) => image.startsWith(`${this.registry}/`));
    if (images.length > 0) await tryDocker(["rmi", "-f", ...images]);
  }

  /** Supprime ce que act laisse derrière un workflow en échec. */
  async clean(): Promise<void> {
    const filter = ["--filter", `name=act-${this.name}-`];
    const containers = (await docker(["ps", "-aq", ...filter])).split("\n").filter(Boolean);
    if (containers.length > 0) await tryDocker(["rm", "-f", ...containers]);
    const volumes = (await docker(["volume", "ls", "-q", ...filter])).split("\n").filter(Boolean);
    if (volumes.length > 0) await tryDocker(["volume", "rm", ...volumes]);
  }

  /** Une commande dans le dépôt jetable. */
  sh(command: string): Promise<string> {
    return docker(["exec", "-w", PROJECT, `${this.name}-ci`, "sh", "-c", command]);
  }

  /** Enregistre l'état du dépôt, et renvoie l'identifiant du commit. */
  async commit(): Promise<string> {
    await this.sh("git add -A && git commit -q --allow-empty -m essai");
    return this.sh("git rev-parse HEAD");
  }

  /** Applique `change` (une commande), enregistre, exécute `use` sur ce commit, puis revient en arrière. */
  async withChange<T>(change: string, use: (sha: string) => Promise<T>): Promise<T> {
    const before = await this.sh("git rev-parse HEAD");
    await this.sh(change);
    try {
      return await use(await this.commit());
    } finally {
      await this.sh(`git reset -q --hard ${before}`);
    }
  }

  /** Exécute le workflow `file` pour cet événement, comme le ferait GitHub. */
  async run(file: string, event: "pull_request" | "push" | "workflow_dispatch", inputs: Record<string, string> = {}): Promise<Run> {
    const payload = {
      pull_request: { number: 1, pull_request: { number: 1, head: { ref: "essai" }, base: { ref: "main" } } },
      push: { ref: "refs/heads/main" },
      workflow_dispatch: { ref: "refs/heads/main", inputs },
    }[event];
    // Un job à la fois : act échoue parfois quand deux jobs préparent la même action au même instant.
    const options = ["-W", `.github/workflows/${file}`, "-e", "/tmp/evenement.json", "-P", "ubuntu-latest=cours-ci", "--pull=false", "--action-offline-mode", "--concurrent-jobs", "1", "--var", `REGISTRE=${this.registry}`, "-s", `REGISTRE_MOT_DE_PASSE=${PASSWORD}`];
    await this.#forgetImages();
    await this.sh(`printf '%s' '${JSON.stringify(payload)}' > /tmp/evenement.json`);
    const { code, output } = await tryDocker(["exec", "-w", PROJECT, `${this.name}-ci`, "act", event, ...options]);
    if (/Could not find any stages to run/.test(output)) throw new Error(`Aucun job de ${file} ne se lance pour l'événement « ${event} ».`);
    return { ok: code === 0, output };
  }

  #registry(path: string, method = "GET"): Promise<Response> {
    const accept = ["application/vnd.oci.image.index.v1+json", "application/vnd.oci.image.manifest.v1+json", "application/vnd.docker.distribution.manifest.v2+json", "application/vnd.docker.distribution.manifest.list.v2+json"].join(", ");
    return fetch(`http://${this.registry}/v2/${path}`, { method, headers: { authorization: `Basic ${Buffer.from(`ci:${PASSWORD}`).toString("base64")}`, accept } });
  }

  /** Les étiquettes de l'image `liens` dans le registre. */
  async tags(): Promise<string[]> {
    const res = await this.#registry("liens/tags/list");
    return res.ok ? (((await res.json()) as { tags: string[] | null }).tags ?? []) : [];
  }

  /** L'empreinte de `liens:tag` : deux étiquettes de même empreinte désignent exactement la même image. */
  async digest(tag: string): Promise<string | undefined> {
    const res = await this.#registry(`liens/manifests/${tag}`, "HEAD");
    return res.ok ? (res.headers.get("docker-content-digest") ?? undefined) : undefined;
  }

  /** La réponse de GET /version de l'image publiée `liens:tag`. */
  async version(tag: string): Promise<string> {
    await this.sh(`echo ${PASSWORD} | docker login ${this.registry} -u ci --password-stdin 2>/dev/null && docker pull -q ${this.registry}/liens:${tag}`);
    // Le service met un instant à démarrer, davantage sur un poste occupé.
    const script = `import("/app/src/serveur.ts");
      for (let essai = 0; ; essai++) {
        try {
          console.log((await (await fetch("http://127.0.0.1:3000/version")).json()).version);
          process.exit();
        } catch (error) {
          if (essai >= 50) throw error;
          await new Promise((suite) => setTimeout(suite, 200));
        }
      }`;
    return docker(["run", "--rm", `${this.registry}/liens:${tag}`, "node", "--input-type=module", "-e", script]);
  }
}

/** La fin utile de la sortie d'un workflow, pour les messages d'échec. */
export const tail = ({ output }: Run) => output.split("\n").filter((line) => /\|| ❌|🏁/.test(line)).slice(-25).join("\n");
