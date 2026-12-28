# TP 7.2 · Une image, une seule fois (60 minutes)

Le pipeline de départ publie tout ce qu'on lui donne, sous le même nom : `latest`. Personne ne sait quelle version tourne en production, ni si elle a été testée.

## À faire

**`workflows/pipeline.yml`**

1. Une demande de fusion teste le code, construit l'image et vérifie qu'elle démarre. Elle ne publie **rien**.
2. Sur `main`, l'image est ensuite publiée sous le nom `liens:<identifiant du commit>`.
3. `GET /version`, dans cette image, renvoie l'identifiant du commit.
4. Si un test échoue, ou si l'image ne démarre pas, rien n'est publié.

**`workflows/livrer.yml`**, lancé à la main avec un `commit` et une `version` :

5. l'image de ce commit reçoit un nom de plus, `liens:1.4.0` par exemple. C'est **la même image**, à l'octet près ;
6. une version déjà livrée ne change plus : la livrer de nouveau échoue ;
7. livrer un commit sans image échoue ;
8. rien de ce qui est saisi n'est exécuté : une `version` qui contient une commande est refusée comme n'importe quel mauvais numéro.

Aucun mot de passe n'est écrit dans les fichiers.

## Ce qui est fourni

| Nom | Contenu |
|---|---|
| `${{ vars.REGISTRE }}` | l'adresse du registre |
| `${{ secrets.REGISTRE_MOT_DE_PASSE }}` | son mot de passe, pour l'utilisateur `ci` |
| `sh verifier-image.sh <image>` | démarre une image et vérifie qu'elle répond (dans le projet) |

## Vérifier

```sh
node verifier.ts 7.2
```

À la main :

```sh
node jour-7/atelier.ts tp2-publication pipeline.yml push
node jour-7/atelier.ts tp2-publication livrer.yml workflow_dispatch commit=… version=1.0.0
```

La première commande affiche l'identifiant du commit. L'atelier crée un nouveau commit à chaque appel, mais le registre garde ses images : donnez à la seconde l'identifiant affiché par la première.

## Indices

- Utilisez les commandes `docker` de tous les jours : `build`, `push`, `pull`, `tag`.
- Lisez le `Dockerfile` du projet : comment reçoit-il la version ?
- `${{ github.sha }}` ou `$GITHUB_SHA` : l'identifiant du commit. `${{ github.event_name }}` : l'événement.
- `${{ inputs.commit }}` et `${{ inputs.version }}` : les valeurs saisies à la main. Passez-les par `env`, comme dans le cours : une donnée n'est pas une commande.
- `needs` ordonne les jobs, `if` rend une étape conditionnelle.
- Deux jobs ne partagent pas leurs fichiers.

## Pour aller plus loin

- `run: echo ${{ inputs.version }}` : que se passe-t-il si quelqu'un saisit `1.0; cat /etc/passwd` ?
- `actions/checkout@v7` : qui peut changer ce que désigne `v7` ? Comment s'en protéger ?
- Analysez l'image avec un outil comme Trivy. Le pipeline doit-il échouer pour chaque faille trouvée ?
