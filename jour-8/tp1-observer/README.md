# TP 8.1 · Un service qui raconte ce qu'il fait (75 minutes)

Le raccourcisseur fonctionne. Mais quand il ne fonctionne pas, ses journaux disent seulement « requête reçue : /cours ». Et parfois, ils en disent trop.

## À faire

Compléter `serveur.ts`. `mesures.ts`, `traces.ts` et `clics.ts` sont fournis. Des noms ont changé depuis les premiers jours : `JETON_ADMIN` remplace `ADMIN_TOKEN`, et `/liens/:code/statistiques` remplace `/liens/:code/stats`.

**Les journaux**

1. Chaque requête terminée écrit une ligne, une seule, en JSON :

   ```json
   {"niveau":"info","route":"/:code","statut":302,"duree_ms":3,"trace":"4bf92f3577b34da6a3ce929d0e0e4736"}
   ```

   D'autres champs sont permis. `route` est le modèle de la route (`/:code`, `/liens/:code/statistiques`…), pas l'adresse demandée.
2. Quand le service des clics répond mal, ou ne répond pas, le client reçoit un statut 502. Une ligne de plus, de niveau `erreur`, dit ce qui s'est passé (la réponse reçue, s'il y en a une) et porte la même `trace`. Le client, lui, ne reçoit aucun détail interne.
3. Aucun secret n'apparaît, ni dans les journaux, ni dans les mesures.

**Les mesures**, sur `GET /metrics`

4. `http_requetes_total` : un compteur, avec les étiquettes `route` et `statut`.
5. `http_duree_secondes` : un histogramme, avec l'étiquette `route`.
6. Le nombre de séries reste petit, quelles que soient les adresses demandées.

**Les traces**

7. La trace reçue dans l'en-tête `traceparent` est poursuivie, et transmise au service des clics.

## Vérifier

```sh
node verifier.ts 8.1
```

Pour voir vos traces dans Jaeger, depuis le dossier des exercices :

```sh
docker run --rm -d --name jaeger -p 127.0.0.1:16686:16686 -p 127.0.0.1:4318:4318 jaegertracing/jaeger:2.23.0
```

Puis, dans deux terminaux (sous Windows, dans WSL) :

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 PORT=3081 node jour-8/tp1-observer/clics.ts
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 PORT=3082 CLICS_URL=http://localhost:3081 JETON_ADMIN=x node jour-8/tp1-observer/serveur.ts
```

Demandez <http://localhost:3082/liens/cours/statistiques>, puis <http://localhost:3082/liens/casse/statistiques>, et ouvrez <http://localhost:16686>. À la fin : `docker stop jaeger`.

## Indices

- `res.once("finish", …)` s'exécute quand la réponse est partie : le statut et la durée sont alors connus.
- `performance.now()` compte en millisecondes. Et l'histogramme ?
- Le type de `/metrics` est `text/plain; version=0.0.4`.
- Quelle route donner à une adresse que le service ne connaît pas ?

## Pour aller plus loin

- Remplacez `mesures.ts` et `traces.ts` par le SDK d'OpenTelemetry pour Node.js. Qu'obtenez-vous sans écrire de code ?
- À un million de requêtes par jour, faut-il garder toutes les traces ? Lesquelles, sinon ?
