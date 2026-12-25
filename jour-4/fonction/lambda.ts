/**
 * TP 4.1 : l'adaptateur pour AWS Lambda, derrière une API Gateway.
 *
 * La plateforme appelle `handler` pour chaque requête, avec un événement ; la valeur renvoyée devient la réponse HTTP.
 */

/** Les champs utiles d'un événement d'API Gateway (HTTP API, format 2.0). */
export interface ApiEvent {
  rawPath: string;
  requestContext: { http: { method: string } };
  /** Absent si la requête n'a pas de corps. */
  body?: string;
  /** Vrai si `body` est encodé en base64 : la passerelle le fait pour tout ce qu'elle ne reconnaît pas comme du texte. */
  isBase64Encoded: boolean;
}

export interface ApiResult {
  statusCode: number;
  headers: Record<string, string>;
  body: string;
}

export async function handler(event: ApiEvent): Promise<ApiResult> {
  // À compléter : traduire l'événement, appeler le cœur, traduire sa réponse.
  return { statusCode: 501, headers: { "content-type": "application/json" }, body: JSON.stringify({ recu: event }) };
}
