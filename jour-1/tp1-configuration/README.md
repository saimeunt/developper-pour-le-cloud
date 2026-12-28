# TP 1.1 · Sortir la configuration du code (30 minutes)

`serveur.ts` est un raccourcisseur de liens. Il fonctionne, mais son port, son adresse publique et son jeton d'administration sont écrits dans le code : impossible de déployer la même version en test et en production, et le secret est visible de quiconque lit le dépôt.

## À faire

Modifier `serveur.ts` pour lire la configuration dans les variables d'environnement :

| Variable | Rôle | Si elle est absente |
|---|---|---|
| `PORT` | Port d'écoute, entier de 1 à 65535 | 3000 |
| `BASE_URL` | Début des liens courts renvoyés, adresse complète (`https://…`) | `http://localhost:<PORT>` |
| `ADMIN_TOKEN` | Jeton exigé pour supprimer un lien | **le service refuse de démarrer** (de même si elle est vide) |

Une valeur invalide, ou un `ADMIN_TOKEN` absent, doit arrêter le service **au démarrage**, avec un code de sortie différent de 0 et un message sur la sortie d'erreur qui **nomme la variable** fautive. Le jeton ne doit jamais apparaître dans les logs.

## Vérifier

Depuis le dossier des exercices :

```sh
node verifier.ts 1.1
```

Pour essayer à la main (macOS, Linux, WSL) :

```sh
PORT=4000 ADMIN_TOKEN=test node jour-1/tp1-configuration/serveur.ts
```

## Pour aller plus loin

- Pourquoi ne pas prévoir de valeur par défaut pour `ADMIN_TOKEN` ?
- Que se passe-t-il si `BASE_URL` se termine par `/` ? Corrigez-le.
