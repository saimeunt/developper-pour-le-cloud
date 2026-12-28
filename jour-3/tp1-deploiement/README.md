# TP 3.1 · Premier déploiement (70 minutes)

Les trois services du jour 2 quittent Compose pour Kubernetes. Les fichiers sont dans `jour-3/manifestes/` : `stockage.yaml` est fourni et sert de modèle, `api.yaml` et `redirecteur.yaml` sont à écrire.

## À faire

Pour `api` puis pour `redirecteur`, écrire un **Deployment** et un **Service**, tous deux nommés comme l'application :

| | `api` | `redirecteur` |
|---|---|---|
| Image | `api-liens:1.0` | `redirecteur:1.0` |
| Port du conteneur | 3000 | 3001 |
| Port du Service | 80 | 80 |
| Pods | 2 | 2 |
| `REDIS_URL` | le stockage | le stockage |
| `BASE_URL` | `http://localhost:8080` | – |

Les pods portent l'étiquette `app`, qui vaut `api` ou `redirecteur`.

## Vérifier

```sh
node verifier.ts 3.1
```

À la main, depuis le dossier des exercices :

```sh
kubectl apply -f jour-3/manifestes
kubectl get pods
kubectl port-forward service/api 3000:80
```

Dans deux autres terminaux :

```sh
kubectl port-forward service/redirecteur 8080:80
```

```sh
curl -X POST http://localhost:3000/liens -H "content-type: application/json" -d '{"url":"https://example.com/"}'
```

Ouvrez le lien reçu dans un navigateur.

## Indices

- Deux objets dans un même fichier sont séparés par une ligne `---`.
- Une étiquette apparaît à trois endroits : le `selector` du Deployment, ses pods (`template`) et le `selector` du Service.
- Dans un manifeste, la valeur d'une variable d'environnement est toujours du texte : si vous fixez `PORT`, écrivez `"3000"`, avec les guillemets.
- Un pod ne démarre pas ? `kubectl get pods`, puis `kubectl describe pod <nom>` (les événements, à la fin), puis `kubectl logs <nom>`.
- Un Service ne répond pas ? `kubectl get endpointslices` montre les pods qu'il a trouvés.

## Pour aller plus loin

- Supprimez le pod du stockage : que deviennent vos liens ? Pourquoi ?
- Lancez `kubectl get pods --watch` dans un terminal, et changez `replicas` dans l'autre.
