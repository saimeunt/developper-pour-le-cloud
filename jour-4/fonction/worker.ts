/**
 * TP 4.2 : l'adaptateur pour Cloudflare Workers.
 *
 * La plateforme appelle `fetch` pour chaque requête, avec les objets Request et Response du standard du web.
 */

/** La configuration : elle arrive en argument, et non dans process.env. */
export interface Env {
  PARAMETRES_SUIVIS: string;
  /** L'adresse du journal ; chaîne vide : pas de journal. */
  JOURNAL_URL: string;
}

export interface Context {
  /** Garde le Worker en vie jusqu'à la fin de `promise`, sans retarder la réponse. */
  waitUntil(promise: Promise<unknown>): void;
}

export default {
  async fetch(_request: Request, _env: Env, _context: Context): Promise<Response> {
    // À compléter : traduire la requête, appeler le cœur, traduire sa réponse, prévenir le journal.
    return Response.json({ erreur: "À écrire" }, { status: 501 });
  },
};
