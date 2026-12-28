import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, processUids, temporaryCopy, tryDocker } from "../../outils/docker.ts";
import { freePort, sleep } from "../../outils/service.ts";

const SERVICES = ["api", "compteur", "stockage", "prometheus"];
const project = `exercice-9-2-${process.pid}`;
const token = `jeton-${randomBytes(12).toString("hex")}`;
let copy: Awaited<ReturnType<typeof temporaryCopy>>;
let api = "";
/** Prioritaires sur le fichier .env, comme sur les variables de votre propre terminal. */
let env: Record<string, string> = {};

const compose = (args: string[], name = project) => ["compose", "-p", name, ...args];
const up = () => tryDocker(compose(["up", "-d", "--build", "--wait", "--wait-timeout", "90"]), { cwd: copy.dir, env });
const idOf = async (service: string) => (await tryDocker(compose(["ps", "-a", "-q", service]), { cwd: copy.dir })).stdout.split("\n")[0]!;
async function requireId(service: string): Promise<string> {
  const id = await idOf(service);
  assert.ok(id, `Il n'y a pas de service « ${service} » dans compose.yaml.`);
  return id;
}

const request = (path: string, init: RequestInit = {}) => fetch(`${api}${path}`, { redirect: "manual", signal: AbortSignal.timeout(3000), ...init }).catch(() => undefined);
/** Répète `check` jusqu'à ce qu'il réponde vrai. */
async function eventually(check: () => Promise<boolean>, timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return true;
    await sleep(300);
  }
  return false;
}
const create = (url: string, jeton = token) => request("/liens", { method: "POST", headers: { authorization: `Bearer ${jeton}` }, body: JSON.stringify({ url }) });
async function link(url: string): Promise<string> {
  let code = "";
  let status: number | undefined;
  await eventually(async () => {
    const res = await create(url);
    status = res?.status;
    if (status === 201) code = ((await res!.json()) as { code: string }).code;
    return status === 201 || status === 401;
  }, 15_000);
  assert.ok(code, status === 401 ? "L'API refuse le jeton donné par la variable JETON_ADMIN : en utilise-t-elle un autre ?" : `POST /liens ne répond pas 201 (${status ?? "aucune réponse"}).`);
  return code;
}
const clicks = async (code: string) => ((await (await request(`/liens/${code}/statistiques`))?.json()) as { clics?: number } | undefined)?.clics;
/** Arrêt brutal, comme une panne : le processus principal est tué depuis la machine, et non par « docker stop ». */
async function crash(service: string): Promise<void> {
  const pid = await docker(["inspect", await requireId(service), "--format", "{{.State.Pid}}"]);
  assert.notEqual(pid, "0", `Le service « ${service} » ne tourne pas : impossible de simuler sa panne.`);
  await docker(["run", "--rm", "--pid", "host", "--entrypoint", "sh", "valkey/valkey:9-alpine", "-c", `kill -9 ${pid}`]);
}

describe("TP 9.2 · Mettre en production", () => {
  before(async () => {
    copy = await temporaryCopy(import.meta.dirname);
    const port = await freePort();
    api = `http://127.0.0.1:${port}`;
    // Compose lit ce fichier tout seul. Il ne doit arriver nulle part ailleurs.
    await writeFile(join(copy.dir, ".env"), `JETON_ADMIN=${token}\nPORT_API=${port}\n`);
    env = { JETON_ADMIN: token, PORT_API: String(port) };
    const { code, output } = await up();
    if (code !== 0) throw new Error(`« docker compose up --wait » a échoué :\n${output.trim().split("\n").slice(-20).join("\n")}`);
  });
  after(async () => {
    await tryDocker(compose(["down", "-v", "--rmi", "local", "-t", "2"]), { cwd: copy.dir });
    await copy.remove();
  });

  it("créer un lien, le suivre, et voir ses clics comptés", async () => {
    const code = await link("https://example.com/cours");
    for (let i = 0; i < 3; i++) assert.equal((await request(`/${code}`))?.headers.get("location"), "https://example.com/cours", "Le lien créé ne redirige pas vers son adresse.");
    assert.ok(await eventually(async () => (await clicks(code)) === 3, 10_000), `Trois visites, mais ${await clicks(code)} clic(s) compté(s). Qui vide la file remplie par l'API ?`);
  });

  it("« up --wait » attend que l'API soit vraiment prête", async () => {
    const id = await requireId("api");
    const health = await docker(["inspect", id, "--format", "{{if .State.Health}}{{.State.Health.Status}}{{end}}"]);
    assert.equal(health, "healthy", "Docker ne sait pas si l'API est prête : il ne lui a jamais demandé.");
    // Sans stockage, l'API n'est plus prête : son contrôle de santé doit s'en apercevoir.
    await docker(["stop", "-t", "5", await requireId("stockage")]);
    const stopped = Date.now();
    try {
      const failed = await eventually(async () => {
        const log = JSON.parse(await docker(["inspect", id, "--format", "{{json .State.Health.Log}}"])) as { Start: string; ExitCode: number }[];
        return log.some(({ Start, ExitCode }) => Date.parse(Start) > stopped && ExitCode !== 0);
      }, 75_000);
      assert.ok(failed, "Le stockage est arrêté, et Docker croit toujours l'API prête. Quelle route le contrôle de santé doit-il interroger ?");
    } finally {
      await docker(["start", await requireId("stockage")]);
      await eventually(async () => (await request("/pret"))?.status === 200, 15_000);
    }
  });

  it("le jeton vient de l'extérieur, et il est obligatoire", async () => {
    await link("https://example.com/");
    assert.equal((await create("https://example.com/", "admin"))?.status, 401, "Le jeton « admin » est accepté.");
    const other = await temporaryCopy(import.meta.dirname);
    const name = `${project}-sans-jeton`;
    try {
      await writeFile(join(other.dir, ".env"), `PORT_API=${await freePort()}\n`);
      const { code } = await tryDocker(compose(["up", "-d", "--wait", "--wait-timeout", "25"], name), { cwd: other.dir, env: { JETON_ADMIN: "" } });
      assert.notEqual(code, 0, "Sans JETON_ADMIN, le démarrage doit échouer. Ici il réussit : avec quel jeton ?");
    } finally {
      await tryDocker(compose(["down", "-v", "--rmi", "local", "-t", "1"], name), { cwd: other.dir, env: { JETON_ADMIN: "x" } });
      await other.remove();
    }
  });

  it("l'image ne contient aucun secret, et le service ne tourne pas en root", async () => {
    const id = await requireId("api");
    const files = (await tryDocker(["exec", "-u", "0", id, "find", "/", "-xdev", "-name", ".env*", "-not", "-path", "*/node_modules/*"])).stdout;
    assert.equal(files, "", `Le fichier .env, avec le jeton, est dans l'image : ${files}`);
    assert.ok(!(await processUids(id)).includes("0"), "Un processus de l'API tourne avec l'utilisateur root.");
  });

  it("seule l'API est ouverte sur l'extérieur", async () => {
    for (const service of ["stockage", "compteur"]) {
      const id = await idOf(service);
      if (id) assert.equal(await docker(["port", id]), "", `Le service « ${service} » est joignable depuis l'extérieur.`);
    }
  });

  it("l'API s'arrête proprement, en moins de 5 secondes", async () => {
    const id = await requireId("api");
    const start = Date.now();
    await docker(["stop", "-t", "10", id]);
    const seconds = (Date.now() - start) / 1000;
    const exit = await docker(["inspect", id, "--format", "{{.State.ExitCode}}"]);
    await docker(["start", id]);
    assert.ok(seconds < 5 && exit === "0", `Arrêt en ${seconds.toFixed(1)} s, avec le code ${exit}. Le signal SIGTERM arrive-t-il jusqu'à Node.js ?`);
  });

  it("chaque service redémarre seul après une panne", async () => {
    for (const service of ["api", "compteur"]) {
      const id = await requireId(service);
      const state = () => docker(["inspect", id, "--format", "{{.State.Running}} {{.State.StartedAt}}"]);
      const before = await state();
      await crash(service);
      // Juste après la panne, Docker peut encore croire que le service tourne : seule une nouvelle date de démarrage compte.
      const back = await eventually(async () => {
        const now = await state();
        return now.startsWith("true") && now !== before;
      }, 10_000);
      assert.ok(back, `Le service « ${service} » est tombé, et il est resté par terre.`);
    }
    assert.ok(await eventually(async () => (await request("/pret"))?.status === 200, 15_000), "L'API n'est pas redevenue prête.");
  });

  it("les liens survivent à un arrêt brutal du stockage, et à un redéploiement", async () => {
    const code = await link("https://example.com/precieux");
    await sleep(2000);
    const survives = async () => eventually(async () => (await request(`/${code}`))?.status === 302, 15_000);
    await crash("stockage");
    await tryDocker(compose(["start", "stockage"]), { cwd: copy.dir });
    assert.ok(await survives(), "Le stockage a été coupé net, et un lien créé 2 secondes plus tôt a disparu.");
    await docker(compose(["down", "-t", "5"]), { cwd: copy.dir });
    const { code: exit, output } = await up();
    assert.equal(exit, 0, `Après « docker compose down », « up » a échoué :\n${output}`);
    assert.ok(await survives(), "Après « docker compose down » puis « up », les liens ont disparu.");
  });

  it("Prometheus observe l'API", async () => {
    const id = await requireId("prometheus");
    const query = async (expr: string) => (await tryDocker(["exec", id, "wget", "-qO-", `http://localhost:9090/api/v1/query?query=${encodeURIComponent(expr)}`])).stdout;
    assert.ok(await eventually(async () => /"value":\[[^\]]*"1"\]/.test(await query('up{job="liens"}')), 40_000), 'Dans Prometheus, up{job="liens"} doit valoir 1.');
  });

  it("aucun service ne peut prendre toute la mémoire de la machine", async () => {
    for (const service of SERVICES) {
      const limit = Number(await docker(["inspect", await requireId(service), "--format", "{{.HostConfig.Memory}}"]));
      assert.ok(limit > 0, `Le service « ${service} » n'a pas de limite de mémoire : une fuite ferait tomber tous les autres.`);
    }
  });
});
