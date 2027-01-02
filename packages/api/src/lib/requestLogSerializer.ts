/**
 * What the server's own request line ("incoming request") records (#357).
 *
 * Fastify's default also writes `remoteAddress` and `remotePort`. The study
 * consent says we do not store IP addresses, so the address is left out here.
 * (On Cloud Run that field held Google's front end, 169.254.x.x, and never the
 * visitor's address; leaving it out keeps that true wherever the API runs.)
 * Do not add request headers to this: X-Forwarded-For carries the visitor's
 * address.
 */
export function serializeRequestForLog(request: { method?: string; url?: string; host?: string }): {
  method?: string;
  url?: string;
  host?: string;
} {
  return { method: request.method, url: request.url, host: request.host };
}
