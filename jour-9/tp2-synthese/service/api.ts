/**
 * Fourni, ne pas modifier : l'API du raccourcisseur.
 *
 *   POST /liens  { "url": "https://…" }   → 201 { "code" }, avec « Authorization: Bearer <JETON_ADMIN> »
 *   GET  /:code                           → 302, et un clic placé dans la file
 *   GET  /liens/:code/statistiques        → 200 { "clics" }, d'après le compteur
 *   GET  /sante                           → 200 dès que le processus tourne
 *   GET  /pret                            → 200 si le stockage répond, 503 sinon
 *   GET  /metrics                         → les mesures, pour Prometheus
 *
 * Variables : JETON_ADMIN (obligatoire), STOCKAGE (« hôte:port »), PORT (3000).
 */
import { randomBytes, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { Store } from "./stockage.ts";

const { JETON_ADMIN, STOCKAGE = "localhost:6379", PORT = "3000" } = process.env;
if (!JETON_ADMIN) {
  console.error("La variable JETON_ADMIN est obligatoire.");
  process.exit(1);
}
const store = new Store(STOCKAGE);
const requests = new Map<string, number>();

async function readUrl(req: IncomingMessage): Promise<string | undefined> {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    const { url } = JSON.parse(text) as { url?: unknown };
    return typeof url === "string" && /^https?:/.test(url) && URL.canParse(url) ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Traite la requête et renvoie le modèle de sa route, pour les mesures. */
async function handle(req: IncomingMessage, res: ServerResponse): Promise<string> {
  const send = (status: number, body: unknown, headers = {}) => res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers }).end(JSON.stringify(body));
  const path = (req.url ?? "/").split("?")[0]!;

  if (path === "/sante") {
    send(200, { etat: "ok" });
    return path;
  }
  if (path === "/pret") {
    await store.send("PING");
    send(200, { etat: "prêt" });
    return path;
  }
  if (path === "/metrics") {
    const lines = [...requests].map(([labels, count]) => `http_requetes_total{${labels}} ${count}`);
    res.writeHead(200, { "content-type": "text/plain; version=0.0.4" }).end(`# TYPE http_requetes_total counter\n${lines.join("\n")}\n`);
    return path;
  }
  if (path === "/liens" && req.method === "POST") {
    if (req.headers.authorization !== `Bearer ${JETON_ADMIN}`) send(401, { erreur: "Jeton absent ou invalide" });
    else {
      const url = await readUrl(req);
      if (!url) send(400, { erreur: "Champ « url » absent ou invalide" });
      else {
        const code = randomBytes(4).toString("hex");
        await store.send("SET", `lien:${code}`, url);
        send(201, { code });
      }
    }
    return path;
  }
  const [, counted] = path.match(/^\/liens\/(\w+)\/statistiques$/) ?? [];
  if (counted) {
    send(200, { clics: Number((await store.send("HGET", "clics", counted)) ?? 0) });
    return "/liens/:code/statistiques";
  }
  const [, code] = path.match(/^\/(\w+)$/) ?? [];
  const target = code && (await store.send("GET", `lien:${code}`));
  if (typeof target !== "string" || !target) {
    send(404, { erreur: "Introuvable" });
    return code ? "/:code" : "inconnue";
  }
  await store.send("LPUSH", "file:clics", `${code} ${randomUUID()}`);
  send(302, { url: target }, { location: target });
  return "/:code";
}

const server = createServer((req, res) => {
  const start = performance.now();
  handle(req, res)
    .catch(() => {
      if (!res.headersSent) res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ erreur: "Service momentanément indisponible" }));
      return "erreur";
    })
    .then((route) => {
      const labels = `route="${route}",statut="${res.statusCode}"`;
      requests.set(labels, (requests.get(labels) ?? 0) + 1);
      console.log(JSON.stringify({ niveau: "info", route, statut: res.statusCode, duree_ms: Math.round(performance.now() - start) }));
    });
});
server.listen(Number(PORT), () => console.log(JSON.stringify({ niveau: "info", message: `API démarrée sur le port ${PORT}` })));

process.on("SIGTERM", () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
});
