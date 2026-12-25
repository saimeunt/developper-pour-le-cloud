/** Fourni, ne pas modifier : signe des adresses temporaires pour un stockage au protocole S3 (AWS Signature Version 4). */
import { createHash, createHmac } from "node:crypto";

export interface Storage {
  /** L'adresse du stockage, par exemple http://localhost:7070 */
  endpoint: string;
  bucket: string;
  accessKey: string;
  secretKey: string;
}

export interface Permission {
  method: "GET" | "PUT";
  /** Le nom de l'objet dans le bucket, par exemple « apercus/abc.png ». */
  key: string;
  /** La durée de validité, en secondes. */
  expires: number;
  /** Les en-têtes que le client devra envoyer, à l'identique : sinon, le stockage refuse la requête. */
  headers?: Record<string, string>;
}

const encode = (text: string) => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const hmac = (key: string | Buffer, text: string) => createHmac("sha256", key).update(text).digest();

/** Une adresse qui donne cette permission, et elle seule, à qui la possède. Aucun appel au stockage : tout est calculé ici. */
export function presign({ endpoint, bucket, accessKey, secretKey }: Storage, { method, key, expires, headers = {} }: Permission): string {
  const { origin, host } = new URL(endpoint);
  const now = new Date().toISOString().replace(/[-:]|\.\d+/g, "");
  const scope = `${now.slice(0, 8)}/us-east-1/s3/aws4_request`;
  const signed = Object.entries({ ...headers, host }).map(([name, value]) => [name.toLowerCase(), value.trim()] as const).toSorted(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([name]) => name).join(";");
  const path = `/${[bucket, ...key.split("/")].map(encode).join("/")}`;
  const query = Object.entries({
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKey}/${scope}`,
    "X-Amz-Date": now,
    "X-Amz-Expires": String(expires),
    "X-Amz-SignedHeaders": names,
  }).map(([name, value]) => `${encode(name)}=${encode(value)}`).join("&");
  const request = [method, path, query, ...signed.map(([name, value]) => `${name}:${value}`), "", names, "UNSIGNED-PAYLOAD"].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", now, scope, createHash("sha256").update(request).digest("hex")].join("\n");
  const signingKey = scope.split("/").slice(0, 4).reduce<string | Buffer>((k, part) => hmac(k, part), `AWS4${secretKey}`);
  return `${origin}${path}?${query}&X-Amz-Signature=${hmac(signingKey, toSign).toString("hex")}`;
}
