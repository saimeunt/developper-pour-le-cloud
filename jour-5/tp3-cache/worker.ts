/**
 * TP 5.3 : le raccourcisseur, en périphérie du réseau.
 *
 *   PUT    /liens/:code  { "url": "https://…" }  → 200, crée ou modifie le lien
 *   DELETE /liens/:code                           → 204
 *   GET    /:code                                 → 302 vers l'adresse, ou 404
 *
 * Version de départ : correcte, mais chaque visite interroge la base, qui est loin et facturée à la lecture.
 */
import { Database, type Env } from "./donnees.ts";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const db = new Database(env);
    const { pathname } = new URL(request.url);

    const [, managed] = pathname.match(/^\/liens\/([\w-]+)$/) ?? [];
    if (managed && request.method === "PUT") {
      const { url } = (await request.json().catch(() => ({}))) as { url?: unknown };
      if (typeof url !== "string" || !URL.canParse(url)) return Response.json({ erreur: "Champ « url » absent ou invalide" }, { status: 400 });
      await db.save({ code: managed, url });
      return Response.json({ code: managed, url });
    }
    if (managed && request.method === "DELETE") {
      await db.remove(managed);
      return new Response(null, { status: 204 });
    }

    const [, code] = pathname.match(/^\/([\w-]+)$/) ?? [];
    if (code && request.method === "GET") {
      const link = await db.find(code);
      if (link) return new Response(null, { status: 302, headers: { location: link.url } });
    }
    return Response.json({ erreur: "Introuvable" }, { status: 404 });
  },

  /** Appelée chaque nuit par la plateforme. `scheduledTime` : l'heure prévue, en millisecondes. */
  async scheduled(_event: { scheduledTime: number }, _env: Env): Promise<void> {
    // À compléter : écrire tous les liens, en JSON, dans le stockage objet (Backups).
  },
};
