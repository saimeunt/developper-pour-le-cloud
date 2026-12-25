/** Fourni, ne pas modifier : un client minimal pour une file de messages au protocole d'Amazon SQS. */
export interface Message {
  body: string;
  /** À donner à `acknowledge` : il désigne cette livraison-ci du message. */
  receipt: string;
}

export class Queue {
  readonly #url: string;
  /** `url` : l'adresse de la file, par exemple http://localhost:9324/000000000000/clics */
  constructor(url: string) {
    this.#url = url;
  }

  async #call<T>(action: string, parameters: Record<string, unknown>): Promise<T> {
    const res = await fetch(new URL("/", this.#url), {
      method: "POST",
      headers: { "content-type": "application/x-amz-json-1.0", "x-amz-target": `AmazonSQS.${action}` },
      body: JSON.stringify({ QueueUrl: this.#url, ...parameters }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`La file répond ${res.status} à ${action} : ${text}`);
    return (text ? JSON.parse(text) : {}) as T;
  }

  async send(body: string): Promise<void> {
    await this.#call("SendMessage", { MessageBody: body });
  }

  /**
   * Jusqu'à 10 messages ; attend une seconde au plus s'il n'y en a aucun. Un message reçu devient invisible pour les
   * autres consommateurs, le temps du délai de visibilité. S'il n'est pas acquitté d'ici là, il sera livré de nouveau.
   */
  async receive(): Promise<Message[]> {
    const { Messages = [] } = await this.#call<{ Messages?: { Body: string; ReceiptHandle: string }[] }>("ReceiveMessage", { MaxNumberOfMessages: 10, WaitTimeSeconds: 1 });
    return Messages.map(({ Body, ReceiptHandle }) => ({ body: Body, receipt: ReceiptHandle }));
  }

  /** « J'ai fini » : la file supprime le message. */
  async acknowledge(message: Message): Promise<void> {
    await this.#call("DeleteMessage", { ReceiptHandle: message.receipt });
  }
}
