# TP 6.2 · Réorganiser sans détruire, sur deux clouds (75 minutes)

La production contient deux buckets, décrits par du code recopié. Un troisième, `liens-journaux`, a été créé à la main il y a longtemps : OpenTofu ne le connaît pas. Et la direction veut une copie des sauvegardes chez un second fournisseur.

Les buckets contiennent des données : **aucun ne doit être détruit**, même pour être recréé.

## À faire

Partir de `main.tf`, copie de `production/main.tf` (à ne pas modifier) :

1. écrire un module pour un bucket S3 : anciennes versions gardées, accès public bloqué ;
2. l'utiliser pour `liens-apercus` et `liens-sauvegardes`. Le plan ne doit **rien détruire** ;
3. l'utiliser aussi pour `liens-journaux`, qui existe déjà : l'adopter, avec les mêmes réglages ;
4. écrire un module de même interface pour Google Cloud Storage, et créer `liens-copie`, dans la région `EUROPE-WEST9`, anciennes versions gardées ;
5. une sortie `buckets` : `{ apercus = "liens-apercus", sauvegardes = …, journaux = …, copie = … }`.

## Vérifier

```sh
node verifier.ts 6.2
```

Le test crée la production, y met des données, puis lui applique votre version. Si votre plan détruit une ressource, il n'est pas appliqué.

À la main, repartez de zéro (`node jour-6/atelier.ts arreter`, puis supprimez les `terraform.tfstate` du dossier), et créez la même situation :

```sh
node jour-6/atelier.ts tp2-modules/production init
node jour-6/atelier.ts tp2-modules/production apply
node jour-6/atelier.ts bucket liens-journaux
```

Copiez `jour-6/tp2-modules/production/terraform.tfstate` dans `jour-6/tp2-modules/`, puis :

```sh
node jour-6/atelier.ts tp2-modules init
node jour-6/atelier.ts tp2-modules plan
```

## Indices

- Avancez par étapes, en lisant la dernière ligne du plan : `Plan: … to import, … to add, … to change, … to destroy`.
- Relancez `init` après avoir ajouté un module.
- L'adresse d'une ressource dans un module : `module.<nom>.<type>.<nom>`.
- Combien de ressources changent d'adresse pour un seul bucket ?
- Documentation : <https://search.opentofu.org/provider/hashicorp/google/latest>, ressource `google_storage_bucket`.

## Pour aller plus loin

- Les blocs `moved` et `import` peuvent-ils être supprimés une fois appliqués ? Et si un collègue a une vieille version de l'état ?
- Les deux modules ont la même interface. Qu'est-ce qui reste différent entre les deux fournisseurs ?
- Écrivez un troisième module de même interface, `stockage-azure` (<https://search.opentofu.org/provider/hashicorp/azurerm/latest>, ressources `azurerm_storage_account` et `azurerm_storage_container`). Ne l'appelez pas depuis `main.tf` : l'atelier ne contient pas le fournisseur `azurerm`, et `init` échouerait. Quelles variables manquent à votre interface ?
