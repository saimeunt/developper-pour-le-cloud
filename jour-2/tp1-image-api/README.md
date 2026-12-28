# TP 2.1 · Une image propre pour l'API (60 minutes)

`src/serveur.ts` est l'API de création de liens, dans l'esprit du jour 1. Elle est fournie, avec un `Dockerfile` qui fonctionne… mais produit une image de plus d'un gigaoctet, lancée en administrateur, reconstruite entièrement à chaque modification et qui s'arrête mal.

## Observer d'abord

Depuis ce dossier :

```sh
docker build -t api-liens .
docker image ls api-liens
docker run --rm --name api-liens -p 3000:3000 api-liens
```

Dans un autre terminal : `curl http://localhost:3000/sante`. L'API démarre sans stockage : `/pret` répond 503, c'est normal. Pour l'arrêter : `docker stop api-liens`, depuis cet autre terminal.

## À faire

Réécrire le `Dockerfile`, et créer un fichier `.dockerignore`, pour que :

1. le contexte envoyé à Docker ne contienne ni `node_modules`, ni `.git`, ni fichier `.env` ;
2. une modification du code source **ne réinstalle pas** les dépendances ;
3. l'image finale pèse **moins de 500 Mo** et ne contienne pas TypeScript, inutile à l'exécution ;
4. le service ne tourne **pas en root** ;
5. `docker stop` arrête le service proprement, en moins de 5 secondes, avec le code 0.

## Vérifier

Depuis le dossier des exercices :

```sh
node verifier.ts 2.1
```

## Indices

- `npm ci --omit=dev` n'installe que les dépendances d'exécution.
- Un Dockerfile peut contenir plusieurs `FROM … AS nom`, et `COPY --from=nom` copie d'une étape à l'autre.
- Les images `node` contiennent déjà un utilisateur `node`.
- Les tests lancent `node` dans l'image finale et y cherchent `node_modules/redis` : gardez Node.js et les dépendances d'exécution, sans les regrouper dans un seul fichier.
- Quel est le processus numéro 1 du conteneur ? Essayez `docker exec <conteneur> cat /proc/1/cmdline`.

## Pour aller plus loin

- Comparez les couches des deux versions avec `docker image history`.
- Remplacez l'étiquette de votre image de base par une version complète et son empreinte (`@sha256:…`). Qu'y gagne-t-on ? Qu'y perd-on ?
