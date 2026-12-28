/** Outils du jour 6 : AWS et Google Cloud simulés, et OpenTofu, chacun dans son conteneur, sur un réseau à part. */
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { buildOnce, docker, tryDocker, type Result } from "../outils/docker.ts";
import { sleep } from "../outils/service.ts";

export interface Identity {
  id: string;
  secret: string;
}
export interface Answer {
  status: number;
  body: string;
}

const ADMIN: Identity = { id: "test", secret: "test" };
const REGION = "eu-west-3";

const IMAGE_DIR = join(import.meta.dirname, "image");
/** Construit l'image d'OpenTofu : long la première fois, inutile ensuite. */
export const buildImage = () => buildOnce("cours-tofu", ["Dockerfile", "tofurc", "versions.tf"].map((file) => join(IMAGE_DIR, file)), [IMAGE_DIR]);

export class Bench {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }

  /** `options` : des options de plus pour le conteneur d'OpenTofu. */
  async start(options: string[] = []): Promise<void> {
    await buildImage();
    await docker(["network", "create", this.name]);
    const run = (role: string, ...args: string[]) => docker(["run", "-d", "--name", `${this.name}-${role}`, "--network", this.name, "--network-alias", role, ...args]);
    await Promise.all([
      run("aws", "motoserver/moto:5.2.7"),
      run("gcp", "fsouza/fake-gcs-server:1.56.1", "-scheme", "http", "-backend", "memory", "-location", "EUROPE-WEST9", "-public-host", "gcp:4443"),
      run("tofu", ...options, "cours-tofu"),
    ]);
    for (const url of ["http://aws:5000/moto-api/", "http://gcp:4443/storage/v1/b"]) {
      for (let i = 0; (await this.#exec(["curl", "-sf", "-o", "/dev/null", url])).code !== 0; i++) {
        if (i > 100) throw new Error(`Le simulateur ${url} ne démarre pas.`);
        await sleep(200);
      }
    }
  }

  async stop(): Promise<void> {
    await tryDocker(["rm", "-f", "-v", ...["aws", "gcp", "tofu"].map((role) => `${this.name}-${role}`)]);
    await tryDocker(["network", "rm", this.name]);
  }

  #exec(command: string[], options: string[] = []): Promise<Result> {
    return tryDocker(["exec", ...options, `${this.name}-tofu`, ...command]);
  }

  /** Copie `source` dans le dossier `target` du conteneur, sans l'état ni les fichiers de vos propres essais. */
  async copy(source: string, target: string): Promise<void> {
    const copy = await mkdtemp(join(tmpdir(), "exercice-"));
    try {
      await cp(source, copy, { recursive: true, filter: (path) => !/^\.terraform|\.tfstate|\.tfvars$|\.test\.ts$/.test(basename(path)) });
      const { code, output } = await this.#exec(["mkdir", "-p", `/travail/${target}`]);
      if (code !== 0) throw new Error(output);
      await docker(["cp", `${copy}/.`, `${this.name}-tofu:/travail/${target}`]);
    } finally {
      await rm(copy, { recursive: true, force: true });
    }
  }

  /** Lance `tofu` dans `dir`, sans lever d'erreur si la commande échoue. */
  tryTofu(dir: string, ...args: string[]): Promise<Result> {
    return this.#exec(["tofu", ...args], ["-w", `/travail/${dir}`, "-e", "TF_CLI_ARGS=-no-color", "-e", "TF_INPUT=0", "-e", "TF_IN_AUTOMATION=1"]);
  }

  async tofu(dir: string, ...args: string[]): Promise<string> {
    const { code, stdout, output } = await this.tryTofu(dir, ...args);
    if (code !== 0) throw new Error(`« tofu ${args.join(" ")} » a échoué :\n${output.trim().split("\n").slice(-40).join("\n")}`);
    return stdout;
  }

  async read(path: string): Promise<string> {
    const { code, stdout, output } = await this.#exec(["cat", `/travail/${path}`]);
    if (code !== 0) throw new Error(output);
    return stdout;
  }

  async #curl(args: string[]): Promise<Answer> {
    const { code, stdout, output } = await this.#exec(["curl", "-s", "-w", "\n%{http_code}", ...args]);
    if (code !== 0) throw new Error(`curl a échoué (${code}) : ${output}`);
    const end = stdout.lastIndexOf("\n");
    return { status: Number(stdout.slice(end + 1)), body: stdout.slice(0, Math.max(end, 0)) };
  }

  /** Une requête signée au S3 simulé, par exemple `s3("GET", "liens-dev/apercus/a.png")`. */
  s3(method: string, path: string, body?: string, identity = ADMIN): Promise<Answer> {
    return this.#curl(["-X", method, "--aws-sigv4", `aws:amz:${REGION}:s3`, "-u", `${identity.id}:${identity.secret}`, ...(body === undefined ? [] : ["-H", "content-type: application/octet-stream", "--data-binary", body]), `http://aws:5000/${path}`]);
  }

  createBucket(name: string): Promise<Answer> {
    return this.s3("PUT", name, `<CreateBucketConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><LocationConstraint>${REGION}</LocationConstraint></CreateBucketConfiguration>`);
  }

  /** Une requête aux services d'AWS qui parlent JSON : `aws("dynamodb", "DynamoDB_20120810.ListTables", {})`. */
  aws(service: string, target: string, body: unknown): Promise<Answer> {
    return this.#curl(["--aws-sigv4", `aws:amz:${REGION}:${service}`, "-u", "test:test", "-H", `X-Amz-Target: ${target}`, "-H", "content-type: application/x-amz-json-1.0", "-d", JSON.stringify(body), "http://aws:5000/"]);
  }

  /** Une clé d'accès pour cet utilisateur IAM. */
  async accessKey(user: string): Promise<Identity> {
    const { status, body } = await this.#curl(["--aws-sigv4", "aws:amz:us-east-1:iam", "-u", "test:test", "-d", `Action=CreateAccessKey&Version=2010-05-08&UserName=${user}`, "http://aws:5000/"]);
    const [, id] = body.match(/<AccessKeyId>(.+?)</) ?? [];
    const [, secret] = body.match(/<SecretAccessKey>(.+?)</) ?? [];
    if (!id || !secret) throw new Error(`L'utilisateur « ${user} » n'existe pas (${status}).`);
    return { id, secret };
  }

  /** Active ou non le contrôle des droits par le simulateur. */
  async enforcePermissions(on: boolean): Promise<void> {
    await this.#curl(["-H", "content-type: text/plain", "-d", on ? "0" : "inf", "http://aws:5000/moto-api/reset-auth"]);
  }

  /** Un bucket du Google Cloud simulé. */
  gcs(bucket: string): Promise<Answer> {
    return this.#curl([`http://gcp:4443/storage/v1/b/${bucket}`]);
  }
}
