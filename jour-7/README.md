# Jour 7 · CI/CD

| Exercice | Sujet | Durée |
|---|---|---|
| [7.1](tp1-integration/README.md) | Un pipeline qui protège `main` | 60 min |
| [7.2](tp2-publication/README.md) | Une image, une seule fois | 60 min |
| [7.3](tp3-deploiement/README.md) | Déployer sans que cela se voie | 70 min |

Aucun compte GitHub n'est nécessaire : vos workflows s'exécutent sur votre poste, avec [act](https://github.com/nektos/act). Les TP 7.1 et 7.2 ont besoin du réseau : ils téléchargent des actions et des paquets npm.

## Avant la journée

Node.js 24 ou plus récent et Docker, comme les jours précédents. Préparez les images à l'avance (environ 600 Mo une fois décompressées), depuis le dossier des exercices :

```sh
docker pull registry:3
docker pull node:24-slim
node jour-7/atelier.ts preparer
```

## Le projet et l'atelier

`projet/` contient un petit raccourcisseur, ses tests et son Dockerfile : c'est le dépôt sur lequel tournent vos workflows. Vous n'avez pas à le modifier. Sur GitHub, vos fichiers seraient dans `.github/workflows/`.

Pour exécuter un workflow à la main, depuis le dossier des exercices :

```sh
node jour-7/atelier.ts tp1-integration ci.yml pull_request
```

À la fin : `node jour-7/atelier.ts arreter`.

## Ce que act ne fait pas comme GitHub

- Il ignore les filtres de branches (`branches: [main]`) et les droits (`permissions`). Écrivez-les quand même : ils comptent sur GitHub.
- L'atelier et les tests exécutent les jobs l'un après l'autre. GitHub lance ensemble ceux qui ne dépendent pas les uns des autres.
- Sur GitHub, chaque job a sa propre machine, avec un Docker vide. Avec act, tous partagent celui de votre poste : une image construite dans un job existe encore dans le suivant. Un workflow qui compte là-dessus passe les tests, et échoue sur GitHub. Seule précaution de l'atelier et des tests : les images du projet sont effacées de votre poste avant chaque workflow.
- L'atelier et les tests n'ont pas de stockage d'artefacts : `actions/upload-artifact` n'y est pas prévu.
- Il donne aux jobs l'accès au Docker de votre poste. N'exécutez pas ainsi un workflow que vous n'avez pas lu.
