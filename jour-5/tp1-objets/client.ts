/**
 * Fourni : joue le rôle du navigateur. Envoie une image par l'API, puis affiche l'adresse où la relire.
 *
 *   node --env-file=.env client.ts --preparer     crée le bucket
 *   node --env-file=.env client.ts <image>        l'API doit tourner
 *
 * Mêmes variables que l'API.
 */
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { presign } from "./s3.ts";

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const [argument] = process.argv.slice(2);
const api = `http://localhost:${process.env.PORT ?? 3000}`;

if (argument === "--preparer") {
  const { STOCKAGE_URL = "", BUCKET = "", CLE_ACCES = "", CLE_SECRETE = "" } = process.env;
  const url = presign({ endpoint: STOCKAGE_URL, bucket: BUCKET, accessKey: CLE_ACCES, secretKey: CLE_SECRETE }, { method: "PUT", key: "", expires: 60 });
  const res = await fetch(url, { method: "PUT" });
  console.log(res.ok ? `Bucket « ${BUCKET} » créé` : await res.text());
} else if (argument) {
  const content = await readFile(argument);
  const type = TYPES[extname(argument).toLowerCase()] ?? "application/octet-stream";
  const permission = await fetch(`${api}/apercus`, { method: "POST", body: JSON.stringify({ type, taille: content.length }) });
  const answer = (await permission.json()) as { cle?: string; url?: string };
  console.log(`API : ${permission.status}`, answer);
  if (answer.url) {
    const upload = await fetch(answer.url, { method: "PUT", headers: { "content-type": type }, body: new Uint8Array(content) });
    console.log(`Stockage : ${upload.status} ${await upload.text()}\nÀ ouvrir : ${api}/${answer.cle}`);
  }
} else console.log("Usage : node client.ts <image> | --preparer");
