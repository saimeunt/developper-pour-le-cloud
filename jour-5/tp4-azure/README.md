# TP 5.4 · Le même service sur Azure Blob Storage (facultatif, 30 minutes)

Le TP 5.1 parle le protocole S3. Azure Blob Storage ne le parle pas : même concept (un stockage objet, des adresses signées), autre vocabulaire et autre signature.

| Concept | S3 | Azure Blob Storage |
|---|---|---|
| Regroupement | bucket | conteneur, dans un compte de stockage |
| Objet | objet | *blob* |
| Adresse signée | adresse présignée | SAS (*Shared Access Signature*) |
| Ce que la signature fixe | méthode, objet, durée, en-têtes | droits (`r`, `c`, `w`…), objet, durée |

Le stockage est joué par Azurite, l'émulateur officiel, dans Docker. Aucun compte Azure n'est nécessaire.

## À faire

Écrire `serveur.ts`, en repartant de votre serveur du TP 5.1. Le comportement de l'API ne change pas :

1. `POST /apercus` avec `{ "type": "image/png", "taille": 1234 }` répond 201 avec `{ "cle": "apercus/…", "url": "…" }`. Le client envoie l'image à `url` par une requête PUT, avec l'en-tête `x-ms-blob-type: BlockBlob` ;
2. mêmes clés, mêmes types et mêmes tailles acceptés qu'au TP 5.1 ;
3. l'adresse d'envoi permet d'**écrire**, pas de lire ; l'adresse de lecture permet de **lire**, pas d'écrire ;
4. `GET /apercus/…` redirige (302) vers une adresse de lecture temporaire ;
5. les adresses signées durent 5 minutes au plus ;
6. 404 pour toute clé que l'API n'a pas pu créer.

Une différence compte : une SAS ne fixe ni le type ni la taille de l'envoi. Le point 4 du TP 5.1 n'a donc pas d'équivalent ici.

## Vérifier

```sh
node verifier.ts 5.4
```

À la main, créez une clé de compte et lancez le stockage :

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
docker run --rm -p 10000:10000 -e AZURITE_ACCOUNTS="cours:<la clé>" mcr.microsoft.com/azure-storage/azurite:3.38.0 azurite-blob --blobHost 0.0.0.0
```

Dans `jour-5/tp4-azure`, créez un fichier `.env` :

```
PORT=3000
STOCKAGE_URL=http://localhost:10000/cours
CONTENEUR=liens
COMPTE=cours
CLE_COMPTE=<la clé>
```

Puis, dans un autre terminal, créez le conteneur et lancez l'API :

```sh
node --env-file=.env preparer.ts
node --env-file=.env serveur.ts
```

Dans un dernier terminal, demandez une adresse, puis envoyez-y une image :

```sh
curl -X POST http://localhost:3000/apercus -d '{"type":"image/png","taille":1234}'
curl -i -X PUT "<url reçue>" -H "x-ms-blob-type: BlockBlob" -H "content-type: image/png" --data-binary @mon-image.png
```

## Indices

- `sas`, dans `azure.ts`, fait tout le travail de signature. Lisez les commentaires de `Permission`, en particulier `rights`.
- Quelles lignes de votre serveur du TP 5.1 dépendent du fournisseur ? Rangez-les derrière une interface à deux méthodes, avec un adaptateur par plateforme : le reste du code ne change plus.

## Pour aller plus loin

- La SAS ne fixe pas la taille : un client peut envoyer 5 Go. Où placeriez-vous le contrôle ? Pensez à un événement du stockage, comme au jour 4.
- Sur le vrai Azure, la clé du compte donne tous les droits sur tout le compte. Cherchez « user delegation SAS » : qui signe, à la place de la clé ?
- Faites choisir l'adaptateur par une variable d'environnement : le même programme sert alors S3 et Azure.
