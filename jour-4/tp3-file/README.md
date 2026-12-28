# TP 4.3 · Compter les clics avec une file de messages (80 minutes)

Compter un clic pendant la redirection la ralentit, et une panne des statistiques bloquerait les liens. Le redirecteur dépose donc un message dans une file, et un **consommateur** compte plus tard.

```
redirecteur ──► file « clics » ──► consommateur ──► base SQLite
                     │
                     └──► file « clics-rejetes »
```

Le consommateur fourni fonctionne quand tout va bien. Mais il perd des clics, en compte en double, et un message illisible l'arrête.

## À faire

Dans `consommateur.ts` et `elasticmq.conf` :

1. un arrêt brutal (`kill -9`) ne **perd** aucun clic ;
2. un clic livré deux fois ne **compte** qu'une fois, même après un redémarrage, même avec trois consommateurs en parallèle ;
3. un message illisible ou incomplet n'arrête pas le consommateur ; après quelques livraisons, il part dans une file nommée `clics-rejetes` ;
4. le délai de visibilité de `clics` est de **2 secondes**, pour des tests rapides.

La table `clics` (code, pays, total) doit garder sa forme : les tests la lisent. Vous pouvez en ajouter d'autres.

## Vérifier

```sh
node verifier.ts 4.3
```

Les tests durent une minute environ, davantage tant qu'il reste des échecs.

## Indices

- Un message reçu n'est pas supprimé : il devient invisible, et revient s'il n'est pas acquitté à temps. À quel moment peut-on dire « j'ai fini » ?
- Chaque événement a un `id`. Où garder ceux qui sont déjà comptés, pour que tous les consommateurs les voient ?
- Et si le consommateur s'arrête **entre** les deux écritures ?
- Combien de livraisons laisser à un message avant de le rejeter ? Une seule erreur passagère ne doit pas suffire.

### Si vous êtes bloqué

- Une transaction SQLite s'ouvre avec `db.exec("BEGIN IMMEDIATE")` et se termine par `COMMIT` ou `ROLLBACK`.
- Avec `INSERT OR IGNORE`, `run()` renvoie un objet dont le champ `changes` dit si une ligne a été ajoutée.
- La file des rejets se déclare avec `deadLettersQueue`, `name` et `maxReceiveCount` : voir la [documentation d'ElasticMQ](https://github.com/softwaremill/elasticmq#automatically-creating-queues-on-startup). Choisissez 4 livraisons.

## Pour aller plus loin

- Que se passe-t-il si un traitement dure plus longtemps que le délai de visibilité ?
- La table des événements déjà comptés grossit sans fin. Quand peut-on en effacer ?
- Que faire des messages arrivés dans `clics-rejetes` ? Qui doit être prévenu ?
