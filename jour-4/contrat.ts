/** Les tests communs aux TP 4.1 et 4.2 : le même service, quelle que soit la plateforme. */
import assert from "node:assert/strict";
import { it } from "node:test";
import type { HttpReply } from "./passerelle.ts";

/** Un paramètre que seul le test connaît : il prouve que la configuration est bien lue. */
export const TRACKERS = "utm_source,fbclid,parametre_du_test";

export function testContract(send: (method: string, path: string, body?: string) => Promise<HttpReply>, countLoads: () => Promise<number>): void {
  const clean = (url: unknown) => send("POST", "/nettoyer", JSON.stringify({ url }));

  it("nettoie une adresse et répond en JSON", async () => {
    const reply = await clean("https://exemple.fr/été?id=1&utm_source=lettre&fbclid=abc");
    assert.equal(reply.status, 200, `Statut ${reply.status}, corps : ${reply.body}`);
    assert.match(reply.type, /^application\/json/, "L'en-tête content-type doit annoncer du JSON.");
    assert.deepEqual(JSON.parse(reply.body), { url: "https://exemple.fr/%C3%A9t%C3%A9?id=1", retires: ["utm_source", "fbclid"] }, "La réponse doit être celle du cœur, en JSON : l'adresse nettoyée et les paramètres retirés.");
  });

  it("lit la liste des paramètres dans la configuration", async () => {
    const reply = await clean("https://exemple.fr/?parametre_du_test=1&utm_medium=x");
    assert.equal(reply.status, 200, `Statut ${reply.status}, corps : ${reply.body}`);
    assert.deepEqual(JSON.parse(reply.body), { url: "https://exemple.fr/?utm_medium=x", retires: ["parametre_du_test"] }, "La liste doit venir de PARAMETRES_SUIVIS, et non du code.");
  });

  it("répond 400 à une demande invalide, et 404 ailleurs", async () => {
    assert.equal((await clean("pas une adresse")).status, 400, "Adresse invalide.");
    assert.equal((await send("POST", "/nettoyer", "{")).status, 400, "Corps qui n'est pas du JSON.");
    assert.equal((await send("POST", "/nettoyer")).status, 400, "Requête sans corps.");
    assert.equal((await send("GET", "/nettoyer")).status, 404, "Mauvaise méthode.");
    assert.equal((await send("POST", "/autre?x=/nettoyer")).status, 404, "Mauvais chemin.");
  });

  it("charge le catalogue une fois par instance, et non à chaque requête", async () => {
    assert.equal((await clean("https://exemple.fr/")).status, 200, "POST /nettoyer doit répondre 200 pour une adresse valide.");
    const before = await countLoads();
    assert.ok(before > 0, "Le catalogue n'a jamais été chargé : l'adaptateur appelle-t-il createApp ?");
    for (let i = 0; i < 4; i++) await clean("https://exemple.fr/");
    assert.equal(await countLoads(), before, "Le catalogue est rechargé à chaque requête : chacune paie le prix d'un démarrage à froid. Que garde une instance entre deux requêtes ?");
  });
}
