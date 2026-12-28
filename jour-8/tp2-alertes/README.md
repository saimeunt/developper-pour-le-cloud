# TP 8.2 · Des alertes qui réveillent à bon escient (60 minutes)

L'équipe a une seule alerte. Elle se déclenche à la première erreur, et ne s'arrête plus jamais. Tout le monde a coupé les notifications.

## À faire

Réécrire `alertes.yml`, avec trois alertes :

| Alerte | Condition | Pendant | `gravite` |
|---|---|---|---|
| `TauxErreurEleve` | plus de 5 % des requêtes échouent (statut 5xx) | 5 minutes | `urgent` |
| `ReponsesLentes` | le p95 dépasse 0,5 seconde | 10 minutes | `a_traiter` |
| `ServiceAbsent` | aucune instance ne répond | 2 minutes | `urgent` |

- Un incident donne **une** alerte, quel que soit le nombre d'instances ou de routes touchées.
- Calculez les taux sur les 5 dernières minutes.
- Un service qui a complètement disparu doit alerter aussi.

## Les mesures disponibles

| Mesure | Sens |
|---|---|
| `http_requetes_total{job="liens", instance, route, statut}` | compteur du TP 8.1 |
| `http_duree_secondes_bucket{job="liens", instance, route, le}` | histogramme du TP 8.1 |
| `up{job="liens", instance}` | 1 si l'instance répond à Prometheus, 0 sinon |

## Vérifier

```sh
node verifier.ts 8.2
```

Les tests donnent à Prometheus des heures de mesures inventées, et regardent quelles alertes se déclenchent.

Pour essayer vos requêtes sur un service simulé :

```sh
docker compose -f jour-8/tp2-alertes/compose.yaml up -d
curl "http://localhost:3080/reglages?erreurs=0.2&lentes=0.1"
```

Prometheus est sur <http://localhost:9090>, onglet *Alerts* pour les alertes. Après une modification de `alertes.yml`, redémarrez-le avec `docker compose -f jour-8/tp2-alertes/compose.yaml restart prometheus`. À la fin, remplacez `restart prometheus` par `down`.

## Indices

- Les fonctions : <https://prometheus.io/docs/prometheus/latest/querying/functions/>. Regardez `rate`, `histogram_quantile` et `absent`.
- Un compteur ne fait qu'augmenter : sa valeur intéresse peu, sa vitesse beaucoup.
- `statut=~"5.."` : une expression régulière.
- Écrivez et essayez chaque requête dans Prometheus avant d'en faire une alerte.

## Pour aller plus loin

- L'alerte réveille, le tableau de bord aide à chercher. Lancez Grafana (image de 1,4 Go), déjà relié à Prometheus :

  ```sh
  docker compose -f jour-8/tp2-alertes/compose.yaml --profile tableaux up -d
  ```

  Sur <http://localhost:3081>, créez un tableau de quatre panneaux : le trafic, le taux d'erreur, le p95 et le nombre d'instances qui répondent. Provoquez une panne avec `/reglages` : lequel bouge en premier ? À la fin, `docker compose -f jour-8/tp2-alertes/compose.yaml --profile tableaux down`.
- Ajoutez à chaque alerte un résumé, et un lien vers la marche à suivre.
- L'objectif est de 99,9 % de requêtes réussies sur 30 jours. Écrivez une alerte qui prévient quand la réserve d'erreurs s'épuise trop vite.
