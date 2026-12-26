# Jour 8 · Observabilité, performance et coûts

| Exercice | Sujet | Durée |
|---|---|---|
| [8.1](tp1-observer/README.md) | Un service qui raconte ce qu'il fait | 75 min |
| [8.2](tp2-alertes/README.md) | Des alertes qui réveillent à bon escient | 60 min |
| [8.3](tp3-charge/README.md) | Tenir la charge, tenir le budget | 60 min |

## Avant la journée

Node.js 24 ou plus récent et Docker, comme les jours précédents. Préparez les images à l'avance :

```sh
docker pull node:24-slim
docker pull prom/prometheus:v3.17.0
docker pull jaegertracing/jaeger:2.23.0
```

Seul le TP 8.2 a besoin de Docker pour ses tests. Les ateliers utilisent les ports 3080 à 3082, 4318, 9090 et 16686 de votre poste.
