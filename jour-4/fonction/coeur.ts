/**
 * Fourni, ne pas modifier : le cœur du service, qui nettoie une adresse avant de la raccourcir.
 *
 *   POST /nettoyer  { "url": "https://exemple.fr/?id=1&utm_source=lettre" }
 *     → 200 { "url": "https://exemple.fr/?id=1", "retires": ["utm_source"] }
 *     → 400 { "erreur": "…" } si l'adresse est absente ou invalide
 *   toute autre route → 404 { "erreur": "Introuvable" }
 *
 * Ce fichier ne connaît aucune plateforme : ni événement Lambda, ni objet Request. C'est le rôle des adaptateurs.
 */
export interface AppRequest {
  method: string;
  /** Le chemin seul, sans les paramètres : « /nettoyer ». */
  path: string;
  /** Le corps, en texte ; une chaîne vide s'il n'y en a pas. */
  body: string;
}

export interface AppResponse {
  status: number;
  /** À envoyer en JSON. */
  body: Record<string, unknown>;
}

export type App = (request: AppRequest) => AppResponse;

/**
 * Prépare le service. `trackers` : les paramètres à retirer, séparés par des virgules (« utm_source,fbclid »).
 *
 * Volontairement lent, comme le chargement d'un gros catalogue ou d'un modèle : à ne pas refaire à chaque requête.
 */
export function createApp(trackers: string): App {
  const names = new Set(trackers.split(",").map((name) => name.trim()).filter(Boolean));
  if (names.size === 0) throw new Error("La liste des paramètres à retirer est vide : PARAMETRES_SUIVIS est-elle définie ?");
  simulateLoading();
  console.log("Catalogue chargé");

  return ({ method, path, body }) => {
    if (method !== "POST" || path !== "/nettoyer") return { status: 404, body: { erreur: "Introuvable" } };
    const url = readUrl(body);
    if (!url) return { status: 400, body: { erreur: "Champ « url » absent ou invalide" } };
    const removed = [...new Set(url.searchParams.keys())].filter((name) => names.has(name));
    for (const name of removed) url.searchParams.delete(name);
    return { status: 200, body: { url: url.href, retires: removed } };
  };
}

function readUrl(body: string): URL | undefined {
  try {
    const { url } = JSON.parse(body) as { url?: unknown };
    return typeof url === "string" ? new URL(url) : undefined;
  } catch {
    return undefined;
  }
}

function simulateLoading(): void {
  let value = 1;
  for (let i = 0; i < 150_000_000; i++) value = (value * 31 + i) | 0;
  if (value === 0.5) console.log(value);
}
