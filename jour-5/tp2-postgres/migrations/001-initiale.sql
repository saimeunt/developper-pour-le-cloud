-- Fournie, et déjà appliquée en production : ne plus jamais la modifier.
CREATE TABLE liens (
  code text PRIMARY KEY,
  url text NOT NULL,
  cree_le timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE clics (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- L'identifiant de l'événement reçu de la file de messages (TP 4.3).
  evenement text NOT NULL,
  code text NOT NULL,
  pays text NOT NULL,
  instant timestamptz NOT NULL
);
