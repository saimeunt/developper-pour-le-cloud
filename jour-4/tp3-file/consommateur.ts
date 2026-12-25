/**
 * TP 4.3 : compte les clics, à partir des messages d'une file.
 *
 * Variables : FILE_URL (l'adresse de la file), BASE (le fichier SQLite des résultats).
 */
import { DatabaseSync } from "node:sqlite";
import { findCountry, readEvent } from "./evenement.ts";
import { Queue } from "./file.ts";

const { FILE_URL, BASE } = process.env;
if (!FILE_URL || !BASE) {
  console.error("FILE_URL et BASE sont obligatoires");
  process.exit(1);
}

const queue = new Queue(FILE_URL);
// Plusieurs consommateurs partagent le fichier : chacun attend son tour, 5 secondes au plus.
const db = new DatabaseSync(BASE, { timeout: 5000 });
db.exec("CREATE TABLE IF NOT EXISTS clics (code TEXT, pays TEXT, total INTEGER NOT NULL, PRIMARY KEY (code, pays))");

const addClick = db.prepare("INSERT INTO clics VALUES (?, ?, 1) ON CONFLICT (code, pays) DO UPDATE SET total = total + 1");

for (;;) {
  for (const message of await queue.receive()) {
    await queue.acknowledge(message);
    const event = readEvent(message.body);
    const country = await findCountry(event.ip);
    addClick.run(event.code, country);
  }
}
