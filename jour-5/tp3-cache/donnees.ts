/** Fourni, ne pas modifier : l'accès aux données. La base (D1) fait foi ; le cache (KV) est rapide, mais peut tomber en panne. */

export interface Env {
  DB: { prepare(sql: string): Statement };
  KV: {
    get(key: string): Promise<string | null>;
    put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
    delete(key: string): Promise<void>;
  };
  SAUVEGARDES: { put(key: string, value: string): Promise<unknown> };
  CACHE_EN_PANNE: string;
}
interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface Link {
  code: string;
  url: string;
}

export class Database {
  readonly #db: Env["DB"];
  constructor(env: Env) {
    this.#db = env.DB;
  }
  async find(code: string): Promise<Link | null> {
    console.log(`Lecture en base : ${code}`);
    return this.#db.prepare("SELECT code, url FROM liens WHERE code = ?").bind(code).first<Link>();
  }
  /** Crée le lien, ou change son adresse. */
  async save({ code, url }: Link): Promise<void> {
    await this.#db.prepare("INSERT INTO liens (code, url) VALUES (?, ?) ON CONFLICT (code) DO UPDATE SET url = excluded.url").bind(code, url).run();
  }
  async remove(code: string): Promise<void> {
    await this.#db.prepare("DELETE FROM liens WHERE code = ?").bind(code).run();
  }
  async all(): Promise<Link[]> {
    return (await this.#db.prepare("SELECT code, url FROM liens ORDER BY code").all<Link>()).results;
  }
}

/** Le stockage objet des sauvegardes. */
export class Backups {
  readonly #bucket: Env["SAUVEGARDES"];
  constructor(env: Env) {
    this.#bucket = env.SAUVEGARDES;
  }
  /** Écrit l'objet `key`, ou le remplace. */
  async write(key: string, content: string): Promise<void> {
    await this.#bucket.put(key, content);
  }
}

/** Le cache : des textes, rangés par clé. Chaque méthode peut lever une erreur. */
export class Cache {
  readonly #env: Env;
  constructor(env: Env) {
    this.#env = env;
  }
  #check(): void {
    if (this.#env.CACHE_EN_PANNE === "oui") throw new Error("Cache injoignable");
  }
  /** `null` si la clé est absente. */
  async get(key: string): Promise<string | null> {
    this.#check();
    return this.#env.KV.get(key);
  }
  /** `seconds` : la durée de vie, 60 au minimum. Sans elle, la valeur reste pour toujours. */
  async set(key: string, value: string, seconds?: number): Promise<void> {
    this.#check();
    await this.#env.KV.put(key, value, seconds ? { expirationTtl: seconds } : {});
  }
  async delete(key: string): Promise<void> {
    this.#check();
    await this.#env.KV.delete(key);
  }
}
