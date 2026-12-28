# TP 2.3 · Assembler les services avec Compose (70 minutes)

L'API crée les liens, le redirecteur les suit, et tous deux partagent un stockage. `compose.yaml` ne décrit pour l'instant que l'API. Ce TP réutilise **vos** images des TP 2.1 et 2.2.

```
navigateur ──► api          ──┐
                              ├──► stockage (Valkey)
navigateur ──► redirecteur  ──┘
```

## À faire

Compléter `compose.yaml` pour que `docker compose up` démarre trois services, nommés exactement `api`, `redirecteur` et `stockage` :

1. **`stockage`** : image `valkey/valkey:9-alpine` (compatible avec Redis, port 6379), **sans aucun port publié** sur votre machine ;
2. **`redirecteur`** : construit depuis `../tp2-image-rust`, port 3001 publié sur le port `REDIRECTEUR_PORT` de votre machine (3001 par défaut), sur le modèle d'`API_PORT` ;
3. les deux applications trouvent le stockage grâce à `REDIS_URL` ;
4. les liens renvoyés par l'API (`BASE_URL`) mènent au redirecteur, **y compris si `REDIRECTEUR_PORT` change** ;
5. chacun des trois services a un **contrôle de santé** (`healthcheck`), celui de l'API échoue quand le stockage est arrêté, et les applications ne démarrent qu'une fois le stockage prêt ;
6. les liens **survivent** à `docker compose down` suivi de `docker compose up`.

## Vérifier

```sh
node verifier.ts 2.3
```

À la main, depuis ce dossier :

```sh
docker compose up --build --wait
docker compose ps
curl -X POST http://localhost:3000/liens -H "content-type: application/json" -d '{"url":"https://example.com/"}'
```

Ouvrez ensuite le lien reçu dans un navigateur. Pour tout arrêter : `docker compose down` ; ajoutez `--volumes` pour effacer aussi les données.

## Indices

- Dans le réseau de Compose, chaque service est joignable **par son nom**. `localhost` y désigne le conteneur lui-même.
- Un contrôle de santé s'exécute **dans** le conteneur : il ne peut utiliser que ce que contient l'image.
  - `stockage` : `valkey-cli ping`
  - `api` : pas de `curl`, mais Node.js est là : `node -e "fetch('http://localhost:3000/pret').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"`
  - `redirecteur` : ni shell ni `curl` ; lisez l'en-tête de `src/main.rs`. Le chemin du binaire est celui de votre Dockerfile. Quelle est la différence entre `CMD` et `CMD-SHELL` ?
- Valkey écrit ses données dans `/data`.

## Pour aller plus loin

- Coupez le stockage (`docker compose stop stockage`) et testez les deux services. Relancez-le : que se passe-t-il ?
- Lancez trois redirecteurs avec `--scale redirecteur=3`. Quel problème rencontrez-vous, et que faudrait-il ajouter ?
