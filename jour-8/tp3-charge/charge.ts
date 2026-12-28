/**
 * Fourni : un générateur de charge.
 *
 *   node jour-8/tp3-charge/charge.ts [utilisateurs] [secondes] [pause entre deux pages, en ms]
 */
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { Database } from "./base.ts";
import { createApp } from "./serveur.ts";

export interface Report {
  /** Les durées, en millisecondes, de la plus courte à la plus longue. */
  durations: number[];
  statuses: Record<number, number>;
}

/** `users` utilisateurs demandent chacun une page après l'autre, avec une pause entre deux, pendant `seconds` secondes. */
export async function load(url: string, users: number, seconds: number, pauseMs = 0): Promise<Report> {
  const durations: number[] = [];
  const statuses: Record<number, number> = {};
  const deadline = Date.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: users }, async (_, i) => {
      while (Date.now() < deadline) {
        const start = performance.now();
        const res = await fetch(`${url}/clients/client-${i % 200}/liens`);
        await res.arrayBuffer();
        durations.push(performance.now() - start);
        statuses[res.status] = (statuses[res.status] ?? 0) + 1;
        if (pauseMs > 0) await sleep(pauseMs);
      }
    }),
  );
  return { durations: durations.toSorted((a, b) => a - b), statuses };
}

/** La durée que `percent` % des requêtes ne dépassent pas. */
export const percentile = ({ durations }: Report, percent: number) => durations[Math.ceil((durations.length * percent) / 100) - 1] ?? 0;

if (import.meta.main) {
  const [users = "40", seconds = "5", pause = "0"] = process.argv.slice(2);
  const db = new Database();
  const server = createApp(db);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const report = await load(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, Number(users), Number(seconds), Number(pause));
  const count = report.durations.length;
  console.table({ "requêtes par seconde": Math.round(count / Number(seconds)), "p50 (ms)": Math.round(percentile(report, 50)), "p95 (ms)": Math.round(percentile(report, 95)), "p99 (ms)": Math.round(percentile(report, 99)), "requêtes en base par page": +(db.queries / count).toFixed(1), "prix par page (unités)": Math.round(db.cost / count) });
  console.log("Statuts :", report.statuses);
  server.closeAllConnections();
  server.close();
}
