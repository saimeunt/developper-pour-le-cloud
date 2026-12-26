/** Fourni, ne pas modifier : des mesures, exposées au format de Prometheus. */
type Labels = Record<string, string | number>;

const format = (labels: Labels) => {
  const pairs = Object.entries(labels).map(([name, value]) => `${name}=${JSON.stringify(String(value))}`);
  return pairs.length > 0 ? `{${pairs.join(",")}}` : "";
};
const metrics: { render(): string }[] = [];

/** Un nombre qui ne fait qu'augmenter. Une série par combinaison d'étiquettes. */
export class Counter {
  readonly #name: string;
  readonly #help: string;
  readonly #values = new Map<string, number>();
  constructor(name: string, help: string) {
    this.#name = name;
    this.#help = help;
    metrics.push(this);
  }
  add(labels: Labels = {}, amount = 1): void {
    const key = format(labels);
    this.#values.set(key, (this.#values.get(key) ?? 0) + amount);
  }
  render(): string {
    return [`# HELP ${this.#name} ${this.#help}`, `# TYPE ${this.#name} counter`, ...[...this.#values].map(([labels, value]) => `${this.#name}${labels} ${value}`)].join("\n");
  }
}

/** Une répartition : combien de valeurs sont inférieures à chaque borne. Elle permet de calculer un p95. */
export class Histogram {
  readonly #name: string;
  readonly #help: string;
  readonly #bounds: number[];
  readonly #series = new Map<string, { labels: Labels; counts: number[]; sum: number; count: number }>();
  constructor(name: string, help: string, bounds: number[]) {
    this.#name = name;
    this.#help = help;
    this.#bounds = bounds.toSorted((a, b) => a - b);
    metrics.push(this);
  }
  observe(labels: Labels, value: number): void {
    const key = format(labels);
    const series = this.#series.get(key) ?? { labels, counts: this.#bounds.map(() => 0), sum: 0, count: 0 };
    this.#series.set(key, series);
    this.#bounds.forEach((bound, i) => (series.counts[i]! += value <= bound ? 1 : 0));
    series.sum += value;
    series.count++;
  }
  render(): string {
    const lines = [...this.#series].flatMap(([key, { labels, counts, sum, count }]) => [
      ...this.#bounds.map((bound, i) => `${this.#name}_bucket${format({ ...labels, le: bound })} ${counts[i]}`),
      `${this.#name}_bucket${format({ ...labels, le: "+Inf" })} ${count}`,
      `${this.#name}_sum${key} ${sum}`,
      `${this.#name}_count${key} ${count}`,
    ]);
    return [`# HELP ${this.#name} ${this.#help}`, `# TYPE ${this.#name} histogram`, ...lines].join("\n");
  }
}

/** Le texte à renvoyer sur GET /metrics. */
export const renderMetrics = () => `${metrics.map((metric) => metric.render()).join("\n")}\n`;
