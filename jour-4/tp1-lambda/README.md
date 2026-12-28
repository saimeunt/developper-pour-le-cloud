# TP 4.1 · Une fonction derrière une passerelle (60 minutes)

Avant de raccourcir une adresse, on veut retirer ses paramètres de suivi (`utm_source`, `fbclid`…). Ce petit service sert rarement et n'a aucun état : un bon candidat pour une fonction.

```
client ──HTTP──► passerelle ──événement──► handler (lambda.ts) ──► coeur.ts
```

Le cœur du service est fourni et ne connaît aucune plateforme. Vous écrivez l'**adaptateur**.

## À faire

Compléter `jour-4/fonction/lambda.ts` :

1. traduire l'événement de la passerelle en requête pour le cœur, puis sa réponse en réponse de fonction (statut, `content-type`, corps en JSON) ;
2. lire la liste des paramètres à retirer dans la variable d'environnement `PARAMETRES_SUIVIS` ;
3. charger le catalogue **une seule fois par instance** ;
4. accepter un corps encodé en base64.

## Vérifier

```sh
node verifier.ts 4.1
```

À la main, depuis le dossier des exercices, lancez la fonction dans l'image officielle de Lambda :

```sh
docker build -t nettoyeur -f jour-4/fonction/Dockerfile.lambda jour-4/fonction
docker run --rm -p 9000:8080 -e PARAMETRES_SUIVIS=utm_source,fbclid nettoyeur
```

Puis la passerelle, dans un deuxième terminal :

```sh
node jour-4/passerelle.ts
```

Et une requête, dans un troisième :

```sh
curl -i -X POST http://localhost:8000/nettoyer -H "content-type: application/json" -d '{"url":"https://example.com/?id=1&utm_source=lettre"}'
```

Sans l'en-tête `content-type`, `curl -d` annonce un formulaire : la passerelle encode alors le corps en base64.

## Indices

- Lisez d'abord `coeur.ts` : que faut-il donner à `createApp`, et que renvoie-t-elle ?
- Tel quel, `lambda.ts` renvoie l'événement reçu : regardez-le avec `curl`.
- Une exception dans la fonction donne une erreur 500, sans détail. La cause est dans les journaux du conteneur.
- Une instance traite plusieurs requêtes, l'une après l'autre. Qu'est-ce qui est exécuté à chaque appel, et qu'est-ce qui ne l'est qu'une fois ?

## Pour aller plus loin

- Mesurez la première requête, puis la deuxième, avec `curl -w '%{time_total}\n'`. D'où vient l'écart ?
- Envoyez dix requêtes en même temps à l'émulateur, qui n'a qu'une instance. Que ferait le vrai Lambda ?
