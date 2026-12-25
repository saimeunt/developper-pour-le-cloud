# TP 1.3 · Sortir l'état du service (40 minutes)

`serveur.ts` garde ses liens et ses compteurs en mémoire. Dès qu'il y a deux instances derrière un répartiteur de charge, un lien créé sur l'une est introuvable sur l'autre, et un redémarrage efface tout.

`stockage.ts` est fourni : c'est un service de stockage séparé, qui joue le rôle d'une base managée. Son API est décrite en tête du fichier. Son adresse arrive par la variable `STORE_URL`.

## À faire

Modifier `serveur.ts` pour que :

1. un lien créé sur une instance soit utilisable sur **toutes** les instances ;
2. les liens et les clics **survivent au redémarrage** du service ;
3. **aucun clic ne se perde**, même si des dizaines de requêtes arrivent en même temps sur deux instances ;
4. si le stockage est injoignable, le service réponde **503** sans s'arrêter, puis refonctionne dès que le stockage revient.

## Vérifier

```sh
node verifier.ts 1.3
```

## Indice

Pour le point 3, comparez « lire la valeur, ajouter 1, écrire la valeur » et ce que propose `POST /compteurs/:cle`.

## Pour aller plus loin

- Chaque redirection attend maintenant la réponse du stockage. Que pourrait-on garder en mémoire sans danger, et pendant combien de temps ?
