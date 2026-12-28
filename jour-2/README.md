# Jour 2 · Conteneurs

| Exercice | Sujet | Durée |
|---|---|---|
| [2.1](tp1-image-api/README.md) | Une image propre pour l'API | 60 min |
| [2.2](tp2-image-rust/README.md) | Une image minimale pour un service en Rust | 55 min |
| [2.3](tp3-compose/README.md) | Assembler les services avec Compose | 70 min |

Le TP 2.3 réutilise vos images des TP 2.1 et 2.2.

## Avant la journée

Node.js 24 ou plus récent et Docker doivent fonctionner sur votre machine. `docker buildx version` et `docker compose version` doivent répondre : les TP utilisent BuildKit et Compose v2. Téléchargez les images à l'avance, sur un bon réseau (environ 2,5 Go une fois décompressées) :

```sh
docker pull node:24
docker pull node:24-slim
docker pull rust:1-alpine
docker pull valkey/valkey:9-alpine
docker pull registry:3
docker pull alpine:3
```

Pour libérer l'espace disque, après le jour 3 (il reconstruit vos deux images à partir du cache) : `docker image rm` suivi du nom de l'image, et `docker builder prune` pour le cache de construction.
