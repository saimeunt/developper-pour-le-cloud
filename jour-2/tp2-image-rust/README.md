# TP 2.2 · Une image minimale pour un service en Rust (55 minutes)

La redirection est le chemin le plus sollicité du raccourcisseur : elle est confiée à un petit service écrit en Rust (`src/main.rs`). **Vous n'avez pas besoin de connaître Rust, ni de l'installer** : le code est fourni et se compile dans Docker. Votre travail, c'est l'image.

Le `Dockerfile` de départ fonctionne, mais livre le compilateur avec le programme : environ un gigaoctet pour un binaire de deux mégaoctets.

## À faire

Réécrire le `Dockerfile` pour que :

1. l'image finale pèse **moins de 25 Mo** ;
2. le service ne tourne **pas en root** ;
3. `docker stop` l'arrête proprement, en moins de 5 secondes, avec le code 0 ;
4. une modification de `src/main.rs` **ne recompile pas** les dépendances.

## Vérifier

```sh
node verifier.ts 2.2
```

La première compilation dure plusieurs minutes, selon votre machine et le réseau. Lancez-la dès le début : `docker build -t redirecteur .` depuis ce dossier.

## Indices

- L'image `rust:1-alpine` produit un binaire **statique** : il n'a besoin d'aucune bibliothèque du système. Quelle est l'image de base la plus petite possible ?
- Une image vide n'a pas de fichier d'utilisateurs, mais `USER` accepte un numéro : `USER 10001`.
- Une image vide n'a pas de shell : quelle forme de `CMD` ou d'`ENTRYPOINT` fonctionne sans shell ?
- Pour le point 4 : `cargo build` compile les dépendances dès qu'il a `Cargo.toml`, `Cargo.lock` et **un** `src/main.rs`, même s'il ne contient que `fn main() {}`. Cargo se fie à la date des fichiers : `touch src/main.rs` avant la seconde compilation.

## Pour aller plus loin

- Comment déboguer un conteneur sans shell ? Cherchez `docker debug`, ou lancez un second conteneur avec `--pid=container:<id>`.
- Remplacez l'astuce du point 4 par un cache monté : `RUN --mount=type=cache,…`. Qu'est-ce que cela change sur un serveur de CI neuf ?
