# Fourni : le poste d'astreinte, pour essayer vos commandes (voir le README).
printf '#!/bin/sh\nexec node /astreinte/liens.ts "$@"\n' > /usr/local/bin/liens
chmod +x /usr/local/bin/liens
echo "Il est 3 h 12. Commencez par : liens etat"
exec sh
