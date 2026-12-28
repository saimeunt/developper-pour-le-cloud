# TP 5.2 · Faire évoluer, sauvegarder, restaurer (75 minutes)

La base de production contient 2 000 liens et 200 000 clics. Elle a trois problèmes : une requête lente, des clics comptés deux fois, et des sauvegardes que personne n'a jamais essayé de restaurer.

## Partie 1 : une migration

Compléter `migrations/002-evolution.sql`. Le fichier 001 est déjà appliqué en production : ne le modifiez pas.

1. La requête de `statistiques.sql` ne lit plus que les clics utiles : ceux de ce lien, pendant ces 30 jours. Ni toute la table, ni tout l'historique du lien.
2. La base refuse deux clics de même `evenement`. Elle contient déjà des doublons : gardez un exemplaire de chacun.
3. `liens` reçoit une colonne `proprietaire`, jamais nulle ; les liens existants ont le propriétaire `inconnu`. L'**ancienne version de l'API** tourne encore pendant la mise à jour, et ne connaît pas cette colonne : ses `INSERT INTO liens (code, url)` doivent continuer de fonctionner.

## Partie 2 : la sauvegarde

Corriger `sauvegarder.ts` et écrire `restaurer.ts` :

4. `node sauvegarder.ts <base> <fichier>` puis `node restaurer.ts <fichier> <nouvelle base>` redonnent **toute** la base : données, index et contraintes ;
5. une sauvegarde qui échoue se termine avec un code différent de 0, et laisse intacte la sauvegarde précédente du même nom ;
6. une restauration n'écrase jamais une base existante, et signale un fichier abîmé par un code différent de 0.

## Vérifier

```sh
node verifier.ts 5.2
```

À la main, lancez une base et entrez dans `psql` :

```sh
docker run -d --name base-cours -e POSTGRES_HOST_AUTH_METHOD=trust postgres:18-alpine
docker exec -it base-cours psql -U postgres
```

Les scripts trouvent le conteneur par la variable `CONTENEUR`. Dans `jour-5/tp2-postgres` :

```sh
docker exec base-cours createdb -U postgres essai
export CONTENEUR=base-cours          # PowerShell : $env:CONTENEUR = "base-cours"
node migrer.ts essai
node sauvegarder.ts essai essai.dump
```

À la fin : `docker rm -f -v base-cours`.

## Indices

- `EXPLAIN` devant une requête montre comment PostgreSQL va l'exécuter. `Seq Scan` : il lit toute la table.
- Dans un index sur plusieurs colonnes, l'ordre compte. Laquelle est comparée par une égalité, laquelle par un intervalle ?
- `DELETE FROM clics a USING clics b WHERE …` compare la table à elle-même. Quelle condition garde exactement une ligne par groupe ?
- `run`, dans `base.ts`, lance `pg_dump`, `pg_restore` ou `createdb` dans le conteneur, et lève une erreur en cas d'échec. Elle accepte un flux en entrée (`input`) ou en sortie (`output`).
- Que contient une sauvegarde faite avec `--data-only` ?

## Pour aller plus loin

- `CREATE INDEX` bloque les écritures pendant sa construction. Que change `CREATE INDEX CONCURRENTLY`, et pourquoi `migrer.ts` ne pourrait-il pas l'exécuter ?
- La sauvegarde est sur la même machine que la base. Où devrait-elle être ? Qui devrait pouvoir l'effacer ?
