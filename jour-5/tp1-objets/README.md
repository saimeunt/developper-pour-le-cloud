# TP 5.1 · Des images dans un stockage objet (65 minutes)

Chaque lien court peut avoir une image d'aperçu. Dans la version de départ, l'image traverse l'API : elle occupe sa mémoire, son réseau et son temps. Et le client choisit le nom du fichier.

On veut que le client parle **directement** au stockage, avec une permission courte que l'API lui signe :

```
client ──1. puis-je envoyer cette image ?──► API
client ◄──2. adresse signée───────────────── API
client ──3. PUT image──────────────────────► stockage (S3)
```

## À faire

Réécrire `serveur.ts` :

1. `POST /apercus` avec `{ "type": "image/png", "taille": 1234 }` répond 201 avec `{ "cle": "apercus/…", "url": "…" }`. L'adresse `url` permet au client d'envoyer l'image par une requête PUT ;
2. la clé est différente à chaque demande, et impossible à deviner ;
3. sont acceptés : PNG, JPEG et WebP (`image/png`, `image/jpeg`, `image/webp`), de 1 octet à 1 000 000 octets. Sinon : 400 ;
4. le **stockage** refuse un envoi dont le type ou la taille diffère de ce qui a été annoncé ;
5. `GET /apercus/…` redirige (302) vers une adresse de lecture temporaire ;
6. les adresses signées durent 5 minutes au plus ;
7. l'API ne donne accès à **rien d'autre** dans le bucket, qui contient aussi des sauvegardes : 404 pour toute clé qu'elle n'a pas pu créer.

## Vérifier

```sh
node verifier.ts 5.1
```

À la main, lancez le stockage :

```sh
docker run --rm -p 7070:7070 -e ROOT_ACCESS_KEY=cours -e ROOT_SECRET_KEY=secret-de-test --entrypoint sh versity/versitygw:v1.12.0 -c "mkdir /tmp/meta /tmp/data && exec versitygw posix --sidecar /tmp/meta /tmp/data"
```

Dans `jour-5/tp1-objets`, créez un fichier `.env` :

```
PORT=3000
STOCKAGE_URL=http://localhost:7070
BUCKET=liens
CLE_ACCES=cours
CLE_SECRETE=secret-de-test
```

Puis, dans un autre terminal, créez le bucket et lancez l'API :

```sh
node --env-file=.env client.ts --preparer
node --env-file=.env serveur.ts
```

Dans un dernier terminal, envoyez une image :

```sh
node --env-file=.env client.ts mon-image.png
```

Si le port 3000 est déjà pris sur votre poste, changez `PORT` dans `.env`.

## Indices

- `presign`, dans `s3.ts`, fait tout le travail de signature. Lisez les commentaires de `Permission`, en particulier `headers`.
- `crypto.randomUUID()` donne un identifiant impossible à deviner.
- `GET /apercus/..%2Fsauvegardes%2Fbase.sql` : que devient cette clé une fois décodée ? Mieux vaut décrire ce qui est permis que lister ce qui est interdit.

## Pour aller plus loin

- L'API ne sait pas si l'envoi a vraiment eu lieu. Comment le stockage pourrait-il la prévenir ? Pensez au jour 4.
- Depuis un navigateur, l'envoi vers un autre domaine demande une configuration du bucket. Laquelle ?
- Que faudrait-il changer pour Amazon S3 ou Cloudflare R2 ? Regardez les variables, et la région dans `s3.ts`.
- Azure Blob Storage ne parle pas le protocole S3 : le [TP 5.4](../tp4-azure/README.md), facultatif, refait ce service sur son émulateur.
