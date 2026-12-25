/**
 * Raccourcisseur de liens, version « ça marche sur ma machine ».
 *
 *   POST   /liens        { "url": "https://…" }  → 201 { "code", "lien" }
 *   GET    /:code                                → 302 vers l'URL d'origine
 *   DELETE /liens/:code  (réservé à l'administration) → 204
 */
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

// À FAIRE : ces trois valeurs changent d'un environnement à l'autre. Elles n'ont rien à faire dans le code.
const port = 3000;
const baseUrl = "http://localhost:3000";
const adminToken = "s3cret-admin";

const links = new Map<string, string>();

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

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  if (req.method === "POST" && pathname === "/liens") {
    const { url } = await readJson(req);
    if (typeof url !== "string" || !URL.canParse(url)) return send(res, 400, { erreur: "Champ « url » absent ou invalide" });
    const code = randomBytes(4).toString("hex");
    links.set(code, url);
    return send(res, 201, { code, lien: `${baseUrl}/${code}` });
  }

  const [, code] = pathname.match(/^\/liens\/(\w+)$/) ?? [];
  if (req.method === "DELETE" && code) {
    if (req.headers.authorization !== `Bearer ${adminToken}`) return send(res, 401, { erreur: "Jeton absent ou invalide" });
    links.delete(code);
    return send(res, 204);
  }

  const target = links.get(pathname.slice(1));
  if (req.method === "GET" && target) return send(res, 302, undefined, { location: target });

  send(res, 404, { erreur: "Introuvable" });
});

server.listen(port, () => console.log(`Service démarré sur le port ${port}`));
