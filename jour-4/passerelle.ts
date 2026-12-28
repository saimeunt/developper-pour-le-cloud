/**
 * Fourni : une petite passerelle, dans le rôle d'API Gateway. Elle traduit chaque requête HTTP en événement, appelle
 * la fonction, et traduit le résultat en réponse HTTP.
 *
 * À la main : `node jour-4/passerelle.ts`, puis des requêtes vers http://localhost:8000. La fonction doit tourner sur
 * le port 9000 (voir tp1-lambda/README.md).
 */
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";

export interface HttpReply {
  status: number;
  type: string;
  body: string;
}

/** Le texte et le JSON passent tels quels ; tout le reste, formulaires compris, est encodé en base64. */
const isText = (type: string) => /^(text\/|application\/json\b)/i.test(type);

/** Un événement au format 2.0. `type` : l'en-tête content-type de la requête. */
export function toEvent(method: string, path: string, body?: string | Buffer, type = "application/json") {
  const url = new URL(path, "http://passerelle");
  const encoded = body !== undefined && !isText(type);
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: url.pathname,
    rawQueryString: url.search.slice(1),
    headers: { "content-type": type },
    requestContext: { requestId: randomUUID(), stage: "$default", http: { method, path: url.pathname, protocol: "HTTP/1.1", sourceIp: "127.0.0.1" } },
    ...(body === undefined ? {} : { body: Buffer.from(body).toString(encoded ? "base64" : "utf8") }),
    isBase64Encoded: encoded,
  };
}

/** Appelle la fonction par l'émulateur de Lambda. Une exception dans la fonction donne une erreur 500, sans détail. */
export async function invoke(functionUrl: string, event: unknown): Promise<HttpReply> {
  const res = await fetch(`${functionUrl}/2015-03-31/functions/function/invocations`, { method: "POST", body: JSON.stringify(event), signal: AbortSignal.timeout(30_000) });
  const result = (await res.json()) as { statusCode?: number; headers?: Record<string, string>; body?: string; errorMessage?: string } | null;
  if (typeof result?.statusCode !== "number") {
    console.error(`La fonction n'a pas renvoyé de réponse HTTP : ${result?.errorMessage ?? JSON.stringify(result)}`);
    return { status: 500, type: "application/json", body: '{"message":"Internal Server Error"}' };
  }
  const type = Object.entries(result.headers ?? {}).find(([name]) => name.toLowerCase() === "content-type")?.[1] ?? "text/plain";
  return { status: result.statusCode, type, body: result.body ?? "" };
}

if (import.meta.main) {
  const functionUrl = process.env.FONCTION_URL ?? "http://localhost:9000";
  createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = Buffer.concat(chunks);
    try {
      const reply = await invoke(functionUrl, toEvent(req.method ?? "GET", req.url ?? "/", body.length > 0 ? body : undefined, req.headers["content-type"]));
      res.writeHead(reply.status, { "content-type": reply.type }).end(reply.body);
    } catch {
      res.writeHead(502).end(`La fonction ne répond pas sur ${functionUrl}\n`);
    }
  }).listen(8000, () => console.log("Passerelle : http://localhost:8000"));
}
