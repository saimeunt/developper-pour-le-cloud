# TP 9.2 · Mettre en production (85 minutes, correction comprise)

Le code du raccourcisseur est terminé, dans `service/`. La démonstration a plu, et son `compose.yaml` part en production lundi. Vous êtes la dernière personne à le relire.

## Le système

| Service | Rôle | Commande ou image |
|---|---|---|
| `api` | crée les liens, redirige, place les clics dans une file | `node service/api.ts` |
| `compteur` | vide la file et compte les clics | `node service/compteur.ts` |
| `stockage` | garde les liens, la file et les compteurs | `valkey/valkey:9-alpine` |
| `prometheus` | relève les mesures de l'API | `prom/prometheus:v3.17.0` |

Les variables et les routes sont décrites en haut de `service/api.ts` et de `service/compteur.ts`. Il n'y a aucune dépendance à installer, et rien à compiler.

## À faire

Compléter `Dockerfile`, `compose.yaml` et `prometheus.yml`. Gardez les noms des services et la ligne `ports` de l'API.

1. Les quatre services fonctionnent ensemble : les clics sont comptés.
2. `docker compose up --wait` rend la main quand l'API est vraiment prête, stockage compris.
3. Le jeton vient de la variable `JETON_ADMIN`. Sans elle, le démarrage échoue.
4. L'image ne contient pas le fichier `.env`, et l'API ne tourne pas en root.
5. `stockage` et `compteur` ne sont pas joignables de l'extérieur.
6. L'API s'arrête proprement en moins de 5 secondes.
7. L'API et le compteur redémarrent seuls après une panne.
8. Les liens survivent à un arrêt brutal du stockage (2 secondes de perte au plus), et à un redéploiement.
9. Dans Prometheus, `up{job="liens"}` vaut 1.
10. Chaque service a une limite de mémoire.

Avancez dans l'ordre qui vous convient : chaque test est indépendant, dès que les services démarrent.

## Vérifier

```sh
node verifier.ts 9.2
```

Pour simuler une panne, les tests tuent un processus depuis la machine qui fait tourner Docker (`--pid host`). Docker refuse cette option en mode *rootless* ou avec *Enhanced Container Isolation* : dans ce cas, demandez à l'enseignant.

Pour essayer à la main, créez un fichier `.env` dans ce dossier, avec la ligne `JETON_ADMIN=un-jeton-a-moi`, puis :

```sh
docker compose -f jour-9/tp2-synthese/compose.yaml up --build --wait
curl -X POST http://localhost:3000/liens -H "Authorization: Bearer un-jeton-a-moi" -d '{"url":"https://example.com/"}'
```

Si le port 3000 est pris, ajoutez `PORT_API=3100` dans `.env`. À la fin : `docker compose -f jour-9/tp2-synthese/compose.yaml down -v`. Le fichier `.env` ne doit pas être commité.

## Indices

- Les options de Compose : <https://docs.docker.com/reference/compose-file/services/>.
- Une même image peut servir à deux services, avec des commandes différentes.
- Valkey écrit de temps en temps ses données sur le disque. Que perd-on entre deux fois ? Cherchez *append-only file*.
- Dans `compose.yaml` : `restart` choisit que faire d'un conteneur arrêté, `mem_limit` borne sa mémoire, et `${VARIABLE:?message}` refuse de démarrer sans la variable.
- Vos propres réponses des jours 2, 5 et 8 sont permises, et même conseillées. Attention, certains noms ont changé : `JETON_ADMIN` remplace `ADMIN_TOKEN`, et `STOCKAGE`, de la forme `hôte:port`, remplace `REDIS_URL`. La route des statistiques est `/liens/:code/statistiques` (`/stats` au jour 2), `/sante` répond `etat` au lieu de `statut`, et l'API fait elle-même la redirection : le service en Rust n'est plus là.

## Pour aller plus loin

- Écrivez l'ADR d'un autre choix du projet : compter les clics par une file, plutôt que dans l'API. Quelles conséquences acceptez-vous ?
- Dans une copie de `service/`, faites voyager la trace du TP 8.1 dans les messages de la file des clics, de l'API au compteur.
- Écrivez l'entrée du journal des versions qui annonce cette mise en production.
- Ajoutez une sauvegarde quotidienne, et essayez de la restaurer. Reportez-la ensuite sur le schéma C4 des conteneurs vu en cours.
- Décrivez le stockage des sauvegardes avec OpenTofu, comme au jour 6.
- Déployez le même système dans le cluster `kind` du jour 3, puis par le pipeline du jour 7.
