/**
 * Fourni, ne pas modifier. Un petit service de stockage clé-valeur, qui tourne dans son propre processus :
 * il joue le rôle d'une base managée. Les jours suivants, un vrai Valkey ou PostgreSQL prendra sa place.
 *
 *   PUT  /valeurs/:cle      corps = la valeur (texte)  → 204
 *   GET  /valeurs/:cle                                 → 200 et la valeur, ou 404
 *   POST /compteurs/:cle    ajoute 1, de façon atomique → 200 et la nouvelle valeur
 *   GET  /compteurs/:cle                               → 200 et la valeur (0 si le compteur n'existe pas)
 */
import { createServer } from "node:http";
import { setTimeout as wait } from "node:timers/promises";

const values = new Map<string, string>();
const counters = new Map<string, number>();

createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  await wait(5); // Un aller-retour sur le réseau n'est jamais gratuit.
  const [, kind, key] = (req.url ?? "").match(/^\/(valeurs|compteurs)\/([\w-]+)$/) ?? [];
  const reply = (status: number, text = "") => res.writeHead(status, { "content-type": "text/plain; charset=utf-8" }).end(text);

  if (kind === "valeurs" && key) {
    if (req.method === "PUT") {
      values.set(key, body);
      return reply(204);
    }
    const value = values.get(key);
    return value === undefined ? reply(404) : reply(200, value);
  }
  if (kind === "compteurs" && key) {
    if (req.method === "POST") counters.set(key, (counters.get(key) ?? 0) + 1);
    return reply(200, String(counters.get(key) ?? 0));
  }
  reply(404);
}).listen(Number(process.env.PORT ?? 4000));
