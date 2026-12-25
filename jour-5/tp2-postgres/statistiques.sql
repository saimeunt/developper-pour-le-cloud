-- La requête des statistiques : les clics d'un lien, par jour, depuis 30 jours. Ne pas la modifier.
SELECT date_trunc('day', instant) AS jour, count(*) AS clics
FROM clics
WHERE code = 'lien-42' AND instant >= now() - interval '30 days'
GROUP BY jour
ORDER BY jour;
