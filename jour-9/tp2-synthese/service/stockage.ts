/** Fourni, ne pas modifier : un client minimal pour Valkey (protocole de Redis), sans dépendance. */
import { connect, type Socket } from "node:net";

export type Reply = string | number | null | Reply[];
type Waiting = { resolve(reply: Reply): void; reject(error: Error): void };

/** Lit une réponse à partir de `at`, ou `undefined` si elle n'est pas encore complète. */
function parse(data: Buffer, at: number): { reply: Reply | Error; next: number } | undefined {
  const end = data.indexOf("\r\n", at);
  if (end < 0) return undefined;
  const text = data.toString("utf8", at + 1, end);
  const next = end + 2;
  switch (String.fromCharCode(data[at]!)) {
    case "+":
      return { reply: text, next };
    case "-":
      return { reply: new Error(text), next };
    case ":":
      return { reply: Number(text), next };
    case "$": {
      const size = Number(text);
      if (size < 0) return { reply: null, next };
      return data.length < next + size + 2 ? undefined : { reply: data.toString("utf8", next, next + size), next: next + size + 2 };
    }
    default: {
      const items: Reply[] = [];
      let position = next;
      for (let i = 0; i < Number(text); i++) {
        const item = parse(data, position);
        if (!item) return undefined;
        items.push(item.reply instanceof Error ? item.reply.message : item.reply);
        position = item.next;
      }
      return { reply: Number(text) < 0 ? null : items, next: position };
    }
  }
}

export class Store {
  readonly #host: string;
  readonly #port: number;
  #socket: Socket | undefined;
  #ready = false;
  #waiting: Waiting[] = [];
  #received = Buffer.alloc(0);

  /** `address` : « hôte:port ». La connexion se rétablit toute seule. */
  constructor(address: string) {
    const [host = "localhost", port = "6379"] = address.split(":");
    this.#host = host;
    this.#port = Number(port);
    this.#connect();
  }

  #connect(): void {
    const socket = connect(this.#port, this.#host);
    this.#socket = socket;
    socket.setNoDelay(true);
    socket.on("connect", () => (this.#ready = true));
    socket.on("data", (chunk) => {
      this.#received = Buffer.concat([this.#received, chunk]);
      for (let item = parse(this.#received, 0); item; item = parse(this.#received, 0)) {
        this.#received = this.#received.subarray(item.next);
        const waiting = this.#waiting.shift();
        if (item.reply instanceof Error) waiting?.reject(item.reply);
        else waiting?.resolve(item.reply);
      }
    });
    socket.on("error", () => {});
    socket.on("close", () => {
      this.#ready = false;
      this.#received = Buffer.alloc(0);
      for (const { reject } of this.#waiting.splice(0)) reject(new Error("Stockage injoignable"));
      setTimeout(() => this.#connect(), 300);
    });
  }

  /** Envoie une commande. Échoue aussitôt si le stockage est injoignable. */
  send(...args: (string | number)[]): Promise<Reply> {
    return new Promise((resolve, reject) => {
      if (!this.#ready) return reject(new Error("Stockage injoignable"));
      this.#waiting.push({ resolve, reject });
      this.#socket!.write(`*${args.length}\r\n${args.map((arg) => `$${Buffer.byteLength(String(arg))}\r\n${arg}\r\n`).join("")}`);
    });
  }
}
