# Jour 5 · Données dans le cloud

| Exercice | Sujet | Durée |
|---|---|---|
| [5.1](tp1-objets/README.md) | Des images dans un stockage objet | 65 min |
| [5.2](tp2-postgres/README.md) | Faire évoluer, sauvegarder, restaurer une base | 75 min |
| [5.3](tp3-cache/README.md) | Un cache en périphérie du réseau | 75 min |
| [5.4](tp4-azure/README.md) | Facultatif : le TP 5.1 sur Azure Blob Storage | 30 min |

Aucun compte cloud n'est nécessaire.

## Avant la journée

Node.js 24 ou plus récent et Docker, comme les jours précédents. Téléchargez les images à l'avance :

```sh
docker pull versity/versitygw:v1.12.0
docker pull postgres:18-alpine
docker pull node:24-slim
docker pull mcr.microsoft.com/azure-storage/azurite:3.38.0   # TP 5.4, facultatif
```

Construisez aussi l'image du TP 5.3, qui télécharge l'outil de Cloudflare. Depuis le dossier des exercices :

```sh
docker build jour-5/tp3-cache
```
