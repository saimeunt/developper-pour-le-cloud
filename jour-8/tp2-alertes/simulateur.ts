/**
 * Fourni : un raccourcisseur imaginaire, dont on choisit les pannes, pour regarder les mesures dans Prometheus.
 *
 *   curl "http://localhost:3080/reglages?erreurs=0.2"     20 % d'erreurs
 *   curl "http://localhost:3080/reglages?lentes=0.1"      10 % de réponses lentes
 *   curl "http://localhost:3080/reglages"                 tout va bien
 */
import { createServer } from "node:http";
import { Counter, Histogram, renderMetrics } from "../tp1-observer/mesures.ts";

const requests = new Counter("http_requetes_total", "Requêtes terminées, par route et par statut.");
const durations = new Histogram("http_duree_secondes", "Durée des requêtes, en secondes.", [0.1, 0.25, 0.5, 1, 2.5]);
let errors = 0;
let slow = 0;

setInterval(() => {
  for (let i = 0; i < 10; i++) {
    requests.add({ route: "/:code", statut: Math.random() < errors ? 500 : 302 });
    durations.observe({ route: "/:code" }, Math.random() < slow ? 1 + Math.random() : 0.02 + Math.random() * 0.06);
  }
}, 1000);

createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/metrics") return void res.writeHead(200, { "content-type": "text/plain; version=0.0.4" }).end(renderMetrics());
  errors = Number(url.searchParams.get("erreurs") ?? 0);
  slow = Number(url.searchParams.get("lentes") ?? 0);
  res.end(`Erreurs : ${errors * 100} %, réponses lentes : ${slow * 100} %\n`);
}).listen(3080);
