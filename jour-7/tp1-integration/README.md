# TP 7.1 · Un pipeline qui protège `main` (60 minutes)

Le projet a un pipeline, et il est toujours vert. Trop vert : il l'est même quand les tests échouent.

## À faire

Réécrire `workflows/ci.yml` :

1. il s'exécute à chaque demande de fusion (`pull_request`), et à chaque envoi sur `main` ;
2. un test en échec rend le pipeline rouge (`npm test`) ;
3. une erreur de types aussi (`npm run types`) ;
4. si les deux problèmes existent, **les deux** apparaissent dès la première exécution ;
5. les dépendances installées sont exactement celles de `package-lock.json`. Si `package.json` dit autre chose, le pipeline échoue.

## Vérifier

```sh
node verifier.ts 7.1
```

À la main :

```sh
node jour-7/atelier.ts tp1-integration ci.yml pull_request
```

## Indices

- La syntaxe : <https://docs.github.com/fr/actions/reference/workflows-and-actions/workflow-syntax>.
- Une étape échoue quand sa commande rend un code différent de 0. Que fait `|| true` ?
- Quand une étape échoue, les suivantes du même job ne s'exécutent pas. Et les autres jobs ?
- `npm` a une commande faite pour l'intégration continue, différente de `npm install`.
- L'action `actions/setup-node@v7` choisit la version de Node.js.

## Pour aller plus loin

- Qui peut encore envoyer du code directement sur `main` ? Cherchez les règles de protection des branches de GitHub.
- Vérifiez le projet avec Node.js 24 et 26 à la fois (`strategy.matrix`).
- Mesurez : quelle étape est la plus longue, et que pourrait-on garder d'une exécution à l'autre ?
