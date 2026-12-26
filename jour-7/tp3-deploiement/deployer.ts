/**
 * TP 7.3 : remplacer la version stable par une nouvelle, sans que les utilisateurs s'en aperçoivent.
 *
 * Version de départ : elle arrête l'ancienne, lance la nouvelle, et espère.
 */
import type { Platform } from "./plateforme.ts";

export type Outcome = "déployée" | "annulée";

export async function deploy(platform: Platform, version: string): Promise<Outcome> {
  await platform.stop(platform.stable);
  const candidate = await platform.start(version);
  platform.promote(candidate);
  return "déployée";
}
