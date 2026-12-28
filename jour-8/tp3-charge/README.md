# TP 8.3 · Tenir la charge, tenir le budget (60 minutes)

Le tableau de bord affiche les liens d'un client, 20 par page, avec leurs clics. Il donne les bonnes réponses. Mais il est lent, il coûte cher, et quand la base ralentit, il s'écroule avec elle.

## Mesurer d'abord

```sh
node jour-8/tp3-charge/charge.ts 40 5 100
```

40 utilisateurs pendant 5 secondes, avec 100 ms de pause entre deux pages, comme dans les tests. Sans le dernier nombre, ils enchaînent les pages sans pause. Notez le p95, le nombre de requêtes en base et le prix par page. Expliquez-les avant de modifier le code.

## À faire

Réécrire `serveur.ts`. `base.ts` et `charge.ts` sont fournis.

1. Les réponses ne changent pas : mêmes pages, même ordre, même `suivant`.
2. Une page coûte **100 unités** au plus.
3. Avec 40 utilisateurs, qui attendent 0,1 seconde entre deux pages, le p95 est sous **250 ms**, sans erreur.
4. Quand la base ralentit, chaque utilisateur reçoit une réponse en moins d'une seconde : un statut 503, avec l'en-tête `Retry-After`.
5. Quand la base va mieux, le service aussi, aussitôt.

## La base

20 connexions. Chaque requête en occupe une pendant 10 ms ; les autres attendent. Prix : 10 unités par requête, plus 1 par ligne lue. Ses méthodes sont décrites dans `base.ts`. Elles acceptent toutes un `signal`.

## Vérifier

```sh
node verifier.ts 8.3
```

## Indices

- Combien de requêtes par seconde la base peut-elle traiter, au mieux ? Combien de pages cela fait-il ?
- Comment savoir s'il y a une page suivante, sans lire toute la suite ?
- `AbortSignal.timeout(ms)` crée un signal qui se déclenche seul.
- Répondre à l'utilisateur n'arrête pas la requête en base. Qui occupe encore les connexions ?

## Pour aller plus loin

- Doublez le nombre d'utilisateurs jusqu'à ce que le p95 dépasse 250 ms. Qu'est-ce qui sature en premier ?
- Gardez les nombres de clics 10 secondes en mémoire. Que gagne-t-on ? Que perd-on ?
- À 1 € le million d'unités et un million de pages par jour, combien coûte le tableau de bord par mois, avant et après ?
