# TP 4.2 · Le même code sur Cloudflare Workers (50 minutes)

Même service, autre plateforme. Un Worker ne tourne pas dans un conteneur : c'est un isolat V8, l'un des nombreux contextes JavaScript séparés que partage un même processus. Il reçoit des objets `Request` et renvoie des objets `Response`. **`coeur.ts` ne change pas**, et les tests du TP 4.1 s'appliquent tels quels.

## À faire

Compléter `jour-4/fonction/worker.ts` :

1. traduire la requête et la réponse ;
2. lire la configuration dans l'argument `env`, et non dans `process.env` ;
3. charger le catalogue une seule fois par instance ;
4. après chaque nettoyage réussi (statut 200), envoyer la réponse du cœur, en JSON, au journal `JOURNAL_URL` par une requête POST. Le journal est lent : **l'utilisateur ne doit pas l'attendre**. Il tombe aussi en panne : l'utilisateur ne doit pas le savoir. Adresse vide : pas de journal.

## Vérifier

```sh
node verifier.ts 4.2
```

À la main, depuis le dossier des exercices :

```sh
docker build -t nettoyeur-worker -f jour-4/fonction/Dockerfile.worker jour-4/fonction
docker run --rm -it -p 8787:8787 nettoyeur-worker
```

```sh
curl -i -X POST http://localhost:8787/nettoyer -d '{"url":"https://example.com/?id=1&utm_source=lettre"}'
```

## Indices

- `Request` et `Response` sont ceux du navigateur : `request.text()`, `new URL(request.url)`, `Response.json(…)`.
- Ici, la configuration arrive avec chaque requête, dans `env`. Comment garder malgré tout le catalogue d'une requête à l'autre ?
- Quand la réponse est partie, la plateforme peut arrêter tout ce qui est encore en cours. L'argument `context` permet de l'en empêcher.

## Pour aller plus loin

- Comparez vos deux adaptateurs : combien de lignes dépendent de la plateforme ? Que coûterait un troisième fournisseur ?
- Le vrai Lambda gèle l'instance dès que la réponse est partie. Comment y écririez-vous le journal ?
