/** Fourni, ne pas modifier : le service déployé. Selon son nom de version, il se comporte plus ou moins bien. */
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

const version = process.env.VERSION ?? "";
const started = Date.now();
let count = 0;

if (version.includes("plante")) {
  console.error("Configuration absente");
  process.exit(1);
}

const server = createServer((req, res) => {
  const ready = !version.includes("jamais-prete") && Date.now() - started > (version.includes("lente-a-demarrer") ? 1500 : 0);
  if (req.url === "/sante") return void res.writeHead(ready ? 200 : 503).end();
  count++;
  const failed =
    !ready ||
    // Une erreur isolée, sur la toute première requête.
    (version.includes("premiere-erreur") && count === 1) ||
    // Tout va bien au début, puis une requête sur trois échoue.
    (version.includes("degradee") && count > 20 && count % 3 === 0);
  setTimeout(() => res.writeHead(failed ? 500 : 200).end(version), 10 + (count % 5) * 10);
});
// Le système choisit un port libre ; la plateforme le lit sur la sortie standard.
server.listen(0, "127.0.0.1", () => console.log((server.address() as AddressInfo).port));
