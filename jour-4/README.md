# Jour 4 · Serverless et architectures événementielles

| Exercice | Sujet | Durée |
|---|---|---|
| [4.1](tp1-lambda/README.md) | Une fonction derrière une passerelle | 60 min |
| [4.2](tp2-worker/README.md) | Le même code sur Cloudflare Workers | 50 min |
| [4.3](tp3-file/README.md) | Compter les clics avec une file de messages | 80 min |

Les TP 4.1 et 4.2 partagent le dossier `fonction/`, et les mêmes tests (`contrat.ts`). Aucun compte cloud n'est nécessaire.

## Avant la journée

Node.js 24 ou plus récent et Docker, comme au jour 2. Téléchargez les images à l'avance :

```sh
docker pull public.ecr.aws/lambda/nodejs:24
docker pull softwaremill/elasticmq-native:1.7.1
docker pull node:24
docker pull node:24-slim
```

Construisez aussi l'image du TP 4.2, qui télécharge l'outil de Cloudflare. Depuis le dossier des exercices :

```sh
docker build -f jour-4/fonction/Dockerfile.worker jour-4/fonction
```
