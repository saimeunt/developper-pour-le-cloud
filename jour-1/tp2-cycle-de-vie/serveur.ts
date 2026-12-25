/**
 * Le même service, prêt à être confié à une plateforme ? Pas encore.
 *
 *   GET /rapport  un traitement qui dure environ une seconde
 */
import { createServer, type ServerResponse } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

const port = Number(process.env.PORT ?? 3000);

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");

  // À FAIRE 1 : écrire une ligne de log JSON par requête terminée (événement « finish » de la réponse).
  console.log("requête reçue !!");

  // À FAIRE 2 : GET /sante

  if (req.method === "GET" && pathname === "/rapport") {
    await wait(1000);
    return send(res, 200, { liens: 42 });
  }

  send(res, 404, { erreur: "Introuvable" });
});

server.listen(port);

// À FAIRE 3 : à la réception de SIGTERM, terminer les requêtes en cours puis s'arrêter proprement.
