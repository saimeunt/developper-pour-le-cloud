# TP 9.1 · Une procédure qui marche à 3 h du matin (45 minutes)

Le raccourcisseur est en panne. La personne d'astreinte ne le connaît pas, et elle vient de se réveiller. Elle ouvre `procedure.md` et copie les commandes, une par une, sans réfléchir.

Aujourd'hui, cette page ne fonctionne que pour une seule panne, celle de l'an dernier.

## À faire

Réécrire `procedure.md`. Les tests exécutent **tous** ses blocs « ```sh », dans l'ordre, dans un même terminal, sur plusieurs incidents :

1. la version en service est mauvaise : revenir à celle qui la précède ;
2. le service va bien, c'était une fausse alerte : ne rien changer, ne réveiller personne ;
3. la base ne répond pas : ne pas toucher au service, prévenir le responsable, en lui disant ce qui est en cause ;
4. la version précédente ne va pas mieux : prévenir aussi, en disant quelle version a été essayée, sans les essayer toutes.

Les numéros de version changent d'un incident à l'autre. Écrivez aussi pour l'humain : quand utiliser cette page, ce que fait chaque commande, ce que l'on doit voir.

## L'outil d'astreinte

| Commande | Effet |
|---|---|
| `liens etat` | code 0 si le service va bien, 1 sinon |
| `liens base` | code 0 si la base répond, 1 sinon |
| `liens versions` | de la plus récente à la plus ancienne ; `*` devant celle qui tourne |
| `liens deployer <version>` | met une version en service |
| `liens prevenir "<message>"` | appelle le responsable de la base et de la plateforme |

## Vérifier

```sh
node verifier.ts 9.1
```

Pour essayer vos commandes, depuis le dossier des exercices :

```sh
docker run --rm -it -v "${PWD}/jour-9/tp1-procedure:/astreinte" node:24-slim sh /astreinte/poste.sh
```

Ajoutez `-e PANNE=…` avant `node:24-slim` pour changer d'incident, et `exit` pour sortir :

| `PANNE` | Incident |
|---|---|
| `version` | la version en service est mauvaise (par défaut) |
| `ancienne` | la même panne, mais la version en service n'est pas la plus récente |
| `double` | la version précédente ne va pas mieux |
| `base` | la base ne répond pas |
| `aucune` | tout va bien |

## Indices

- `if liens etat; then … fi` : le code de sortie d'une commande est une condition. `!` l'inverse, `&&` en combine deux.
- `version=$(…)` garde le résultat d'une commande.
- `grep -A 1` affiche aussi la ligne suivante.

## Pour aller plus loin

- Faites suivre votre procédure par quelqu'un d'un autre groupe, sans lui parler. Où hésite-t-il ?
- Cette procédure pourrait se lancer toute seule. Qu'est-ce qui vous retient ?
