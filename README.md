# Exercices · Développer pour le cloud

Chaque exercice a son dossier : un énoncé (`README.md`), un code de départ à modifier et des tests (`exercice.test.ts`). **Quand les tests passent, l'exercice est résolu.**

## Récupérer les exercices

```sh
git clone https://github.com/saimeunt/developper-pour-le-cloud.git
cd developper-pour-le-cloud
```

De nouveaux exercices arrivent au fil du cours. Enregistrez d'abord votre travail, puis récupérez-les :

```sh
git add --all
git commit -m "Mon travail"
git pull --no-rebase --no-edit
```

Le dossier `slides` contient les supports du cours en PDF.

## Lancer les tests

Avec Node.js 24 ou plus récent, sans rien installer d'autre, depuis ce dossier :

```sh
node verifier.ts        # la liste des exercices
node verifier.ts 1.1    # jour 1, TP 1
```

Sans Node.js, ou **sous Windows sans WSL**, avec Docker (dans PowerShell, macOS ou Linux) :

```sh
docker run --rm -v "${PWD}:/cours" -w /cours node:24-slim node verifier.ts 1.1
```

À partir du jour 2, les tests pilotent eux-mêmes Docker : Node.js 24 doit être installé sur votre machine. **Sous Windows, travaillez alors dans WSL** (dépôt cloné et Node.js installé dans WSL) : les tests n'ont pas été essayés sous Windows seul, et les commandes `curl` des énoncés ne passent pas telles quelles dans PowerShell. Le jour 3 demande aussi `kubectl` et `kind` (installation dans son `README.md`).

## Méthode

1. Lire l'énoncé, puis le code de départ.
2. Lancer les tests et lire le **premier** échec : le message dit ce qui manque.
3. Corriger, relancer, recommencer.

Ne modifiez pas les fichiers de tests. Toute solution qui les fait passer est bonne : il n'y a pas une seule réponse attendue.

## Comparer avec la correction

Après chaque journée, la correction est publiée dans une branche dédiée, `correction/jour-1` par exemple. Enregistrez votre travail (`git add` puis `git commit`), puis :

```sh
git fetch
git diff main origin/correction/jour-1 -- jour-1    # votre travail face à la correction
git switch correction/jour-1                        # parcourir et lancer la correction
git switch main                                     # revenir à votre travail
```
