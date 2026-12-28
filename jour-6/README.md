# Jour 6 · Infrastructure as Code et déploiement multi-cloud

| Exercice | Sujet | Durée |
|---|---|---|
| [6.1](tp1-decrire/README.md) | Décrire une infrastructure | 65 min |
| [6.2](tp2-modules/README.md) | Réorganiser sans détruire, sur deux clouds | 75 min |
| [6.3](tp3-droits/README.md) | Droits et secrets | 70 min |

Aucun compte cloud n'est nécessaire : AWS et Google Cloud sont **simulés** dans Docker. OpenTofu tourne lui aussi dans Docker, il n'y a rien à installer.

## Avant la journée

Node.js 24 ou plus récent et Docker, comme les jours précédents. Préparez les images à l'avance (environ 1,5 Go), depuis le dossier des exercices :

```sh
docker pull motoserver/moto:5.2.7
docker pull fsouza/fake-gcs-server:1.56.1
node jour-6/atelier.ts preparer
```

## L'atelier

Pour essayer vos fichiers à la main, depuis le dossier des exercices :

```sh
node jour-6/atelier.ts tp1-decrire init
node jour-6/atelier.ts tp1-decrire plan -var environnement=dev
```

Le premier mot est le dossier du TP ; la suite est une commande d'OpenTofu (`init`, `plan`, `apply`, `destroy`, `state list`, `fmt`…).

Pour repartir de zéro : `node jour-6/atelier.ts arreter`, puis supprimez les fichiers `terraform.tfstate` de vos dossiers.

Les trois TP partagent le même simulateur : repartez de zéro avant d'en commencer un autre. Les services des TP y sont redirigés, ainsi que SQS et SNS pour essayer les exemples du cours (chaque file SQS fait attendre environ 25 secondes) ; une ressource d'un autre service partirait vers le vrai AWS, et échouerait.

Les simulateurs n'imitent pas tout. Ce qui passe ici doit encore être essayé sur un vrai compte avant d'aller en production.
