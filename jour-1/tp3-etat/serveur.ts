/**
 * Raccourcisseur de liens avec comptage des clics. Avec une seule instance, tout va bien. Avec deux…
 *
 *   POST /liens              { "url": "https://…" }  → 201 { "code" }
 *   GET  /:code              → 302 vers l'URL d'origine, et compte un clic
 *   GET  /liens/:code/stats  → 200 { "clics": 3 }
 */
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const port = Number(process.env.PORT ?? 3000);

// À FAIRE : l'adresse du service de stockage. Remplacer les deux Map par des appels à ce service (voir stockage.ts).
const storeUrl = process.env.STORE_URL ?? "http://localhost:4000";

const links = new Map<string, string>();
const clicks = new Map<string, number>();

function send(res: ServerResponse, status: number, body?: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<{ url?: unknown }> {
  let text = "";
  for await (const chunk of req) text += chunk;
  try {
    return JSON.parse(text) ?? {};
  } catch {
    return {};
  }
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "POST" && pathname === "/liens") {
    const { url } = await readJson(req);
    if (typeof url !== "string" || !URL.canParse(url)) return send(res, 400, { erreur: "Champ « url » absent ou invalide" });
    const code = randomBytes(4).toString("hex");
    links.set(code, url);
    return send(res, 201, { code });
  }

  const [, statsCode] = pathname.match(/^\/liens\/(\w+)\/stats$/) ?? [];
  if (req.method === "GET" && statsCode) {
    if (!links.has(statsCode)) return send(res, 404, { erreur: "Introuvable" });
    return send(res, 200, { clics: clicks.get(statsCode) ?? 0 });
  }

  const [, code] = pathname.match(/^\/(\w+)$/) ?? [];
  const target = code && links.get(code);
  if (req.method === "GET" && code && target) {
    clicks.set(code, (clicks.get(code) ?? 0) + 1);
    return send(res, 302, undefined, { location: target });
  }

  send(res, 404, { erreur: "Introuvable" });
}

createServer((req, res) => {
  handle(req, res).catch((error: Error) => {
    // À FAIRE : si le stockage ne répond pas, quel code HTTP dit « réessayez plus tard » ?
    console.error(error.message);
    send(res, 500, { erreur: "Erreur interne" });
  });
}).listen(port);
