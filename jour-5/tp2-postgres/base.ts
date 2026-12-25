/** Fourni, ne pas modifier : lance les outils de PostgreSQL dans son conteneur (variable CONTENEUR). */
import { spawn } from "node:child_process";
import type { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";

interface Streams {
  /** Ce que la commande lit sur son entrée standard. */
  input?: Readable;
  /** Où écrire sa sortie standard ; par défaut, elle est renvoyée. */
  output?: Writable;
}

/**
 * Exécute par exemple `run(["createdb", "essai"])`, et renvoie sa sortie. Lève une erreur si la commande échoue.
 * Avec `output`, la sortie part au fur et à mesure : une sauvegarde peut être plus grosse que la mémoire.
 */
export async function run([command, ...args]: string[], { input, output }: Streams = {}): Promise<string> {
  const container = process.env.CONTENEUR;
  if (!container) throw new Error("La variable CONTENEUR est obligatoire");
  const child = spawn("docker", ["exec", "-i", container, command!, "-U", "postgres", ...args]);
  let text = "";
  let errors = "";
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => (errors += chunk));
  const exit = new Promise<number | null>((resolve, reject) => child.once("error", reject).once("close", resolve));
  const reading = output ? pipeline(child.stdout, output) : new Promise<void>((resolve) => child.stdout.setEncoding("utf8").on("data", (chunk: string) => (text += chunk)).once("end", resolve));
  // Si la commande s'arrête avant d'avoir tout lu, c'est son code de sortie qui compte.
  if (input) await pipeline(input, child.stdin).catch(() => {});
  else child.stdin.end();
  await reading;
  const code = await exit;
  if (code !== 0) throw new Error(`${command} a échoué (code ${code}) : ${errors.trim()}`);
  return text.trim();
}
