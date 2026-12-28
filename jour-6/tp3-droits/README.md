# TP 6.3 · Droits et secrets (70 minutes)

Tout fonctionne en production, mais chaque service a tous les droits sur tous les buckets. Et le mot de passe de la base est écrit en clair dans l'état d'OpenTofu.

## À faire

Modifier `main.tf`.

**Les droits.** Chaque service reçoit ce dont il a besoin, et rien d'autre :

| Service | Doit pouvoir | Rien d'autre, par exemple |
|---|---|---|
| `api` | lire et écrire les objets `apercus/…` | effacer, lister, toucher aux sauvegardes |
| `sauvegarde` | écrire les objets `sauvegardes/…` | les relire, les effacer |
| `restauration` | lister le bucket, lire les objets `sauvegardes/…` | écrire, effacer |

**Le secret.** `mot_de_passe` doit arriver dans le secret `base-prod`, sans être écrit dans `terraform.tfstate`. Quand `version_mot_de_passe` augmente, le nouveau mot de passe est transmis.

## Vérifier

```sh
node verifier.ts 6.3
```

Les tests agissent avec l'identité de chaque service, et le simulateur contrôle vraiment les droits. À la main, repartez de zéro (`node jour-6/atelier.ts arreter`). L'atelier, lui, **ne contrôle pas** les droits : seuls les tests le font.

```sh
node jour-6/atelier.ts tp3-droits init
node jour-6/atelier.ts tp3-droits apply -var mot_de_passe=essai
```

Cherchez ensuite `essai` dans `jour-6/tp3-droits/terraform.tfstate`.

## Indices

- Certaines actions portent sur les objets (`arn:aws:s3:::liens-prod/…`), d'autres sur le bucket lui-même (`arn:aws:s3:::liens-prod`). Laquelle est `s3:ListBucket` ?
- `aws_s3_bucket.liens.arn` évite d'écrire l'identifiant à la main.
- `for_each` parcourt les trois services : `each.key` vaut `api`, `sauvegarde`, puis `restauration`. Une table de correspondance peut donner ses droits à chacun.
- Pour le secret : <https://opentofu.org/docs/language/ephemerality/>.

## Pour aller plus loin

- Un pirate prend le contrôle du service `sauvegarde`. Que peut-il encore abîmer ? Quel réglage du TP 6.1 limite les dégâts ?
- Ces utilisateurs ont des clés d'accès permanentes. Que propose votre plateforme à la place ?
- OpenTofu sait chiffrer son état : <https://opentofu.org/docs/language/state/encryption/>. Où ranger la clé ?
