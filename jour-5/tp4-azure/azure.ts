/** Fourni, ne pas modifier : signe des adresses temporaires pour Azure Blob Storage (Shared Access Signature, ou SAS). */
import { createHmac } from "node:crypto";

export interface Storage {
  /** L'adresse du compte de stockage, par exemple http://localhost:10000/cours */
  endpoint: string;
  /** Le conteneur : l'équivalent du bucket. */
  container: string;
  account: string;
  /** La clé du compte, en base64. */
  key: string;
}

export interface Permission {
  /** Les droits donnés, une lettre chacun : « r » lire, « c » créer, « w » écrire, « d » supprimer. */
  rights: string;
  /** Le nom de l'objet (le « blob ») dans le conteneur, par exemple « apercus/abc.png ». */
  blob: string;
  /** La durée de validité, en secondes. */
  expires: number;
}

const VERSION = "2021-08-06";

/** Une adresse qui donne ces droits sur cet objet, et sur lui seul, à qui la possède. Aucun appel au stockage : tout est calculé ici. */
export function sas({ endpoint, container, account, key }: Storage, { rights, blob, expires }: Permission): string {
  const expiry = new Date(Date.now() + expires * 1000).toISOString().replace(/\.\d+/, "");
  // Les champs vides sont des options non utilisées (début de validité, adresses IP, en-têtes de réponse…).
  const toSign = [rights, "", expiry, `/blob/${account}/${container}/${blob}`, "", "", "", VERSION, "b", "", "", "", "", "", "", ""].join("\n");
  const signature = createHmac("sha256", Buffer.from(key, "base64")).update(toSign).digest("base64");
  const query = new URLSearchParams({ sv: VERSION, sr: "b", sp: rights, se: expiry, sig: signature });
  return `${endpoint}/${container}/${blob.split("/").map(encodeURIComponent).join("/")}?${query}`;
}

/** Crée le conteneur, privé. Signé avec la clé du compte : réservé à l'administration, jamais au client. */
export async function createContainer({ endpoint, container, account, key }: Storage): Promise<Response> {
  const date = new Date().toUTCString();
  const path = `${new URL(endpoint).pathname.replace(/\/$/, "")}/${container}`;
  const toSign = ["PUT", ...Array<string>(11).fill(""), `x-ms-date:${date}\nx-ms-version:${VERSION}`, `/${account}${path}\nrestype:container`].join("\n");
  const signature = createHmac("sha256", Buffer.from(key, "base64")).update(toSign).digest("base64");
  return fetch(`${endpoint}/${container}?restype=container`, { method: "PUT", headers: { "x-ms-date": date, "x-ms-version": VERSION, authorization: `SharedKey ${account}:${signature}` } });
}
