/**
 * Fourni, ne pas modifier : des traces, au format du W3C (en-tête `traceparent`) et d'OpenTelemetry.
 *
 * Une trace suit une requête d'un service à l'autre. Elle est faite d'étapes (« spans ») ; chacune connaît la précédente.
 * Si OTEL_EXPORTER_OTLP_ENDPOINT est définie, les étapes terminées y sont envoyées (Jaeger, par exemple).
 */
import { randomBytes } from "node:crypto";

export interface Span {
  /** L'identifiant commun à toute la requête, dans tous les services. */
  traceId: string;
  /** L'en-tête à transmettre au service suivant. */
  traceparent: string;
  end(attributes?: Record<string, string | number>): void;
}

/** Commence une étape. `parent` : l'en-tête `traceparent` reçu. Absent ou invalide, une nouvelle trace commence. */
export function startSpan(service: string, name: string, parent?: string): Span {
  const [, parentTrace, parentSpan] = parent?.match(/^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/) ?? [];
  const traceId = parentTrace ?? randomBytes(16).toString("hex");
  const spanId = randomBytes(8).toString("hex");
  const start = BigInt(Date.now()) * 1_000_000n;
  return {
    traceId,
    traceparent: `00-${traceId}-${spanId}-01`,
    end(attributes = {}) {
      const endpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
      if (!endpoint) return;
      const toOtlp = (values: Record<string, string | number>) => Object.entries(values).map(([key, value]) => ({ key, value: { stringValue: String(value) } }));
      const span = { traceId, spanId, parentSpanId: parentSpan ?? "", name, kind: 2, startTimeUnixNano: String(start), endTimeUnixNano: String(BigInt(Date.now()) * 1_000_000n), attributes: toOtlp(attributes) };
      const body = JSON.stringify({ resourceSpans: [{ resource: { attributes: toOtlp({ "service.name": service }) }, scopeSpans: [{ spans: [span] }] }] });
      // Observer ne doit jamais gêner le service : un envoi raté est ignoré.
      fetch(`${endpoint}/v1/traces`, { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => {});
    },
  };
}
