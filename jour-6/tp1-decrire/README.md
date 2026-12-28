# TP 6.1 · Décrire une infrastructure (65 minutes)

Le raccourcisseur a besoin d'un bucket et d'une table, en développement et en production. Personne ne doit cliquer dans une console : tout est décrit dans `main.tf`.

## À faire

Compléter `main.tf` (`fournisseurs.tf` est fourni) :

1. une variable `environnement`, qui vaut `dev` ou `prod`. Toute autre valeur est refusée dès le plan ;
2. un bucket S3 `liens-dev` ou `liens-prod`, selon l'environnement. Il garde les anciennes versions des objets, et **ne peut pas** devenir public ;
3. une table DynamoDB `clics-dev` ou `clics-prod`. Sa clé de partition est `lien`, sa clé de tri `instant`, deux textes. Elle se paie à l'usage ;
4. en production **seulement**, la table est protégée contre la suppression ;
5. deux sorties, `bucket` et `table` : les noms créés.

## Vérifier

```sh
node verifier.ts 6.1
```

Comptez environ une minute. À la main :

```sh
node jour-6/atelier.ts tp1-decrire init
node jour-6/atelier.ts tp1-decrire apply -var environnement=dev
```

Lisez le plan avant de répondre `yes`. Relancez ensuite la même commande : que propose-t-elle ? Puis lancez `plan -var environnement=prod`, **sans l'appliquer** : pourquoi OpenTofu veut-il détruire `dev` ?

## Indices

- La documentation des ressources : <https://search.opentofu.org/provider/hashicorp/aws/latest>. Cherchez `aws_s3_bucket_versioning`, `aws_s3_bucket_public_access_block` et `aws_dynamodb_table`.
- `"liens-${var.environnement}"` insère une variable dans un texte.
- Une variable peut contenir un bloc `validation`.
- Une comparaison (`==`) donne un booléen, utilisable comme valeur.
- `node jour-6/atelier.ts tp1-decrire fmt` met vos fichiers en forme.

## Pour aller plus loin

- Ajoutez l'étiquette `environnement` à toutes les ressources, en l'écrivant une seule fois (pour cette piste, vous pouvez modifier `fournisseurs.tf`).
- Changez la clé `lien` en `code` et regardez le plan. Que deviendraient les clics ?
