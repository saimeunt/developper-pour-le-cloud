/**
 * Fourni, ne pas modifier : le compteur de clics. Il vide la file remplie par l'API.
 *
 * Un clic lu reste dans « file:en-cours » jusqu'à ce qu'il soit compté : un arrêt brutal n'en perd aucun.
 * Variable : STOCKAGE (« hôte:port »).
 */
import { setTimeout as sleep } from "node:timers/promises";
import { Store } from "./stockage.ts";

const store = new Store(process.env.STOCKAGE ?? "localhost:6379");
let running = true;
process.on("SIGTERM", () => (running = false));

console.log(JSON.stringify({ niveau: "info", message: "Compteur démarré" }));
while (running) {
  try {
    // D'abord les clics qu'un arrêt a laissés en cours, puis les nouveaux.
    const click = (await store.send("LINDEX", "file:en-cours", -1)) ?? (await store.send("RPOPLPUSH", "file:clics", "file:en-cours"));
    if (typeof click !== "string") {
      await sleep(200);
      continue;
    }
    // Compter et retirer, d'un seul bloc : jamais l'un sans l'autre.
    await Promise.all([store.send("MULTI"), store.send("HINCRBY", "clics", click.split(" ")[0]!, 1), store.send("LREM", "file:en-cours", 1, click), store.send("EXEC")]);
  } catch {
    await sleep(500);
  }
}
process.exit(0);
