/**
 * Server-side country detection.
 *
 * This MUST run on the server. Hiding a broker link with CSS or stripping it in
 * client-side JavaScript does not help: the link was still in the HTML that was
 * sent, so it was still communicated. The country decision has to happen before
 * the response is written.
 */

/**
 * Headers set by the common edge platforms, in preference order. Cloudflare's
 * `cf-ipcountry` is the one that applies in this deployment; the others are kept
 * so the code survives a move to another host.
 */
const COUNTRY_HEADERS = [
  'cf-ipcountry',              // Cloudflare
  'x-vercel-ip-country',       // Vercel
  'x-nf-country',              // Netlify
  'cloudfront-viewer-country', // AWS CloudFront
  'x-country',                 // generic / self-hosted proxy
] as const;

/**
 * Cloudflare returns these instead of a real ISO country code. All are treated
 * as unknown, which fails closed to the restricted offer set.
 *   T1  — request arrived over Tor
 *   XX  — country could not be determined
 */
const NOT_A_COUNTRY = new Set(['T1', 'XX', '']);

/**
 * Read the visitor's ISO 3166-1 alpha-2 country code.
 *
 * @returns the country code, or `null` when it cannot be resolved. Callers must
 *   treat `null` as restricted — see `offersFor` in config/monetization.ts.
 */
export function getCountry(request: Request): string | null {
  for (const header of COUNTRY_HEADERS) {
    const value = request.headers.get(header)?.trim().toUpperCase();
    if (value && !NOT_A_COUNTRY.has(value)) return value;
  }
  return null;
}

/**
 * Local development has no edge in front of it, so no country header is set and
 * everything would render as restricted. `?geo=US` overrides the lookup when
 * running `astro dev`, and is ignored in production.
 */
export function getCountryWithDevOverride(request: Request, url: URL): string | null {
  if (import.meta.env.DEV) {
    const override = url.searchParams.get('geo')?.trim().toUpperCase();
    if (override) return NOT_A_COUNTRY.has(override) ? null : override;
  }
  return getCountry(request);
}
