/**
 * API de création de liens courts. Fournie, ne pas modifier : le TP porte sur le Dockerfile.
 *
 *   POST /liens              { "url": "https://…" }  → 201 { "code", "lien" }
 *   GET  /liens/:code/stats  → 200 { "clics": 3 }
 *   GET  /sante              → 200 dès que le processus tourne
 *   GET  /pret               → 200 si le stockage répond, 503 sinon
 *
 * Variables : PORT (3000), BASE_URL (début des liens courts), REDIS_URL (redis://localhost:6379).
 */
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createClient } from "redis";

const port = Number(process.env.PORT ?? "3000");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error("PORT doit être un entier de 1 à 65535");
  process.exit(1);
}
const baseUrl = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/+$/, "");

const log = (entry: Record<string, unknown>) => console.log(JSON.stringify(entry));

// Sans stockage, les commandes échouent tout de suite au lieu d'attendre, et le client se reconnecte en arrière-plan.
const store = createClient({
  url: process.env.REDIS_URL ?? "redis://localhost:6379",
  disableOfflineQueue: true,
  socket: { reconnectStrategy: (attempts) => Math.min(attempts * 100, 2000) },
});
store.on("error", (error: Error) => log({ niveau: "erreur", message: `Stockage : ${error.message || "injoignable"}` }));
store.connect().catch(() => {});

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function readUrl(req: IncomingMessage): Promise<string | undefined> {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    const { url } = JSON.parse(text) as { url?: unknown };
    return typeof url === "string" && URL.canParse(url) ? url : undefined;
  } catch {
    return undefined;
  }
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "GET" && pathname === "/sante") return send(res, 200, { statut: "ok" });

  if (req.method === "GET" && pathname === "/pret") {
    await store.ping();
    return send(res, 200, { statut: "prêt" });
  }

  if (req.method === "POST" && pathname === "/liens") {
    const url = await readUrl(req);
    if (!url) return send(res, 400, { erreur: "Champ « url » absent ou invalide" });
    const code = randomBytes(4).toString("hex");
    await store.set(`lien:${code}`, url);
    return send(res, 201, { code, lien: `${baseUrl}/${code}` });
  }

  const [, code] = pathname.match(/^\/liens\/(\w+)\/stats$/) ?? [];
  if (req.method === "GET" && code) {
    if (!(await store.exists(`lien:${code}`))) return send(res, 404, { erreur: "Introuvable" });
    return send(res, 200, { clics: Number((await store.get(`clics:${code}`)) ?? 0) });
  }

  send(res, 404, { erreur: "Introuvable" });
}

const server = createServer((req, res) => {
  const start = performance.now();
  res.on("finish", () => log({ methode: req.method, chemin: req.url, statut: res.statusCode, duree_ms: Math.round(performance.now() - start) }));
  handle(req, res).catch(() => send(res, 503, { erreur: "Stockage momentanément indisponible" }));
});

server.listen(port, () => log({ niveau: "info", message: `API démarrée sur le port ${port}` }));

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 8000).unref();
});
