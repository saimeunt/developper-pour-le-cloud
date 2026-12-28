# Jour 3 · Orchestration avec Kubernetes

| Exercice | Sujet | Durée |
|---|---|---|
| [3.1](tp1-deploiement/README.md) | Premier déploiement | 70 min |
| [3.2](tp2-production/README.md) | Prêt pour la production | 65 min |
| [3.3](tp3-livraison/README.md) | Livrer sans coupure | 60 min |

Les trois TP complètent les **mêmes fichiers**, dans `manifestes/`. Enregistrez votre travail (`git commit`) après chacun.

## Avant la journée

1. Docker et Node.js 24 ou plus récent fonctionnent, comme au jour 2.
2. Installer [`kubectl`](https://kubernetes.io/fr/docs/tasks/tools/), le client de Kubernetes, et [`kind`](https://kind.sigs.k8s.io/docs/user/quick-start/#installation), qui crée un cluster dans Docker.
3. Télécharger l'image du cluster, sur un bon réseau :

```sh
docker pull kindest/node:v1.36.4@sha256:099e049362a1526b2db71494e1947aae99bd16290d7c895f2b7ea312e3cbfaed
```

4. TP 2.1 et 2.2 terminés, lancer une première fois `node jour-3/preparer.ts` (section suivante) : il télécharge encore metrics-server.

## Préparer le cluster

Depuis le dossier des exercices :

```sh
node jour-3/preparer.ts
kubectl get nodes
```

Le script crée un cluster local nommé `cours`, y charge **vos** images des TP 2.1 et 2.2 sous les noms `api-liens:1.0` et `redirecteur:1.0`, et installe metrics-server. Il peut être relancé sans risque, par exemple après avoir modifié un Dockerfile.

TP 2.1 ou 2.2 inachevé ? Quand la correction du jour 2 est publiée, reprenez ses fichiers. **Cette commande remplace les vôtres** : enregistrez d'abord votre travail (`git commit`).

```sh
git fetch
git checkout origin/correction/jour-2 -- jour-2
```

Les tests travaillent dans des espaces de noms jetables du cluster `cours`, et jamais dans un autre cluster.

## Après la journée

```sh
kind delete cluster --name cours
```
