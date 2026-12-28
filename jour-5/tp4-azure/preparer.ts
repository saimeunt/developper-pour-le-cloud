/** Fourni : crée le conteneur. `node --env-file=.env preparer.ts`, avec les mêmes variables que l'API. */
import { createContainer } from "./azure.ts";

const { STOCKAGE_URL = "", CONTENEUR = "", COMPTE = "", CLE_COMPTE = "" } = process.env;
const res = await createContainer({ endpoint: STOCKAGE_URL, container: CONTENEUR, account: COMPTE, key: CLE_COMPTE });
console.log(res.ok ? `Conteneur « ${CONTENEUR} » créé` : `${res.status} ${await res.text()}`);
