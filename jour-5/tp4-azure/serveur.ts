/**
 * TP 5.4 (facultatif) : les images d'aperçu des liens, sur Azure Blob Storage.
 *
 * Version de départ : rien n'est écrit. Repartez de votre serveur du TP 5.1.
 *
 * Variables : PORT, STOCKAGE_URL, CONTENEUR, COMPTE, CLE_COMPTE.
 */
import { createServer } from "node:http";

createServer((_req, res) => {
  res.writeHead(501, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ erreur: "À écrire" }));
}).listen(Number(process.env.PORT));
