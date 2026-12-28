import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { freePort, launch, sleep, waitForPort, type Service } from "../../outils/service.ts";
import { createContainer, sas, type Storage } from "./azure.ts";

const name = `exercice-5-4-${process.pid}`;
const storage: Storage = { endpoint: "", container: "liens", account: "cours", key: randomBytes(32).toString("base64") };
let api = "";
let service: Service | undefined;

const image = (size: number) => new Uint8Array(randomBytes(size));
const ask = (body: unknown) => fetch(`${api}/apercus`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

interface Upload {
  cle: string;
  url: string;
}
async function askUpload(type: string, taille: number): Promise<Upload> {
  const res = await ask({ type, taille });
  const text = await res.text();
  assert.equal(res.status, 201, `POST /apercus {"type":"${type}","taille":${taille}} répond ${res.status} : ${text}`);
  const upload = JSON.parse(text) as Partial<Upload>;
  assert.ok(upload.cle && upload.url, `La réponse doit contenir « cle » et « url ». Reçu : ${text}`);
  return upload as Upload;
}
const put = (url: string, type: string, body: Uint8Array<ArrayBuffer>) => fetch(url, { method: "PUT", headers: { "content-type": type, "x-ms-blob-type": "BlockBlob" }, body });
/** La durée de validité restante, en secondes. */
const remaining = (url: string) => Math.round((Date.parse(new URL(url).searchParams.get("se") ?? "") - Date.now()) / 1000);
async function readUrl(cle: string): Promise<string> {
  const read = await fetch(`${api}/${cle}`, { redirect: "manual" });
  assert.equal(read.status, 302, `GET /${cle} doit rediriger vers le stockage.`);
  return read.headers.get("location") ?? "";
}

describe("TP 5.4 · Le même service sur Azure Blob Storage", () => {
  before(async () => {
    await docker(["run", "-d", "--name", name, "-p", "127.0.0.1::10000", "-e", `AZURITE_ACCOUNTS=${storage.account}:${storage.key}`, "mcr.microsoft.com/azure-storage/azurite:3.38.0", "azurite-blob", "--blobHost", "0.0.0.0"]);
    storage.endpoint = `http://${(await docker(["port", name, "10000"])).split("\n")[0]}/${storage.account}`;
    for (let i = 0; ; i++) {
      const res = await createContainer(storage).catch(() => undefined);
      if (res?.ok) break;
      if (i > 50) throw new Error(`Le stockage ne démarre pas : ${await res?.text()}\n${(await tryDocker(["logs", name])).output}`);
      await sleep(200);
    }
    // Un objet privé du même conteneur, que l'API ne doit jamais donner.
    await fetch(sas(storage, { rights: "cw", blob: "sauvegardes/base.sql", expires: 60 }), { method: "PUT", headers: { "x-ms-blob-type": "BlockBlob" }, body: "contenu secret" });
    const port = await freePort();
    api = `http://127.0.0.1:${port}`;
    service = launch(join(import.meta.dirname, "serveur.ts"), { PORT: String(port), STOCKAGE_URL: storage.endpoint, CONTENEUR: storage.container, COMPTE: storage.account, CLE_COMPTE: storage.key });
    await waitForPort(service, port);
  });
  after(async () => {
    await service?.kill();
    await tryDocker(["rm", "-f", "-v", name]);
  });

  it("le client envoie l'image directement au stockage, puis la relit", async () => {
    const content = image(50_000);
    const { cle, url } = await askUpload("image/png", content.length);
    assert.equal(new URL(url).origin, new URL(storage.endpoint).origin, "L'adresse d'envoi doit mener au stockage, et non à l'API.");
    const sent = await put(url, "image/png", content);
    assert.equal(sent.status, 201, `Le stockage refuse l'envoi : ${await sent.text()}`);

    const target = await readUrl(cle);
    assert.equal(new URL(target).origin, new URL(storage.endpoint).origin, "La redirection doit mener au stockage, et non à l'API.");
    const received = await fetch(target);
    assert.equal(received.status, 200, `Le stockage refuse la lecture : ${await received.clone().text()}`);
    assert.equal(received.headers.get("content-type"), "image/png", "Le stockage n'a pas gardé le type de l'image.");
    assert.deepEqual(new Uint8Array(await received.arrayBuffer()), content, "L'image relue diffère de l'image envoyée.");
  });

  it("deux envois n'écrasent jamais la même image", async () => {
    const keys = [(await askUpload("image/png", 10)).cle, (await askUpload("image/png", 10)).cle, (await askUpload("image/png", 10)).cle];
    assert.equal(new Set(keys).size, 3, "Deux demandes identiques reçoivent la même clé : le second client remplacerait l'image du premier.");
    for (const key of keys) assert.match(key, /^apercus\/.{16,}/, "La clé doit commencer par « apercus/ » et être impossible à deviner.");
    // Une date ou un compteur ne change que de quelques caractères d'une demande à l'autre ; le hasard en change beaucoup.
    const changing = [...keys[0]!].filter((character, i) => keys.some((key) => key[i] !== character)).length;
    assert.ok(changing >= 8, `Trois clés demandées à la suite se ressemblent trop, la suivante se devine :\n${keys.join("\n")}`);
  });

  it("l'API n'accepte que des images PNG, JPEG ou WebP, de 1 Mo au plus", async () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) await askUpload(type, 1_000_000);
    for (const [body, reason] of [
      [{ type: "text/html", taille: 100 }, "une page HTML"],
      [{ type: "image/png", taille: 1_000_001 }, "plus de 1 Mo"],
      [{ type: "image/png", taille: 0 }, "une taille nulle"],
      [{ type: "image/png", taille: -1 }, "une taille négative"],
      [{ type: "image/png", taille: 1.5 }, "une taille qui n'est pas un nombre entier"],
      [{ type: "image/png", taille: "100" }, "une taille qui n'est pas un nombre"],
      [{ type: "image/png" }, "une taille absente"],
    ] as const) assert.equal((await ask(body)).status, 400, `Il faut refuser ${reason}.`);
  });

  it("chaque adresse ne donne qu'un droit, sur un seul objet", async () => {
    const { cle, url } = await askUpload("image/png", 1000);
    assert.equal((await put(url, "image/png", image(1000))).status, 201, "Le stockage refuse l'envoi.");
    assert.equal((await fetch(url)).status, 403, "L'adresse d'envoi permet aussi de lire : quels droits donne-t-elle ?");
    const target = await readUrl(cle);
    assert.equal((await put(target, "image/png", image(1000))).status, 403, "L'adresse de lecture permet aussi d'écrire : quels droits donne-t-elle ?");
    const other = new URL(url);
    other.pathname = other.pathname.replace(/[^/]+$/, "autre.png");
    assert.equal((await put(other.href, "image/png", image(1000))).status, 403, "L'adresse d'envoi permet d'écrire un autre objet.");
  });

  it("les adresses signées expirent en 5 minutes au plus, et le conteneur reste privé", async () => {
    const { cle, url } = await askUpload("image/webp", 100);
    assert.ok(remaining(url) <= 300, `L'adresse d'envoi est valable ${remaining(url)} secondes.`);
    await put(url, "image/webp", image(100));
    const target = await readUrl(cle);
    assert.ok(remaining(target) <= 300, `L'adresse de lecture est valable ${remaining(target)} secondes.`);
    assert.equal((await fetch(`${storage.endpoint}/${storage.container}/${cle}`)).status, 403, "L'image est lisible sans signature.");
  });

  it("l'API ne donne accès à rien d'autre que les aperçus", async () => {
    for (const path of ["/apercus/..%2Fsauvegardes%2Fbase.sql", "/apercus/%2E%2E%2Fsauvegardes%2Fbase.sql", "/sauvegardes/base.sql", "/apercus/inconnu"]) {
      const res = await fetch(`${api}${path}`, { redirect: "manual" });
      assert.equal(res.status, 404, `GET ${path} répond ${res.status} au lieu de 404 : vérifiez la forme de la clé avant de signer.`);
    }
  });
});
