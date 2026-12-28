import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { docker, tryDocker } from "../../outils/docker.ts";
import { freePort, launch, sleep, waitForPort, type Service } from "../../outils/service.ts";
import { presign, type Storage } from "./s3.ts";

const name = `exercice-5-1-${process.pid}`;
const storage: Storage = { endpoint: "", bucket: "liens", accessKey: "cours", secretKey: randomBytes(16).toString("hex") };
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
const put = (url: string, type: string, body: Uint8Array<ArrayBuffer>) => fetch(url, { method: "PUT", headers: { "content-type": type }, body });
const expiry = (url: string) => Number(new URL(url).searchParams.get("X-Amz-Expires"));

describe("TP 5.1 · Des images dans un stockage objet", () => {
  before(async () => {
    await docker(["run", "-d", "--name", name, "-p", "127.0.0.1::7070", "-e", `ROOT_ACCESS_KEY=${storage.accessKey}`, "-e", `ROOT_SECRET_KEY=${storage.secretKey}`, "--entrypoint", "sh", "versity/versitygw:v1.12.0", "-c", "mkdir /tmp/meta /tmp/data && exec versitygw posix --sidecar /tmp/meta /tmp/data"]);
    storage.endpoint = `http://${(await docker(["port", name, "7070"])).split("\n")[0]}`;
    for (let i = 0; ; i++) {
      const res = await fetch(presign(storage, { method: "PUT", key: "", expires: 60 }), { method: "PUT" }).catch(() => undefined);
      if (res?.ok) break;
      if (i > 50) throw new Error(`Le stockage ne démarre pas : ${await res?.text()}\n${(await tryDocker(["logs", name])).output}`);
      await sleep(200);
    }
    // Un objet privé du même bucket, que l'API ne doit jamais donner.
    await fetch(presign(storage, { method: "PUT", key: "sauvegardes/base.sql", expires: 60 }), { method: "PUT", body: "contenu secret" });
    const port = await freePort();
    api = `http://127.0.0.1:${port}`;
    service = launch(join(import.meta.dirname, "serveur.ts"), { PORT: String(port), STOCKAGE_URL: storage.endpoint, BUCKET: storage.bucket, CLE_ACCES: storage.accessKey, CLE_SECRETE: storage.secretKey });
    await waitForPort(service, port);
  });
  after(async () => {
    await service?.kill();
    await tryDocker(["rm", "-f", name]);
  });

  it("le client envoie l'image directement au stockage, puis la relit", async () => {
    const content = image(50_000);
    const { cle, url } = await askUpload("image/png", content.length);
    assert.equal(new URL(url).origin, storage.endpoint, "L'adresse d'envoi doit mener au stockage, et non à l'API.");
    const sent = await put(url, "image/png", content);
    assert.equal(sent.status, 200, `Le stockage refuse l'envoi : ${await sent.text()}`);

    const read = await fetch(`${api}/${cle}`, { redirect: "manual" });
    assert.equal(read.status, 302, `GET /${cle} doit rediriger vers le stockage.`);
    const target = read.headers.get("location") ?? "";
    assert.equal(new URL(target).origin, storage.endpoint, "La redirection doit mener au stockage, et non à l'API.");
    const received = await fetch(target);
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

  it("le stockage refuse un envoi différent de celui qui a été annoncé", async () => {
    const { url } = await askUpload("image/png", 1000);
    assert.equal((await put(url, "text/html", image(1000))).status, 403, "Le client a annoncé une image, puis envoyé du HTML. Que faut-il inclure dans la signature ?");
    assert.equal((await put(url, "image/png", image(5000))).status, 403, "Le client a annoncé 1 000 octets, puis en a envoyé 5 000. Que faut-il inclure dans la signature ?");
  });

  it("les adresses signées expirent en 5 minutes au plus, et le bucket reste privé", async () => {
    const { cle, url } = await askUpload("image/webp", 100);
    assert.ok(expiry(url) <= 300, `L'adresse d'envoi est valable ${expiry(url)} secondes.`);
    await put(url, "image/webp", image(100));
    const target = (await fetch(`${api}/${cle}`, { redirect: "manual" })).headers.get("location");
    assert.ok(target, "Pas de redirection.");
    assert.ok(expiry(target) <= 300, `L'adresse de lecture est valable ${expiry(target)} secondes.`);
    assert.equal((await fetch(`${storage.endpoint}/${storage.bucket}/${cle}`)).status, 403, "L'image est lisible sans signature.");
  });

  it("l'API ne donne accès à rien d'autre que les aperçus", async () => {
    for (const path of ["/apercus/..%2Fsauvegardes%2Fbase.sql", "/apercus/%2E%2E%2Fsauvegardes%2Fbase.sql", "/sauvegardes/base.sql", "/apercus/inconnu"]) {
      const res = await fetch(`${api}${path}`, { redirect: "manual" });
      assert.equal(res.status, 404, `GET ${path} répond ${res.status} au lieu de 404 : vérifiez la forme de la clé avant de signer.`);
    }
  });
});
