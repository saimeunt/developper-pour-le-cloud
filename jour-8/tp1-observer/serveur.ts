/**
 * TP 8.1 : le raccourcisseur, à rendre observable.
 *
 *   GET /:code                         → 302 vers l'adresse, ou 404
 *   GET /liens/:code/statistiques      → le nombre de clics, demandé au service des clics
 *   GET /admin/liens?jeton=…           → tous les liens, si le jeton est bon
 *   GET /sante
 *
 * Version de départ : elle fonctionne. Mais quand elle ne fonctionne pas, personne ne sait pourquoi.
 * Variables : PORT, CLICS_URL, JETON_ADMIN.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

const { PORT, CLICS_URL, JETON_ADMIN } = process.env;
const links: Record<string, string> = { cours: "https://example.com/cours", casse: "https://example.com/casse", tofu: "https://opentofu.org/" };

function send(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", ...headers }).end(JSON.stringify(body));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/sante") return send(res, 200, { etat: "ok" });

  if (url.pathname === "/admin/liens") {
    if (url.searchParams.get("jeton") !== JETON_ADMIN) return send(res, 403, { erreur: "Interdit" });
    return send(res, 200, links);
  }

  const [, counted] = url.pathname.match(/^\/liens\/([\w-]+)\/statistiques$/) ?? [];
  if (counted) {
    const answer = await fetch(`${CLICS_URL}/clics/${counted}`);
    if (!answer.ok) return send(res, 502, { erreur: "Statistiques indisponibles" });
    return send(res, 200, await answer.json());
  }

  const target = links[url.pathname.slice(1)];
  if (target) return send(res, 302, { url: target }, { location: target });
  send(res, 404, { erreur: "Introuvable" });
}

createServer((req, res) => {
  console.log("requête reçue : " + req.url);
  handle(req, res).catch(() => send(res, 500, { erreur: "Erreur interne" }));
}).listen(Number(PORT));
