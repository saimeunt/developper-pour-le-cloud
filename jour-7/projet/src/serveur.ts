import { createServer } from "node:http";
import { createLink, type Link } from "./liens.ts";

const links = new Map<string, Link>([["cours", createLink("cours", "https://example.com/")]]);

createServer((req, res) => {
  const send = (status: number, body: unknown, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
  if (req.url === "/sante") return send(200, { etat: "ok" });
  if (req.url === "/version") return send(200, { version: process.env.VERSION ?? "inconnue" });
  const link = links.get((req.url ?? "/").slice(1));
  if (link) return send(302, link, { location: link.url });
  send(404, { erreur: "Introuvable" });
}).listen(Number(process.env.PORT ?? 3000));

process.on("SIGTERM", () => process.exit(0));
