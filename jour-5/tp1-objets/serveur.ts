/**
 * TP 5.1 : les images d'aperçu des liens.
 *
 * Version de départ : chaque image traverse l'API, dans les deux sens, et porte le nom choisi par le client.
 *
 * Variables : PORT, STOCKAGE_URL, BUCKET, CLE_ACCES, CLE_SECRETE.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { presign, type Storage } from "./s3.ts";

function required(name: string): string {
  const value = process.env[name];
  if (value) return value;
  console.error(`La variable ${name} est obligatoire`);
  process.exit(1);
}

const storage: Storage = { endpoint: required("STOCKAGE_URL"), bucket: required("BUCKET"), accessKey: required("CLE_ACCES"), secretKey: required("CLE_SECRETE") };

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

async function read(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? "/", "http://localhost");

  // POST /apercus?nom=chat.png, avec l'image dans le corps.
  if (req.method === "POST" && url.pathname === "/apercus") {
    const key = `apercus/${url.searchParams.get("nom")}`;
    const upload = await fetch(presign(storage, { method: "PUT", key, expires: 3600 }), { method: "PUT", body: new Uint8Array(await read(req)) });
    return send(res, upload.ok ? 201 : 502, { cle: key });
  }

  // GET /apercus/chat.png
  if (req.method === "GET" && url.pathname.startsWith("/apercus/")) {
    const key = decodeURIComponent(url.pathname.slice(1));
    const download = await fetch(presign(storage, { method: "GET", key, expires: 3600 }));
    res.writeHead(download.status);
    return res.end(Buffer.from(await download.arrayBuffer()));
  }

  send(res, 404, { erreur: "Introuvable" });
}

createServer((req, res) => {
  handle(req, res).catch((error: unknown) => {
    console.error(error);
    send(res, 500, { erreur: "Erreur interne" });
  });
}).listen(Number(required("PORT")));
