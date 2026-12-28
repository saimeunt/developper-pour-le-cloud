# TP 5.3 · Un cache en périphérie du réseau (75 minutes)

Un lien est créé une fois et visité des milliers de fois. Le Worker de départ interroge la base à chaque visite. On ajoute un cache, et une sauvegarde nocturne.

| Rôle | Service | Dans le code |
|---|---|---|
| Base SQL, qui fait foi | D1 | `Database` |
| Cache clé-valeur | KV | `Cache` |
| Stockage objet | R2 | `Backups` |

## À faire

Compléter `worker.ts` (`donnees.ts` est fourni) :

1. un lien visité plusieurs fois n'est lu qu'**une fois** en base. Passez toujours par `Database` : les tests comptent ses lectures ;
2. une modification ou une suppression est visible à la visite suivante ;
3. un code **inconnu** demandé en boucle n'interroge la base qu'une fois. S'il est créé ensuite, il fonctionne aussitôt ;
4. tout ce qui est dans le cache finit par expirer ;
5. cache en panne, le service continue ;
6. `scheduled` écrit chaque nuit tous les liens dans l'objet `liens/AAAA-MM-JJ.json`, sous la forme `[{ "code": "…", "url": "…" }]`. La date est celle de `scheduledTime`, en temps universel (UTC).

## Vérifier

```sh
node verifier.ts 5.3
```

À la main, depuis le dossier des exercices :

```sh
docker build -t liens-peripherie jour-5/tp3-cache
docker run --rm -it -p 8787:8787 liens-peripherie
```

```sh
curl -X PUT http://localhost:8787/liens/cours -d '{"url":"https://example.com/"}'
curl -i http://localhost:8787/cours
curl "http://localhost:8787/cdn-cgi/handler/scheduled?cron=0+3+*+*+*"
```

Le terminal du Worker affiche chaque lecture en base. Sous Windows, lancez ces commandes dans WSL : PowerShell transforme les guillemets du `-d`.

## Indices

- Pour chaque visite : regarder dans le cache ; sinon lire la base, puis remplir le cache.
- `Cache.get` renvoie `null` quand la clé est absente. Comment distinguer « pas dans le cache » de « on sait que ce lien n'existe pas » ?
- Chaque méthode de `Cache` peut lever une erreur. Dans combien d'endroits faut-il s'en protéger ?
- Entre la base et le cache, laquelle mettre à jour en premier ? Imaginez une visite entre les deux.

## Pour aller plus loin

- En production, une valeur modifiée dans KV peut rester visible ailleurs dans le monde pendant une minute ou plus. Pour quels usages est-ce acceptable ?
- Cent visiteurs demandent en même temps un lien qui vient d'expirer. Combien de lectures en base ? Comment les réduire ?
- La sauvegarde ne sert à rien si on ne sait pas la relire. Écrivez la route de restauration, et protégez-la.
