/**
 * Fourni, ne pas modifier : une petite plateforme. Un répartiteur reçoit toutes les requêtes, et les partage entre la
 * version stable et, pendant un déploiement, une version candidate.
 */
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { launch, sleep, type Service } from "../../outils/service.ts";

export interface Instance {
  version: string;
  /** L'adresse directe de l'instance, sans passer par le répartiteur. */
  url: string;
}
export interface Measure {
  /** Les requêtes terminées, et parmi elles celles en erreur (statut 5xx ou connexion coupée). */
  requests: number;
  errors: number;
  /** Les requêtes en cours. */
  pending: number;
}

export class Platform {
  readonly #services = new Map<Instance, Service>();
  readonly #measures = new Map<Instance, Measure>();
  #server: Server | undefined;
  #stable: Instance | undefined;
  #candidate: Instance | undefined;
  #percent = 0;
  #count = 0;
  /** La part du trafic donnée aux candidates, au fil du temps, et le nombre de requêtes qu'elles avaient alors terminées. */
  readonly history: { version: string; percent: number; requests: number }[] = [];
  /** L'adresse publique. */
  url = "";

  /** La version qui sert le trafic. */
  get stable(): Instance {
    if (!this.#stable) throw new Error("Aucune version stable");
    return this.#stable;
  }
  /** Toutes les instances qui tournent. */
  get running(): Instance[] {
    return [...this.#services.keys()];
  }

  /** Lance une instance. Elle ne reçoit aucun trafic, et n'est peut-être pas encore prête : GET /sante répond 200 quand elle l'est. */
  async start(version: string): Promise<Instance> {
    const service = launch(join(import.meta.dirname, "service.ts"), { VERSION: version });
    let exited = false;
    void service.exited.then(() => (exited = true));
    while (!service.stdout().includes("\n") && !exited) await sleep(10);
    // Un service qui s'arrête au démarrage n'a pas de port : le port 1 refuse toute connexion.
    const instance = { version, url: `http://127.0.0.1:${service.stdout().trim() || 1}` };
    this.#services.set(instance, service);
    this.#measures.set(instance, { requests: 0, errors: 0, pending: 0 });
    return instance;
  }

  /** Arrête une instance immédiatement : ses requêtes en cours sont perdues. */
  async stop(instance: Instance): Promise<void> {
    await this.#services.get(instance)?.kill();
    this.#services.delete(instance);
    if (this.#candidate === instance) this.#candidate = undefined;
  }

  /** Donne `percent` % des nouvelles requêtes à la candidate, et le reste à la version stable. */
  route(candidate: Instance, percent: number): void {
    this.#candidate = candidate;
    this.#percent = percent;
    this.history.push({ version: candidate.version, percent, requests: this.measure(candidate).requests });
  }

  /** La candidate devient la version stable, et reçoit toutes les nouvelles requêtes. */
  promote(candidate: Instance): void {
    this.history.push({ version: candidate.version, percent: 100, requests: this.measure(candidate).requests });
    this.#stable = candidate;
    this.#candidate = undefined;
    this.#percent = 0;
  }

  measure(instance: Instance): Readonly<Measure> {
    return { ...this.#measures.get(instance)! };
  }

  /** Pour les tests : démarre le répartiteur, avec une première version. */
  async open(version: string): Promise<void> {
    this.#stable = await this.start(version);
    this.#server = createServer((req, res) => {
      const candidate = this.#candidate;
      // Régulier plutôt que tiré au hasard : à 10 %, exactement une requête sur dix.
      this.#count += this.#percent;
      const chosen = candidate && this.#count >= 100 ? candidate : this.stable;
      this.#count %= 100;
      const measure = this.#measures.get(chosen)!;
      measure.pending++;
      let finished = false;
      const finish = (status: number, body: string) => {
        if (finished) return;
        finished = true;
        measure.pending--;
        measure.requests++;
        if (status >= 500) measure.errors++;
        res.writeHead(status, { "x-version": chosen.version }).end(body);
      };
      const upstream = request(`${chosen.url}${req.url}`, { agent: false }, (answer) => {
        let body = "";
        answer.setEncoding("utf8").on("data", (chunk: string) => (body += chunk));
        answer.on("end", () => finish(answer.statusCode ?? 502, body)).on("error", () => finish(502, "Connexion coupée"));
      });
      upstream.on("error", () => finish(502, "Connexion coupée")).end();
    });
    await new Promise<void>((resolve) => this.#server!.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
  }

  async close(): Promise<void> {
    this.#server?.closeAllConnections();
    this.#server?.close();
    await Promise.all(this.running.map((instance) => this.stop(instance)));
  }
}
