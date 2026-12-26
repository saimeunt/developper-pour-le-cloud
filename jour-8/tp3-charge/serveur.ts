/**
 * TP 8.3 : le tableau de bord d'un client, 20 liens par page, avec leurs clics.
 *
 *   GET /clients/:client/liens?apres=<code>  → { "liens": [{ "code", "url", "clics" }], "suivant": <code> ou null }
 *
 * Version de départ : exacte. Mais lente, chère, et elle s'écroule avec la base.
 */
import { createServer, type Server } from "node:http";
import type { Database } from "./base.ts";

const PAGE = 20;

interface Page {
  liens: { code: string; url: string; clics: number }[];
  /** Le dernier code de cette page, s'il y en a une autre après. */
  suivant: string | null;
}

async function loadPage(db: Database, owner: string, after: string): Promise<Page> {
  const links = (await db.allLinks()).filter((link) => link.owner === owner && link.code > after);
  const page = links.slice(0, PAGE);
  const liens: Page["liens"] = [];
  for (const { code, url } of page) liens.push({ code, url, clics: await db.clicksOf(code) });
  return { liens, suivant: links.length > PAGE ? page.at(-1)!.code : null };
}

export function createApp(db: Database): Server {
  return createServer((req, res) => {
    const send = (status: number, body: unknown, headers = {}) => res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
    const url = new URL(req.url ?? "/", "http://localhost");
    const [, owner] = url.pathname.match(/^\/clients\/([\w-]+)\/liens$/) ?? [];
    if (!owner) return void send(404, { erreur: "Introuvable" });
    loadPage(db, owner, url.searchParams.get("apres") ?? "").then(
      (page) => send(200, page),
      () => send(500, { erreur: "Erreur interne" }),
    );
  });
}
