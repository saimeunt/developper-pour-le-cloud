# TP 3.3 · Livrer sans coupure (60 minutes)

Le trafic varie, et les nouvelles versions arrivent en pleine journée. Complétez `api.yaml` et `redirecteur.yaml`, dans `jour-3/manifestes/`.

## À faire

1. **Montée en charge** : un `HorizontalPodAutoscaler` (version d'API `autoscaling/v2`) garde de 3 à 6 pods `redirecteur`, selon l'utilisation moyenne du processeur.
2. Appliquer de nouveau vos fichiers ne change pas le nombre de pods que le HorizontalPodAutoscaler a choisi.
3. **Mise à jour** : pendant un remplacement complet des pods `redirecteur` ou `api`, **aucune requête n'échoue**.

## Vérifier

```sh
node verifier.ts 3.3
```

Les tests durent une à deux minutes : ils envoient des requêtes sans interruption pendant deux mises à jour.

À la main :

```sh
kubectl apply -f jour-3/manifestes
kubectl get hpa
kubectl rollout restart deployment/redirecteur
kubectl get pods --watch
```

## Indices

- Une cible en pourcentage se calcule par rapport à ce que le conteneur **réserve** (`requests`).
- `kubectl get hpa` affiche `<unknown>` pendant une minute environ : c'est normal.
- Quand un pod s'arrête, deux choses se passent **en même temps** : il reçoit SIGTERM, et le cluster apprend qu'il ne faut plus lui envoyer de trafic. Que se passe-t-il si le pod est le plus rapide ?

### Si vous êtes bloqué

- `lifecycle.preStop` s'exécute avant SIGTERM. L'image du redirecteur ne contient ni shell ni commande `sleep`, mais Kubernetes a sa propre action `sleep`.

## Pour aller plus loin

- Annulez ce que vous avez fait pour l'arrêt des pods, et relancez les tests plusieurs fois. Échouent-ils toujours ? Qu'en conclure sur un tel défaut en production ?
- Envoyez assez de requêtes au redirecteur pour que `kubectl get hpa --watch` ajoute des pods.
