/** Fourni, ne pas modifier : le service des clics, appelé par le raccourcisseur. Variables : PORT. */
import { createServer } from "node:http";
import { startSpan } from "./traces.ts";

createServer((req, res) => {
  const span = startSpan("clics", `${req.method} /clics/:code`, req.headers.traceparent as string | undefined);
  const code = (req.url ?? "").split("/").at(-1) ?? "";
  setTimeout(() => {
    // Un code dont les statistiques sont abîmées, pour observer une erreur.
    const status = code === "casse" ? 500 : 200;
    res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(status === 200 ? { clics: code.length * 7 } : { erreur: "Index corrompu" }));
    span.end({ code, statut: status });
  }, 20);
}).listen(Number(process.env.PORT));
