#!/bin/sh
# Fourni : démarre une image et vérifie qu'elle répond, sans occuper de port.
#   sh verifier-image.sh <image>
set -eu
id=$(docker run -d "$1")
trap 'docker rm -f "$id" >/dev/null' EXIT
for essai in 1 2 3 4 5 6 7 8 9 10; do
  if docker exec "$id" node -e 'fetch("http://127.0.0.1:3000/sante").then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))' 2>/dev/null; then
    echo "L'image $1 répond."
    exit 0
  fi
  sleep 0.5
done
echo "L'image $1 ne répond pas. Ses logs :"
docker logs "$id"
exit 1
