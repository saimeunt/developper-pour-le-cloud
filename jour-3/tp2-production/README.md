# TP 3.2 · Prêt pour la production (65 minutes)

Tout tourne, mais rien n'est protégé : stockage sans mot de passe, aucun contrôle de santé, aucune limite. Complétez les trois fichiers de `jour-3/manifestes/`, `stockage.yaml` compris.

## À faire

1. **Secret** : le stockage exige un mot de passe. Il se trouve dans un Secret nommé `acces-stockage`, que les tests créent eux-mêmes et qui **ne doit pas figurer dans vos fichiers** :

   | Clé | Contenu | Utilisée par |
   |---|---|---|
   | `mot-de-passe` | le mot de passe | `stockage` |
   | `url` | l'adresse complète, à donner à `REDIS_URL` | `api`, `redirecteur` |

2. **Sondes** : `api` et `redirecteur` ont une `readinessProbe` et une `livenessProbe`. Stockage en panne, l'API ne doit plus recevoir de trafic, **sans être redémarrée**.
3. **Ressources** : chaque conteneur réserve du processeur et de la mémoire (`requests`) et limite sa mémoire (`limits`).
4. **Sécurité** : les pods respectent le profil [`restricted`](https://kubernetes.io/docs/concepts/security/pod-security-standards/#restricted). Les tests activent ce profil : le cluster y refuse les autres pods.

## Vérifier

```sh
node verifier.ts 3.2
```

À la main, créez d'abord le Secret dans votre espace de noms :

```sh
kubectl create secret generic acces-stockage --from-literal=mot-de-passe=essai --from-literal=url=redis://:essai@stockage:6379
kubectl apply -f jour-3/manifestes
```

## Indices

- Une variable d'environnement lit un Secret avec `valueFrom` et `secretKeyRef`.
- Valkey reçoit son mot de passe au lancement : `valkey-server --requirepass <mot de passe>`. Dans `args`, Kubernetes remplace `$(NOM)` par la valeur de la variable `NOM`.
- Les routes utiles sont décrites au début de `jour-2/tp1-image-api/src/serveur.ts` et de `jour-2/tp2-image-rust/src/main.rs`.
- Ordres de grandeur : 50m de processeur ; 64 à 192 Mi de mémoire pour l'API, bien moins pour le redirecteur.
- Le pod n'est pas créé ? Le refus est écrit dans les événements : `kubectl get events`. Il cite chaque champ manquant.
- Numéros d'utilisateur : `node` vaut 1000 dans l'image de l'API, `valkey` 999 dans celle du stockage. Pour le redirecteur, n'importe quel numéro sauf 0 convient.

## Pour aller plus loin

- `kubectl get secret acces-stockage -o yaml` : le mot de passe est-il chiffré ?
- Donnez 10 Mi de mémoire au plus à l'API. Que montre `kubectl describe pod` ?
