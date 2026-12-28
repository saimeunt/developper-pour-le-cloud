# TP 7.3 · Déployer sans que cela se voie (70 minutes)

Le script de départ arrête l'ancienne version, puis lance la nouvelle. Pendant ce temps, les utilisateurs reçoivent des erreurs. Et si la nouvelle version est mauvaise, tout le monde la subit.

On veut un déploiement **canari** : la nouvelle version reçoit d'abord une petite partie du trafic. On l'observe, puis on la garde ou on l'abandonne.

## À faire

Réécrire `deploy` dans `deployer.ts` (`plateforme.ts` et `service.ts` sont fournis) :

1. la nouvelle version ne reçoit aucun trafic avant que `GET /sante` réponde 200. Si elle n'est pas prête en 5 secondes, on l'abandonne ;
2. elle reçoit ensuite 10 % du trafic, au plus ;
3. on décide après **50 requêtes** au moins. Au-delà de 5 % d'erreurs, on l'abandonne ; sinon, elle remplace l'ancienne ;
4. aucune requête en cours n'est coupée, ni en déployant, ni en annulant ;
5. à la fin, une seule version tourne. `deploy` renvoie `"déployée"` ou `"annulée"`.

## La plateforme

| Membre | Effet |
|---|---|
| `stable` | l'instance qui sert le trafic aujourd'hui |
| `start(version)` | lance une instance, sans trafic ; son `url` l'interroge directement, sans passer par le répartiteur |
| `route(candidate, percent)` | donne une part des nouvelles requêtes à la candidate |
| `measure(instance)` | `requests` terminées, `errors`, et `pending`, en cours |
| `promote(candidate)` | la candidate devient la version stable et reçoit tout |
| `stop(instance)` | arrêt immédiat : les requêtes en cours sont perdues |

## Vérifier

```sh
node verifier.ts 7.3
```

Les tests lancent de vrais services, avec 20 utilisateurs simultanés. Docker n'est pas nécessaire.

## Indices

- Dessinez d'abord la suite des étapes, avec les deux sorties possibles.
- Une version qui ne démarre pas refuse les connexions : `fetch` lève une erreur.
- `import { setTimeout as sleep } from "node:timers/promises"` permet d'attendre.
- Quand on retire le trafic à une instance, que deviennent les requêtes qu'elle traitait ?

## Pour aller plus loin

- Une version dix fois plus lente, mais sans erreur, serait gardée. Que faudrait-il mesurer ?
- L'ancienne version avait peut-être déjà 4 % d'erreurs. Comparez les deux au lieu d'utiliser un seuil fixe.
- Passez par plusieurs paliers : 10 %, 50 %, 100 %. Faites-le dans une copie : les tests de ce TP n'acceptent pas plus de 10 % avant la décision.
