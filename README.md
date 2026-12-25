# Exercices · Développer pour le cloud

Chaque exercice a son dossier : un énoncé (`README.md`), un code de départ à modifier et des tests (`exercice.test.ts`). **Quand les tests passent, l'exercice est résolu.**

## Récupérer les exercices

```sh
git clone https://github.com/saimeunt/developper-pour-le-cloud.git
cd developper-pour-le-cloud
```

De nouveaux exercices arrivent à chaque journée. Enregistrez d'abord votre travail, puis récupérez-les :

```sh
git add --all
git commit -m "Mon travail"
git pull --no-rebase --no-edit
```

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

## Méthode

1. Lire l'énoncé, puis le code de départ.
2. Lancer les tests et lire le **premier** échec : le message dit ce qui manque.
3. Corriger, relancer, recommencer.

Ne modifiez pas les fichiers de tests. Toute solution qui les fait passer est bonne : il n'y a pas une seule réponse attendue.

## Jour 1

| Exercice | Sujet | Durée |
|---|---|---|
| [1.1](jour-1/tp1-configuration/README.md) | Sortir la configuration du code | 30 min |
| [1.2](jour-1/tp2-cycle-de-vie/README.md) | Se laisser piloter par la plateforme | 35 min |
| [1.3](jour-1/tp3-etat/README.md) | Sortir l'état du service | 40 min |
