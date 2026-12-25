/** Fourni, ne pas modifier : l'événement « un lien a été suivi », et la recherche du pays. */
import { setTimeout as sleep } from "node:timers/promises";

export interface ClickEvent {
  /** Unique par clic : deux messages de même `id` décrivent le même clic. */
  id: string;
  /** Le code du lien suivi. */
  code: string;
  ip: string;
}

/** Lit un message ; lève une erreur s'il est illisible ou incomplet. */
export function readEvent(body: string): ClickEvent {
  const event = JSON.parse(body) as Partial<ClickEvent> | null;
  if (typeof event?.id !== "string" || typeof event.code !== "string" || typeof event.ip !== "string") throw new Error("Événement incomplet");
  return event as ClickEvent;
}

/** Le pays d'une adresse IP. Simule l'appel d'un service extérieur, avec son délai. */
export async function findCountry(ip: string): Promise<string> {
  await sleep(30);
  return ["FR", "BE", "CH", "CA"][Number(ip.split(".").at(-1)) % 4] ?? "??";
}
