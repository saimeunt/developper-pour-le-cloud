# TP 1.2 · Se laisser piloter par la plateforme (35 minutes)

Une plateforme cloud démarre, surveille et arrête vos instances sans vous demander votre avis. Pour que cela se passe bien, le service doit respecter trois contrats.

## À faire

Dans `serveur.ts` :

1. **Logs** : pour chaque requête terminée, écrire sur la sortie standard **une ligne JSON** avec les champs `methode`, `chemin`, `statut` (nombre) et `duree_ms` (nombre). Plus aucune ligne qui ne soit pas du JSON.
2. **Santé** : `GET /sante` répond `200` avec `{ "statut": "ok" }`.
3. **Arrêt propre** : à la réception du signal `SIGTERM`, ne plus accepter de connexion, laisser les requêtes en cours se terminer, puis quitter avec le code 0.

## Vérifier

```sh
node verifier.ts 1.2
```

**Sous Windows**, le signal `SIGTERM` n'existe pas : travaillez dans WSL, ou lancez les tests dans Docker (commande dans le `README.md` des exercices).

## Indices

- `res.on("finish", …)` se déclenche quand la réponse est envoyée ; `performance.now()` mesure une durée.
- `process.on("SIGTERM", …)` reçoit le signal ; lisez la documentation de `server.close()`.

## Pour aller plus loin

- Une requête bloquée empêcherait l'arrêt. Ajoutez un délai maximal, au bout duquel le service quitte quand même. Avec quel code de sortie ?
