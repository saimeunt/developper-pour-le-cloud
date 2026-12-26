/**
 * Fourni, ne pas modifier : une base de données simulée, facturée à l'usage.
 *
 * Elle a 20 connexions ; chaque requête en occupe une pendant 10 ms. Les autres requêtes attendent leur tour.
 * Prix : 10 unités par requête, plus 1 unité par ligne lue.
 */
export interface Link {
  code: string;
  url: string;
  owner: string;
}
interface Options {
  /** Interrompt la requête, ou son attente, et libère la connexion. */
  signal?: AbortSignal;
}

export class Database {
  /** Le prix total des requêtes, en unités. */
  cost = 0;
  queries = 0;
  latencyMs = 10;
  #free = 20;
  readonly #waiting: (() => void)[] = [];
  readonly #links: Link[] = [];
  readonly #clicks = new Map<string, number>();

  /** 200 propriétaires, 50 liens chacun. */
  constructor() {
    for (let i = 0; i < 10_000; i++) {
      const code = `lien-${String(i).padStart(5, "0")}`;
      this.#links.push({ code, url: `https://example.com/${i}`, owner: `client-${i % 200}` });
      this.#clicks.set(code, (i * 7919) % 1000);
    }
  }

  /** Tous les liens de tous les clients. */
  allLinks(options?: Options): Promise<Link[]> {
    return this.#run(options, () => [this.#links, this.#links.length]);
  }

  /** Les liens d'un client, par code croissant : `limit` au plus, après le code `after`. Utilise un index. */
  linksOf(owner: string, limit: number, after = "", options?: Options): Promise<Link[]> {
    return this.#run(options, () => {
      const page = this.#links.filter((link) => link.owner === owner && link.code > after).slice(0, limit);
      return [page, page.length];
    });
  }

  /** Le nombre de clics d'un lien. */
  clicksOf(code: string, options?: Options): Promise<number> {
    return this.#run(options, () => [this.#clicks.get(code) ?? 0, 1]);
  }

  /** Le nombre de clics de plusieurs liens, en une seule requête. */
  clicksOfAll(codes: string[], options?: Options): Promise<Map<string, number>> {
    return this.#run(options, () => [new Map(codes.map((code) => [code, this.#clicks.get(code) ?? 0])), codes.length]);
  }

  async #run<T>({ signal }: Options = {}, read: () => [result: T, rows: number]): Promise<T> {
    signal?.throwIfAborted();
    if (this.#free > 0) this.#free--;
    else await this.#turn(signal);
    try {
      this.queries++;
      await pause(this.latencyMs, signal);
      const [result, rows] = read();
      this.cost += 10 + rows;
      return result;
    } finally {
      // La connexion passe directement au suivant, s'il y en a un.
      const next = this.#waiting.shift();
      if (next) next();
      else this.#free++;
    }
  }

  #turn(signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const start = () => {
        signal?.removeEventListener("abort", leave);
        resolve();
      };
      const leave = () => {
        this.#waiting.splice(this.#waiting.indexOf(start), 1);
        reject(signal!.reason as Error);
      };
      this.#waiting.push(start);
      signal?.addEventListener("abort", leave, { once: true });
    });
  }
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const stop = () => {
      clearTimeout(timer);
      reject(signal!.reason as Error);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    // Une requête en base ne retient pas le programme quand tout le reste est fini.
    timer.unref();
    signal?.addEventListener("abort", stop, { once: true });
  });
}
